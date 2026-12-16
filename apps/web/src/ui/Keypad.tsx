import { formatAmount } from '@financas/shared';
import { useCallback, useRef, useState, type CSSProperties } from 'react';
import { haptic } from '../lib/haptics';
import { reducedMotion } from '../lib/privacy';

const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '00', '0', 'del'] as const;
const MAX_CENTS = 99_999_999;

/** Valor digitado como numa maquininha: cada dígito entra pela direita, em centavos. */
export function useCentsInput(initial = 0) {
  const [cents, setCents] = useState(initial);
  const press = useCallback((k: (typeof KEYS)[number]) => {
    setCents((c) => {
      const next = k === 'del' ? Math.floor(c / 10) : k === '00' ? c * 100 : c * 10 + Number(k);
      return next > MAX_CENTS ? c : next;
    });
  }, []);
  return { cents, setCents, press };
}

/** Valor sendo digitado: a letra encolhe conforme entram dígitos, para nunca quebrar a linha. */
export function AmountDisplay({ cents, style, caret }: { cents: number; style?: CSSProperties; caret?: boolean }) {
  const text = formatAmount(cents);
  const size = Math.max(24, 44 - Math.max(0, text.length - 6) * 4);
  return (
    <span className="num" style={{ fontSize: size, fontWeight: 600, lineHeight: '44px', color: cents ? 'var(--ink)' : 'var(--ink-4)', transition: 'color .2s ease, font-size .27s var(--ease)', ...style }} aria-live="polite">
      <span style={{ fontSize: '0.55em', marginRight: 6, color: 'var(--ink-3)' }}>R$</span>
      {text}
      {caret && <span className="caret" aria-hidden="true" />}
    </span>
  );
}

/** Tremida curta para "falta o valor". */
export function useShake<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const shake = useCallback(() => {
    haptic('warning');
    if (reducedMotion()) return;
    const x = (n: number) => ({ transform: `translateX(${n}px)` });
    ref.current?.animate([x(0), x(-8), x(8), x(-8), x(8), x(-8), x(8), x(0)], { duration: 300 });
  }, []);
  return { ref, shake };
}

export function Keypad({ onPress }: { onPress: (k: (typeof KEYS)[number]) => void }) {
  return (
    <div className="keypad">
      {KEYS.map((k) => (
        <button key={k} type="button" className="key num" onClick={() => onPress(k)} aria-label={k === 'del' ? 'Apagar' : k}>
          {k === 'del' ? (
            <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M21 5H9l-6 7 6 7h12z" />
              <path d="M17 9l-5 5M12 9l5 5" />
            </svg>
          ) : (
            k
          )}
        </button>
      ))}
    </div>
  );
}
