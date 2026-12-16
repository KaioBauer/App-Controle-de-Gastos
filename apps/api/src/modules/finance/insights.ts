import type {
  AskDTO,
  BalanceDaysDTO,
  BudgetSuggestionDTO,
  CalendarDTO,
  ForecastDTO,
  MonthDTO,
  ReviewGroupDTO,
  SubscriptionsDTO,
  WeekDTO,
} from '@financas/shared';
import { addDays, addMonths, diffDays, formatBRL, localDate, weekdayMon0 } from '@financas/shared';
import type { Category } from '@prisma/client';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { parseQuestion } from '../../domain/ask';
import { detectRecurring } from '../../domain/cards';
import { averageOf, dailyBalances, expectedBetween, priceIncrease, projectMonth, reviewConfidence, suggestLimit, summaryWeek } from '../../domain/insights';
import { normalizeDescription } from '../../domain/pluggy-mapping';
import { balanceHistory, monthEnd, monthsBack } from '../../domain/reports';
import { incomeOf, spendingByCategory, spendingOf, sumSpending, type FlowTx } from '../../domain/spending';
import { prisma } from '../../lib/db';
import { requireAuth } from '../../plugins/session';
import { loadBills } from './bills';
import { balanceCents, flowTxs, toCategoryDTO } from './queries';

const YM = /^\d{4}-(0[1-9]|1[0-2])$/;
const sumIncome = (txs: FlowTx[]) => txs.reduce((s, t) => s + incomeOf(t), 0);
const todayStr = () => localDate(new Date());

/** Gastos (sem transferências nem ignorados) com a categoria, do maior para o menor. */
async function expenses(from: string, to: string) {
  const rows = await prisma.transaction.findMany({
    where: { deletedAt: null, ignored: false, isTransfer: false, amountCents: { lt: 0 }, localDate: { gte: from, lte: to } },
    include: { category: true },
    orderBy: { amountCents: 'asc' },
  });
  return rows.filter((r) => r.category?.kind !== 'TRANSFER');
}

/** Cobranças mensais de todas as contas (cartão, débito e PIX). */
async function loadSubscriptions(today: string): Promise<SubscriptionsDTO> {
  const rows = await expenses(addDays(today, -200), today);
  const catById = new Map(rows.filter((r) => r.category).map((r) => [r.categoryId!, r.category!]));
  const items = detectRecurring(
    rows.map((r) => ({
      id: r.id,
      description: r.description,
      amountCents: Number(r.amountCents),
      localDate: r.localDate,
      categoryId: r.categoryId,
      categoryKind: r.category?.kind ?? null,
      isTransfer: r.isTransfer,
      status: r.status,
      billId: r.billId,
      installmentNumber: r.installmentNumber,
      totalInstallments: r.totalInstallments,
    })),
    today,
  ).map((r) => ({
    key: r.key,
    name: r.name,
    icon: catById.get(r.categoryId ?? '')?.icon ?? 'subs',
    categoryName: catById.get(r.categoryId ?? '')?.name ?? 'Sem categoria',
    amountCents: r.amountCents,
    // Cobrança atrasada alguns dias ainda é esperada: nunca mostra uma data que já passou
    nextDate: r.nextDate < today ? today : r.nextDate,
    increaseCents: priceIncrease(r.previousCents, r.amountCents),
  }));
  const monthlyCents = items.reduce((s, i) => s + i.amountCents, 0);
  return { monthlyCents, yearlyCents: monthlyCents * 12, items };
}

async function loadExpected(today: string) {
  const [bills, subs, billRows] = await Promise.all([
    loadBills(today),
    loadSubscriptions(today),
    prisma.bill.findMany({ where: { active: true }, select: { matchKey: true } }),
  ]);
  // Assinatura já cadastrada como conta não aparece duas vezes
  const known = new Set(billRows.map((b) => b.matchKey));
  return {
    bills: bills.bills.map((b) => ({ ...b, icon: b.category?.icon ?? 'home' })),
    cards: bills.upcoming.filter((u) => u.kind === 'card').map((u) => ({ name: u.name, amountCents: u.amountCents ?? 0, dueDate: u.dueDate })),
    subscriptions: subs.items.filter((s) => !known.has(s.key)),
  };
}

export async function insightRoutes(app: FastifyInstance) {
  app.addHook('preHandler', requireAuth);

  // Saldo, entradas e gastos de um mês (setas do card de saldo)
  app.get('/months/:month', async (request, reply): Promise<MonthDTO | undefined> => {
    const { month } = request.params as { month: string };
    const today = todayStr();
    if (!YM.test(month) || month > today.slice(0, 7)) return reply.code(400).send({ error: 'Mês inválido' });
    const [balance, txs, after] = await Promise.all([
      balanceCents(),
      flowTxs(`${month}-01`, monthEnd(month)),
      prisma.transaction.findMany({
        where: { deletedAt: null, localDate: { gt: monthEnd(month), lte: today }, account: { type: { in: ['BANK', 'CASH'] } } },
        select: { amountCents: true, localDate: true },
      }),
    ]);
    const [past] = balanceHistory(
      balance,
      after.map((t) => ({ amountCents: Number(t.amountCents), localDate: t.localDate })),
      [month],
      today,
    );
    return { month, balanceCents: past!.balanceCents, incomeCents: sumIncome(txs), spentCents: sumSpending(txs) };
  });

  // Viagem no tempo do card de saldo: 90 dias para trás e 30 para a frente
  app.get('/balance/days', async (): Promise<BalanceDaysDTO> => {
    const today = todayStr();
    const from = addDays(today, -90);
    const to = addDays(today, 30);
    const [balance, txs, expected] = await Promise.all([
      balanceCents(),
      prisma.transaction.findMany({
        where: { deletedAt: null, localDate: { gte: from, lte: today }, account: { type: { in: ['BANK', 'CASH'] } } },
        select: { amountCents: true, localDate: true },
      }),
      loadExpected(today),
    ]);
    // Assinaturas ficam de fora: quase sempre são do cartão e já saem dentro da fatura
    const dues = expectedBetween(expected, today, to).filter((e) => e.kind !== 'subscription');
    return { today, days: dailyBalances(balance, txs.map((t) => ({ amountCents: Number(t.amountCents), localDate: t.localDate })), dues, from, today, to) };
  });

  app.get('/forecast', async (): Promise<ForecastDTO> => {
    const today = todayStr();
    const ym = today.slice(0, 7);
    const months = monthsBack(addMonths(ym, -1), 3);
    const [{ upcoming }, balance, txs] = await Promise.all([loadBills(today), balanceCents(), flowTxs(`${months[0]}-01`, monthEnd(ym))]);

    const next = upcoming.find((u) => u.kind === 'card') ?? upcoming[0];
    // Tudo que vence até lá, inclusive o que já venceu e não foi pago
    const totalCents = next ? upcoming.filter((u) => u.dueDate <= next.dueDate).reduce((s, u) => s + (u.amountCents ?? 0), 0) : 0;

    const current = txs.filter((t) => t.localDate >= `${ym}-01`);
    const spent = sumSpending(current.filter((t) => t.localDate <= today));
    const scheduled = sumSpending(current.filter((t) => t.localDate > today));
    const average = averageOf(months.map((m) => sumSpending(txs.filter((t) => t.localDate.startsWith(m)))));
    return {
      next: next
        ? {
            name: next.name,
            dueDate: next.dueDate,
            days: Math.max(0, diffDays(next.dueDate, today)),
            totalCents,
            balanceCents: balance,
            missingCents: Math.max(0, totalCents - balance),
          }
        : null,
      month: { month: ym, spentCents: spent, projectedCents: projectMonth(today, spent, scheduled, average), averageCents: average },
    };
  });

  app.get('/calendar', async (request, reply): Promise<CalendarDTO | undefined> => {
    const today = todayStr();
    const q = z.object({ month: z.string().regex(YM).default(today.slice(0, 7)) }).safeParse(request.query);
    // Um ano à frente basta: as mensais se repetem para sempre
    if (!q.success || q.data.month > addMonths(today.slice(0, 7), 12)) return reply.code(400).send({ error: 'Mês inválido' });
    const { month } = q.data;
    const [txs, expected] = await Promise.all([flowTxs(`${month}-01`, monthEnd(month)), loadExpected(today)]);
    const days = new Map<string, { date: string; spentCents: number; incomeCents: number }>();
    for (const t of txs) {
      if (t.localDate > today) continue;
      const d = days.get(t.localDate) ?? { date: t.localDate, spentCents: 0, incomeCents: 0 };
      d.spentCents += spendingOf(t);
      d.incomeCents += incomeOf(t);
      days.set(t.localDate, d);
    }
    const start = `${month}-01` > today ? `${month}-01` : today;
    return {
      month,
      days: [...days.values()],
      expected: expectedBetween(expected, start, monthEnd(month)),
      next30: expectedBetween(expected, today, addDays(today, 30)),
    };
  });

  app.get('/subscriptions', () => loadSubscriptions(todayStr()));

  // Não revisadas agrupadas por estabelecimento
  app.get('/review-groups', async (): Promise<{ groups: ReviewGroupDTO[] }> => {
    const rows = await prisma.transaction.findMany({
      where: { deletedAt: null, reviewed: false, localDate: { lte: todayStr() } },
      include: { category: true },
      orderBy: { date: 'desc' },
    });
    const keys = [...new Set(rows.map((r) => r.merchantKey).filter((k): k is string => !!k))];
    const [rules, history] = await Promise.all([
      prisma.categoryRule.findMany({ where: { pattern: { in: keys } } }),
      prisma.transaction.findMany({
        where: { deletedAt: null, reviewed: true, merchantKey: { in: keys } },
        select: { merchantKey: true, categoryId: true },
      }),
    ]);
    const ruled = new Map(rules.map((r) => [r.pattern, r.categoryId]));
    const confirmed = new Map<string, (string | null)[]>();
    for (const h of history) {
      const list = confirmed.get(h.merchantKey!);
      if (list) list.push(h.categoryId);
      else confirmed.set(h.merchantKey!, [h.categoryId]);
    }

    const groups = new Map<string, ReviewGroupDTO>();
    for (const r of rows) {
      // Mesmo lugar com categorias diferentes fica em grupos separados: cada um mostra a sua
      const key = `${r.merchantKey || r.id}|${r.categoryId ?? ''}|${r.amountCents < 0n ? 'out' : 'in'}`;
      let g = groups.get(key);
      if (!g) {
        const hasRule = !!r.categoryId && ruled.get(r.merchantKey ?? '') === r.categoryId;
        g = {
          key,
          name: r.description,
          category: r.category ? toCategoryDTO(r.category) : null,
          confidence: reviewConfidence(r.categoryId, hasRule, confirmed.get(r.merchantKey ?? '') ?? []),
          totalCents: 0,
          ids: [],
        };
        groups.set(key, g);
      }
      g.totalCents += Number(r.amountCents);
      g.ids.push(r.id);
    }
    return { groups: [...groups.values()].sort((a, b) => b.ids.length - a.ids.length || Math.abs(b.totalCents) - Math.abs(a.totalCents)) };
  });

  app.get('/budgets/suggestions', async (): Promise<BudgetSuggestionDTO[]> => {
    const months = monthsBack(addMonths(todayStr().slice(0, 7), -1), 3);
    const [txs, budgets, cats] = await Promise.all([
      flowTxs(`${months[0]}-01`, monthEnd(months[2]!)),
      prisma.budget.findMany({ select: { categoryId: true } }),
      prisma.category.findMany({ where: { kind: 'EXPENSE' } }),
    ]);
    const has = new Set(budgets.map((b) => b.categoryId));
    // Divide pelos meses que têm algum gasto: quem começou agora não fica com a média diluída
    const active = months.filter((m) => txs.some((t) => t.localDate.startsWith(m) && spendingOf(t) > 0)).length || 1;
    const spent = spendingByCategory(txs);
    return cats
      .filter((c) => !has.has(c.id))
      .flatMap((c) => {
        const averageCents = Math.round(Math.max(0, spent.get(c.id) ?? 0) / active);
        const suggestedCents = suggestLimit(averageCents);
        return suggestedCents ? [{ categoryId: c.id, name: c.name, icon: c.icon, averageCents, suggestedCents }] : [];
      })
      .sort((a, b) => b.averageCents - a.averageCents)
      .slice(0, 8);
  });

  app.get('/week', async (): Promise<WeekDTO> => {
    const today = todayStr();
    const { start, end } = summaryWeek(today, weekdayMon0(today));
    const [txs, cats, rows] = await Promise.all([flowTxs(addDays(start, -7), end), prisma.category.findMany(), expenses(start, end)]);
    const catById = new Map(cats.map((c) => [c.id, c]));
    const current = txs.filter((t) => t.localDate >= start);
    const previous = txs.filter((t) => t.localDate < start);
    const before = spendingByCategory(previous);
    const top = rows[0];
    return {
      start,
      end,
      totalCents: sumSpending(current),
      previousCents: sumSpending(previous),
      count: rows.length,
      days: Array.from({ length: 7 }, (_, i) => sumSpending(current.filter((t) => t.localDate === addDays(start, i)))),
      categories: [...spendingByCategory(current).entries()]
        .filter(([, cents]) => cents > 0)
        .map(([id, cents]) => {
          const c = catById.get(id ?? '');
          return { id: id ?? 'none', name: c?.name ?? 'Sem categoria', icon: c?.icon ?? 'other', cents, previousCents: Math.max(0, before.get(id) ?? 0) };
        })
        .sort((a, b) => b.cents - a.cents)
        .slice(0, 4),
      biggest: top ? { name: top.description, icon: top.category?.icon ?? 'other', cents: -Number(top.amountCents), date: top.localDate } : null,
    };
  });

  app.get('/ask', async (request, reply): Promise<AskDTO | undefined> => {
    const p = z.object({ q: z.string().trim().min(1).max(200) }).safeParse(request.query);
    if (!p.success) return reply.code(400).send({ error: 'Escreva uma pergunta' });
    return answer(p.data.q);
  });
}

const say = (text: string, rest: Partial<AskDTO> = {}): AskDTO => ({ answer: text, detail: null, link: null, rows: [], ...rest });
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

async function answer(text: string): Promise<AskDTO> {
  const today = todayStr();
  const cats = await prisma.category.findMany();
  const q = parseQuestion(
    text,
    cats.filter((c) => c.kind === 'EXPENSE'),
    today,
  );
  if (!q) return { answer: null, detail: null, link: null, rows: [] };
  const range = `from=${q.from}&to=${q.to}`;
  const catById = new Map<string | null, Category>(cats.map((c) => [c.id, c]));
  // "Média" olha os 3 meses fechados anteriores
  const months = monthsBack(addMonths(today.slice(0, 7), -1), 3);

  if (q.intent === 'balance') {
    const [balance, inv] = await Promise.all([balanceCents(), prisma.investment.aggregate({ _sum: { balanceCents: true } })]);
    const invested = Number(inv._sum.balanceCents ?? 0n);
    return say(`Você tem ${formatBRL(balance)} em conta agora.`, { detail: invested ? `Mais ${formatBRL(invested)} em investimentos.` : null, link: '/' });
  }

  if (q.intent === 'bill') {
    const bills = (await loadBills(today)).upcoming.filter((u) => u.kind === 'card');
    const first = bills[0];
    if (!first) return say('Nenhuma fatura em aberto.', { link: '/cartoes' });
    const days = diffDays(first.dueDate, today);
    return say(`${first.name} está em ${formatBRL(first.amountCents ?? 0)}.`, {
      detail: days > 0 ? `Vence em ${plural(days, 'dia', 'dias')}.` : days === 0 ? 'Vence hoje.' : 'Já venceu.',
      link: '/cartoes',
      rows: bills.length > 1 ? bills.map((b) => ({ label: b.name, icon: 'card', cents: b.amountCents ?? 0 })) : [],
    });
  }

  if (q.intent === 'subscriptions') {
    const s = await loadSubscriptions(today);
    if (!s.items.length) return say('Não encontrei assinaturas.');
    return say(`${formatBRL(s.monthlyCents)} por mês em ${plural(s.items.length, 'assinatura', 'assinaturas')}.`, {
      detail: `Dá ${formatBRL(s.yearlyCents)} por ano.`,
      link: '/assinaturas',
      rows: s.items.slice(0, 5).map((i) => ({ label: i.name, icon: i.icon, cents: i.amountCents })),
    });
  }

  if (q.intent === 'biggest') {
    const top = (await expenses(q.from, q.to)).slice(0, 3).map((r) => ({ label: r.description, icon: r.category?.icon ?? 'other', cents: -Number(r.amountCents) }));
    if (!top.length) return say(`Nenhum gasto ${q.when}.`);
    return say(`Seu maior gasto ${q.when} foi de ${formatBRL(top[0]!.cents)}.`, { rows: top, link: `/transacoes?type=expense&${range}` });
  }

  if (q.search) {
    const average = q.intent === 'average';
    const [from, to] = average ? [`${months[0]}-01`, monthEnd(months[2]!)] : [q.from, q.to];
    const words = q.search.split(' ');
    const hits = (await expenses(from, to)).filter((r) => {
      const d = normalizeDescription(`${r.description} ${r.merchant ?? ''}`);
      return words.every((w) => d.includes(w));
    });
    if (!hits.length) return say(`Não achei gastos com “${q.search}” ${average ? 'nos últimos 3 meses' : q.when}.`);
    const total = hits.reduce((s, r) => s - Number(r.amountCents), 0);
    const link = `/transacoes?q=${encodeURIComponent(q.search)}&from=${from}&to=${to}`;
    if (average) return say(`Em média, ${formatBRL(Math.round(total / 3))} por mês com “${q.search}”.`, { detail: 'Média dos 3 meses anteriores.', link });
    return say(`Você gastou ${formatBRL(total)} com “${q.search}” ${q.when}.`, { detail: `${plural(hits.length, 'compra', 'compras')}.`, link });
  }

  if (q.intent === 'average') {
    const txs = (await flowTxs(`${months[0]}-01`, monthEnd(months[2]!))).filter((t) => !q.categoryId || t.categoryId === q.categoryId);
    const name = q.categoryId ? ` com ${catById.get(q.categoryId)!.name}` : '';
    return say(`Em média, ${formatBRL(Math.round(sumSpending(txs) / 3))} por mês${name}.`, { detail: 'Média dos 3 meses anteriores.', link: '/analise' });
  }

  const txs = await flowTxs(q.from, q.to);
  if (q.intent === 'income') return say(`Entraram ${formatBRL(sumIncome(txs))} ${q.when}.`, { link: `/transacoes?type=income&${range}` });
  if (q.intent === 'saved') {
    const net = sumIncome(txs) - sumSpending(txs);
    return say(net >= 0 ? `Sobraram ${formatBRL(net)} ${q.when}.` : `Faltaram ${formatBRL(-net)} ${q.when}.`, {
      detail: `Entraram ${formatBRL(sumIncome(txs))} e saíram ${formatBRL(sumSpending(txs))}.`,
      link: '/analise',
    });
  }

  const byCat = [...spendingByCategory(txs).entries()].filter(([, c]) => c > 0).sort((a, b) => b[1] - a[1]);
  const total = sumSpending(txs);
  if (q.categoryId) {
    const cents = byCat.find(([id]) => id === q.categoryId)?.[1] ?? 0;
    return say(`Você gastou ${formatBRL(cents)} com ${catById.get(q.categoryId)!.name} ${q.when}.`, {
      detail: total > 0 && cents > 0 ? `${Math.round((cents / total) * 100)}% dos seus gastos no período.` : null,
      link: `/transacoes?categoryId=${q.categoryId}&${range}`,
    });
  }
  const rows = byCat.slice(0, 3).map(([id, cents]) => ({ label: catById.get(id)?.name ?? 'Sem categoria', icon: catById.get(id)?.icon ?? 'other', cents }));
  const link = `/transacoes?type=expense&${range}`;
  if (q.intent === 'top') {
    if (!rows.length) return say(`Nenhum gasto ${q.when}.`);
    return say(`${rows[0]!.label} foi onde você mais gastou ${q.when}.`, { detail: `De um total de ${formatBRL(total)}.`, rows, link });
  }
  return say(`Você gastou ${formatBRL(total)} ${q.when}.`, { rows, link });
}
