import { Check, ChevronsRight } from 'lucide-react';
import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { haptic } from '../lib/haptics';

const KNOB = 44;
const PAD = 4;
const DONE_AT = 0.92;
const ARMED_MS = 4000;

/**
 * Deslizar para confirmar, para valores altos e para o que não tem volta (`tone="danger"`). Sem arrastar também funciona:
 * o primeiro toque arma o botão por 4 s e o segundo confirma.
 */
export function SlideConfirm({
  label,
  doneLabel,
  onConfirm,
  disabled,
  busy,
  tone,
}: {
  label: string;
  doneLabel: string;
  /** Devolver `false` recusa (ex.: falta o valor) e a barra volta ao início */
  onConfirm: () => void | false;
  disabled?: boolean;
  busy?: boolean;
  tone?: 'danger';
}) {
  const root = useRef<HTMLButtonElement>(null);
  const start = useRef<number | null>(null);
  const [x, setX] = useState(0);
  const [dragging, setDragging] = useState(false);
  const [armed, setArmed] = useState(false);
  const [done, setDone] = useState(false);
  const moved = useRef(false);

  // Falhou ou terminou: volta ao início para poder tentar de novo
  const wasBusy = useRef(false);
  useEffect(() => {
    if (wasBusy.current && !busy) {
      setDone(false);
      setX(0);
    }
    wasBusy.current = !!busy;
  }, [busy]);
  useEffect(() => {
    if (!armed) return;
    const t = setTimeout(() => setArmed(false), ARMED_MS);
    return () => clearTimeout(t);
  }, [armed]);

  const max = () => (root.current?.clientWidth ?? 0) - KNOB - PAD * 2;
  const confirm = () => {
    setArmed(false);
    if (onConfirm() === false) return setX(0);
    setDone(true);
    setX(max());
    haptic(tone === 'danger' ? 'warning' : 'success');
  };

  const onDown = (e: PointerEvent) => {
    if (disabled || busy || done) return;
    moved.current = false;
    start.current = e.clientX - x;
    root.current?.setPointerCapture(e.pointerId);
  };
  const onMove = (e: PointerEvent) => {
    if (start.current === null) return;
    const next = Math.max(0, Math.min(max(), e.clientX - start.current));
    if (next > 6) {
      moved.current = true;
      setDragging(true);
    }
    setX(next);
  };
  const onUp = (e: PointerEvent) => {
    if (start.current === null) return;
    // Mede aqui: num gesto rápido o estado ainda guarda a posição anterior
    const end = e.clientX - start.current;
    if (end > 6) moved.current = true;
    start.current = null;
    setDragging(false);
    if (!moved.current) return;
    if (end >= max() * DONE_AT) confirm();
    else setX(0);
  };

  return (
    <button
      type="button"
      ref={root}
      className="slide"
      data-dragging={dragging}
      data-done={done}
      data-tone={tone}
      disabled={disabled || busy}
      onPointerDown={onDown}
      onPointerMove={onMove}
      onPointerUp={onUp}
      onPointerCancel={() => {
        start.current = null;
        setDragging(false);
        setX(0);
      }}
      onClick={() => {
        if (moved.current || done) {
          moved.current = false;
          return;
        }
        if (armed) return confirm();
        haptic('light');
        setArmed(true);
      }}
    >
      <span className="slide-fill" style={{ width: x + KNOB + PAD * 2 }} aria-hidden="true" />
      {/* O texto some por baixo do preenchimento em vez de ficar ilegível em cima dele */}
      <span className="slide-label" aria-live="polite" style={done ? undefined : { clipPath: `inset(0 0 0 ${x + KNOB + PAD}px)` }}>
        {done ? doneLabel : armed ? 'Toque de novo para confirmar' : label}
      </span>
      <span className="slide-knob" style={{ transform: `translateX(${x}px)` }} aria-hidden="true">
        {done ? <Check size={20} strokeWidth={2.4} /> : <ChevronsRight size={20} strokeWidth={2.2} />}
      </span>
    </button>
  );
}
