import { addDays, localDate, localMinutes, monthName } from '@financas/shared';
import { useQueryClient } from '@tanstack/react-query';
import { Bell, Check, ChevronRight } from 'lucide-react';
import { useRef } from 'react';
import { Link } from 'react-router';
import { Money, useCountUp, usePrivacy } from '../lib/privacy';
import { useAnalysis, useBills, useSummary, useUnreviewedCount } from '../lib/queries';
import { UpcomingRow } from './Bills';
import { DeltaTag, OfflineBanner, relativeDay, TxRow } from '../ui/common';

function greeting(now: Date) {
  const m = localMinutes(now);
  return m < 12 * 60 ? 'Bom dia,' : m < 18 * 60 ? 'Boa tarde,' : 'Boa noite,';
}

const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export function Home() {
  const qc = useQueryClient();
  const me = qc.getQueryData<{ username: string }>(['me']);
  const name = capitalize(me?.username ?? '');
  const { hidden, toggle } = usePrivacy();
  const { data, error } = useSummary();
  const unreviewed = useUnreviewedCount().data?.count ?? 0;
  const bills = useBills();
  const upcoming = bills.data?.upcoming ?? [];
  const balance = useCountUp(data?.balanceCents ?? 0);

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
  const spent = data?.monthSpentCents ?? 0;
  const monthNet = (data?.monthIncomeCents ?? 0) - spent;
  const analysis = useAnalysis('month').data;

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
        <Link to="/ajustes/notificacoes" className="round-btn press" aria-label="Notificações">
          <Bell size={20} strokeWidth={1.8} aria-hidden="true" />
        </Link>
      </div>

      <OfflineBanner />

      <section className="hero fu" style={{ animationDelay: '80ms' }} aria-label="Saldo">
        <div className="stack" style={{ gap: 12 }}>
          <div className="between">
            <span className="small muted">Saldo disponível</span>
            <span className="tag">{capitalize(monthName(today.slice(0, 7)))}</span>
          </div>
          <button
            type="button"
            onClick={toggle}
            aria-label={hidden ? 'Mostrar valores' : 'Ocultar valores'}
            style={{ textAlign: 'left', fontSize: 44, fontWeight: 600, lineHeight: 1 }}
          >
            <Money cents={balance} splitSymbol />
          </button>
        </div>
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: `repeat(${data?.investmentsCents ? 3 : 2}, minmax(0, auto))`,
            justifyContent: 'space-between',
            gap: 12,
            borderTop: '1px solid var(--line)',
            paddingTop: 16,
          }}
        >
          <Link to="/transacoes?type=income&period=month" className="stack press" style={{ gap: 2 }}>
            <span className="muted" style={{ fontSize: 12 }}>
              Entradas
            </span>
            <Money cents={data?.monthIncomeCents ?? 0} style={{ fontSize: 15, fontWeight: 600 }} />
          </Link>
          <Link to="/analise" className="stack press" style={{ gap: 2 }}>
            <span className="muted" style={{ fontSize: 12 }}>
              Saldo do mês
            </span>
            <Money cents={monthNet} sign="auto" style={{ fontSize: 15, fontWeight: 600, color: hidden ? undefined : monthNet < 0 ? 'var(--danger)' : 'var(--positive)' }} />
          </Link>
          {!!data?.investmentsCents && (
            <div className="stack" style={{ gap: 2 }}>
              <span className="muted" style={{ fontSize: 12 }}>
                Investido
              </span>
              <Money cents={data.investmentsCents} style={{ fontSize: 15, fontWeight: 600 }} />
            </div>
          )}
        </div>
        <Link to="/transacoes?type=expense&period=month" className="between press" style={{ borderTop: '1px solid var(--line)', paddingTop: 16 }}>
          <span className="stack" style={{ gap: 2 }}>
            <span className="muted" style={{ fontSize: 12 }}>
              Gasto do mês
            </span>
            <Money cents={spent} style={{ fontSize: 18, fontWeight: 600 }} />
          </span>
          {analysis?.deltaPct != null && <DeltaTag pct={analysis.deltaPct} previousName={analysis.previousName} />}
        </Link>
      </section>

      {!!unreviewed && (
        <Link to="/transacoes?unreviewed=1" className="list fu press" style={{ animationDelay: '140ms' }}>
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

      <div className="list">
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
