import type { CardDTO } from '@financas/shared';
import { addDays, addMonthsYmd, localDate } from '@financas/shared';
import { ChevronRight, CreditCard, Landmark, RotateCw, X } from 'lucide-react';
import { useRef, useState, type PointerEvent, type ReactNode } from 'react';
import { Link } from 'react-router';
import { haptic } from '../lib/haptics';
import { cleanName } from '../lib/names';
import { Money, useCountUp } from '../lib/privacy';
import { useAccounts, useBillTransactions, useCards, useTransactions } from '../lib/queries';
import { Bars, Ring, SplitBar } from '../ui/charts';
import { BankBanner, CompactTitle, ListSkeleton, OfflineBanner, relativeDay, TxRow } from '../ui/common';
import { CategoryTile } from '../ui/icons';
import { Sheet, useSheet } from '../ui/Sheet';

const shortDate = new Intl.DateTimeFormat('pt-BR', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const monthYear = new Intl.DateTimeFormat('pt-BR', { month: 'short', year: '2-digit', timeZone: 'UTC' });
const monthShort = new Intl.DateTimeFormat('pt-BR', { month: 'short', timeZone: 'UTC' });
const monthLong = new Intl.DateTimeFormat('pt-BR', { month: 'long', timeZone: 'UTC' });

const d = (ymd: string) => new Date(`${ymd}T12:00:00Z`);
const clean = (s: string) => s.replace('.', '').replace(' de ', ' ');
/** "4 nov" */
const fmtDay = (ymd: string) => clean(shortDate.format(d(ymd)));
/** "jun/27" */
const fmtMonthYear = (ymd: string) => clean(monthYear.format(d(ymd)));

function SectionTitle({ id, title, right }: { id?: string; title: string; right?: React.ReactNode }) {
  return (
    <div id={id} className="section-title" style={{ scrollMarginTop: 16 }}>
      <h2 className="h2">{title}</h2>
      {right && <span className="small muted">{right}</span>}
    </div>
  );
}

type Entry = { id: string; kind: 'card'; card: CardDTO } | { id: string; kind: 'bank'; name: string; balanceCents: number };

/** Cartões e contas do banco numa pilha: tocar abre um, arrastar o card para baixo empilha de novo. */
export function Cards() {
  const { data, error } = useCards();
  const { data: accounts = [] } = useAccounts();
  // undefined = o primeiro; null = pilha
  const [openId, setOpenId] = useState<string | null | undefined>(undefined);

  const entries: Entry[] = [
    ...(data?.cards ?? []).map((card) => ({ id: card.accountId, kind: 'card' as const, card })),
    ...accounts.filter((a) => a.type === 'BANK').map((a) => ({ id: a.id, kind: 'bank' as const, name: a.name, balanceCents: a.balanceCents ?? 0 })),
  ];
  const stacked = openId === null && entries.length > 1;
  const current = stacked ? null : (entries.find((e) => e.id === openId) ?? entries[0]);
  const name = (e: Entry) => (e.kind === 'card' ? e.card.name : e.name);
  const stack = entries.length > 1 ? () => setOpenId(null) : undefined;

  return (
    <main className="page">
      <h1 className="h1 fu">Cartões</h1>
      <CompactTitle title="Cartões" />
      <OfflineBanner />
      <BankBanner />

      {error && !data && <p className="muted">Não foi possível carregar. {error.message}</p>}
      {!data && !error && <div className="skel" style={{ height: 196, borderRadius: 20 }} />}

      {data && entries.length === 0 && (
        <div className="card-lg empty fu">
          <CreditCard size={36} strokeWidth={1.5} aria-hidden="true" />
          <span style={{ color: 'var(--ink)', fontWeight: 600 }}>Nenhum cartão de crédito</span>
          <span className="small">Conecte o banco do seu cartão em Ajustes › Conexões bancárias.</span>
        </div>
      )}

      {data && stacked && (
        <div className="wallet" role="group" aria-label="Cartões e contas">
          {entries.map((e, i) => (
            <button
              key={e.id}
              type="button"
              className="wallet-card"
              style={{ animationDelay: `${i * 40}ms` }}
              onClick={() => {
                haptic('light');
                setOpenId(e.id);
              }}
            >
              <span className="between" style={{ width: '100%', gap: 12 }}>
                <span className="row" style={{ gap: 10, minWidth: 0 }}>
                  {e.kind === 'card' ? <CreditCard size={18} strokeWidth={1.8} aria-hidden="true" /> : <Landmark size={18} strokeWidth={1.8} aria-hidden="true" />}
                  <span className="item-title">{name(e)}</span>
                </span>
                <Money cents={e.kind === 'card' ? e.card.openBill.totalCents : e.balanceCents} sign="negative" className="item-amt" />
              </span>
              <span className="small muted">{e.kind === 'card' ? `Fatura atual · fecha ${fmtDay(e.card.openBill.closeDate)}` : 'Saldo em conta'}</span>
            </button>
          ))}
        </div>
      )}

      {current && entries.length > 1 && (
        <div className="chips fu" role="group" aria-label="Cartão ou conta">
          {entries.map((e) => (
            <button key={e.id} type="button" className="chip" aria-pressed={e.id === current.id} onClick={() => setOpenId(e.id)}>
              {name(e)}
            </button>
          ))}
        </div>
      )}

      {data && current?.kind === 'card' && <CardView key={current.id} card={current.card} onStack={stack} />}
      {data && current?.kind === 'bank' && <AccountView key={current.id} id={current.id} name={current.name} balanceCents={current.balanceCents} onStack={stack} />}
    </main>
  );
}

const STACK_PX = 120;
const STACK_FLING = 0.6;

/** Puxador na base do card: arrastar para baixo (ou tocar) volta para a pilha. */
function StackHandle({ onStack }: { onStack: () => void }) {
  const start = useRef<{ y: number; t: number; card: HTMLElement | null } | null>(null);
  const dragged = useRef(false);
  const move = (e: PointerEvent, animate: boolean, dy: number) => {
    const card = start.current?.card ?? (e.currentTarget as HTMLElement).closest<HTMLElement>('.hero');
    if (!card) return;
    card.style.transition = animate ? 'translate .27s var(--ease)' : 'none';
    card.style.translate = dy ? `0 ${dy}px` : '';
  };
  return (
    <button
      type="button"
      className="stack-handle"
      aria-label="Ver todos os cartões e contas"
      onClick={() => !dragged.current && onStack()}
      onPointerDown={(e) => {
        // Puxar para baixo não vira o cartão
        e.stopPropagation();
        dragged.current = false;
        start.current = { y: e.clientY, t: e.timeStamp, card: e.currentTarget.closest('.hero') };
        e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onPointerMove={(e) => {
        if (!start.current) return;
        const dy = Math.max(0, e.clientY - start.current.y);
        if (dy > 6) dragged.current = true;
        move(e, false, dy * 0.7);
      }}
      onPointerUp={(e) => {
        const s = start.current;
        if (!s) return;
        const dy = e.clientY - s.y;
        move(e, true, 0);
        start.current = null;
        if (dy > STACK_PX || (dy > 24 && dy / Math.max(1, e.timeStamp - s.t) > STACK_FLING)) {
          haptic('medium');
          onStack();
        }
      }}
      onPointerCancel={(e) => {
        move(e, true, 0);
        start.current = null;
      }}
    >
      <span className="grabber" aria-hidden="true" />
    </button>
  );
}

const FLIP_PX = 90;

/** Cartão com verso: arrastar para o lado vira (ou o botão de virar em cada face). */
function FlipCard({ front, back }: { front: (flip: () => void) => ReactNode; back: (flip: () => void) => ReactNode }) {
  const [turns, setTurns] = useState(0);
  const inner = useRef<HTMLDivElement>(null);
  const start = useRef<{ x: number; y: number; on: boolean } | null>(null);
  const flipped = turns % 2 !== 0;

  const rotate = (deg: number, animate: boolean) => {
    if (!inner.current) return;
    inner.current.style.transition = animate ? '' : 'none';
    inner.current.style.transform = `rotateY(${deg}deg)`;
  };
  const flip = (dir: 1 | -1 = 1) => {
    haptic('medium');
    rotate((turns + dir) * 180, true);
    setTurns(turns + dir);
  };
  const onUp = (e: PointerEvent) => {
    const s = start.current;
    start.current = null;
    if (!s?.on) return;
    const el = inner.current;
    const stop = (ev: Event) => {
      ev.stopPropagation();
      ev.preventDefault();
    };
    el?.addEventListener('click', stop, { capture: true, once: true });
    setTimeout(() => el?.removeEventListener('click', stop, { capture: true }), 60);
    const dx = e.clientX - s.x;
    if (e.type === 'pointerup' && Math.abs(dx) > FLIP_PX) flip(dx > 0 ? 1 : -1);
    else rotate(turns * 180, true);
  };

  return (
    <div
      className="flip"
      onPointerDown={(e) => (start.current = { x: e.clientX, y: e.clientY, on: false })}
      onPointerMove={(e) => {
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
        rotate(turns * 180 + Math.max(-88, Math.min(88, dx * 0.5)), false);
      }}
      onPointerUp={onUp}
      onPointerCancel={onUp}
    >
      <div className="flip-in" ref={inner} style={{ transform: `rotateY(${turns * 180}deg)` }}>
        <div className="flip-face" inert={flipped}>
          {front(() => flip())}
        </div>
        <div className="flip-face flip-back" inert={!flipped}>
          {back(() => flip())}
        </div>
      </div>
    </div>
  );
}

/** O que não cabe na frente: quando comprar e quanto já está comprometido. */
function CardBack({ card, onFlip }: { card: CardDTO; onFlip: () => void }) {
  const best = addDays(card.openBill.closeDate, 1);
  const rows: [string, ReactNode][] = [
    ['Parcelas a pagar', <Money key="p" cents={card.installmentsRemainingCents} />],
    ['Despesas fixas por mês', <Money key="r" cents={card.recurringTotalCents} />],
    ...(card.availableCents != null ? [['Limite disponível', <Money key="a" cents={card.availableCents} />] as [string, ReactNode]] : []),
  ];
  return (
    <section className="hero" style={{ height: '100%', gap: 14 }} aria-label="Verso do cartão">
      <div className="between" style={{ alignItems: 'flex-start', gap: 12 }}>
        <span className="stack" style={{ gap: 4 }}>
          <span className="small muted">Melhor dia de compra</span>
          <span style={{ fontSize: 24, fontWeight: 600, lineHeight: 1 }}>{fmtDay(best)}</span>
          {card.openBill.dueDate && <span className="small muted">Só vence por volta de {fmtDay(addMonthsYmd(card.openBill.dueDate, 1))}</span>}
        </span>
        <FlipButton onFlip={onFlip} label="Ver a frente do cartão" />
      </div>
      <div className="stack" style={{ gap: 8, marginTop: 'auto' }}>
        {rows.map(([label, value]) => (
          <span key={label} className="between small">
            <span className="muted">{label}</span>
            <span style={{ fontWeight: 600 }}>{value}</span>
          </span>
        ))}
      </div>
    </section>
  );
}

function FlipButton({ onFlip, label }: { onFlip: () => void; label: string }) {
  return (
    <button type="button" className="round-btn press" style={{ background: 'var(--fill)', margin: '-8px -8px 0 0' }} onClick={onFlip} aria-label={label}>
      <RotateCw size={17} strokeWidth={1.9} aria-hidden="true" />
    </button>
  );
}

/** Conta do banco: saldo e as últimas movimentações dela. */
function AccountView({ id, name, balanceCents, onStack }: { id: string; name: string; balanceCents: number; onStack?: () => void }) {
  const q = useTransactions({ accountId: id });
  const items = q.data?.pages[0]?.items.slice(0, 10) ?? [];
  const shown = useCountUp(balanceCents);
  const today = localDate(new Date());
  const yesterday = addDays(today, -1);
  return (
    <>
      <section className="hero fu" style={{ gap: 28 }} aria-label="Conta">
        <span className="stack" style={{ gap: 2, minWidth: 0 }}>
          <span className="small muted">Conta</span>
          <span className="item-title">{name}</span>
        </span>
        <span className="stack" style={{ gap: 6 }}>
          <span className="small muted">Saldo</span>
          <Money cents={shown} sign="negative" splitSymbol style={{ fontSize: 36, fontWeight: 600, lineHeight: 1 }} />
        </span>
        {onStack && <StackHandle onStack={onStack} />}
      </section>
      <div className="section-title">
        <h2 className="h2">Últimas movimentações</h2>
        <Link to={`/transacoes?accountId=${id}`} className="link">
          Ver extrato
          <ChevronRight size={14} aria-hidden="true" />
        </Link>
      </div>
      {!q.data && !q.error && <ListSkeleton />}
      {q.data && (
        <div className="list">
          {items.length === 0 && <p className="empty">Nenhuma movimentação nesta conta.</p>}
          {items.map((t, i) => (
            <TxRow key={t.id} tx={t} delay={i * 30} meta={`${t.category?.name ?? 'Sem categoria'} · ${relativeDay(t.localDate, t.date, today, yesterday)}`} />
          ))}
        </div>
      )}
    </>
  );
}

function CardView({ card, onStack }: { card: CardDTO; onStack?: () => void }) {
  const bill = card.openBill;
  const shown = useCountUp(bill.totalCents);
  const usedPct = card.limitCents ? Math.min(100, (card.usedCents / card.limitCents) * 100) : 0;
  const today = localDate(new Date());
  const yesterday = addDays(today, -1);
  const billSheet = useSheet();
  const [billId, setBillId] = useState<{ id: string; dueDate: string; totalCents: number } | null>(null);
  // Categoria tocada na barra filtra as compras da fatura logo abaixo
  const [catFilter, setCatFilter] = useState<string | null>(null);
  const purchases = catFilter ? bill.transactions.filter((t) => (t.category?.name ?? 'Sem categoria') === catFilter) : bill.transactions;
  const purchasesCents = purchases.reduce((sum, t) => sum - t.amountCents, 0);
  const scrollTo = (id: string) => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  const txLink = (name: string) => `/transacoes?q=${encodeURIComponent(name)}&accountId=${card.accountId}`;

  return (
    <>
      <FlipCard
        back={(flip) => <CardBack card={card} onFlip={flip} />}
        front={(flip) => (
      <section className="hero fu" style={{ animationDelay: '60ms', gap: 28 }} aria-label="Fatura atual">
        <div className="between" style={{ alignItems: 'flex-start', gap: 12 }}>
          <span className="stack" style={{ gap: 2, minWidth: 0 }}>
            <span className="small muted">Crédito</span>
            <span className="item-title">{card.name}</span>
          </span>
          <span className="row" style={{ gap: 12 }}>
            <span className="tag">Fecha {fmtDay(bill.closeDate)}</span>
            <FlipButton onFlip={flip} label="Ver o verso do cartão" />
          </span>
        </div>
        <div className="between" style={{ alignItems: 'flex-end', gap: 12 }}>
          <button type="button" className="stack press" style={{ textAlign: 'left', gap: 6, minWidth: 0 }} onClick={() => scrollTo('compras-fatura')} aria-label="Ver compras da fatura">
            <span className="small muted">Fatura atual</span>
            <Money cents={shown} sign="negative" splitSymbol style={{ fontSize: 36, fontWeight: 600, lineHeight: 1 }} />
            {bill.dueDate && <span className="small muted">Vence por volta de {fmtDay(bill.dueDate)}</span>}
          </button>
          {card.limitCents != null && (
            <span className="stack" style={{ alignItems: 'center', gap: 4 }}>
              <Ring pct={usedPct} color="var(--ink)" label="Limite usado" />
              <span className="muted" style={{ fontSize: 12 }}>
                do limite
              </span>
            </span>
          )}
        </div>
        {onStack && <StackHandle onStack={onStack} />}
      </section>
        )}
      />

      {card.limitCents != null && (
        <section className="card stack fu" style={{ animationDelay: '90ms', gap: 10 }} aria-label="Limite">
          <div className="between small">
            <span className="muted">Limite usado</span>
            <span>
              <Money cents={card.usedCents} style={{ fontWeight: 600 }} />
              <span className="muted">
                {' '}
                de <Money cents={card.limitCents} />
              </span>
            </span>
          </div>
          <div className="track" role="progressbar" aria-label="Limite usado" aria-valuenow={Math.round(usedPct)} aria-valuemin={0} aria-valuemax={100}>
            <div className="gx" style={{ width: `${usedPct}%` }} />
          </div>
          {card.availableCents != null && (
            <span className="small muted">
              Disponível <Money cents={card.availableCents} style={{ color: 'var(--ink)', fontWeight: 600 }} />
            </span>
          )}
        </section>
      )}

      <div className="fu" style={{ animationDelay: '120ms', display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 12 }}>
        <button
          type="button"
          className="card stack press"
          style={{ gap: 6, textAlign: 'left' }}
          disabled={card.recurring.length === 0}
          onClick={() => scrollTo('despesas-fixas')}
        >
          <span className="small muted">Despesas fixas</span>
          <span style={{ fontSize: 18, fontWeight: 600 }}>
            <Money cents={card.recurringTotalCents} />
            <span className="small muted" style={{ fontWeight: 400 }}>
              /mês
            </span>
          </span>
        </button>
        <button
          type="button"
          className="card stack press"
          style={{ gap: 6, textAlign: 'left' }}
          disabled={card.installments.length === 0}
          onClick={() => scrollTo('parcelamentos')}
        >
          <span className="small muted">Parcelas a pagar</span>
          <Money cents={card.installmentsRemainingCents} style={{ fontSize: 18, fontWeight: 600 }} />
        </button>
      </div>

      {card.futureBills.some((b) => b.totalCents > 0) && (
        <section className="card-lg stack fu" style={{ animationDelay: '180ms', gap: 16 }} aria-label="Próximas faturas">
          <Bars
            title={
              <span className="stack" style={{ gap: 2 }}>
                <h2 className="h3">Próximas faturas</h2>
                <span className="small muted">Parcelas já lançadas em cada fatura</span>
              </span>
            }
            bars={card.futureBills.map((b) => ({
              label: clean(monthShort.format(d(b.close))),
              name: `fatura de ${monthLong.format(d(b.close))}`,
              cents: b.totalCents,
            }))}
          />
        </section>
      )}

      {card.recurring.length > 0 && (
        <>
          <SectionTitle id="despesas-fixas" title="Despesas fixas" right={<Money cents={card.recurringTotalCents} />} />
          <div className="list fu">
            {card.recurring.map((r) => (
              <Link key={r.name} to={txLink(r.name)} className="item">
                <CategoryTile icon={r.icon} />
                <div className="item-main">
                  <span className="item-title">{cleanName(r.name)}</span>
                  <span className="item-sub">
                    {r.categoryName} · próxima {fmtDay(r.nextDate)}
                  </span>
                </div>
                <Money cents={r.amountCents} className="item-amt" />
              </Link>
            ))}
          </div>
        </>
      )}

      {card.installments.length > 0 && (
        <>
          <SectionTitle id="parcelamentos" title="Parcelamentos" right={<>falta <Money cents={card.installmentsRemainingCents} /></>} />
          <div className="list fu">
            {card.installments.map((i) => (
              <Link key={`${i.name}-${i.lastDate}`} to={txLink(i.name)} className="item" style={{ flexWrap: 'wrap', rowGap: 10 }}>
                <CategoryTile icon={i.icon} />
                <div className="item-main">
                  <span className="item-title">{cleanName(i.name)}</span>
                  <span className="item-sub">
                    {i.current} de {i.total} · até {fmtMonthYear(i.lastDate)}
                  </span>
                </div>
                <div className="stack" style={{ alignItems: 'flex-end', gap: 2 }}>
                  <Money cents={i.installmentCents} className="item-amt" />
                  <span className="small muted">
                    falta <Money cents={i.remainingCents} />
                  </span>
                </div>
                <div
                  className="track"
                  style={{ width: '100%', height: 6 }}
                  role="progressbar"
                  aria-label={`${i.name}: parcela ${i.current} de ${i.total}`}
                  aria-valuenow={i.current}
                  aria-valuemin={0}
                  aria-valuemax={i.total}
                >
                  <div className="gx" style={{ width: `${(i.current / i.total) * 100}%` }} />
                </div>
              </Link>
            ))}
          </div>
        </>
      )}

      {bill.categories.length > 0 && (
        <section className="card-lg stack fu" style={{ gap: 14 }} aria-label="Fatura atual por categoria">
          <div className="between">
            <h2 className="h3">Fatura atual por categoria</h2>
            <span className="small muted">
              {bill.categories.length} {bill.categories.length === 1 ? 'categoria' : 'categorias'}
            </span>
          </div>
          <SplitBar
            items={bill.categories}
            selected={catFilter}
            onSelect={(c) => {
              setCatFilter(catFilter === c.name ? null : c.name);
              scrollTo('compras-fatura');
            }}
          />
        </section>
      )}

      <SectionTitle
        id="compras-fatura"
        title="Compras da fatura"
        right={
          <>
            {purchases.length} {purchases.length === 1 ? 'compra' : 'compras'} ·{' '}
            <Money cents={catFilter ? purchasesCents : bill.totalCents} style={{ color: 'var(--ink)', fontWeight: 600 }} />
          </>
        }
      />
      {catFilter && (
        <div className="chips">
          <button type="button" className="chip row" aria-pressed="true" style={{ gap: 6 }} onClick={() => setCatFilter(null)} aria-label={`Remover filtro ${catFilter}`}>
            {catFilter}
            <X size={14} aria-hidden="true" />
          </button>
        </div>
      )}
      <div className="list">
        {purchases.length === 0 ? (
          <p className="empty">Nenhuma compra na fatura aberta.</p>
        ) : (
          purchases.map((t, i) => (
            <TxRow
              key={t.id}
              tx={t}
              delay={Math.min(i * 30, 400)}
              meta={`${t.category?.name ?? 'Sem categoria'} · ${relativeDay(t.localDate, t.date, today, yesterday)}`}
            />
          ))
        )}
      </div>

      {card.bills.length > 0 && (
        <>
          <SectionTitle title="Faturas anteriores" />
          <div className="list">
            {card.bills.map((b) => (
              <button
                key={b.id}
                type="button"
                className="item"
                onClick={() => {
                  setBillId({ id: b.id, dueDate: b.dueDate, totalCents: b.totalCents });
                  billSheet.open();
                }}
              >
                <div className="item-main">
                  <span className="item-title" style={{ textTransform: 'capitalize' }}>
                    {monthLong.format(d(b.dueDate))}
                  </span>
                  <span className="item-sub">Venceu {fmtDay(b.dueDate)}</span>
                </div>
                <Money cents={b.totalCents} className="item-amt" />
                <ChevronRight className="item-chevron" size={20} aria-hidden="true" />
              </button>
            ))}
          </div>
        </>
      )}

      <Sheet
        state={billSheet.state}
        onClose={billSheet.close}
        title={billId ? `Fatura de ${monthLong.format(d(billId.dueDate))}` : 'Fatura'}
      >
        {billId && <BillTransactions billId={billId.id} totalCents={billId.totalCents} />}
      </Sheet>
    </>
  );
}

function BillTransactions({ billId, totalCents }: { billId: string; totalCents: number }) {
  const { data, error } = useBillTransactions(billId);
  const today = localDate(new Date());
  const yesterday = addDays(today, -1);
  if (error) return <p className="muted">{error.message}</p>;
  if (!data) return <p className="muted">Carregando…</p>;
  if (data.items.length === 0) return <p className="muted">Sem compras registradas nesta fatura.</p>;
  // Soma das compras (estornos abatem); o total da fatura pode incluir encargos e saldo anterior
  const purchases = -data.items.reduce((s, t) => s + t.amountCents, 0);
  return (
    <>
      <div className="stack" style={{ alignItems: 'center', gap: 6, padding: '4px 0 8px' }}>
        <Money cents={totalCents} style={{ fontSize: 40, fontWeight: 600, lineHeight: 1 }} />
        <span className="small muted">
          {data.items.length} {data.items.length === 1 ? 'compra' : 'compras'} · total das compras <Money cents={purchases} />
        </span>
      </div>
      <div className="stack" style={{ margin: '0 -16px' }}>
        {data.items.map((t) => (
          <TxRow key={t.id} tx={t} meta={`${t.category?.name ?? 'Sem categoria'} · ${relativeDay(t.localDate, t.date, today, yesterday)}`} />
        ))}
      </div>
    </>
  );
}
