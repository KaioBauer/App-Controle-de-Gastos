import { ArrowUp, ChevronRight, Repeat } from 'lucide-react';
import { Link } from 'react-router';
import { cleanName } from '../lib/names';
import { Money } from '../lib/privacy';
import { useSubscriptions } from '../lib/queries';
import { OfflineBanner, PageHeader } from '../ui/common';
import { CategoryTile } from '../ui/icons';

const dayMonth = new Intl.DateTimeFormat('pt-BR', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const fmtDay = (ymd: string) => dayMonth.format(new Date(`${ymd}T12:00:00Z`)).replace('.', '').replace(' de ', ' ');

/** Cobranças que se repetem todo mês, em qualquer conta, com aviso de aumento. */
export function Subscriptions() {
  const { data, error } = useSubscriptions();
  const raised = data?.items.filter((i) => i.increaseCents > 0) ?? [];
  return (
    <main className="page">
      <PageHeader title="Assinaturas" back="/" />
      <OfflineBanner />
      {error && !data && <p className="muted">Não foi possível carregar. {error.message}</p>}
      {!data && !error && <div className="skel" style={{ height: 240 }} />}

      {data && data.items.length === 0 && (
        <div className="card-lg empty fu">
          <Repeat size={32} strokeWidth={1.5} aria-hidden="true" />
          <span style={{ color: 'var(--ink)', fontWeight: 600 }}>Nenhuma assinatura encontrada</span>
          <span className="small">Elas aparecem sozinhas depois de três cobranças mensais parecidas.</span>
        </div>
      )}

      {data && data.items.length > 0 && (
        <>
          <section className="hero fu" aria-label="Total">
            <span className="stack" style={{ gap: 8 }}>
              <span className="small muted">Por mês</span>
              <Money cents={data.monthlyCents} splitSymbol style={{ fontSize: 44, fontWeight: 600, lineHeight: 1 }} />
            </span>
            <span className="small muted">
              <Money cents={data.yearlyCents} style={{ color: 'var(--ink)', fontWeight: 600 }} /> por ano
            </span>
          </section>

          {raised.map((i) => (
            <section key={i.key} className="card row fu" style={{ gap: 12 }} role="status">
              <span className="tile" style={{ color: 'var(--danger)' }}>
                <ArrowUp size={18} strokeWidth={2.2} aria-hidden="true" />
              </span>
              <span className="item-main">
                <span className="item-title">{cleanName(i.name)} subiu</span>
                <span className="item-sub">
                  <Money cents={i.increaseCents} /> a mais que na cobrança anterior
                </span>
              </span>
            </section>
          ))}

          <section className="stack" style={{ gap: 10 }}>
            <div className="section-title">
              <h2 className="h2">Ativas</h2>
              <span className="small muted">{data.items.length}</span>
            </div>
            <div className="list fu">
              {data.items.map((i) => (
                <Link key={i.key} to={`/transacoes?q=${encodeURIComponent(i.name.split('|').pop()!.trim())}`} className="item">
                  <CategoryTile icon={i.icon} />
                  <span className="item-main">
                    <span className="item-title">{cleanName(i.name)}</span>
                    <span className="item-sub" style={{ whiteSpace: 'nowrap' }}>
                      Próxima {fmtDay(i.nextDate)} · {i.categoryName}
                    </span>
                  </span>
                  <Money cents={i.amountCents} className="item-amt" />
                  <ChevronRight className="item-chevron" size={18} aria-hidden="true" />
                </Link>
              ))}
            </div>
          </section>
        </>
      )}
    </main>
  );
}
