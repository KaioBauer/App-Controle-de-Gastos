import { addDays, addMonths, daysInMonth, monthName, weekdayMon0 } from '@financas/shared';
import { normalizeDescription } from './pluggy-mapping';

/**
 * "Pergunte ao Kaixa": entende perguntas comuns por regras, sem mandar nenhum dado para fora
 * do servidor. O que não entende, diz que não entendeu.
 */
export type Intent = 'spent' | 'income' | 'saved' | 'balance' | 'bill' | 'subscriptions' | 'biggest' | 'average' | 'top';

export interface Question {
  intent: Intent;
  from: string;
  to: string;
  /** "em dezembro", "nesta semana" */
  when: string;
  /** Categoria reconhecida */
  categoryId: string | null;
  /** Texto para procurar no estabelecimento, quando não é categoria */
  search: string | null;
}

const MONTHS = ['janeiro', 'fevereiro', 'marco', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const endOf = (ym: string) => `${ym}-${String(daysInMonth(ym)).padStart(2, '0')}`;

/** Período citado na pergunta e a pergunta sem ele. Sem período, vale o mês atual. */
export function parsePeriod(q: string, today: string): { from: string; to: string; when: string; rest: string } {
  const ym = today.slice(0, 7);
  const monday = addDays(today, -weekdayMon0(today));
  const year = today.slice(0, 4);
  const lastYear = String(Number(year) - 1);
  const prev = addMonths(ym, -1);
  const rules: [RegExp, (m: RegExpMatchArray) => { from: string; to: string; when: string }][] = [
    [/\bhoje\b/, () => ({ from: today, to: today, when: 'hoje' })],
    [/\bontem\b/, () => ({ from: addDays(today, -1), to: addDays(today, -1), when: 'ontem' })],
    [/\b(na |da )?(semana passada|ultima semana)\b/, () => ({ from: addDays(monday, -7), to: addDays(monday, -1), when: 'na semana passada' })],
    [/\b(n?est[ea]|n?ess[ea]|na|da) semana\b/, () => ({ from: monday, to: today, when: 'nesta semana' })],
    [/\b(no |do )?(mes passado|ultimo mes)\b/, () => ({ from: `${prev}-01`, to: endOf(prev), when: `em ${monthName(prev)}` })],
    [/\b(no |do )?(ano passado|ultimo ano)\b/, () => ({ from: `${lastYear}-01-01`, to: `${lastYear}-12-31`, when: `em ${lastYear}` })],
    [/\b(n?est[ea]|n?ess[ea]|no|do) ano\b/, () => ({ from: `${year}-01-01`, to: today, when: 'neste ano' })],
    [/\b(?:n?os )?ultimos (\d{1,3}) dias\b/, (m) => ({ from: addDays(today, -Number(m[1]) + 1), to: today, when: `nos últimos ${m[1]} dias` })],
    [/\b(?:n?os )?ultimos (\d{1,2}) meses\b/, (m) => ({ from: `${addMonths(ym, -Number(m[1]) + 1)}-01`, to: today, when: `nos últimos ${m[1]} meses` })],
    [
      new RegExp(`\\b(?:em |de |no mes de )?(${MONTHS.join('|')})\\b`),
      (m) => {
        const n = MONTHS.indexOf(m[1]!) + 1;
        // Mês que ainda não chegou neste ano é o do ano passado
        const y = n > Number(today.slice(5, 7)) ? lastYear : year;
        const month = `${y}-${String(n).padStart(2, '0')}`;
        return { from: `${month}-01`, to: month === ym ? today : endOf(month), when: `em ${monthName(month)}${y === year ? '' : ` de ${y}`}` };
      },
    ],
    [/\b(n?est[ea]|n?ess[ea]|no|do) mes\b/, () => ({ from: `${ym}-01`, to: today, when: `em ${monthName(ym)}` })],
  ];
  for (const [re, make] of rules) {
    const m = q.match(re);
    if (m) return { ...make(m), rest: q.replace(re, ' ') };
  }
  return { from: `${ym}-01`, to: today, when: `em ${monthName(ym)}`, rest: q };
}

const INTENTS: [RegExp, Intent][] = [
  [/\b(saldo|quanto (eu )?tenho|dinheiro na conta)\b/, 'balance'],
  [/\bfatura\b/, 'bill'],
  [/\bassinaturas?\b/, 'subscriptions'],
  [/\b(maior|mais cara?) (gasto|compra|despesa)\b|\b(gasto|compra|despesa) mais cara?\b/, 'biggest'],
  [/\bmedia\b/, 'average'],
  [/\b(economizei|guardei|sobrou|sobra|poupei)\b/, 'saved'],
  [/\b(recebi|ganhei|entrou|entradas?|receita|salario)\b/, 'income'],
  [/\b(onde|com o que|em que|no que|principais|categorias)\b/, 'top'],
  [/\b(gastei|gasto|gastos|gastamos|gastar|paguei|despesas?|comprei|saiu)\b/, 'spent'],
];

/** Palavras da pergunta que não dizem com o quê. */
const FILLER = new Set(
  (
    'quanto quantos quais qual que foi foram e o a os as um uma de da do das dos em no na nos nas com por para pra eu meu minha meus minhas ja ' +
    'mais gastei gasto gastos gastamos gastar paguei despesa despesas comprei saiu total valor mensal media mes dinheiro compra compras ' +
    'ate agora reais r ta esta'
  ).split(' '),
);

export function parseQuestion(text: string, categories: { id: string; name: string }[], today: string): Question | null {
  const q = normalizeDescription(text);
  if (!q) return null;
  const period = parsePeriod(q, today);
  const rest = period.rest.replace(/\s+/g, ' ').trim();
  const intent = INTENTS.find(([re]) => re.test(rest))?.[1];
  const base = { from: period.from, to: period.to, when: period.when };
  if (intent && intent !== 'spent' && intent !== 'average') return { ...base, intent, categoryId: null, search: null };

  const cats = categories.map((c) => ({ id: c.id, n: normalizeDescription(c.name) })).filter((c) => c.n);
  // "Compras" é palavra comum e também categoria: só conta como categoria depois de "com/em"
  const named = cats
    .filter((c) => new RegExp(`\\b${c.n}\\b`).test(rest) && (c.n !== 'compras' || /\b(com|em) compras\b/.test(rest)))
    .sort((a, b) => b.n.length - a.n.length)[0];
  const subject = rest
    .split(' ')
    .filter((w) => !FILLER.has(w))
    .join(' ');
  // "mercados" também vale
  const category = named ?? (subject.length >= 4 ? cats.find((c) => c.n.startsWith(subject) || subject.startsWith(c.n)) : undefined);
  if (category) return { ...base, intent: intent ?? 'spent', categoryId: category.id, search: null };
  return intent ? { ...base, intent, categoryId: null, search: subject || null } : null;
}
