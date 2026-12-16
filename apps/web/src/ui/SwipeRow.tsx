import type { LucideIcon } from 'lucide-react';
import { useEffect, useRef, useState, type PointerEvent, type ReactNode } from 'react';
import { haptic } from '../lib/haptics';

export interface SwipeAction {
  label: string;
  icon: LucideIcon;
  tone?: 'warn';
  run: () => void;
}

const ACTION = 72;
const OPEN_AT = 64;
/** Arrastar até aqui roda a primeira ação sem precisar tocar nela */
const FULL_AT = 280;
const RUBBER = 0.35;

/** Só uma linha aberta por vez: abrir outra fecha a anterior. */
let closeOpenRow: (() => void) | null = null;

/**
 * Deslizar para a esquerda revela as ações. É um atalho: as mesmas ações existem no detalhe da
 * transação, para quem usa teclado ou leitor de tela.
 */
export function SwipeRow({ actions, children }: { actions: SwipeAction[]; children: ReactNode }) {
  const front = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; y: number; base: number; on: boolean } | null>(null);
  const offset = useRef(0);
  const justDragged = useRef(false);
  const [open, setOpen] = useState(false);
  const full = actions.length * ACTION;

  const move = (x: number, animate: boolean) => {
    offset.current = x;
    const el = front.current;
    if (!el) return;
    el.style.transition = animate ? '' : 'none';
    el.style.transform = x ? `translateX(${x}px)` : '';
  };
  const close = useRef(() => {});
  close.current = () => {
    move(0, true);
    setOpen(false);
  };
  // Identidade estável para saber se a linha aberta é esta
  const closeSelf = useRef(() => close.current()).current;
  useEffect(
    () => () => {
      if (closeOpenRow === closeSelf) closeOpenRow = null;
    },
    [closeSelf],
  );

  const run = (a: SwipeAction) => {
    haptic('medium');
    closeSelf();
    a.run();
  };

  const onDown = (e: PointerEvent) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (closeOpenRow && closeOpenRow !== closeSelf) closeOpenRow();
    drag.current = { x: e.clientX, y: e.clientY, base: offset.current, on: false };
  };
  const onMove = (e: PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    // A prévia abriu com o dedo ainda na tela: a linha de baixo não acompanha mais
    if (document.querySelector('.peek')) {
      drag.current = null;
      return;
    }
    const dx = e.clientX - d.x;
    if (!d.on) {
      if (Math.abs(dx) < 8) return;
      // Gesto vertical é rolagem da lista
      if (Math.abs(e.clientY - d.y) > Math.abs(dx)) {
        drag.current = null;
        return;
      }
      d.on = true;
      front.current?.setPointerCapture(e.pointerId);
    }
    let x = d.base + dx;
    if (x > 0) x *= RUBBER;
    else if (x < -full) x = -full + (x + full) * (x < -FULL_AT ? 1 : RUBBER * 2);
    move(x, false);
  };
  const onUp = (e: PointerEvent) => {
    const d = drag.current;
    drag.current = null;
    if (!d?.on) return;
    // O navegador ainda manda um clique ao soltar: ele não abre a transação nem fecha as ações
    justDragged.current = true;
    setTimeout(() => (justDragged.current = false), 60);

    const travelled = d.base + (e.clientX - d.x);
    if (e.type === 'pointerup' && travelled <= -FULL_AT) return run(actions[0]!);
    if (e.type === 'pointerup' && travelled <= -OPEN_AT) {
      move(-full, true);
      setOpen(true);
      closeOpenRow = closeSelf;
      haptic('selection');
      return;
    }
    closeSelf();
  };

  return (
    <div className="swipe">
      <div className="swipe-actions" style={{ width: full }} aria-hidden={!open} inert={!open}>
        {actions.map((a) => (
          <button key={a.label} type="button" data-tone={a.tone} onClick={() => run(a)}>
            <a.icon size={18} strokeWidth={1.8} aria-hidden="true" />
            {a.label}
          </button>
        ))}
      </div>
      <div
        className="swipe-front"
        ref={front}
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
        onClickCapture={(e) => {
          if (!open && !justDragged.current) return;
          e.stopPropagation();
          e.preventDefault();
          // Com as ações abertas, tocar na linha só fecha
          if (!justDragged.current) closeSelf();
        }}
      >
        {children}
      </div>
    </div>
  );
}
