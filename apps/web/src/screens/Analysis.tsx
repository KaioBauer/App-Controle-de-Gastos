import type { Period } from '@financas/shared';
import { ChevronRight, Sparkles, Target } from 'lucide-react';
import { useLayoutEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { haptic } from '../lib/haptics';
import { usePinch } from '../lib/pinch';
import { Money } from '../lib/privacy';
import { useAnalysis } from '../lib/queries';
import { Bars, Donut } from '../ui/charts';
import { CompactTitle, DeltaTag, OfflineBanner } from '../ui/common';
import { Reports } from './Reports';

const PERIODS: { id: Period; label: string }[] = [
  { id: 'week', label: 'Semana' },
  { id: 'month', label: 'Mês' },
  { id: 'year', label: 'Ano' },
];

export function Analysis() {
  const [index, setIndex] = useState(1);
  const period = PERIODS[index]!.id;
  const { data, error } = useAnalysis(period);

  // Largura do indicador do segmented control acompanha o tamanho real dos botões
  const segRef = useRef<HTMLDivElement>(null);
  const [segW, setSegW] = useState(0);
  useLayoutEffect(() => {
    const el = segRef.current;
    if (!el) return;
    const measure = () => setSegW((el.clientWidth - 8) / PERIODS.length);
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Pinça no gráfico: abrir os dedos aproxima (ano → mês → semana), fechar afasta
  const chart = useRef<HTMLElement>(null);
  usePinch(chart, (dir) => {
    const next = Math.max(0, Math.min(PERIODS.length - 1, index - dir));
    if (next === index) return;
    haptic('medium');
    setIndex(next);
  });

  const delta = data?.deltaPct;
  return (
    <main className="page">
      <h1 className="h1 fu">Análise</h1>
      <CompactTitle title="Análise" />
      <OfflineBanner />

      <div className="segmented fu" ref={segRef} style={{ animationDelay: '60ms' }} role="group" aria-label="Período">
        <div className="seg-i" style={{ width: segW, transform: `translateX(${index * segW}px)` }} />
        {PERIODS.map((p, i) => (
          <button key={p.id} type="button" className="seg" aria-pressed={i === index} onClick={() => setIndex(i)}>
            {p.label}
          </button>
        ))}
      </div>

      <div className="stack fu" style={{ animationDelay: '120ms', gap: 8 }}>
        <span className="small muted">
          Total gasto · {data?.name ?? '…'}
        </span>
        {data ? (
          <Link to={`/transacoes?type=expense&from=${data.start}&to=${data.end}`} className="press" aria-label="Ver os gastos do período">
            <Money cents={data.totalCents} splitSymbol style={{ fontSize: 44, fontWeight: 600, lineHeight: 1 }} />
          </Link>
        ) : (
          <Money cents={0} splitSymbol style={{ fontSize: 44, fontWeight: 600, lineHeight: 1 }} />
        )}
        {data && delta != null && (
          <span>
            <DeltaTag pct={delta} previousName={data.previousName} />
          </span>
        )}
      </div>

      {error && !data && <p className="muted">Não foi possível carregar. {error.message}</p>}

      <section ref={chart} className="card-lg stack fu" style={{ animationDelay: '180ms', gap: 16, touchAction: 'pan-y' }} aria-label="Gasto por período">
        {data && (
          <Bars
            key={period}
            title={<h2 className="h3">Por período</h2>}
            bars={data.bars}
            linkFor={(i) => `/transacoes?type=expense&from=${data.bars[i]!.from}&to=${data.bars[i]!.to}`}
          />
        )}
      </section>

      <section className="card-lg stack fu" style={{ animationDelay: '240ms', gap: 18 }} aria-label="Gasto por categoria">
        <h2 className="h3">Por categoria</h2>
        {data && data.categories.length > 0 ? (
          <Donut
            key={period}
            items={data.categories}
            label={`${data.categories.length} ${data.categories.length === 1 ? 'categoria' : 'categorias'}`}
            linkFor={(c) => (c.id === 'none' ? null : `/transacoes?categoryId=${c.id}&from=${data.start}&to=${data.end}`)}
          />
        ) : (
          <p className="small muted">Sem gastos neste período.</p>
        )}
      </section>

      {data?.insight && (
        <section className="card row fu" style={{ animationDelay: '300ms', gap: 12, alignItems: 'flex-start' }}>
          <span className="tile">
            <Sparkles size={18} strokeWidth={1.8} aria-hidden="true" />
          </span>
          <div className="stack" style={{ gap: 2 }}>
            <span className="item-title" style={{ whiteSpace: 'normal' }}>
              {data.insight.title}
            </span>
            <span className="small muted" style={{ lineHeight: 1.45 }}>
              {data.insight.body}
            </span>
          </div>
        </section>
      )}

      <Link to="/orcamentos" className="list fu press">
        <span className="item">
          <span className="tile">
            <Target size={18} strokeWidth={1.8} aria-hidden="true" />
          </span>
          <span className="item-main">
            <span className="item-title">Orçamentos e metas</span>
            <span className="item-sub">Limites por categoria e o que você está guardando</span>
          </span>
          <ChevronRight className="item-chevron" size={18} aria-hidden="true" />
        </span>
      </Link>

      <Reports />
    </main>
  );
}
