const LOWER = new Set(['de', 'da', 'do', 'das', 'dos', 'e', 'em', 'para']);

/**
 * Nome legível do estabelecimento: "Compra no débito|AUTO POSTO MARANELO" -> "Auto Posto Maranelo".
 * O texto original do banco aparece só no detalhe. Nomes que já têm minúsculas ficam como estão.
 */
export function cleanName(description: string): string {
  const raw = (description.split('|').pop() ?? '').trim().replace(/\s+/g, ' ') || description.trim();
  const name =
    raw
      // CNPJ/CPF do MEI na frente do nome: "48.704.857 GABRIEL DE SOUZA"
      .replace(/^[\d.\-/]{8,}\s+(?=\p{L})/u, '')
      // Sigla da maquininha ou do intermediador: "DM*HOSTINGER", "EBN *PLAYSTATION"
      .replace(/^\p{L}{2,3} ?\* ?(?=\p{L})/u, '') || raw;
  if (name !== name.toUpperCase() || !/\p{L}{4}/u.test(name)) return name;
  return name
    .toLowerCase()
    .split(' ')
    .map((w, i) => (i > 0 && LOWER.has(w) ? w : w.charAt(0).toUpperCase() + w.slice(1)))
    .join(' ');
}
