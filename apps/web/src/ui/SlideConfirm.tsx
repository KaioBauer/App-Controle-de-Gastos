import { Check, ChevronsRight } from 'lucide-react';
import { useEffect, useRef, useState, type CSSProperties, type PointerEvent } from 'react';
import { haptic } from '../lib/haptics';
import { reducedMotion } from '../lib/privacy';

const KNOB = 48;
const PAD = 4;
const DONE_AT = 0.92;
const ARMED_MS = 4000;
/** Tempo para o "feito" aparecer antes de a ação rodar (ela costuma fechar a folha na hora) */
const DONE_MS = 380;
/** Depois de terminar, a barra só volta ao início quando a folha já fechou */
const RESET_MS = 600;

/**
 * Deslizar para confirmar, para valores altos e para o que não tem volta (`tone="danger"`). Sem arrastar também funciona:
 * o primeiro toque arma o botão por 4 s e o segundo confirma.
 */
export function SlideConfirm({
  label,
  doneLabel,
  onConfirm,
  validate,
  disabled,
  busy,
  failed,
  tone,
}: {
  label: string;
  doneLabel: string;
  onConfirm: () => void;
  /** Devolver `false` recusa (ex.: falta o valor) e a barra volta ao início */
  validate?: () => boolean;
  disabled?: boolean;
  busy?: boolean;
  /** A ação deu erro: a barra treme e volta na hora, sem fingir que deu certo */
  failed?: boolean;
  tone?: 'danger';
}) {
  const root = useRef<HTMLButtonElement>(null);
  const start = useRef<number | null>(null);
  const [x, setX] = useState(0);
  const [dragging, setDragging] = useState(false);
  const [armed, setArmed] = useState(false);
  const [done, setDone] = useState(false);
  const moved = useRef(false);
  const ready = useRef(false);

  // Falhou ou terminou: volta ao início para poder tentar de novo
  const wasBusy = useRef(false);
  useEffect(() => {
    const ended = wasBusy.current && !busy;
    wasBusy.current = !!busy;
    if (!ended) return;
    if (failed) {
      setDone(false);
      setX(0);
      haptic('warning');
      if (!reducedMotion()) root.current?.animate([0, -7, 7, -5, 5, 0].map((n) => ({ transform: `translateX(${n}px)` })), { duration: 300 });
      return;
    }
    const t = setTimeout(() => {
      setDone(false);
      setX(0);
    }, RESET_MS);
    return () => clearTimeout(t);
  }, [busy, failed]);
  useEffect(() => {
    if (!armed) return;
    const t = setTimeout(() => setArmed(false), ARMED_MS);
    return () => clearTimeout(t);
  }, [armed]);

  const max = () => (root.current?.clientWidth ?? 0) - KNOB - PAD * 2;
  const confirm = () => {
    setArmed(false);
    if (validate && !validate()) return setX(0);
    setDone(true);
    setX(max());
    haptic(tone === 'danger' ? 'warning' : 'success');
    // Já confirmou: roda mesmo que a folha feche antes
    setTimeout(onConfirm, reducedMotion() ? 0 : DONE_MS);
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
    const at = next >= max() * DONE_AT;
    if (at !== ready.current) haptic(at ? 'medium' : 'selection');
    ready.current = at;
    setX(next);
  };
  const onUp = (e: PointerEvent) => {
    if (start.current === null) return;
    // Mede aqui: num gesto rápido o estado ainda guarda a posição anterior
    const end = e.clientX - start.current;
    if (end > 6) moved.current = true;
    start.current = null;
    ready.current = false;
    setDragging(false);
    if (!moved.current) return;
    if (end >= max() * DONE_AT) confirm();
    else setX(0);
  };

  const under = done ? doneLabel : ready.current ? 'Pode soltar' : 'Continue…';

  return (
    <button
      type="button"
      ref={root}
      className="slide"
      data-dragging={dragging}
      data-done={done}
      data-armed={armed}
      data-ready={dragging && ready.current}
      style={{ '--x': `${x}px`, '--in': Math.max(0, Math.min(1, (x - 84) / 36)), '--out': Math.max(0, 1 - x / 110) } as CSSProperties}
      data-tone={tone}
      disabled={disabled || busy}
      onPointerDown={onDown}
      onPointerMove={onMove}
      onPointerUp={onUp}
      onPointerCancel={() => {
        start.current = null;
        ready.current = false;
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
      <span className="slide-label" aria-hidden="true" key={armed ? 'armed' : 'idle'}>
        <span>{armed ? 'Toque de novo para confirmar' : label}</span>
      </span>
      {/* O texto de baixo está na própria cor: aparece junto com ela, por trás do botão */}
      <span className="slide-fill" aria-hidden="true">
        <span key={under}>{under}</span>
      </span>
      <span className="slide-knob" aria-hidden="true">
        {done ? <Check size={22} strokeWidth={2.6} /> : <ChevronsRight size={20} strokeWidth={2.2} />}
      </span>
      <span className="visually-hidden" aria-live="polite">
        {done ? doneLabel : armed ? 'Toque de novo para confirmar' : label}
      </span>
    </button>
  );
}
