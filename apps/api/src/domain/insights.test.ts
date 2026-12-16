import { describe, expect, it } from 'vitest';
import { parsePeriod, parseQuestion } from './ask';
import { averageOf, dailyBalances, expectedBetween, priceIncrease, projectMonth, reviewConfidence, suggestLimit, summaryWeek } from './insights';
import { applySplit, sumSpending, type FlowTx } from './spending';

const tx = (p: Partial<FlowTx>): FlowTx => ({ amountCents: -10_000, localDate: '2026-12-10', categoryId: 'a', categoryKind: 'EXPENSE', isTransfer: false, ...p });

describe('applySplit', () => {
  it('reparte sem mudar o total', () => {
    const parts = applySplit(tx({}), 'b', 2_500);
    expect(parts.map((p) => [p.categoryId, p.amountCents])).toEqual([
      ['a', -7_500],
      ['b', -2_500],
    ]);
    expect(sumSpending(parts)).toBe(10_000);
  });
  it('ignora divisão que não cabe mais, entradas e transferências', () => {
    expect(applySplit(tx({}), 'b', 10_000)).toHaveLength(1);
    expect(applySplit(tx({ amountCents: 10_000 }), 'b', 2_500)).toHaveLength(1);
    expect(applySplit(tx({ isTransfer: true }), 'b', 2_500)).toHaveLength(1);
    expect(applySplit(tx({}), null, 2_500)).toHaveLength(1);
  });
});

describe('dailyBalances', () => {
  it('volta do saldo de hoje e desconta o que vence', () => {
    const days = dailyBalances(
      10_000,
      [
        { amountCents: -3_000, localDate: '2026-12-15' },
        { amountCents: 5_000, localDate: '2026-12-14' },
      ],
      [
        { date: '2026-12-15', amountCents: 1_000 },
        { date: '2026-12-17', amountCents: 2_500 },
        { date: '2026-12-17', amountCents: null },
      ],
      '2026-12-13',
      '2026-12-15',
      '2026-12-17',
    );
    expect(days).toEqual([
      { date: '2026-12-13', balanceCents: 8_000 },
      { date: '2026-12-14', balanceCents: 13_000 },
      { date: '2026-12-15', balanceCents: 10_000 },
      { date: '2026-12-16', balanceCents: 9_000 },
      { date: '2026-12-17', balanceCents: 6_500 },
    ]);
  });
});

describe('projectMonth', () => {
  it('segue o ritmo quando não há histórico', () => {
    expect(projectMonth('2026-11-15', 150_000, 0, null)).toBe(300_000);
  });
  it('no começo do mês, a média pesa mais que um dia caro', () => {
    const p = projectMonth('2026-11-01', 100_000, 0, 300_000);
    expect(p).toBeLessThan(600_000);
    expect(p).toBeGreaterThan(300_000);
  });
  it('conta parcelas já agendadas e no último dia não projeta nada', () => {
    expect(projectMonth('2026-11-29', 29_000, 50_000, null)).toBe(79_000);
    expect(projectMonth('2026-11-30', 90_000, 0, 300_000)).toBe(90_000);
  });
  it('média ignora meses vazios', () => {
    expect(averageOf([0, 100, 300])).toBe(200);
    expect(averageOf([0, 0, 0])).toBeNull();
  });
});

describe('expectedBetween', () => {
  it('repete as mensais e ordena por data', () => {
    const input = {
      bills: [{ name: 'Aluguel', icon: 'home', amountCents: 100, dueDay: 31, dueDate: null, occurrence: { dueDate: '2026-12-31', status: 'pending' } }],
      cards: [{ name: 'Fatura', amountCents: 500, dueDate: '2027-01-11' }],
      subscriptions: [{ name: 'Spotify', icon: 'subs', amountCents: 12, nextDate: '2026-12-20' }],
    };
    expect(expectedBetween(input, '2026-12-15', '2027-02-28').map((e) => `${e.date} ${e.name}`)).toEqual([
      '2026-12-20 Spotify',
      '2026-12-31 Aluguel',
      '2027-01-11 Fatura',
      '2027-01-20 Spotify',
      '2027-01-31 Aluguel',
      '2027-02-20 Spotify',
      '2027-02-28 Aluguel',
    ]);
  });
});

describe('regras pequenas', () => {
  it('aumento de preço ignora variação de câmbio', () => {
    expect(priceIncrease(10_000, 10_300)).toBe(0);
    expect(priceIncrease(10_000, 11_000)).toBe(1_000);
    expect(priceIncrease(10_000, 9_000)).toBe(0);
  });
  it('confiança da categoria', () => {
    expect(reviewConfidence('a', true, [])).toBe('high');
    expect(reviewConfidence('a', false, ['a', 'a', 'a'])).toBe('high');
    expect(reviewConfidence('a', false, ['a', 'b', 'a'])).toBe('medium');
    expect(reviewConfidence('a', false, [])).toBe('low');
    expect(reviewConfidence(null, true, ['a'])).toBe('low');
  });
  it('limite sugerido arredonda para cima', () => {
    expect(suggestLimit(24_001)).toBe(25_000);
    expect(suggestLimit(1_000)).toBeNull();
  });
  it('resumo: última semana completa, ou a atual no domingo', () => {
    expect(summaryWeek('2026-12-15', 1)).toEqual({ start: '2026-12-07', end: '2026-12-13' });
    expect(summaryWeek('2026-12-20', 6)).toEqual({ start: '2026-12-14', end: '2026-12-20' });
  });
});

describe('parseQuestion', () => {
  const cats = [
    { id: 'ali', name: 'Alimentação' },
    { id: 'mer', name: 'Mercado' },
    { id: 'com', name: 'Compras' },
  ];
  const ask = (q: string) => parseQuestion(q, cats, '2026-12-15');
  it('categoria e período', () => {
    expect(ask('Quanto gastei com mercado em novembro?')).toMatchObject({ intent: 'spent', categoryId: 'mer', from: '2026-11-01', to: '2026-11-30', when: 'em novembro' });
    expect(ask('alimentação semana passada')).toMatchObject({ intent: 'spent', categoryId: 'ali', from: '2026-12-07', to: '2026-12-13' });
    expect(ask('quanto gastei com compras hoje')).toMatchObject({ categoryId: 'com', from: '2026-12-15' });
  });
  it('estabelecimento vira busca', () => {
    expect(ask('quanto gastei no Spotify este ano?')).toMatchObject({ intent: 'spent', categoryId: null, search: 'spotify', from: '2026-01-01' });
    expect(ask('quanto gastei este mês?')).toMatchObject({ intent: 'spent', search: null, from: '2026-12-01', to: '2026-12-15' });
  });
  it('outras intenções', () => {
    expect(ask('qual meu saldo?')?.intent).toBe('balance');
    expect(ask('quando vence a fatura?')?.intent).toBe('bill');
    expect(ask('qual foi meu maior gasto do mês passado')).toMatchObject({ intent: 'biggest', from: '2026-11-01' });
    expect(ask('quanto recebi')?.intent).toBe('income');
    expect(ask('onde gastei mais?')?.intent).toBe('top');
    expect(ask('média com mercado')).toMatchObject({ intent: 'average', categoryId: 'mer' });
  });
  it('não finge que entendeu', () => {
    expect(ask('qual a previsão do tempo')).toBeNull();
  });
  it('mês que ainda não chegou é o do ano passado', () => {
    expect(parsePeriod('em dezembro', '2026-03-10')).toMatchObject({ from: '2025-12-01', when: 'em dezembro de 2025' });
  });
});
