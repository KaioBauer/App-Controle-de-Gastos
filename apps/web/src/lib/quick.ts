import type { CategoryDTO } from '@financas/shared';
import { addDays, addMonths, toCents, weekdayMon0 } from '@financas/shared';

/** Lançar rápido: "53,90 posto ontem" vira valor, descrição, dia e categoria. */
export interface QuickEntry {
  cents: number;
  kind: 'expense' | 'income';
  description: string;
  localDate: string;
  categoryId: string | null;
}

const norm = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase();

/** Palavras que entregam a categoria, pela chave do ícone das categorias padrão. */
const HINTS: [RegExp, string][] = [
  [/\b(posto|gasolina|combustivel|etanol|uber|99|onibus|metro|pedagio|estacionamento|taxi)\b/, 'bus'],
  [/\b(mercado|supermercado|feira|hortifruti|acougue|atacadao)\b/, 'cart'],
  [/\b(almoco|janta|jantar|lanche|cafe|padaria|restaurante|pizza|ifood|hamburguer|bar|sorvete|acai)\b/, 'food'],
  [/\b(farmacia|remedio|medico|dentista|consulta|exame|academia)\b/, 'health'],
  [/\b(aluguel|luz|agua|condominio|internet|gas|energia)\b/, 'home'],
  [/\b(netflix|spotify|assinatura|prime|youtube|hbo|disney)\b/, 'subs'],
  [/\b(cinema|show|jogo|festa|viagem|passeio)\b/, 'fun'],
  [/\b(curso|livro|escola|faculdade|mensalidade)\b/, 'education'],
  [/\b(roupa|camisa|tenis|sapato|presente|shopee|amazon|shopping)\b/, 'shopping'],
];

const WEEKDAYS = ['segunda', 'terca', 'quarta', 'quinta', 'sexta', 'sabado', 'domingo'];
const INCOME = /\b(recebi|ganhei|entrou|salario|vendi|entrada)\b/;
const FILLER = /\b(gastei|paguei|comprei|recebi|ganhei|entrou|reais|real|conto|contos|pila|de|do|da|no|na|em|com|por|foi|um|uma|r)\b/g;

/** Tira a data do texto. Datas sem mês ("dia 12") são sempre a última que passou. */
function takeDate(text: string, today: string): { day: string; rest: string } {
  const t = norm(text);
  const cut = (m: RegExpMatchArray) => `${text.slice(0, m.index)} ${text.slice(m.index! + m[0].length)}`;
  let m = t.match(/\banteontem\b/);
  if (m) return { day: addDays(today, -2), rest: cut(m) };
  m = t.match(/\bontem\b/);
  if (m) return { day: addDays(today, -1), rest: cut(m) };
  m = t.match(/\bhoje\b/);
  if (m) return { day: today, rest: cut(m) };

  const pad = (n: string) => n.padStart(2, '0');
  const valid = (ymd: string) => new Date(`${ymd}T00:00:00Z`).toISOString().slice(0, 10) === ymd;
  m = t.match(/\b(\d{1,2})\/(\d{1,2})\b/);
  if (m && Number(m[2]) >= 1 && Number(m[2]) <= 12 && Number(m[1]) >= 1 && Number(m[1]) <= 31) {
    const md = `${pad(m[2]!)}-${pad(m[1]!)}`;
    const year = Number(today.slice(0, 4));
    const day = `${year}-${md}` <= today ? `${year}-${md}` : `${year - 1}-${md}`;
    if (valid(day)) return { day, rest: cut(m) };
  }
  m = t.match(/\bdia (\d{1,2})\b/);
  if (m && Number(m[1]) >= 1 && Number(m[1]) <= 31) {
    const ym = today.slice(0, 7);
    const day = `${ym}-${pad(m[1]!)}` <= today ? `${ym}-${pad(m[1]!)}` : `${addMonths(ym, -1)}-${pad(m[1]!)}`;
    if (valid(day)) return { day, rest: cut(m) };
  }
  m = t.match(new RegExp(`\\b(?:na |no )?(${WEEKDAYS.join('|')})(?:-feira)?\\b`));
  if (m) {
    const back = (weekdayMon0(today) - WEEKDAYS.indexOf(m[1]!) + 7) % 7 || 7;
    return { day: addDays(today, -back), rest: cut(m) };
  }
  return { day: today, rest: text };
}

export function parseQuick(text: string, categories: CategoryDTO[], today: string): QuickEntry | null {
  const { day, rest } = takeDate(text, today);
  const t = norm(rest);

  // Com vários números ("2 pizzas 45"), vale o que parece dinheiro: com R$, com centavos ou o maior
  const numbers = [...t.matchAll(/(r\$\s*)?(\d{1,3}(?:\.\d{3})+|\d+)(?:[.,](\d{1,2})(?!\d))?/g)].map((m) => ({
    text: m[0],
    index: m.index,
    rank: m[1] ? 2 : m[3] ? 1 : 0,
    cents: toCents(`${m[2]!.replace(/\./g, '')},${m[3] ?? '0'}`),
  }));
  const amount = numbers.sort((a, b) => b.rank - a.rank || b.cents - a.cents)[0];
  if (!amount || amount.cents <= 0 || amount.cents > 99_999_999) return null;

  const kind = INCOME.test(t) ? 'income' : 'expense';
  const without = `${rest.slice(0, amount.index)} ${rest.slice(amount.index + amount.text.length)}`;
  // Remove as palavras de ligação sem perder os acentos do texto original
  const flat = norm(without);
  let description = '';
  let last = 0;
  for (const m of flat.matchAll(FILLER)) {
    description += without.slice(last, m.index);
    last = m.index + m[0].length;
  }
  description = (description + without.slice(last)).replace(/[$,.;]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (description) description = description.charAt(0).toUpperCase() + description.slice(1);

  const options = categories.filter((c) => c.kind === (kind === 'income' ? 'INCOME' : 'EXPENSE'));
  const named = options.find((c) => new RegExp(`\\b${norm(c.name).replace(/[^a-z0-9 ]/g, '')}\\b`).test(flat));
  const hint = HINTS.find(([re]) => re.test(flat))?.[1];
  const category = named ?? options.find((c) => c.icon === hint) ?? options.find((c) => c.icon === (kind === 'income' ? 'income' : 'other')) ?? options[0];

  return { cents: amount.cents, kind, description, localDate: day, categoryId: category?.id ?? null };
}
