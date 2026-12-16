import { formatAmount } from '@financas/shared';
import { createContext, useCallback, useContext, useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';

const KEY = 'hide-values';

function readStored(): boolean {
  try {
    return localStorage.getItem(KEY) === '1';
  } catch {
    return false;
  }
}

const PrivacyContext = createContext<{ hidden: boolean; toggle: () => void }>({ hidden: false, toggle: () => {} });

export function PrivacyProvider({ children }: { children: ReactNode }) {
  const [hidden, setHidden] = useState(readStored);
  const toggle = useCallback(() => {
    setHidden((h) => {
      try {
        localStorage.setItem(KEY, h ? '0' : '1');
      } catch {
        // armazenamento indisponível: vale só para a sessão
      }
      return !h;
    });
  }, []);
  return <PrivacyContext.Provider value={{ hidden, toggle }}>{children}</PrivacyContext.Provider>;
}

export const usePrivacy = () => useContext(PrivacyContext);

const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Anima a troca de valores (ease-out cúbico, 1s), como no saldo do design. */
export function useCountUp(target: number, duration = 1000): number {
  const [shown, setShown] = useState(reducedMotion() ? target : 0);
  const from = useRef(shown);
  useEffect(() => {
    if (reducedMotion()) {
      setShown(target);
      return;
    }
    const start = performance.now();
    const origin = from.current;
    let raf = 0;
    const step = (t: number) => {
      const k = Math.min(1, (t - start) / duration);
      const v = origin + (target - origin) * (1 - Math.pow(1 - k, 3));
      from.current = v;
      setShown(v);
      if (k < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [target, duration]);
  return Math.round(shown);
}

interface MoneyProps {
  cents: number;
  /** "auto": − para saídas e + para entradas; "none": só o módulo */
  sign?: 'auto' | 'none' | 'negative';
  /** Valor de destaque: "R$" e centavos menores e mais claros */
  splitSymbol?: boolean;
  symbolStyle?: CSSProperties;
  className?: string;
  style?: CSSProperties;
}

/** Valor em BRL que respeita "ocultar valores". */
export function Money({ cents, sign = 'none', splitSymbol, symbolStyle, className, style }: MoneyProps) {
  const { hidden } = usePrivacy();
  // Oculto também esconde o sinal: "−R$ ••••" revelaria que o saldo está negativo
  // 'negative' é para saldos: só aparece o menos, nunca o +
  const prefix = sign === 'none' || cents === 0 || hidden ? '' : cents < 0 ? '−' : sign === 'auto' ? '+' : '';
  const value = hidden ? '••••' : formatAmount(cents);
  return (
    <span className={`num ${className ?? ''}`} style={style}>
      {hidden && <span className="visually-hidden">Valor oculto</span>}
      <span aria-hidden={hidden || undefined}>
        {splitSymbol ? (
          <>
            {prefix}
            <span style={{ marginRight: '0.12em', fontSize: '0.42em', fontWeight: 500, color: 'var(--ink-3)', ...symbolStyle }}>R$</span>
            {hidden ? value : value.slice(0, -3)}
            {!hidden && <span style={{ fontSize: '0.52em', color: 'var(--ink-2)' }}>{value.slice(-3)}</span>}
          </>
        ) : (
          `${prefix}R$ ${value}`
        )}
      </span>
    </span>
  );
}
