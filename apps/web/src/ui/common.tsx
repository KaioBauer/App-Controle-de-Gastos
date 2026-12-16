import type { TransactionDTO } from '@financas/shared';
import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight, TriangleAlert, WifiOff } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { useOnline } from '../lib/platform';
import { Money } from '../lib/privacy';
import { cleanName } from '../lib/names';
import { useConnections } from '../lib/queries';
import { CategoryTile } from './icons';
import { haptic } from '../lib/haptics';
import { useOpenTransaction, usePeekTransaction } from './TransactionSheet';

/** Quando o título grande sai da tela, ele continua numa barra fina no topo. */
export function CompactTitle({ title }: { title: string }) {
  const mark = useRef<HTMLSpanElement>(null);
  const [shown, setShown] = useState(false);
  useEffect(() => {
    const el = mark.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => setShown(!e!.isIntersecting && e!.boundingClientRect.top < 0));
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return (
    <>
      <span ref={mark} style={{ height: 1, marginTop: -20 }} aria-hidden="true" />
      <div className="compact-title" data-shown={shown} aria-hidden="true">
        {title}
      </div>
    </>
  );
}

/** Banco que parou de mandar dados: avisa nas telas principais, não só em Ajustes. */
export function BankBanner() {
  const broken = useConnections().data?.connections.filter((c) => c.health === 'expired' || c.health === 'error') ?? [];
  if (!broken.length) return null;
  return (
    <Link to="/ajustes/conexoes" className="banner fu" style={{ color: 'var(--ink)' }}>
      <TriangleAlert size={18} aria-hidden="true" style={{ color: 'var(--warn)', flexShrink: 0 }} />
      <span className="item-main">
        <span className="item-title">Banco desconectado</span>
        <span className="item-sub">{broken.map((c) => c.connectorName).join(', ')}: reconecte para voltar a atualizar</span>
      </span>
      <ChevronRight className="item-chevron" size={18} aria-hidden="true" />
    </Link>
  );
}

/** Cabeçalho das telas internas: voltar + título grande. */
export function PageHeader({ title, back, subtitle }: { title: string; back?: string; subtitle?: React.ReactNode }) {
  const navigate = useNavigate();
  return (
    <div className="stack fu" style={{ gap: 14 }}>
      {back && (
        <button type="button" className="round-btn press" onClick={() => navigate(back)} aria-label="Voltar">
          <ChevronLeft size={22} strokeWidth={1.8} aria-hidden="true" />
        </button>
      )}
      <div className="stack" style={{ gap: 6 }}>
        <h1 className="h1">{title}</h1>
        {subtitle && <p style={{ fontSize: 15 }} className="muted">{subtitle}</p>}
      </div>
      <CompactTitle title={title} />
    </div>
  );
}

export function OfflineBanner() {
  const online = useOnline();
  if (online) return null;
  return (
    <div className="banner fu" role="status">
      <WifiOff size={18} aria-hidden="true" />
      Dados offline: mostrando a última versão salva.
    </div>
  );
}

/** Lista carregando: linhas cinza no lugar das transações. */
export function ListSkeleton({ rows = 5 }: { rows?: number }) {
  return (
    <div className="list" role="status" aria-label="Carregando">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="item" aria-hidden="true">
          <span className="skel" style={{ width: 40, height: 40, borderRadius: 10, flexShrink: 0 }} />
          <span className="item-main" style={{ gap: 8 }}>
            <span className="skel" style={{ height: 12, width: `${60 - i * 6}%`, borderRadius: 6 }} />
            <span className="skel" style={{ height: 10, width: '34%', borderRadius: 5 }} />
          </span>
          <span className="skel" style={{ height: 12, width: 64, borderRadius: 6 }} />
        </div>
      ))}
    </div>
  );
}

const time = new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo' });
const dayMonth = new Intl.DateTimeFormat('pt-BR', { day: 'numeric', month: 'short', timeZone: 'UTC' });

/** "12:40" hoje, "Ontem" ou "28 out". */
export function relativeDay(localDate: string, iso: string, today: string, yesterday: string): string {
  if (localDate === today) return time.format(new Date(iso));
  if (localDate === yesterday) return 'Ontem';
  return dayMonth.format(new Date(`${localDate}T00:00:00Z`)).replace('.', '');
}

const PEEK_MS = 450;

/** Linha de transação: tocar abre o detalhe, segurar mostra uma prévia. */
export function TxRow({ tx, meta, isNew, delay }: { tx: TransactionDTO; meta: string; isNew?: boolean; delay?: number }) {
  const open = useOpenTransaction();
  const peek = usePeekTransaction();
  const press = useRef<{ x: number; y: number; timer: number } | null>(null);
  const held = useRef(false);
  const cancel = () => {
    window.clearTimeout(press.current?.timer);
    press.current = null;
  };
  useEffect(() => cancel, []);
  const income = tx.amountCents > 0 && !tx.isTransfer;
  const name = cleanName(tx.description);
  return (
    <button
      type="button"
      className={`item ${isNew ? 'newrow' : 'fu'}`}
      data-ignored={tx.ignored || undefined}
      style={{ animationDelay: `${isNew ? 0 : (delay ?? 0)}ms` }}
      onPointerDown={(e) => {
        held.current = false;
        if (e.button !== 0) return;
        const timer = window.setTimeout(() => {
          press.current = null;
          held.current = true;
          haptic('medium');
          peek?.(tx);
        }, PEEK_MS);
        press.current = { x: e.clientX, y: e.clientY, timer };
      }}
      onPointerMove={(e) => {
        // Andou: é rolagem ou deslize da linha
        if (press.current && Math.hypot(e.clientX - press.current.x, e.clientY - press.current.y) > 8) cancel();
      }}
      onPointerUp={cancel}
      onPointerCancel={cancel}
      onPointerLeave={cancel}
      onContextMenu={(e) => {
        if (press.current || held.current) e.preventDefault();
      }}
      onClick={() => {
        if (held.current) {
          held.current = false;
          return;
        }
        open?.(tx);
      }}
      aria-label={`${name}${tx.reviewed ? '' : ', não revisada'}`}
    >
      <CategoryTile icon={tx.category?.icon ?? (income ? 'income' : undefined)}>
        {!tx.reviewed && <span className="unreviewed-dot" aria-hidden="true" />}
      </CategoryTile>
      <div className="item-main">
        <span className="item-title">{name}</span>
        <span className="item-sub" style={{ whiteSpace: 'nowrap' }}>{tx.ignored ? 'Ignorada · ' : tx.split ? `Dividida com ${tx.split.category.name} · ` : ''}{meta}</span>
      </div>
      <Money
        cents={tx.amountCents}
        sign="auto"
        className="item-amt"
        style={{ color: income ? 'var(--positive)' : tx.isTransfer ? 'var(--ink-2)' : 'var(--ink)' }}
      />
    </button>
  );
}

/** Variação de gasto: verde quando caiu (bom), vermelho quando subiu. */
export function DeltaTag({ pct, previousName }: { pct: number; previousName: string }) {
  if (pct === 0) return <span className="tag">igual a {previousName}</span>;
  const Arrow = pct < 0 ? ArrowDown : ArrowUp;
  return (
    <span className={`tag ${pct < 0 ? 'tag-pos' : 'tag-neg'}`}>
      <Arrow size={12} strokeWidth={2.4} aria-hidden="true" />
      {pct < 0 ? '−' : '+'}
      {Math.abs(pct)}% vs. {previousName}
    </span>
  );
}

/** Só o visual: o papel de switch (role/aria-checked) fica no botão da linha inteira. */
export function Switch({ checked }: { checked: boolean }) {
  return <span className="switch" data-on={checked} aria-hidden="true" />;
}
