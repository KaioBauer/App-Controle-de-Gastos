import type { NotificationDTO } from '@financas/shared';
import { addDays, localDate } from '@financas/shared';
import { Bell, CalendarClock, ChartNoAxesColumn, ChevronLeft, CreditCard, Heart, Landmark, Settings2, Target, Trash2, TrendingUp, Wallet, X, type LucideIcon } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { Link, useNavigate } from 'react-router';
import { usePrivacy } from '../lib/privacy';
import { useClearNotifications, useNotifications, useReadNotifications } from '../lib/queries';
import { CompactTitle, ListSkeleton, OfflineBanner } from '../ui/common';
import { SwipeRow } from '../ui/SwipeRow';
import { useToast } from '../ui/Toast';

const ICONS: Record<string, LucideIcon> = {
  newTransaction: CreditCard,
  unusualSpending: TrendingUp,
  budget: Target,
  billsDue: CalendarClock,
  lowBalance: Wallet,
  weeklySummary: ChartNoAxesColumn,
  monthlySummary: ChartNoAxesColumn,
  syncErrors: Landmark,
  love: Heart,
};

const time = new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo' });
const longDay = new Intl.DateTimeFormat('pt-BR', { day: 'numeric', month: 'long', timeZone: 'UTC' });

function dayLabel(ymd: string, today: string) {
  if (ymd === today) return 'Hoje';
  if (ymd === addDays(today, -1)) return 'Ontem';
  return longDay.format(new Date(`${ymd}T12:00:00Z`));
}

/** Tudo o que o app já avisou, com o que ainda não foi visto marcado. */
export function Notifications() {
  const navigate = useNavigate();
  const toast = useToast();
  const { hidden } = usePrivacy();
  const { data, error } = useNotifications();
  const read = useReadNotifications();
  const clear = useClearNotifications();

  // Abrir a tela marca como lido, mas o ponto continua até sair: senão sumiria antes de dar tempo de ver
  const fresh = useRef(new Set<string>());
  const sent = useRef(new Set<string>());
  for (const n of data?.items ?? []) if (!n.read) fresh.current.add(n.id);
  const { mutate: markRead } = read;
  useEffect(() => {
    const ids = (data?.items ?? []).filter((n) => !n.read && !sent.current.has(n.id)).map((n) => n.id);
    if (!ids.length) return;
    ids.forEach((id) => sent.current.add(id));
    markRead(ids);
  }, [data, markRead]);

  const items = data?.items ?? [];
  const remove = (ids: string[] | null) =>
    clear.mutate(
      { ids, cleared: true },
      {
        onSuccess: (r) =>
          toast(r.ids.length === 1 ? 'Notificação removida' : `${r.ids.length} notificações removidas`, {
            undo: () => clear.mutate({ ids: r.ids, cleared: false }, { onError: (e) => toast(`Não desfez: ${e.message}`) }),
          }),
        onError: (e) => toast(`Não removeu: ${e.message}`),
      },
    );

  const today = localDate(new Date());
  const groups = new Map<string, NotificationDTO[]>();
  for (const n of items) {
    const day = localDate(new Date(n.createdAt));
    groups.set(day, [...(groups.get(day) ?? []), n]);
  }
  // Com os valores ocultos, os textos dos avisos também não podem mostrá-los
  const text = (s: string) => (hidden ? s.replace(/R\$\s?[\d.]+(,\d+)?/g, 'R$ ••••') : s);

  return (
    <main className="page">
      <div className="between fu">
        <button type="button" className="round-btn press" onClick={() => navigate('/')} aria-label="Voltar">
          <ChevronLeft size={22} strokeWidth={1.8} aria-hidden="true" />
        </button>
        <Link to="/ajustes/notificacoes" className="round-btn press" aria-label="Escolher o que avisar">
          <Settings2 size={20} strokeWidth={1.8} aria-hidden="true" />
        </Link>
      </div>
      <div className="between fu">
        <h1 className="h1">Notificações</h1>
        {items.length > 0 && (
          <button type="button" className="chip press" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }} onClick={() => remove(null)} disabled={clear.isPending}>
            <Trash2 size={15} strokeWidth={1.8} aria-hidden="true" />
            Limpar tudo
          </button>
        )}
      </div>
      <CompactTitle title="Notificações" />
      <OfflineBanner />

      {error && !data && <p className="muted">Não foi possível carregar. {error.message}</p>}
      {!data && !error && <ListSkeleton />}

      {data && items.length === 0 && (
        <div className="card-lg empty fu">
          <Bell size={32} strokeWidth={1.5} aria-hidden="true" />
          <span style={{ color: 'var(--ink)', fontWeight: 600 }}>Nenhuma notificação</span>
          <span className="small">Gastos novos, contas vencendo e avisos do banco aparecem aqui.</span>
        </div>
      )}

      {[...groups].map(([day, list]) => (
        <section key={day} className="stack fu" style={{ gap: 10 }} aria-label={dayLabel(day, today)}>
          <h2 className="small muted" style={{ padding: '0 4px', fontWeight: 500 }}>
            {dayLabel(day, today)}
          </h2>
          <div className="list">
            {list.map((n) => {
              const Icon = ICONS[n.type] ?? Bell;
              const isNew = fresh.current.has(n.id);
              return (
                <SwipeRow key={n.id} actions={[{ label: 'Remover', icon: Trash2, tone: 'warn', run: () => remove([n.id]) }]}>
                  <div className="notice">
                    <button type="button" className="item" onClick={() => navigate(n.url)}>
                      <span className="tile">
                        <Icon size={18} strokeWidth={1.8} aria-hidden="true" />
                      </span>
                      <span className="item-main">
                        <span className="item-title" style={{ whiteSpace: 'normal' }}>
                          {isNew && <span className="notice-dot" role="img" aria-label="Nova" />}
                          {text(n.title)}
                        </span>
                        <span className="item-sub">{text(n.body)}</span>
                        <span className="item-sub">{time.format(new Date(n.createdAt))}</span>
                      </span>
                    </button>
                    <button type="button" className="notice-x" onClick={() => remove([n.id])} aria-label={`Remover: ${text(n.title)}`}>
                      <X size={16} strokeWidth={1.8} aria-hidden="true" />
                    </button>
                  </div>
                </SwipeRow>
              );
            })}
          </div>
        </section>
      ))}
    </main>
  );
}
