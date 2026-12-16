import type { ForecastDTO } from '@financas/shared';
import { addDays, localDate, localMinutes, monthName } from '@financas/shared';
import { useQueryClient } from '@tanstack/react-query';
import { Bell, CalendarDays, ChartNoAxesColumn, Check, ChevronRight, MessageCircleQuestionMark, Repeat } from 'lucide-react';
import { useRef } from 'react';
import { Link } from 'react-router';
import { Money } from '../lib/privacy';
import { useAnalysis, useBills, useForecast, useSummary, useUnreviewedCount, useUnreadNotifications } from '../lib/queries';
import { BalanceCard } from '../ui/BalanceCard';
import { BankBanner, ListSkeleton, OfflineBanner, relativeDay, TxRow } from '../ui/common';
import { fmtDue, UpcomingRow } from './Bills';

function greeting(now: Date) {
  const m = localMinutes(now);
  return m < 12 * 60 ? 'Bom dia,' : m < 18 * 60 ? 'Boa tarde,' : 'Boa noite,';
}

const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

const SHORTCUTS = [
  { to: '/calendario', label: 'Calendário', icon: CalendarDays },
  { to: '/assinaturas', label: 'Assinaturas', icon: Repeat },
  { to: '/semana', label: 'Semana', icon: ChartNoAxesColumn },
  { to: '/perguntar', label: 'Perguntar', icon: MessageCircleQuestionMark },
];

/** O que falta até o próximo vencimento e onde o mês deve fechar. */
function Forecast() {
  const { data } = useForecast();
  if (!data) return null;
  return <ForecastCard f={data} />;
}

function ForecastCard({ f }: { f: ForecastDTO }) {
  const n = f.next;
  const m = f.month;
  const when = n && (n.days === 0 ? 'vence hoje' : n.days === 1 ? 'falta 1 dia' : `faltam ${n.days} dias`);
  const covered = n && n.totalCents > 0 ? Math.max(0, Math.min(100, (n.balanceCents / n.totalCents) * 100)) : 100;
  if (!n && !m.projectedCents) return null;
  return (
    <section className="card-lg stack fu" style={{ gap: 14, animationDelay: '120ms' }} aria-label="Previsão">
      {n && (
        <>
          <div className="stack" style={{ gap: 4 }}>
            <span className="small muted">
              Até {n.name}, {fmtDue(n.dueDate)} · {when}
            </span>
            {n.missingCents > 0 ? (
              <span style={{ fontSize: 18, fontWeight: 600 }}>
                Faltam <Money cents={n.missingCents} />
              </span>
            ) : (
              <span style={{ fontSize: 18, fontWeight: 600 }}>O saldo cobre tudo</span>
            )}
          </div>
          <div className="track" role="progressbar" aria-label="Quanto o saldo cobre" aria-valuenow={Math.round(covered)} aria-valuemin={0} aria-valuemax={100}>
            <div className="gx" style={{ width: `${covered}%`, background: n.missingCents > 0 ? 'var(--warn)' : 'var(--pos)' }} />
          </div>
          <div className="between small">
            <span className="muted">
              Saldo <Money cents={n.balanceCents} sign="negative" style={{ color: 'var(--ink)', fontWeight: 600 }} />
            </span>
            <span className="muted">
              A pagar <Money cents={n.totalCents} style={{ color: 'var(--ink)', fontWeight: 600 }} />
            </span>
          </div>
        </>
      )}
      <div className="between" style={{ gap: 12, ...(n ? { borderTop: '1px solid var(--line)', paddingTop: 14 } : {}) }}>
        <span className="stack" style={{ gap: 2 }}>
          <span style={{ fontWeight: 600 }}>Previsão de {monthName(m.month)}</span>
          {m.averageCents != null && (
            <span className="small muted">
              Média de 3 meses: <Money cents={m.averageCents} />
            </span>
          )}
        </span>
        <Money cents={m.projectedCents} style={{ fontSize: 18, fontWeight: 600 }} />
      </div>
    </section>
  );
}

export function Home() {
  const qc = useQueryClient();
  const me = qc.getQueryData<{ username: string }>(['me']);
  const name = capitalize(me?.username ?? '');
  const { data, error } = useSummary();
  const unreviewed = useUnreviewedCount().data?.count ?? 0;
  const bills = useBills();
  const upcoming = bills.data?.upcoming ?? [];

  // Destaca linhas que surgiram depois do primeiro carregamento (ex.: gasto recém-lançado)
  const seen = useRef<Set<string> | null>(null);
  const newIds = new Set<string>();
  if (data) {
    if (seen.current) for (const t of data.recent) if (!seen.current.has(t.id)) newIds.add(t.id);
    seen.current = new Set(data.recent.map((t) => t.id));
  }

  const now = new Date();
  const today = localDate(now);
  const yesterday = addDays(today, -1);
  const analysis = useAnalysis('month').data;
  const unread = useUnreadNotifications().data?.count ?? 0;

  return (
    <main className="page">
      <div className="between fu">
        <Link to="/ajustes" className="row press" style={{ gap: 12 }} aria-label="Ajustes">
          <span className="avatar" aria-hidden="true">
            {name.charAt(0) || 'K'}
          </span>
          <span className="stack" style={{ gap: 2 }}>
            <span className="small muted">{greeting(now)}</span>
            <span style={{ fontSize: 17, fontWeight: 600 }}>{name}</span>
          </span>
        </Link>
        <Link to="/notificacoes" className="round-btn press" style={{ position: 'relative' }} aria-label={unread ? `Notificações, ${unread} ${unread === 1 ? 'nova' : 'novas'}` : 'Notificações'}>
          <Bell size={20} strokeWidth={1.8} aria-hidden="true" />
          {unread > 0 && <span className="bell-dot" aria-hidden="true" />}
        </Link>
      </div>

      <OfflineBanner />

      <BankBanner />

      <BalanceCard data={data} analysis={analysis} today={today} />

      <Forecast />

      {!!unreviewed && (
        <Link to="/revisar" className="list fu press" style={{ animationDelay: '140ms' }}>
          <span className="item">
            <span className="tile">
              <Check size={18} strokeWidth={2} aria-hidden="true" />
            </span>
            <span className="item-main">
              <span className="item-title">{unreviewed} para revisar</span>
              <span className="item-sub">Confira as novas categorias</span>
            </span>
            <ChevronRight className="item-chevron" size={18} aria-hidden="true" />
          </span>
        </Link>
      )}

      <nav className="shortcuts fu" style={{ animationDelay: '170ms' }} aria-label="Atalhos">
        {SHORTCUTS.map((s) => (
          <Link key={s.to} to={s.to} className="press">
            <span className="round-btn" aria-hidden="true">
              <s.icon size={20} strokeWidth={1.8} />
            </span>
            {s.label}
          </Link>
        ))}
      </nav>

      <div className="section-title fu" style={{ animationDelay: '200ms' }}>
        <h2 className="h2">Próximas contas</h2>
        <Link to="/contas" className="link">
          {upcoming.length ? 'Ver todas' : 'Organizar'}
          <ChevronRight size={14} aria-hidden="true" />
        </Link>
      </div>
      {upcoming.length > 0 ? (
        <div className="list fu" style={{ animationDelay: '210ms' }}>
          {upcoming.slice(0, 3).map((u) => (
            <UpcomingRow key={u.key} u={u} to={u.kind === 'card' ? '/cartoes' : '/contas'} />
          ))}
          <div className="between" style={{ padding: '12px 16px' }}>
            <span className="small muted">
              Total a pagar{upcoming.length > 3 ? ` (${upcoming.length} contas)` : ''}
            </span>
            <Money cents={upcoming.reduce((s, u) => s + (u.amountCents ?? 0), 0)} className="num" style={{ fontWeight: 600 }} />
          </div>
        </div>
      ) : (
        <Link to="/contas" className="card small muted fu" style={{ animationDelay: '210ms' }}>
          {bills.data?.suggestions.length
            ? `Encontramos ${bills.data.suggestions.length} ${bills.data.suggestions.length === 1 ? 'pagamento recorrente' : 'pagamentos recorrentes'}. Toque para transformar em contas com aviso de vencimento.`
            : 'Cadastre aluguel, internet e outras contas para ser avisado antes do vencimento.'}
        </Link>
      )}

      <div className="section-title fu" style={{ animationDelay: '220ms' }}>
        <h2 className="h2">Últimas movimentações</h2>
        <Link to="/transacoes" className="link">
          Ver extrato
          <ChevronRight size={14} aria-hidden="true" />
        </Link>
      </div>

      {!data && !error && <ListSkeleton />}
      <div className="list" hidden={!data && !error}>
        {error && !data ? (
          <p className="empty">Não foi possível carregar. {error.message}</p>
        ) : data && data.recent.length === 0 ? (
          <div className="empty">
            <span>Nenhuma movimentação ainda.</span>
            <span className="small">Toque em + para lançar um gasto.</span>
          </div>
        ) : (
          data?.recent.map((t, i) => (
            <TxRow
              key={t.id}
              tx={t}
              isNew={newIds.has(t.id)}
              delay={260 + i * 60}
              meta={`${t.category?.name ?? t.accountName} · ${relativeDay(t.localDate, t.date, today, yesterday)}`}
            />
          ))
        )}
      </div>
    </main>
  );
}
