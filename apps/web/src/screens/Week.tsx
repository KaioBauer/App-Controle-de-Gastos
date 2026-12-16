import type { WeekDTO } from '@financas/shared';
import { X } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router';
import { catVars } from '../lib/category-color';
import { cleanName } from '../lib/names';
import { Money } from '../lib/privacy';
import { useWeek } from '../lib/queries';
import { DeltaTag } from '../ui/common';
import { CategoryIcon } from '../ui/icons';

const dayMonth = new Intl.DateTimeFormat('pt-BR', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const fmtDay = (ymd: string) => dayMonth.format(new Date(`${ymd}T12:00:00Z`)).replace('.', '').replace(' de ', ' ');
const DAYS = ['seg', 'ter', 'qua', 'qui', 'sex', 'sáb', 'dom'];

function Step({ kicker, title, children }: { kicker: string; title: ReactNode; children?: ReactNode }) {
  return (
    <div className="stack fu" style={{ gap: 20, flex: 1, justifyContent: 'center' }}>
      <span className="overline" style={{ padding: 0 }}>
        {kicker}
      </span>
      <h1 style={{ margin: 0, fontSize: 24, fontWeight: 600, lineHeight: 1.25 }}>{title}</h1>
      {children}
    </div>
  );
}

function steps(w: WeekDTO): ReactNode[] {
  const delta = w.previousCents > 0 ? Math.round(((w.totalCents - w.previousCents) / w.previousCents) * 100) : null;
  const peak = Math.max(...w.days);
  const peakDay = w.days.indexOf(peak);
  const out: ReactNode[] = [
    <Step key="total" kicker={`${fmtDay(w.start)} a ${fmtDay(w.end)}`} title="Na semana, você gastou">
      <Money cents={w.totalCents} splitSymbol style={{ fontSize: 56, fontWeight: 600, lineHeight: 1 }} />
      {delta !== null && (
        <span>
          <DeltaTag pct={delta} previousName="semana anterior" />
        </span>
      )}
      <span className="muted">{w.count === 1 ? '1 gasto' : `${w.count} gastos`} no total.</span>
    </Step>,
  ];
  if (w.categories[0]) {
    const max = w.categories[0].cents;
    out.push(
      <Step key="cats" kicker="Para onde foi" title={`${w.categories[0].name} levou a maior parte`}>
        <div className="stack" style={{ gap: 18 }}>
          {w.categories.map((c, i) => (
            <div key={c.id} className="stack cat" style={{ ...catVars(c.icon), gap: 8 }}>
              <div className="between">
                <span className="row" style={{ gap: 8, fontWeight: 600 }}>
                  <span style={{ color: 'var(--cat)', display: 'flex' }}>
                    <CategoryIcon icon={c.icon} size={18} />
                  </span>
                  {c.name}
                </span>
                <Money cents={c.cents} style={{ fontWeight: 600 }} />
              </div>
              <div className="track">
                <div className="gx" style={{ width: `${(c.cents / max) * 100}%`, background: 'var(--cat)', animationDelay: `${i * 80}ms` }} />
              </div>
            </div>
          ))}
        </div>
      </Step>,
    );
  }
  if (peak > 0) {
    out.push(
      <Step
        key="days"
        kicker="Dia a dia"
        title={
          <>
            O dia mais caro foi {['segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado', 'domingo'][peakDay]}: <Money cents={peak} />
          </>
        }
      >
        <div className="bars" style={{ height: 200 }} aria-hidden="true">
          {w.days.map((c, i) => (
            <span key={i} className="bar-col">
              <span className="bar gy" data-selected={i === peakDay} style={{ height: Math.max(6, (c / peak) * 160), animationDelay: `${i * 50}ms` }} />
              <span className="bar-label">{DAYS[i]}</span>
            </span>
          ))}
        </div>
      </Step>,
    );
  }
  if (w.biggest) {
    out.push(
      <Step key="biggest" kicker="Maior gasto" title={cleanName(w.biggest.name)}>
        <span className="tile cat" style={{ ...catVars(w.biggest.icon), width: 72, height: 72, borderRadius: 20, order: -1 }}>
          <CategoryIcon icon={w.biggest.icon} size={32} />
        </span>
        <Money cents={w.biggest.cents} splitSymbol style={{ fontSize: 44, fontWeight: 600, lineHeight: 1 }} />
        <span className="muted">{fmtDay(w.biggest.date)}</span>
      </Step>,
    );
  }
  return out;
}

/** Resumo da semana em passos, um toque para avançar. */
export function Week() {
  const { data, error } = useWeek();
  const navigate = useNavigate();
  const [i, setI] = useState(0);
  const list = data ? steps(data) : [];
  const close = () => navigate('/');
  const go = (n: number) => {
    const next = i + n;
    if (next >= list.length) close();
    else setI(Math.max(0, next));
  };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight') go(1);
      if (e.key === 'ArrowLeft') go(-1);
      if (e.key === 'Escape') close();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  });

  return (
    <main className="page" style={{ height: '100dvh', paddingBottom: 'calc(max(var(--safe-bottom), 12px) + 12px)' }}>
      <div className="row" style={{ gap: 4 }} role="progressbar" aria-label="Passo" aria-valuenow={i + 1} aria-valuemin={1} aria-valuemax={Math.max(1, list.length)}>
        {list.map((_, k) => (
          <span key={k} style={{ flex: 1, height: 3, borderRadius: 2, background: k <= i ? 'var(--ink)' : 'var(--s3)', transition: 'background .2s' }} />
        ))}
      </div>
      <div className="between">
        <span style={{ fontWeight: 600 }}>Resumo da semana</span>
        <button type="button" className="round-btn press" onClick={close} aria-label="Fechar">
          <X size={20} strokeWidth={1.8} aria-hidden="true" />
        </button>
      </div>
      {error && !data && <p className="muted">Não foi possível carregar. {error.message}</p>}
      {list[i]}
      {data && (
        <div className="row" style={{ gap: 10 }}>
          {i > 0 && (
            <button type="button" className="btn" style={{ background: 'var(--fill)', color: 'var(--ink)' }} onClick={() => go(-1)}>
              Voltar
            </button>
          )}
          <button type="button" className="btn" onClick={() => go(1)}>
            {i === list.length - 1 ? 'Concluir' : 'Continuar'}
          </button>
        </div>
      )}
    </main>
  );
}
