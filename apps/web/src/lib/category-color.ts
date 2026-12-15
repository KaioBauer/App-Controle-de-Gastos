import type { CSSProperties } from 'react';

/**
 * Cor fixa de cada categoria (pela chave do ícone): [tema escuro, tema claro].
 * A cor pertence à categoria, não à posição no gráfico. As 13 categorias padrão seguem o
 * design; os outros ícones usam a mesma família.
 */
const COLORS: Record<string, [string, string]> = {
  food: ['#FF8A3D', '#C9530A'],
  cart: ['#F2C94C', '#94680A'],
  bus: ['#6B8BFF', '#3352D6'],
  home: ['#C9A27E', '#82603E'],
  subs: ['#A08FFF', '#6A55E0'],
  fun: ['#FF6FAE', '#C42A72'],
  health: ['#34D3B4', '#0B8A73'],
  shopping: ['#3CC8F5', '#0A7FAE'],
  education: ['#8FD694', '#2E8238'],
  other: ['#9A9AA3', '#64646C'],
  transfer: ['#8FA2C0', '#4F6280'],
  income: ['#4ADE80', '#15803D'],
  car: ['#7FA6FF', '#2F62C9'],
  fuel: ['#E58B6B', '#A9482A'],
  bolt: ['#F7D774', '#8A6A00'],
  water: ['#6CC6FF', '#1F74B0'],
  wifi: ['#7FB2E5', '#35689B'],
  phone: ['#B6A6F2', '#6C58BF'],
  game: ['#D38BFF', '#8F3FC4'],
  travel: ['#5FD3E0', '#157F8C'],
  fitness: ['#A5DB5B', '#55800F'],
  clothes: ['#F59AC4', '#B0447E'],
  book: ['#A9C98F', '#56783B'],
  pet: ['#D9AE6E', '#8A6224'],
  baby: ['#FFB3C7', '#B84A6C'],
  gift: ['#FF8585', '#C23B3B'],
  coffee: ['#C79A7B', '#805437'],
  beauty: ['#EBA0E0', '#A34596'],
  work: ['#A3ACBA', '#556070'],
  savings: ['#7BE0B0', '#1F8256'],
  tools: ['#C2B280', '#77672F'],
  card: ['#93A8D6', '#4A629A'],
};

/** Variáveis para usar junto da classe `cat`: dentro dela, `var(--cat)` é a cor certa do tema. */
export function catVars(icon: string | undefined): CSSProperties {
  const [dark, light] = COLORS[icon ?? 'other'] ?? COLORS.other!;
  return { '--cd': dark, '--cl': light } as CSSProperties;
}
