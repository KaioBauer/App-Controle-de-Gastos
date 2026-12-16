import type { Confidence, ExpectedDTO } from '@financas/shared';
import { addDays, addMonths, addMonthsYmd, daysInMonth } from '@financas/shared';
import { dueDateFor } from './bills';

/**
 * Gasto previsto no mês: o que já foi gasto + o ritmo diário nos dias que faltam.
 * No começo do mês o ritmo ainda não diz nada, então a média dos meses anteriores pesa mais.
 * `scheduledCents` são parcelas já lançadas para depois de hoje: no mínimo elas vão acontecer.
 */
export function projectMonth(today: string, spentToDateCents: number, scheduledCents: number, averageCents: number | null): number {
  const total = daysInMonth(today.slice(0, 7));
  const day = Number(today.slice(8, 10));
  const pace = Math.max(0, spentToDateCents) / day;
  const weight = averageCents === null ? 1 : day / total;
  const daily = pace * weight + ((averageCents ?? 0) / total) * (1 - weight);
  return Math.round(Math.max(0, spentToDateCents) + Math.max(daily * (total - day), scheduledCents));
}

/** Média dos meses com gasto; null se nenhum teve. */
export function averageOf(months: number[]): number | null {
  const used = months.filter((c) => c > 0);
  return used.length ? Math.round(used.reduce((s, c) => s + c, 0) / used.length) : null;
}

interface ExpectedInput {
  bills: {
    name: string;
    icon: string;
    amountCents: number | null;
    dueDay: number | null;
    dueDate: string | null;
    occurrence: { dueDate: string; status: string } | null;
  }[];
  cards: { name: string; amountCents: number; dueDate: string | null }[];
  subscriptions: { name: string; icon: string; amountCents: number; nextDate: string }[];
}

/** Tudo que deve sair entre `from` e `to`: contas, faturas e assinaturas, repetindo as mensais. */
export function expectedBetween(input: ExpectedInput, from: string, to: string): ExpectedDTO[] {
  const out: ExpectedDTO[] = [];
  const add = (e: ExpectedDTO) => {
    if (e.date >= from && e.date <= to) out.push(e);
  };
  for (const b of input.bills) {
    const base = { name: b.name, icon: b.icon, kind: 'bill' as const, amountCents: b.amountCents };
    const occ = b.occurrence;
    if (!occ || occ.status === 'paid') continue;
    add({ ...base, date: occ.dueDate });
    if (!b.dueDay) continue;
    for (let ym = addMonths(occ.dueDate.slice(0, 7), 1); `${ym}-01` <= to; ym = addMonths(ym, 1)) add({ ...base, date: dueDateFor(b, ym)! });
  }
  for (const c of input.cards) {
    if (c.dueDate && c.amountCents > 0) add({ name: c.name, icon: 'card', kind: 'card', amountCents: c.amountCents, date: c.dueDate });
  }
  for (const s of input.subscriptions) {
    for (let k = 0; ; k++) {
      const date = addMonthsYmd(s.nextDate, k);
      if (date > to) break;
      add({ name: s.name, icon: s.icon, kind: 'subscription', amountCents: s.amountCents, date });
    }
  }
  return out.sort((a, b) => a.date.localeCompare(b.date) || a.name.localeCompare(b.name));
}

/**
 * Saldo ao fim de cada dia, de `from` até `to`. O passado é refeito do saldo atual para trás;
 * o futuro só desconta o que já se sabe que vence (não adivinha entradas nem gastos do dia a dia).
 */
export function dailyBalances(
  currentCents: number,
  accountTxs: { amountCents: number; localDate: string }[],
  dues: { date: string; amountCents: number | null }[],
  from: string,
  today: string,
  to: string,
): { date: string; balanceCents: number }[] {
  const moved = new Map<string, number>();
  for (const t of accountTxs) moved.set(t.localDate, (moved.get(t.localDate) ?? 0) + t.amountCents);
  const past: { date: string; balanceCents: number }[] = [];
  let balance = currentCents;
  for (let d = today; d >= from; d = addDays(d, -1)) {
    past.push({ date: d, balanceCents: balance });
    balance -= moved.get(d) ?? 0;
  }
  const future: { date: string; balanceCents: number }[] = [];
  for (let d = addDays(today, 1); d <= to; d = addDays(d, 1)) {
    // O que vence hoje e ainda não saiu entra já no primeiro dia
    const due = dues.filter((x) => x.date >= today && x.date <= d).reduce((s, x) => s + (x.amountCents ?? 0), 0);
    future.push({ date: d, balanceCents: currentCents - due });
  }
  return [...past.reverse(), ...future];
}

/** Aumento que vale avisar: mais de 5% e mais de R$ 1 (câmbio faz centavos variarem todo mês). */
export function priceIncrease(previousCents: number, currentCents: number): number {
  const diff = currentCents - previousCents;
  return diff > 100 && diff > previousCents * 0.05 ? diff : 0;
}

/** Confiança na categoria sugerida, pelo que o usuário já confirmou no mesmo estabelecimento. */
export function reviewConfidence(categoryId: string | null, hasRule: boolean, confirmed: (string | null)[]): Confidence {
  if (!categoryId) return 'low';
  if (hasRule) return 'high';
  if (!confirmed.length) return 'low';
  const share = confirmed.filter((c) => c === categoryId).length / confirmed.length;
  if (share >= 0.9 && confirmed.length >= 3) return 'high';
  return share >= 0.6 ? 'medium' : 'low';
}

const STEP = 1_000;
const MIN_SUGGESTION_CENTS = 3_000;

/** Limite sugerido: a média, arredondada para cima de 10 em 10 reais. */
export function suggestLimit(averageCents: number): number | null {
  return averageCents >= MIN_SUGGESTION_CENTS ? Math.ceil(averageCents / STEP) * STEP : null;
}

/** Semana do resumo: no domingo é a que está acabando; nos outros dias, a última completa. */
export function summaryWeek(today: string, weekday: number): { start: string; end: string } {
  const monday = addDays(today, -weekday);
  const start = weekday === 6 ? monday : addDays(monday, -7);
  return { start, end: addDays(start, 6) };
}
