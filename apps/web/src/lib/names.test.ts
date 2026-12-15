import { describe, expect, it } from 'vitest';
import { cleanName } from './names';

describe('cleanName', () => {
  it('usa só o estabelecimento e tira as maiúsculas do banco', () => {
    expect(cleanName('Compra no débito|AUTO POSTO MARANELO')).toBe('Auto Posto Maranelo');
    expect(cleanName('Transferência enviada pelo Pix|MARIA  DA SILVA')).toBe('Maria da Silva');
  });
  it('tira o documento do MEI e a sigla do intermediador', () => {
    expect(cleanName('48.704.857 GABRIEL DE SOUZA VEIGA')).toBe('Gabriel de Souza Veiga');
    expect(cleanName('Dm*Hostinger.Com.Br')).toBe('Hostinger.Com.Br');
    expect(cleanName('EBN *PLAYSTATION')).toBe('Playstation');
    expect(cleanName('Anthropic* Claude Sub')).toBe('Anthropic* Claude Sub');
  });
  it('mantém nomes já legíveis e siglas', () => {
    expect(cleanName('Resgate RDB')).toBe('Resgate RDB');
    expect(cleanName('IOF')).toBe('IOF');
  });
  it('não devolve vazio', () => {
    expect(cleanName('Pix enviado|')).toBe('Pix enviado|');
  });
});
