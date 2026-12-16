import { useEffect, useRef, type RefObject } from 'react';

const OUT = 1.4;
const IN = 0.7;

/**
 * Pinça com dois dedos dentro de um elemento: `1` ao abrir (mais de perto), `-1` ao fechar.
 * O elemento acompanha os dedos de leve para mostrar que o gesto pegou.
 */
export function usePinch(ref: RefObject<HTMLElement | null>, onPinch: (dir: 1 | -1) => void) {
  const cb = useRef(onPinch);
  cb.current = onPinch;
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let start = 0;
    let ratio = 1;
    const dist = (e: TouchEvent) => Math.hypot(e.touches[0]!.clientX - e.touches[1]!.clientX, e.touches[0]!.clientY - e.touches[1]!.clientY);
    const onStart = (e: TouchEvent) => {
      if (e.touches.length !== 2) return;
      start = dist(e);
      ratio = 1;
      el.style.transition = 'none';
    };
    const onMove = (e: TouchEvent) => {
      if (!start || e.touches.length !== 2) return;
      // Sem isto o navegador daria zoom na página
      if (e.cancelable) e.preventDefault();
      ratio = dist(e) / start;
      el.style.scale = String(1 + Math.max(-0.05, Math.min(0.05, (ratio - 1) * 0.1)));
    };
    const onEnd = () => {
      if (!start) return;
      start = 0;
      el.style.transition = 'scale 0.27s var(--ease)';
      el.style.scale = '';
      if (ratio > OUT) cb.current(1);
      else if (ratio < IN) cb.current(-1);
      ratio = 1;
    };
    el.addEventListener('touchstart', onStart, { passive: true });
    el.addEventListener('touchmove', onMove, { passive: false });
    el.addEventListener('touchend', onEnd);
    el.addEventListener('touchcancel', onEnd);
    return () => {
      el.removeEventListener('touchstart', onStart);
      el.removeEventListener('touchmove', onMove);
      el.removeEventListener('touchend', onEnd);
      el.removeEventListener('touchcancel', onEnd);
    };
  }, [ref]);
}
