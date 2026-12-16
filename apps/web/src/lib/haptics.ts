const PATTERNS = { selection: 4, light: 8, medium: 14, success: [10, 40, 16], warning: [20, 60, 20] } as const;

/** Vibração curta onde o navegador permite (Android). O Safari do iPhone não tem essa API. */
export function haptic(kind: keyof typeof PATTERNS) {
  try {
    navigator.vibrate?.(PATTERNS[kind] as number | number[]);
  } catch {
    // Vibração é só um reforço
  }
}
