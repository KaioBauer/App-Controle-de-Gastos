import { formatBRL } from '@financas/shared';
import { ChevronRight } from 'lucide-react';
import { useRef, useState, type PointerEvent, type ReactNode } from 'react';
import { Link } from 'react-router';
import { catVars } from '../lib/category-color';
import { haptic } from '../lib/haptics';
import { usePrivacy } from '../lib/privacy';

const BAR_MAX_PX = 112;

/**
 * Barras do período. O maior valor começa selecionado; tocar ou arrastar o dedo pelo gráfico
 * leva o balão de barra em barra. Com `linkFor`, há um atalho para as transações da barra.
 */
export function Bars({
  bars,
  title,
  linkFor,
}: {
  bars: { label: string; name: string; cents: number }[];
  title: ReactNode;
  linkFor?: (index: number) => string | null;
}) {
  const { hidden } = usePrivacy();
  const [selected, setSelected] = useState<number | null>(null);
  const max = Math.max(...bars.map((b) => b.cents), 0);
  const focus = selected ?? (max > 0 ? bars.findIndex((b) => b.cents === max) : -1);
  const link = focus >= 0 && bars[focus]!.cents > 0 ? linkFor?.(focus) : null;
  const center = focus >= 0 ? ((focus + 0.5) / bars.length) * 100 : 0;

  const pick = (e: PointerEvent<HTMLDivElement>) => {
    if (e.type === 'pointermove' && e.buttons === 0) return;
    const box = e.currentTarget.getBoundingClientRect();
    const i = Math.floor(((e.clientX - box.left) / box.width) * bars.length);
    setSelected(Math.max(0, Math.min(bars.length - 1, i)));
  };

  return (
    <div className="stack" style={{ gap: 12 }}>
      <div className="between" style={{ minHeight: 20, gap: 8 }}>
        {title}
        {link && (
          <Link to={link} className="link" style={{ padding: 0, whiteSpace: 'nowrap' }}>
            Ver transações
            <ChevronRight size={14} aria-hidden="true" />
          </Link>
        )}
      </div>
      <div style={{ position: 'relative', paddingTop: 40, touchAction: 'pan-y' }} onPointerDown={pick} onPointerMove={pick}>
        {focus >= 0 && (
          // left e translate com o mesmo percentual: o balão acompanha a barra sem sair do card
          <span className="bar-tip num" aria-live="polite" style={{ left: `${center}%`, transform: `translateX(-${center}%)`, letterSpacing: 0 }}>
            {bars[focus]!.name} · {hidden ? 'R$ ••••' : formatBRL(bars[focus]!.cents)}
          </span>
        )}
        <div className="bars" style={{ height: BAR_MAX_PX + 26, gap: 0 }}>
          {bars.map((b, i) => (
            <button
              key={i}
              type="button"
              className="bar-col"
              style={{ padding: '0 4px' }}
              onClick={() => setSelected(i)}
              aria-label={`${b.name}: ${hidden ? 'valor oculto' : formatBRL(b.cents)}`}
              aria-pressed={focus === i}
            >
              <div
                className="bar gy"
                data-selected={focus === i}
                style={{ height: max > 0 ? Math.max(6, Math.round((b.cents / max) * BAR_MAX_PX)) : 6, animationDelay: `${i * 50}ms` }}
              />
              <span className="bar-label">{b.label}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

/** Anel de progresso com o percentual no meio. */
export function Ring({ pct, color, size = 60, label }: { pct: number; color: string; size?: number; label: string }) {
  const r = (size - 7) / 2;
  const len = 2 * Math.PI * r;
  return (
    <span style={{ position: 'relative', width: size, height: size, flexShrink: 0, display: 'grid', placeItems: 'center' }} role="img" aria-label={`${label}: ${Math.round(pct)}%`}>
      <svg width={size} height={size} style={{ position: 'absolute', inset: 0, transform: 'rotate(-90deg)' }} aria-hidden="true">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--s3)" strokeWidth="6" />
        <circle
          className="dr"
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={pct > 0 ? color : 'none'}
          strokeWidth="6"
          strokeLinecap="round"
          strokeDasharray={`${(Math.min(100, pct) / 100) * len} 400`}
        />
      </svg>
      <span className="num" style={{ fontSize: 13, fontWeight: 600 }} aria-hidden="true">
        {Math.round(pct)}%
      </span>
    </span>
  );
}

/** Fatura por categoria: uma barra dividida + legenda que filtra as compras. */
export function SplitBar<T extends { name: string; icon: string; cents: number }>({
  items,
  selected,
  onSelect,
}: {
  items: T[];
  selected: string | null;
  onSelect: (item: T) => void;
}) {
  const shown = items.filter((i) => i.cents > 0);
  const total = shown.reduce((s, i) => s + i.cents, 0);
  if (total <= 0) return null;
  return (
    <>
      <div className="row" style={{ gap: 2, height: 10, borderRadius: 5, overflow: 'hidden' }} aria-hidden="true">
        {shown.map((i) => (
          <span
            key={i.name}
            className="cat"
            style={{ ...catVars(i.icon), flex: `${i.cents} 0 0`, minWidth: 3, height: '100%', background: 'var(--cat)', opacity: selected && selected !== i.name ? 0.3 : 1, transition: 'opacity .2s' }}
          />
        ))}
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', columnGap: 20 }}>
        {shown.map((i) => (
          <button
            key={i.name}
            type="button"
            className="row small press cat"
            style={{ ...catVars(i.icon), gap: 8, minHeight: 32, textAlign: 'left', fontWeight: selected === i.name ? 600 : undefined }}
            aria-pressed={selected === i.name}
            onClick={() => onSelect(i)}
          >
            <span style={{ width: 10, height: 10, borderRadius: 3, background: 'var(--cat)', flexShrink: 0 }} />
            <span style={{ flex: 1, minWidth: 0, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{i.name}</span>
            <span className="num muted">{Math.round((i.cents / total) * 100)}%</span>
          </button>
        ))}
      </div>
    </>
  );
}

const R = 52;
const C = 2 * Math.PI * R;

/**
 * Rosca por categoria: 4 maiores + "Outras". Girar com o dedo (ou tocar numa fatia) leva a fatia
 * até a marca do topo e mostra o valor dela no meio; tocar no meio volta ao total. Cada categoria da legenda pode abrir as transações
 * dela (`linkFor`) ou filtrar algo na própria tela (`onSelect`, com `selected` destacado).
 */
export function Donut<T extends { name: string; icon: string; cents: number }>({
  items,
  label,
  linkFor,
  onSelect,
  selected,
}: {
  items: T[];
  label: string;
  linkFor?: (item: T) => string | null;
  onSelect?: (item: T) => void;
  selected?: string | null;
}) {
  const { hidden } = usePrivacy();
  const total = items.reduce((s, i) => s + i.cents, 0);
  const top = items.slice(0, 4);
  const rest = items.slice(4).reduce((s, i) => s + i.cents, 0);
  const slices: { name: string; cents: number; item?: T }[] = [
    ...top.map((item) => ({ name: item.name, cents: item.cents, item })),
    ...(rest > 0 ? [{ name: `Outras ${items.length - 4}`, cents: rest }] : []),
  ];

  let cum = 0;
  const segs = slices.map((s) => {
    const len = Math.max(1, (s.cents / total) * C - 2);
    const seg = { dash: `${len.toFixed(2)} ${(C - len).toFixed(2)}`, off: (-cum).toFixed(2) };
    cum += (s.cents / total) * C;
    return seg;
  });
  const [rot, setRot] = useState(0);
  const [active, setActive] = useState<number | null>(null);
  const [spinning, setSpinning] = useState(false);
  const spin = useRef<{ last: number; t: number; v: number; moved: number; rot: number } | null>(null);
  // Onde cada fatia começa e termina, em graus a partir do topo
  let acc = 0;
  const arcs = slices.map((s) => {
    const from = acc;
    acc += (s.cents / total) * 360;
    return { from, to: acc };
  });
  const mod = (n: number) => ((n % 360) + 360) % 360;
  const sliceAt = (deg: number) => {
    const i = arcs.findIndex((a) => mod(deg) >= a.from && mod(deg) < a.to);
    return i < 0 ? arcs.length - 1 : i;
  };
  /** Gira pelo caminho mais curto até o meio da fatia ficar no topo */
  const settle = (i: number, from: number) => {
    const target = -(arcs[i]!.from + arcs[i]!.to) / 2;
    const diff = mod(target - from + 180) - 180;
    setRot(from + diff);
    setActive(i);
  };
  const polar = (e: PointerEvent<HTMLElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - box.left - box.width / 2;
    const y = e.clientY - box.top - box.height / 2;
    return { deg: (Math.atan2(x, -y) * 180) / Math.PI, r: (Math.hypot(x, y) / box.width) * 148 };
  };
  const onDown = (e: PointerEvent<HTMLElement>) => {
    if (slices.length < 2) return;
    spin.current = { last: polar(e).deg, t: e.timeStamp, v: 0, moved: 0, rot };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const onTurn = (e: PointerEvent<HTMLElement>) => {
    const s = spin.current;
    if (!s) return;
    const { deg } = polar(e);
    const d = mod(deg - s.last + 180) - 180;
    s.v = d / Math.max(1, e.timeStamp - s.t);
    s.last = deg;
    s.t = e.timeStamp;
    s.moved += Math.abs(d);
    s.rot += d;
    if (s.moved < 4) return;
    setSpinning(true);
    setRot(s.rot);
    const i = sliceAt(-s.rot);
    if (i !== active) haptic('selection');
    setActive(i);
  };
  const onRelease = (e: PointerEvent<HTMLElement>) => {
    const s = spin.current;
    spin.current = null;
    setSpinning(false);
    if (!s) return;
    if (s.moved >= 4) {
      // Solta com embalo: o giro continua um pouco e para na fatia mais próxima
      const glide = e.timeStamp - s.t < 60 ? Math.max(-160, Math.min(160, s.v * 180)) : 0;
      return settle(sliceAt(-(s.rot + glide)), s.rot);
    }
    const { deg, r } = polar(e);
    if (r < 40) {
      setActive(null);
      setRot((x) => Math.round(x / 360) * 360);
    } else {
      haptic('selection');
      settle(sliceAt(deg - rot), rot);
    }
  };
  const focus = active === null ? null : slices[active];

  const pct = (cents: number) => Math.round((cents / total) * 100);
  const aria = `Gastos por categoria: ${slices.map((s) => `${s.name} ${pct(s.cents)}%`).join(', ')}`;

  return (
    <div className="row" style={{ gap: 20 }}>
      <div
        style={{ position: 'relative', width: 148, height: 148, flexShrink: 0, touchAction: 'none', cursor: 'grab', userSelect: 'none', WebkitUserSelect: 'none' }}
        onPointerDown={onDown}
        onPointerMove={onTurn}
        onPointerUp={onRelease}
        onPointerCancel={onRelease}
      >
        <span className="donut-mark" aria-hidden="true" data-on={active !== null} />
        <svg width="148" height="148" viewBox="0 0 148 148" role="img" aria-label={aria}>
          <g style={{ transform: `rotate(${rot - 90}deg)`, transformOrigin: '74px 74px', transition: spinning ? 'none' : 'transform 0.595s cubic-bezier(0.2, 0.9, 0.3, 1.15)' }}>
            <circle cx="74" cy="74" r={R} fill="none" stroke="var(--s3)" strokeWidth="16" />
            {segs.map((s, i) => (
              <circle
                key={i}
                className={`dr${slices[i]!.item ? ' cat' : ''}`}
                cx="74"
                cy="74"
                r={R}
                fill="none"
                stroke={slices[i]!.item ? 'var(--cat)' : 'var(--ink-4)'}
                strokeWidth={active === i ? 21 : 16}
                opacity={active === null || active === i ? 1 : 0.4}
                strokeDasharray={s.dash}
                strokeDashoffset={s.off}
                style={{ ...catVars(slices[i]!.item?.icon), animationDelay: `${i * 80}ms`, transition: 'stroke-width .27s var(--ease), opacity .2s' }}
              />
            ))}
          </g>
        </svg>
        <div className="stack" style={{ position: 'absolute', inset: 0, alignItems: 'center', justifyContent: 'center', gap: 2 }}>
          <span className="muted" aria-live="polite" style={{ fontSize: 12, maxWidth: 84, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {focus?.name ?? label}
          </span>
          <span className="num" style={{ fontSize: 16, fontWeight: 600 }}>
            {hidden ? 'R$ ••••' : formatBRL(focus?.cents ?? total).replace(/,\d\d$/, '')}
          </span>
        </div>
      </div>
      <ul className="stack" style={{ flex: 1, minWidth: 0, gap: linkFor || onSelect ? 2 : 10, listStyle: 'none', margin: 0, padding: 0 }}>
        {slices.map((s) => {
          const to = s.item && linkFor ? linkFor(s.item) : null;
          const item = s.item;
          const pick = item && onSelect ? () => onSelect(item) : null;
          const isSelected = selected === s.name;
          const content = (
            <>
              <span
                className={item ? 'cat' : undefined}
                style={{ ...catVars(item?.icon), width: 10, height: 10, borderRadius: 3, background: item ? 'var(--cat)' : 'var(--ink-4)', flexShrink: 0 }}
              />
              <span style={{ flex: 1, minWidth: 0, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{s.name}</span>
              <span className="num muted">{pct(s.cents)}%</span>
              {linkFor && <ChevronRight size={14} aria-hidden="true" style={{ opacity: to ? 0.5 : 0, flexShrink: 0 }} />}
            </>
          );
          return (
            <li key={s.name}>
              {pick ? (
                <button
                  type="button"
                  className="row small press"
                  style={{
                    gap: 8,
                    padding: '6px 8px',
                    margin: '0 -8px',
                    minHeight: 32,
                    width: 'calc(100% + 16px)',
                    borderRadius: 10,
                    textAlign: 'left',
                    background: isSelected ? 'var(--fill)' : undefined,
                    fontWeight: isSelected ? 600 : undefined,
                  }}
                  aria-pressed={isSelected}
                  onClick={pick}
                >
                  {content}
                </button>
              ) : to ? (
                <Link to={to} className="row small press" style={{ gap: 8, padding: '6px 0', minHeight: 32 }} aria-label={`${s.name}, ${pct(s.cents)}%: ver transações`}>
                  {content}
                </Link>
              ) : (
                <span className="row small" style={{ gap: 8, padding: linkFor || onSelect ? '6px 0' : 0 }}>
                  {content}
                </span>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
