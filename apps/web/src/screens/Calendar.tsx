import type { ExpectedDTO } from '@financas/shared';
import { addDays, addMonths, daysInMonth, formatBRL, localDate, monthName, weekdayMon0 } from '@financas/shared';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { cleanName } from '../lib/names';
import { Money, usePrivacy } from '../lib/privacy';
import { useCalendar } from '../lib/queries';
import { OfflineBanner, PageHeader } from '../ui/common';
import { CategoryTile } from '../ui/icons';

const WEEK = ['S', 'T', 'Q', 'Q', 'S', 'S', 'D'];
const dayMonth = new Intl.DateTimeFormat('pt-BR', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const fmtDay = (ymd: string) => dayMonth.format(new Date(`${ymd}T12:00:00Z`)).replace('.', '').replace(' de ', ' ');
const KIND = { bill: 'Conta', card: 'Fatura', subscription: 'Assinatura' } as const;

function ExpectedRow({ e, today }: { e: ExpectedDTO; today: string }) {
  const when = e.date === today ? 'Hoje' : e.date === addDays(today, 1) ? 'Amanhã' : fmtDay(e.date);
  return (
    <div className="item">
      <CategoryTile icon={e.icon} />
      <span className="item-main">
        <span className="item-title">{cleanName(e.name)}</span>
        <span className="item-sub">
          {when} · {KIND[e.kind]}
        </span>
      </span>
      {e.amountCents != null ? <Money cents={e.amountCents} className="item-amt" /> : <span className="small muted">valor varia</span>}
    </div>
  );
}

/** Mês em calendário: o que saiu em cada dia e o que ainda vai vencer. */
export function Calendar() {
  const today = localDate(new Date());
  const thisMonth = today.slice(0, 7);
  const [month, setMonth] = useState(thisMonth);
  const [picked, setPicked] = useState<string | null>(null);
  const { data, error } = useCalendar(month);
  const { hidden } = usePrivacy();

  const go = (n: number) => {
    setMonth((m) => addMonths(m, n));
    setPicked(null);
  };
  const spent = new Map(data?.days.map((d) => [d.date, d]) ?? []);
  const expected = new Map<string, ExpectedDTO[]>();
  for (const e of data?.expected ?? []) expected.set(e.date, [...(expected.get(e.date) ?? []), e]);
  const peak = Math.max(1, ...(data?.days.map((d) => d.spentCents) ?? []));

  const blanks = weekdayMon0(`${month}-01`);
  const days = Array.from({ length: daysInMonth(month) }, (_, i) => `${month}-${String(i + 1).padStart(2, '0')}`);
  const title = monthName(month).replace(/^./, (c) => c.toUpperCase());
  const sel = picked ? { info: spent.get(picked), due: expected.get(picked) ?? [] } : null;
  const next30 = data?.next30 ?? [];

  return (
    <main className="page">
      <PageHeader title="Calendário" back="/" />
      <OfflineBanner />
      {error && !data && <p className="muted">Não foi possível carregar. {error.message}</p>}

      <section className="card-lg stack fu" style={{ gap: 14 }} aria-label={`${title} ${month.slice(0, 4)}`}>
        <div className="between">
          <button type="button" className="round-btn press" style={{ background: 'var(--fill)' }} onClick={() => go(-1)} aria-label="Mês anterior">
            <ChevronLeft size={20} aria-hidden="true" />
          </button>
          <h2 className="h2" aria-live="polite">
            {title} {month.slice(0, 4) !== today.slice(0, 4) && month.slice(0, 4)}
          </h2>
          <button type="button" className="round-btn press" style={{ background: 'var(--fill)' }} onClick={() => go(1)} disabled={month >= addMonths(thisMonth, 12)} aria-label="Próximo mês">
            <ChevronRight size={20} aria-hidden="true" />
          </button>
        </div>
        <div className="cal">
          {WEEK.map((w, i) => (
            <span key={i} className="bar-label" style={{ textAlign: 'center' }} aria-hidden="true">
              {w}
            </span>
          ))}
          {Array.from({ length: blanks }, (_, i) => (
            <span key={`b${i}`} />
          ))}
          {days.map((d) => {
            const s = spent.get(d)?.spentCents ?? 0;
            const due = expected.get(d);
            const parts = [
              fmtDay(d),
              s > 0 && `gasto ${hidden ? 'oculto' : formatBRL(s)}`,
              due && `vence ${due.map((e) => cleanName(e.name)).join(', ')}`,
            ].filter(Boolean);
            return (
              <button
                key={d}
                type="button"
                className="cal-day"
                data-today={d === today}
                data-future={d > today}
                aria-pressed={picked === d}
                aria-label={parts.join(', ')}
                onClick={() => setPicked(picked === d ? null : d)}
              >
                {Number(d.slice(8))}
                <span className="cal-marks" aria-hidden="true">
                  {/* Ponto maior = dia mais caro */}
                  {s > 0 && <span style={{ width: 4 + Math.round((s / peak) * 4), height: 4 + Math.round((s / peak) * 4), borderRadius: 4, background: 'currentColor' }} />}
                  {due && <span style={{ width: 14, height: 4, borderRadius: 2, background: 'var(--due)' }} />}
                </span>
              </button>
            );
          })}
        </div>
        <div className="row small muted" style={{ gap: 16 }}>
          <span className="row" style={{ gap: 6 }}>
            <span style={{ width: 6, height: 6, borderRadius: 3, background: 'var(--ink)' }} /> Gasto do dia
          </span>
          <span className="row" style={{ gap: 6 }}>
            <span style={{ width: 14, height: 4, borderRadius: 2, background: 'var(--due)' }} /> Previsto
          </span>
        </div>
      </section>

      {picked && sel && (
        <section className="stack fu" key={picked} style={{ gap: 10 }} aria-label={fmtDay(picked)}>
          <h2 className="overline">{picked === today ? `Hoje · ${fmtDay(picked)}` : fmtDay(picked)}</h2>
          <div className="list">
            {sel.due.map((e, i) => (
              <ExpectedRow key={i} e={e} today={today} />
            ))}
            {picked <= today && (
              <Link to={`/transacoes?from=${picked}&to=${picked}`} className="item">
                <span className="item-main">
                  <span className="item-title">{sel.info?.spentCents ? 'Gastos do dia' : 'Nenhum gasto neste dia'}</span>
                  {!!sel.info?.incomeCents && (
                    <span className="item-sub">
                      Entraram <Money cents={sel.info.incomeCents} style={{ color: 'var(--positive)' }} />
                    </span>
                  )}
                </span>
                {!!sel.info?.spentCents && <Money cents={sel.info.spentCents} className="item-amt" />}
                <ChevronRight className="item-chevron" size={18} aria-hidden="true" />
              </Link>
            )}
            {picked > today && sel.due.length === 0 && <p className="empty small">Nada previsto para este dia.</p>}
          </div>
        </section>
      )}

      {data && (
        <section className="stack" style={{ gap: 10 }}>
          <div className="section-title">
            <h2 className="h2">Próximos 30 dias</h2>
            {next30.length > 0 && <Money cents={next30.reduce((s, e) => s + (e.amountCents ?? 0), 0)} className="small muted" />}
          </div>
          <div className="list fu">
            {next30.length ? next30.map((e, i) => <ExpectedRow key={i} e={e} today={today} />) : <p className="empty small">Nenhuma conta, fatura ou assinatura prevista.</p>}
          </div>
          {next30.some((e) => e.kind === 'card') && next30.some((e) => e.kind === 'subscription') && (
            <p className="small muted" style={{ padding: '0 8px', lineHeight: 1.45 }}>
              Assinaturas pagas no cartão entram na próxima fatura: elas não saem da conta neste dia.
            </p>
          )}
        </section>
      )}
    </main>
  );
}
