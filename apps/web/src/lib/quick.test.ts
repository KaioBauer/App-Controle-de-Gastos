import type { CategoryDTO } from '@financas/shared';
import { describe, expect, it } from 'vitest';
import { parseQuick } from './quick';

const cats: CategoryDTO[] = [
  { id: 'ali', name: 'Alimentação', icon: 'food', kind: 'EXPENSE' },
  { id: 'tra', name: 'Transporte', icon: 'bus', kind: 'EXPENSE' },
  { id: 'pet', name: 'Pet', icon: 'pet', kind: 'EXPENSE' },
  { id: 'out', name: 'Outros', icon: 'other', kind: 'EXPENSE' },
  { id: 'sal', name: 'Salário', icon: 'income', kind: 'INCOME' },
];
// 15/12/2026 é uma terça-feira
const parse = (s: string) => parseQuick(s, cats, '2026-12-15');

describe('parseQuick', () => {
  it('exemplo do design', () => {
    expect(parse('53,90 posto ontem')).toEqual({ cents: 5390, kind: 'expense', description: 'Posto', localDate: '2026-12-14', categoryId: 'tra' });
  });
  it('frase falada', () => {
    expect(parse('gastei 45 reais com pizza na sexta')).toMatchObject({ cents: 4500, description: 'Pizza', localDate: '2026-12-11', categoryId: 'ali' });
    expect(parse('R$ 1.234,56 ração do pet')).toMatchObject({ cents: 123456, description: 'Ração pet', categoryId: 'pet' });
  });
  it('escolhe o número que é dinheiro', () => {
    expect(parse('2 pizzas 60')).toMatchObject({ cents: 6000, description: '2 pizzas' });
    expect(parse('3 cafés 12,50')).toMatchObject({ cents: 1250 });
  });
  it('datas sem mês são as que já passaram', () => {
    expect(parse('20 lanche dia 20')).toMatchObject({ cents: 2000, localDate: '2026-11-20' });
    expect(parse('20 lanche 05/12')).toMatchObject({ localDate: '2026-12-05' });
    expect(parse('10 terça café')).toMatchObject({ localDate: '2026-12-08' });
  });
  it('entrada', () => {
    expect(parse('recebi 200 do João')).toMatchObject({ kind: 'income', cents: 20000, description: 'João', categoryId: 'sal' });
  });
  it('sem valor não lança nada', () => {
    expect(parse('posto ontem')).toBeNull();
    expect(parse('')).toBeNull();
    expect(parse('dia 12')).toBeNull();
  });
  it('sem pista vai para Outros', () => {
    expect(parse('15 coisa qualquer')).toMatchObject({ categoryId: 'out' });
  });
});
