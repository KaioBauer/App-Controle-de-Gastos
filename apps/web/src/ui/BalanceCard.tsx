import type { AnalysisDTO, SummaryDTO } from '@financas/shared';
import { addMonths, daysInMonth, monthName } from '@financas/shared';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useRef, useState, type PointerEvent } from 'react';
import { Link } from 'react-router';
import { haptic } from '../lib/haptics';
import { Money, useCountUp, usePrivacy } from '../lib/privacy';
import { useMonth } from '../lib/queries';
import { DeltaTag } from './common';

const MONTHS = 6;
const SWIPE = 72;
const FLING = 0.4;
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/**
 * Saldo e fechamento do mês. Arrastar para os lados (ou as setas) volta até 6 meses; tocar no
 * valor esconde os números.
 */
export function BalanceCard({ data, analysis, today }: { data: SummaryDTO | undefined; analysis: AnalysisDTO | undefined; today: string }) {
  const { hidden, toggle } = usePrivacy();
  const [back, setBack] = useState(0);
  const month = addMonths(today.slice(0, 7), -back);
  const past = useMonth(back ? month : null).data;
  const card = useRef<HTMLElement>(null);
  const start = useRef<{ x: number; y: number; t: number; on: boolean } | null>(null);

  const shown = back
    ? past?.month === month
      ? past
      : null
    : data && { month, balanceCents: data.balanceCents, incomeCents: data.monthIncomeCents, spentCents: data.monthSpentCents };
  const balance = useCountUp(shown?.balanceCents ?? 0, 600);
  const net = (shown?.incomeCents ?? 0) - (shown?.spentCents ?? 0);
  const range = back ? `from=${month}-01&to=${month}-${daysInMonth(month)}` : 'period=month';

  const go = (n: number) => {
    const next = Math.max(0, Math.min(MONTHS - 1, back + n));
    if (next === back) return;
    haptic('selection');
    setBack(next);
  };

  const drag = (dx: number, animate: boolean) => {
    if (!card.current) return;
    card.current.style.transition = animate ? 'translate .27s var(--ease)' : 'none';
    card.current.style.translate = `${dx}px 0`;
  };
  const onMove = (e: PointerEvent<HTMLElement>) => {
    const s = start.current;
    if (!s) return;
    const dx = e.clientX - s.x;
    if (!s.on) {
      if (Math.abs(dx) < 10) return;
      if (Math.abs(e.clientY - s.y) > Math.abs(dx)) {
        start.current = null;
        return;
      }
      s.on = true;
      e.currentTarget.setPointerCapture(e.pointerId);
    }
    // Sem mês para aquele lado, o card resiste
    const stuck = (dx < 0 && back === 0) || (dx > 0 && back === MONTHS - 1);
    drag(dx * (stuck ? 0.15 : 0.6), false);
  };
  const onUp = (e: PointerEvent) => {
    const s = start.current;
    start.current = null;
    if (!s?.on) return;
    drag(0, true);
    const el = card.current;
    const stop = (ev: Event) => {
      ev.stopPropagation();
      ev.preventDefault();
    };
    el?.addEventListener('click', stop, { capture: true, once: true });
    setTimeout(() => el?.removeEventListener('click', stop, { capture: true }), 60);
    if (e.type === 'pointercancel') return;
    const dx = e.clientX - s.x;
    const v = dx / Math.max(1, e.timeStamp - s.t);
    if (dx > SWIPE || (v > FLING && dx > 24)) go(1);
    else if (dx < -SWIPE || (v < -FLING && dx < -24)) go(-1);
  };

  return (
    <section
      ref={card}
      className="hero fu"
      style={{ animationDelay: '80ms', touchAction: 'pan-y' }}
      aria-label="Saldo"
      onPointerDown={(e) => {
        start.current = { x: e.clientX, y: e.clientY, t: e.timeStamp, on: false };
      }}
      onPointerMove={onMove}
      onPointerUp={onUp}
      onPointerCancel={onUp}
    >
      <div className="stack" style={{ gap: 12 }}>
        <div className="between">
          <span className="small muted">{back ? `Fim de ${monthName(month)}` : 'Saldo disponível'}</span>
          <span className="row" style={{ margin: '-8px -10px -8px 0' }}>
            <button type="button" className="month-arrow" onClick={() => go(1)} disabled={back === MONTHS - 1} aria-label="Mês anterior">
              <ChevronLeft size={18} aria-hidden="true" />
            </button>
            <span className="tag" aria-live="polite">
              {cap(monthName(month))}
            </span>
            <button type="button" className="month-arrow" onClick={() => go(-1)} disabled={back === 0} aria-label="Próximo mês">
              <ChevronRight size={18} aria-hidden="true" />
            </button>
          </span>
        </div>
        {data || back ? (
          <button type="button" onClick={toggle} aria-label={hidden ? 'Mostrar valores' : 'Ocultar valores'} style={{ textAlign: 'left', fontSize: 44, fontWeight: 600, lineHeight: 1, opacity: shown ? 1 : 0.4, transition: 'opacity .2s' }}>
            <Money cents={balance} sign="negative" splitSymbol />
          </button>
        ) : (
          <div className="skel" style={{ height: 44, width: '60%' }} />
        )}
        <span className="row" style={{ gap: 5 }} aria-hidden="true">
          {Array.from({ length: MONTHS }, (_, i) => (
            <span key={i} style={{ width: MONTHS - 1 - i === back ? 14 : 5, height: 5, borderRadius: 3, background: MONTHS - 1 - i === back ? 'var(--ink)' : 'var(--s3)', transition: 'width .27s var(--ease), background .2s' }} />
          ))}
        </span>
      </div>
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: `repeat(${data?.investmentsCents && !back ? 3 : 2}, minmax(0, auto))`,
          justifyContent: 'space-between',
          gap: 12,
          borderTop: '1px solid var(--line)',
          paddingTop: 16,
        }}
      >
        <Link to={`/transacoes?type=income&${range}`} className="stack press" style={{ gap: 2 }} draggable={false}>
          <span className="muted" style={{ fontSize: 12 }}>
            Entradas
          </span>
          <Money cents={shown?.incomeCents ?? 0} style={{ fontSize: 15, fontWeight: 600 }} />
        </Link>
        <Link to="/analise" className="stack press" style={{ gap: 2 }} draggable={false}>
          <span className="muted" style={{ fontSize: 12 }}>
            Saldo do mês
          </span>
          <Money cents={net} sign="auto" style={{ fontSize: 15, fontWeight: 600, color: hidden ? undefined : net < 0 ? 'var(--danger)' : 'var(--positive)' }} />
        </Link>
        {!!data?.investmentsCents && !back && (
          <div className="stack" style={{ gap: 2 }}>
            <span className="muted" style={{ fontSize: 12 }}>
              Investido
            </span>
            <Money cents={data.investmentsCents} style={{ fontSize: 15, fontWeight: 600 }} />
          </div>
        )}
      </div>
      <Link to={`/transacoes?type=expense&${range}`} className="between press" style={{ borderTop: '1px solid var(--line)', paddingTop: 16 }} draggable={false}>
        <span className="stack" style={{ gap: 2 }}>
          <span className="muted" style={{ fontSize: 12 }}>
            Gasto do mês
          </span>
          <Money cents={shown?.spentCents ?? 0} style={{ fontSize: 18, fontWeight: 600 }} />
        </span>
        {!back && analysis?.deltaPct != null && <DeltaTag pct={analysis.deltaPct} previousName={analysis.previousName} />}
      </Link>
    </section>
  );
}
