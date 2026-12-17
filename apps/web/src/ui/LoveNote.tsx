import type { LoveNoteDTO } from '@financas/shared';
import { Heart, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { api } from '../lib/api';
import { haptic } from '../lib/haptics';
import { reducedMotion } from '../lib/privacy';
import { SlideConfirm } from './SlideConfirm';

const COLORS = ['#ffffff', '#ffd23f', '#ff8fab', '#d4ff3f', '#7bdff2', '#ffc2d1'];
const PIECES = 240;
/** A chuva dura enquanto a pessoa aproveita a tela, que só fecha no X */
const RAIN_MS = 11_000;

/**
 * Recado de carinho: cobre o app até a pessoa deslizar. A confirmação vira uma bola que cresce a
 * partir do botão até tomar a tela, com confete.
 */
export function LoveNote({ enabled }: { enabled: boolean }) {
  const [note, setNote] = useState<LoveNoteDTO | null>(null);
  const [ball, setBall] = useState<{ x: number; y: number } | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const answered = useRef(new Set<string>());

  useEffect(() => {
    if (!enabled) return;
    const check = () => {
      if (document.visibilityState !== 'visible') return;
      api<{ note: LoveNoteDTO | null }>('/love')
        .then((r) => {
          if (r.note && !answered.current.has(r.note.id)) setNote((n) => n ?? r.note);
        })
        .catch(() => {});
    };
    check();
    document.addEventListener('visibilitychange', check);
    // Tocar na notificação com o app já aberto não muda a visibilidade
    navigator.serviceWorker?.addEventListener('message', check);
    return () => {
      document.removeEventListener('visibilitychange', check);
      navigator.serviceWorker?.removeEventListener('message', check);
    };
  }, [enabled]);

  const open = !!note;
  useEffect(() => {
    if (!open) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    root.current?.focus();
    return () => {
      document.body.style.overflow = previous;
    };
  }, [open]);

  if (!note) return null;

  const confirm = () => {
    const r = root.current!.querySelector('.slide')!.getBoundingClientRect();
    answered.current.add(note.id);
    setBall({ x: r.right - 28, y: r.top + 28 });
    haptic('success');
    // Sem rede a festa acontece igual; o recado continua pendente e volta na próxima abertura
    api(`/love/${note.id}/confirm`, { method: 'POST' }).catch(() => answered.current.delete(note.id));
  };
  const close = () => {
    setNote(null);
    setBall(null);
  };

  return (
    <div className="love" role="dialog" aria-modal="true" aria-label={note.title} ref={root} tabIndex={-1}>
      <div className="love-ask" inert={!!ball}>
        <span className="love-heart" aria-hidden="true">
          <Heart size={84} fill="currentColor" strokeWidth={0} />
        </span>
        <h1>{note.title}</h1>
        <p>{note.body}</p>
        <div className="love-slide">
          <span>E você, também me ama?</span>
          <SlideConfirm label="Deslize para dizer que sim" doneLabel="Eu também te amo" onConfirm={confirm} />
        </div>
      </div>
      {ball && (
        <>
          <span className="love-ball" style={{ left: ball.x, top: ball.y }} aria-hidden="true" />
          <div className="love-more" role="status">
            <span className="love-heart" aria-hidden="true">
              <Heart size={96} fill="currentColor" strokeWidth={0} />
            </span>
            <strong>Eu amo mais!</strong>
            <button type="button" className="love-close" onClick={close} aria-label="Fechar">
              <X size={22} strokeWidth={2.2} aria-hidden="true" />
            </button>
          </div>
          <Confetti />
        </>
      )}
    </div>
  );
}

/** Dois canhões nos cantos de baixo e uma chuva leve vinda de cima. */
function Confetti() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx || reducedMotion()) return;
    const scale = Math.min(2, window.devicePixelRatio || 1);
    const W = canvas.clientWidth;
    const H = canvas.clientHeight;
    canvas.width = W * scale;
    canvas.height = H * scale;
    ctx.scale(scale, scale);

    const rand = (a: number, b: number) => a + Math.random() * (b - a);
    const pieces = Array.from({ length: PIECES }, (_, i) => {
      const rain = i % 2 === 0;
      const left = i % 4 === 1;
      return {
        // Espera a bola cobrir a tela
        wait: rain ? rand(1200, RAIN_MS) : rand(900, 1500),
        x: rain ? rand(0, W) : left ? -8 : W + 8,
        y: rain ? -16 : H * rand(0.72, 0.9),
        vx: rain ? rand(-40, 40) : (left ? 1 : -1) * rand(0.35, 1.25) * W,
        vy: rain ? rand(60, 160) : -rand(0.9, 1.75) * H,
        w: rand(6, 11),
        h: rand(8, 15),
        spin: rand(-9, 9),
        angle: rand(0, 6.28),
        flip: rand(4, 11),
        color: COLORS[i % COLORS.length]!,
        round: i % 5 === 0,
      };
    });

    let frame = 0;
    // Tempo da animação, não do relógio: num celular lento o confete atrasa, mas não cai em fileiras
    let elapsed = 0;
    let last = performance.now();
    const draw = (now: number) => {
      const dt = Math.min(0.04, (now - last) / 1000);
      last = now;
      elapsed += dt * 1000;
      ctx.clearRect(0, 0, W, H);
      let alive = false;
      for (const p of pieces) {
        if (elapsed < p.wait) {
          alive = true;
          continue;
        }
        if (p.y > H + 24) continue;
        alive = true;
        // O ar segura o papel: ele sobe rápido e cai devagar
        p.vx *= Math.exp(-1.7 * dt);
        p.vy = Math.min(170, p.vy * Math.exp(-1.5 * dt) + 760 * dt);
        p.x += (p.vx + Math.sin(now / 300 + p.angle) * 24) * dt;
        p.y += p.vy * dt;
        p.angle += p.spin * dt;
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.angle);
        ctx.scale(1, Math.cos((now / 1000) * p.flip));
        ctx.fillStyle = p.color;
        if (p.round) {
          ctx.beginPath();
          ctx.arc(0, 0, p.w / 2, 0, 6.29);
          ctx.fill();
        } else ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
        ctx.restore();
      }
      if (alive) frame = requestAnimationFrame(draw);
    };
    frame = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(frame);
  }, []);
  return <canvas ref={ref} className="love-confetti" aria-hidden="true" />;
}
