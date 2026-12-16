import type { Confidence, ReviewGroupDTO, TransactionDTO, TransactionListDTO } from '@financas/shared';
import { localDate } from '@financas/shared';
import { Check, ChevronUp, PartyPopper, Repeat2, Undo2, X } from 'lucide-react';
import { useCallback, useEffect, useRef, useState, type PointerEvent } from 'react';
import { useNavigate } from 'react-router';
import { api } from '../lib/api';
import { catVars } from '../lib/category-color';
import { haptic } from '../lib/haptics';
import { cleanName } from '../lib/names';
import { Money } from '../lib/privacy';
import { useCategories, useRecategorize, useReview, useReviewGroups } from '../lib/queries';
import { NewCategoryChip } from '../ui/CategoryForm';
import { Switch } from '../ui/common';
import { CategoryIcon, CategoryTile } from '../ui/icons';
import { Sheet, useSheet } from '../ui/Sheet';
import { useToast } from '../ui/Toast';

const dayMonth = new Intl.DateTimeFormat('pt-BR', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const fmtDay = (ymd: string) => dayMonth.format(new Date(`${ymd}T12:00:00Z`)).replace('.', '').replace(' de ', ' ');

type Mode = 'stack' | 'batch';

/** Conferir as transações novas: uma por uma (pilha) ou por estabelecimento (em lote). */
export function Review() {
  const navigate = useNavigate();
  const [mode, setMode] = useState<Mode>('stack');
  return (
    <main className="page" style={{ paddingBottom: 'calc(max(var(--safe-bottom), 12px) + 20px)' }}>
      <div className="row fu" style={{ gap: 12 }}>
        <button type="button" className="round-btn press" onClick={() => navigate(-1)} aria-label="Fechar">
          <X size={20} strokeWidth={1.8} aria-hidden="true" />
        </button>
        <div className="segmented" role="group" aria-label="Modo de revisão" style={{ flex: 1 }}>
          <div className="seg-i" style={{ width: 'calc(50% - 4px)', transform: mode === 'batch' ? 'translateX(100%)' : 'none' }} />
          <button type="button" className="seg" aria-pressed={mode === 'stack'} onClick={() => setMode('stack')}>
            Uma por uma
          </button>
          <button type="button" className="seg" aria-pressed={mode === 'batch'} onClick={() => setMode('batch')}>
            Em lote
          </button>
        </div>
      </div>
      {mode === 'stack' ? <Stack /> : <Batch />}
    </main>
  );
}

function Finished({ skipped = 0 }: { skipped?: number }) {
  const navigate = useNavigate();
  return (
    <div className="card-lg empty fu" style={{ margin: 'auto 0', padding: '40px 20px' }}>
      <PartyPopper size={36} strokeWidth={1.5} aria-hidden="true" />
      <span style={{ color: 'var(--ink)', fontSize: 18, fontWeight: 600 }}>{skipped ? 'Por enquanto é isso' : 'Tudo revisado'}</span>
      <span className="small">{skipped ? `${skipped === 1 ? '1 pulada continua' : `${skipped} puladas continuam`} esperando revisão.` : 'As próximas transações aparecem aqui quando o banco sincronizar.'}</span>
      <button type="button" className="btn" style={{ marginTop: 12 }} onClick={() => navigate('/')}>
        Voltar ao início
      </button>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Pilha
// ---------------------------------------------------------------------------

const PAGE = 60;
const THROW_X = 96;
const THROW_Y = 80;
const FLING = 0.5;
const EXIT_MS = 220;

type Done = { kind: 'confirm' | 'skip'; tx: TransactionDTO };

function Stack() {
  const [queue, setQueue] = useState<TransactionDTO[] | null>(null);
  const [total, setTotal] = useState(0);
  const [count, setCount] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [last, setLast] = useState<Done | null>(null);
  const skipped = useRef(new Set<string>());
  const review = useReview();
  const toast = useToast();
  const picker = useSheet();
  // Uma gravação depois da outra: "desfazer" nunca chega antes do "confirmar"
  const saving = useRef<Promise<unknown>>(Promise.resolve());
  const save = (id: string, reviewed: boolean) => {
    saving.current = saving.current.then(() => review.mutateAsync({ ids: [id], reviewed })).catch((e: Error) => toast(`Não salvou: ${e.message}`));
  };

  /** A fila é uma foto do servidor: ela não muda embaixo do dedo quando outra tela recarrega. */
  const load = useCallback(async () => {
    try {
      await saving.current;
      const page = await api<TransactionListDTO>(`/transactions?unreviewed=1&limit=100`);
      const items = page.items.filter((t) => !skipped.current.has(t.id)).slice(0, PAGE);
      setQueue(items);
      setTotal((prev) => prev || (page.totals?.count ?? items.length));
    } catch (e) {
      setError((e as Error).message);
    }
  }, []);
  useEffect(() => void load(), [load]);

  const current = queue?.[0];
  const advance = (done: Done | null) => {
    setLast(done);
    setCount((c) => c + 1);
    setQueue((q) => {
      const rest = q!.slice(1);
      // Acabou o lote carregado: espera a última confirmação chegar e busca o próximo
      if (!rest.length) {
        setTimeout(() => void load(), 0);
        return null;
      }
      return rest;
    });
  };

  const confirm = () => {
    if (!current) return;
    haptic('light');
    const tx = current;
    save(tx.id, true);
    advance({ kind: 'confirm', tx });
  };
  const skip = () => {
    if (!current) return;
    haptic('selection');
    skipped.current.add(current.id);
    advance({ kind: 'skip', tx: current });
  };
  const undo = () => {
    if (!last) return;
    if (last.kind === 'confirm') save(last.tx.id, false);
    skipped.current.delete(last.tx.id);
    setQueue((q) => [last.tx, ...(q ?? [])]);
    setCount((c) => c - 1);
    setLast(null);
  };

  if (error) return <p className="muted">Não foi possível carregar. {error}</p>;
  if (queue && !current) return <Finished skipped={skipped.current.size} />;

  return (
    <>
      <div className="stack" style={{ gap: 10 }}>
        <span className="small muted" aria-live="polite">
          Revisar {Math.min(count + 1, total)} de {total}
        </span>
        <div className="track" style={{ height: 4 }} role="progressbar" aria-label="Revisadas" aria-valuenow={count} aria-valuemin={0} aria-valuemax={total}>
          <div style={{ width: `${total ? (count / total) * 100 : 0}%`, transition: 'width .3s var(--ease)' }} />
        </div>
      </div>

      <div className="review-deck">
        {queue
          ?.slice(0, 2)
          .reverse()
          .map((t) => (
            <ReviewCard key={t.id} tx={t} top={t.id === current?.id} onRight={confirm} onLeft={picker.open} onUp={skip} />
          ))}
      </div>

      <div className="review-actions">
        <button type="button" onClick={picker.open} disabled={!current}>
          <span className="review-btn">
            <Repeat2 size={24} strokeWidth={1.8} aria-hidden="true" />
          </span>
          Trocar
        </button>
        <button type="button" onClick={skip} disabled={!current}>
          <span className="review-btn" style={{ width: 52, height: 52 }}>
            <ChevronUp size={22} strokeWidth={1.8} aria-hidden="true" />
          </span>
          Pular
        </button>
        <button type="button" onClick={confirm} disabled={!current}>
          <span className="review-btn" style={{ background: 'var(--accent)', color: 'var(--on-accent)' }}>
            <Check size={26} strokeWidth={2.4} aria-hidden="true" />
          </span>
          Confirmar
        </button>
      </div>
      <button type="button" className="btn btn-ghost" onClick={undo} style={{ color: 'var(--ink-2)', visibility: last && queue ? 'visible' : 'hidden' }}>
        <Undo2 size={16} strokeWidth={2} aria-hidden="true" />
        Desfazer a última
      </button>

      <PickCategory
        state={picker.state}
        onClose={picker.close}
        name={current ? cleanName(current.description) : ''}
        income={!!current && current.amountCents > 0}
        target={current ? { id: current.id, categoryId: current.category?.id ?? null } : null}
        onDone={(updated, similar) => {
          // As parecidas já mudaram no servidor: a fila acompanha
          if (similar && current) {
            const name = cleanName(current.description);
            setQueue((q) => q && q.map((t) => (cleanName(t.description) === name ? { ...t, category: updated.category } : t)));
          }
          // Trocar pode ter mudado outras transações e criado uma regra: não há como desfazer com um toque
          advance(null);
        }}
      />
    </>
  );
}

function ReviewCard({ tx, top, onRight, onLeft, onUp }: { tx: TransactionDTO; top: boolean; onRight: () => void; onLeft: () => void; onUp: () => void }) {
  const el = useRef<HTMLDivElement>(null);
  const tint = useRef<HTMLDivElement>(null);
  const start = useRef<{ x: number; y: number; t: number } | null>(null);
  const leaving = useRef(false);

  const place = (dx: number, dy: number, animate: boolean) => {
    if (!el.current || !tint.current) return;
    el.current.style.transition = animate ? `transform ${EXIT_MS}ms var(--ease)` : 'none';
    el.current.style.transform = dx || dy ? `translate(${dx}px, ${dy}px) rotate(${Math.max(-12, Math.min(12, dx / 20))}deg)` : '';
    tint.current.style.background = dx < 0 ? 'var(--warn)' : 'var(--pos)';
    tint.current.style.opacity = String(Math.min(0.18, (Math.abs(dx) / THROW_X) * 0.18));
  };

  const leave = (dx: number, dy: number, then: () => void) => {
    leaving.current = true;
    place(dx, dy, true);
    setTimeout(then, EXIT_MS);
  };

  const onUpOrCancel = (e: PointerEvent) => {
    const s = start.current;
    start.current = null;
    if (!s || leaving.current) return;
    const dx = e.clientX - s.x;
    const dy = e.clientY - s.y;
    const vx = dx / Math.max(1, e.timeStamp - s.t);
    if (e.type === 'pointercancel') return place(0, 0, true);
    if (dy < -THROW_Y && Math.abs(dy) > Math.abs(dx)) return leave(0, -600, onUp);
    // Um peteleco curto também vale, desde que tenha andado um pouco
    if (dx > THROW_X || (vx > FLING && dx > 32)) return leave(560, dy, onRight);
    if (dx < -THROW_X || (vx < -FLING && dx < -32)) {
      // Trocar abre a lista: o card volta e espera a escolha
      place(0, 0, true);
      return onLeft();
    }
    place(0, 0, true);
  };

  const today = localDate(new Date());
  const name = cleanName(tx.description);
  return (
    <div
      ref={el}
      className="review-card"
      data-top={top}
      aria-hidden={!top}
      onPointerDown={(e) => {
        if (!top || leaving.current) return;
        start.current = { x: e.clientX, y: e.clientY, t: e.timeStamp };
        e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onPointerMove={(e) => {
        if (start.current && !leaving.current) place(e.clientX - start.current.x, e.clientY - start.current.y, false);
      }}
      onPointerUp={onUpOrCancel}
      onPointerCancel={onUpOrCancel}
    >
      <div ref={tint} className="review-tint" aria-hidden="true" />
      <span className="tile cat" style={{ ...catVars(tx.category?.icon), width: 72, height: 72, borderRadius: 20 }}>
        <CategoryIcon icon={tx.category?.icon} size={32} />
      </span>
      <span style={{ fontSize: 18, fontWeight: 600, overflowWrap: 'anywhere' }}>{name}</span>
      <Money cents={tx.amountCents} sign="auto" style={{ fontSize: 44, fontWeight: 600, lineHeight: 1, color: tx.amountCents > 0 && !tx.isTransfer ? 'var(--positive)' : undefined }} />
      <span className="small muted">
        {tx.localDate === today ? 'Hoje' : fmtDay(tx.localDate)} · {tx.accountName}
        {tx.installment ? ` · ${tx.installment.number} de ${tx.installment.total}` : ''}
      </span>
      <span className="chip cat" style={catVars(tx.category?.icon)} aria-pressed="true">
        <CategoryIcon icon={tx.category?.icon} size={16} />
        {tx.category?.name ?? 'Sem categoria'}
      </span>
      {name !== tx.description && <span className="mono">{tx.description}</span>}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Em lote
// ---------------------------------------------------------------------------

const CONFIDENCE: Record<Confidence, { label: string; cls: string }> = {
  high: { label: 'Já conhecida', cls: 'tag-pos' },
  medium: { label: 'Provável', cls: '' },
  low: { label: 'Confira', cls: 'tag-warn' },
};

function Batch() {
  const { data, error } = useReviewGroups();
  const review = useReview();
  const toast = useToast();
  const picker = useSheet();
  const [picking, setPicking] = useState<ReviewGroupDTO | null>(null);
  // Some da lista na hora, sem esperar a recarga
  const [hidden, setHidden] = useState<Set<string>>(new Set());
  const groups = data?.groups.filter((g) => !hidden.has(g.key)) ?? [];
  const sure = groups.filter((g) => g.confidence === 'high');

  const confirm = (list: ReviewGroupDTO[]) => {
    const ids = list.flatMap((g) => g.ids);
    const keys = list.map((g) => g.key);
    const show = () => setHidden((h) => new Set([...h].filter((k) => !keys.includes(k))));
    haptic('success');
    setHidden((h) => new Set([...h, ...keys]));
    // O servidor aceita até 500 por vez
    const save = async (reviewed: boolean) => {
      for (let i = 0; i < ids.length; i += 500) await review.mutateAsync({ ids: ids.slice(i, i + 500), reviewed });
    };
    const saved = save(true).catch((e: Error) => {
      show();
      toast(`Não salvou: ${e.message}`);
    });
    toast(ids.length === 1 ? '1 revisada' : `${ids.length} revisadas`, {
      undo: () => {
        void saved
          .then(() => save(false))
          .catch((e: Error) => toast(`Não desfez: ${e.message}`))
          .finally(show);
      },
    });
  };

  if (error && !data) return <p className="muted">Não foi possível carregar. {error.message}</p>;
  if (!data) return <div className="skel" style={{ height: 320 }} />;
  if (!groups.length) return <Finished />;

  return (
    <>
      <p className="small muted">
        {groups.reduce((s, g) => s + g.ids.length, 0)} transações em {groups.length} {groups.length === 1 ? 'grupo' : 'grupos'}. Confirme de uma vez as que já estão certas.
      </p>
      {sure.length > 1 && (
        <button type="button" className="btn" onClick={() => confirm(sure)}>
          <Check size={18} strokeWidth={2.2} aria-hidden="true" />
          Confirmar {sure.reduce((s, g) => s + g.ids.length, 0)} já conhecidas
        </button>
      )}
      <div className="list fu">
        {groups.map((g) => {
          const c = CONFIDENCE[g.confidence];
          return (
            <div key={g.key} className="item" style={{ flexWrap: 'wrap', rowGap: 10 }}>
              <CategoryTile icon={g.category?.icon} />
              <span className="item-main">
                <span className="item-title">{cleanName(g.name)}</span>
                <span className="item-sub" style={{ whiteSpace: 'nowrap' }}>
                  {g.ids.length === 1 ? '1 transação' : `${g.ids.length} transações`} · {g.category?.name ?? 'Sem categoria'}
                </span>
              </span>
              <span className="stack" style={{ alignItems: 'flex-end', gap: 4 }}>
                <Money cents={g.totalCents} sign="auto" className="item-amt" />
                <span className={`tag ${c.cls}`}>{c.label}</span>
              </span>
              <span className="row" style={{ gap: 8, width: '100%', justifyContent: 'flex-end' }}>
                <button
                  type="button"
                  className="chip"
                  onClick={() => {
                    setPicking(g);
                    picker.open();
                  }}
                >
                  Trocar
                </button>
                <button type="button" className="chip row" style={{ gap: 6 }} aria-pressed="true" onClick={() => confirm([g])}>
                  <Check size={14} strokeWidth={2.6} aria-hidden="true" />
                  {g.ids.length > 1 ? 'Todas' : 'Certo'}
                </button>
              </span>
            </div>
          );
        })}
      </div>
      <PickCategory
        state={picker.state}
        onClose={picker.close}
        name={picking ? cleanName(picking.name) : ''}
        income={!!picking && picking.totalCents > 0}
        target={picking ? { id: picking.ids[0]!, categoryId: picking.category?.id ?? null } : null}
        alwaysSimilar
        onDone={() => {
          if (picking) confirm([picking]);
        }}
      />
    </>
  );
}

/** Escolha de categoria da revisão; vale também para as parecidas, se o usuário quiser. */
function PickCategory({
  state,
  onClose,
  name,
  income,
  target,
  alwaysSimilar,
  onDone,
}: {
  state: 'closed' | 'open' | 'closing';
  onClose: () => void;
  name: string;
  income: boolean;
  target: { id: string; categoryId: string | null } | null;
  /** Em lote a troca vale para o grupo inteiro: não há o que perguntar */
  alwaysSimilar?: boolean;
  onDone: (tx: TransactionDTO, similar: boolean) => void;
}) {
  const { data: categories = [] } = useCategories();
  const recategorize = useRecategorize();
  const [similar, setSimilar] = useState(true);
  const kind = income ? 'INCOME' : 'EXPENSE';
  const options = [...categories.filter((c) => c.kind === kind), ...categories.filter((c) => c.kind === 'TRANSFER')];

  const pick = (categoryId: string) => {
    if (!target || recategorize.isPending) return;
    const all = alwaysSimilar || similar;
    recategorize.mutate(
      { id: target.id, categoryId, applyToSimilar: all, createRule: all },
      {
        onSuccess: (r) => {
          haptic('medium');
          onClose();
          onDone(r.transaction, all);
        },
      },
    );
  };

  return (
    <Sheet state={state} onClose={onClose} title="Trocar categoria">
      <span className="muted">{name}</span>
      <div className="row" style={{ flexWrap: 'wrap', gap: 8 }} role="group" aria-label="Categoria">
        {options.map((c) => (
          <button key={c.id} type="button" className="chip cat" style={catVars(c.icon)} aria-pressed={c.id === target?.categoryId} onClick={() => pick(c.id)}>
            <CategoryIcon icon={c.icon} size={16} />
            {c.name}
          </button>
        ))}
        <NewCategoryChip kind={kind} onCreated={pick} />
      </div>
      {!alwaysSimilar && (
        <button type="button" className="item" role="switch" aria-checked={similar} onClick={() => setSimilar((v) => !v)} style={{ background: 'var(--fill)', borderRadius: 20 }}>
          <span className="item-main">
            <span className="item-title">Usar sempre neste lugar</span>
            <span className="item-sub">Vale para as parecidas e para as próximas</span>
          </span>
          <Switch checked={similar} />
        </button>
      )}
      {recategorize.error && (
        <p className="small" style={{ color: 'var(--danger)' }}>
          {recategorize.error.message}
        </p>
      )}
    </Sheet>
  );
}
