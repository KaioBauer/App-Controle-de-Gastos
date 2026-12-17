import type { CategoryDTO, TransactionDTO } from '@financas/shared';
import { catVars } from '../lib/category-color';
import { formatAmount, formatBRL, toCents } from '@financas/shared';
import { Check, ChevronRight, EyeOff, Split } from 'lucide-react';
import { createContext, useCallback, useContext, useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Money } from '../lib/privacy';
import {
  useCategories,
  useDeleteTransaction,
  useRecategorize,
  useSimilar,
  useUpdateTransaction,
} from '../lib/queries';
import { NewCategoryChip } from './CategoryForm';
import { haptic } from '../lib/haptics';
import { cleanName } from '../lib/names';
import { Switch } from './common';
import { CategoryIcon } from './icons';
import { Sheet, useSheet } from './Sheet';
import { SlideConfirm } from './SlideConfirm';
import { useToast } from './Toast';

const OpenTxContext = createContext<((tx: TransactionDTO, options?: { split?: boolean }) => void) | null>(null);

/** Abre os detalhes de uma transação de qualquer tela. */
export const useOpenTransaction = () => useContext(OpenTxContext);

const PeekTxContext = createContext<((tx: TransactionDTO) => void) | null>(null);

/** Mostra a prévia de uma transação (segurar a linha). */
export const usePeekTransaction = () => useContext(PeekTxContext);

export function TransactionSheetProvider({ children }: { children: ReactNode }) {
  const sheet = useSheet();
  const [tx, setTx] = useState<TransactionDTO | null>(null);
  const [split, setSplit] = useState(false);
  const [peek, setPeek] = useState<TransactionDTO | null>(null);
  const closePeek = useCallback(() => setPeek(null), []);
  const open = useCallback(
    (t: TransactionDTO, options?: { split?: boolean }) => {
      setTx(t);
      setSplit(!!options?.split);
      sheet.open();
    },
    [sheet.open],
  );
  return (
    <OpenTxContext.Provider value={open}>
      <PeekTxContext.Provider value={setPeek}>{children}</PeekTxContext.Provider>
      {peek && <Peek tx={peek} onClose={closePeek} onOpen={open} />}
      <Sheet state={sheet.state} onClose={sheet.close} title="Transação">
        {tx && <TransactionDetails key={tx.id} tx={tx} startSplit={split} onClose={sheet.close} onChange={setTx} />}
      </Sheet>
    </OpenTxContext.Provider>
  );
}

/** Prévia flutuante: o essencial da transação e os atalhos, sem sair da lista. */
function Peek({ tx, onClose, onOpen }: { tx: TransactionDTO; onClose: () => void; onOpen: (tx: TransactionDTO) => void }) {
  const update = useUpdateTransaction();
  const toast = useToast();
  const card = useRef<HTMLDivElement>(null);
  // O dedo que segurou ainda vai soltar: esse primeiro toque não pode fechar nem escolher nada
  const ready = useRef(false);
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    card.current?.focus();
    const release = () => setTimeout(() => (ready.current = true), 80);
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('pointerup', release);
    window.addEventListener('pointercancel', release);
    window.addEventListener('touchend', release);
    document.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('pointerup', release);
      window.removeEventListener('pointercancel', release);
      window.removeEventListener('touchend', release);
      document.removeEventListener('keydown', onKey);
      previous?.focus?.({ preventScroll: true });
    };
  }, [onClose]);

  const save = (body: { ignored?: boolean; reviewed?: boolean }, message: string) => {
    onClose();
    update.mutate({ id: tx.id, ...body }, { onSuccess: () => toast(message), onError: (e) => toast(`Não salvou: ${e.message}`) });
  };
  const income = tx.amountCents > 0 && !tx.isTransfer;
  return createPortal(
    <div
      className="peek"
      onClickCapture={(e) => {
        if (!ready.current) e.stopPropagation();
      }}
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <div className="peek-card" role="dialog" aria-modal="true" aria-label={`Prévia de ${cleanName(tx.description)}`} ref={card} tabIndex={-1}>
        <div className="stack" style={{ alignItems: 'center', gap: 10, padding: '24px 20px', textAlign: 'center' }}>
          <span className="tile cat" style={{ ...catVars(tx.category?.icon), width: 56, height: 56, borderRadius: 20 }}>
            <CategoryIcon icon={tx.category?.icon} size={26} />
          </span>
          <span style={{ fontSize: 18, fontWeight: 600, overflowWrap: 'anywhere' }}>{cleanName(tx.description)}</span>
          <Money cents={tx.amountCents} sign="auto" style={{ fontSize: 36, fontWeight: 600, lineHeight: 1, color: income ? 'var(--positive)' : undefined }} />
          <span className="small muted">
            {tx.category?.name ?? 'Sem categoria'} · {tx.accountName}
          </span>
          <span className="small muted">
            {fullDate.format(new Date(`${tx.localDate}T00:00:00Z`))}
            {tx.installment ? ` · parcela ${tx.installment.number}/${tx.installment.total}` : ''}
          </span>
          {tx.notes && <span className="small" style={{ overflowWrap: 'anywhere' }}>{tx.notes}</span>}
        </div>
        <div className="list" style={{ borderRadius: 0, borderTop: '1px solid var(--line)', boxShadow: 'none' }}>
          <button
            type="button"
            className="item"
            onClick={() => {
              onClose();
              onOpen(tx);
            }}
          >
            <ChevronRight size={18} aria-hidden="true" />
            <span className="item-title">Abrir detalhes</span>
          </button>
          {!tx.reviewed && (
            <button type="button" className="item" onClick={() => save({ reviewed: true }, 'Marcada como revisada')}>
              <Check size={18} aria-hidden="true" />
              <span className="item-title">Marcar como revisada</span>
            </button>
          )}
          <button type="button" className="item" onClick={() => save({ ignored: !tx.ignored }, tx.ignored ? 'De volta aos totais' : 'Fora dos totais')}>
            <EyeOff size={18} aria-hidden="true" />
            <span className="item-title">{tx.ignored ? 'Contar nos totais' : 'Ignorar nos totais'}</span>
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}

const fullDate = new Intl.DateTimeFormat('pt-BR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

/** Categorias que fazem sentido para o sinal da transação (transferência serve para os dois). */
function categoriesFor(all: CategoryDTO[], amountCents: number) {
  const primary = amountCents < 0 ? 'EXPENSE' : 'INCOME';
  return [...all.filter((c) => c.kind === primary), ...all.filter((c) => c.kind === 'TRANSFER'), ...all.filter((c) => c.kind !== primary && c.kind !== 'TRANSFER')];
}

function TransactionDetails({ tx, startSplit, onClose, onChange }: { tx: TransactionDTO; startSplit: boolean; onClose: () => void; onChange: (t: TransactionDTO) => void }) {
  const toast = useToast();
  const { data: categories = [] } = useCategories();
  const similar = useSimilar(tx.id);
  const recategorize = useRecategorize();
  const update = useUpdateTransaction();
  const remove = useDeleteTransaction();

  const [categoryId, setCategoryId] = useState(tx.category?.id ?? null);
  const [applyToSimilar, setApplyToSimilar] = useState(true);
  const [createRule, setCreateRule] = useState(true);
  const [notes, setNotes] = useState(tx.notes ?? '');
  const [tags, setTags] = useState(tx.tags.join(', '));
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [splitting, setSplitting] = useState(startSplit);

  useEffect(() => setCategoryId(tx.category?.id ?? null), [tx.category?.id]);

  const categoryChanged = categoryId !== (tx.category?.id ?? null);
  // Mesma normalização do servidor (minúsculas, sem repetição) para comparar com o salvo
  const parsedTags = [
    ...new Set(
      tags
        .split(',')
        .map((t) => t.trim().toLowerCase())
        .filter(Boolean),
    ),
  ];
  const notesChanged = notes.trim() !== (tx.notes ?? '') || parsedTags.join(',') !== tx.tags.join(',');
  const similarCount = similar.data?.count ?? 0;
  // Mesma regra da lista: transferência entre contas não é entrada nem gasto
  const income = tx.amountCents > 0 && !tx.isTransfer;

  const saveCategory = () => {
    if (!categoryId) return;
    recategorize.mutate(
      { id: tx.id, categoryId, applyToSimilar: applyToSimilar && similarCount > 0, createRule },
      {
        onSuccess: (r) => {
          onChange(r.transaction);
          const extra = [r.similarUpdated ? `${r.similarUpdated} parecidas` : '', r.ruleCreated ? 'regra salva' : ''].filter(Boolean).join(' · ');
          toast(`Categoria atualizada${extra ? ` (${extra})` : ''}`);
        },
      },
    );
  };

  const saveNotes = () =>
    update.mutate(
      { id: tx.id, notes: notes.trim() || null, tags: parsedTags },
      {
        onSuccess: (t) => {
          onChange(t);
          setNotes(t.notes ?? '');
          setTags(t.tags.join(', '));
          toast('Notas salvas');
        },
      },
    );

  const markReviewed = () =>
    update.mutate(
      { id: tx.id, reviewed: true },
      {
        onSuccess: (t) => {
          onChange(t);
          toast('Marcada como revisada');
        },
      },
    );

  const meta = [
    tx.accountName,
    fullDate.format(new Date(`${tx.localDate}T00:00:00Z`)),
    tx.installment ? `parcela ${tx.installment.number}/${tx.installment.total}` : '',
    tx.status === 'PENDING' ? 'pendente' : '',
  ].filter(Boolean);

  return (
    <>
      <div className="stack" style={{ alignItems: 'center', gap: 6, padding: '4px 0', textAlign: 'center' }}>
        <Money
          cents={tx.amountCents}
          sign="auto"
          style={{ fontSize: 40, fontWeight: 600, lineHeight: 1, color: income ? 'var(--positive)' : tx.isTransfer ? 'var(--ink-2)' : 'var(--ink)' }}
        />
        <span style={{ fontSize: 18, fontWeight: 600 }}>{cleanName(tx.description)}</span>
        <span className="small muted">{meta.join(' · ')}</span>
        {tx.isTransfer && (
          <span className="tag">Transferência: não conta como {tx.amountCents > 0 ? 'entrada' : 'gasto'}</span>
        )}
      </div>

      {tx.description !== cleanName(tx.description) && (
        <span style={{ fontFamily: 'ui-monospace, Menlo, Consolas, monospace', fontSize: 12, color: 'var(--ink-3)', textAlign: 'center', overflowWrap: 'anywhere', marginTop: -8 }}>
          {tx.description}
        </span>
      )}

      <section className="stack" style={{ gap: 10 }} aria-label="Categoria">
        <h3 className="small muted" style={{ margin: 0, fontWeight: 500 }}>
          Categoria
        </h3>
        <div className="row" style={{ flexWrap: 'wrap', gap: 8 }} role="group">
          {categoriesFor(categories, tx.amountCents).map((c) => (
            <button key={c.id} type="button" className="chip cat" style={catVars(c.icon)} aria-pressed={c.id === categoryId} onClick={() => setCategoryId(c.id)}>
              <CategoryIcon icon={c.icon} size={16} />
              {c.name}
            </button>
          ))}
          <NewCategoryChip kind={tx.amountCents < 0 ? 'EXPENSE' : 'INCOME'} onCreated={setCategoryId} />
        </div>

        {categoryChanged && (
          <div className="stack fu" style={{ gap: 4, background: 'var(--fill)', borderRadius: 18, padding: 6 }}>
            {similarCount > 0 && (
              <button type="button" className="item" role="switch" aria-checked={applyToSimilar} onClick={() => setApplyToSimilar((v) => !v)}>
                <span className="item-main">
                  <span className="item-title">Aplicar a {similarCount} parecidas</span>
                  <span className="item-sub">Mesmo estabelecimento, que você não mudou à mão</span>
                </span>
                <Switch checked={applyToSimilar} />
              </button>
            )}
            <button type="button" className="item" role="switch" aria-checked={createRule} onClick={() => setCreateRule((v) => !v)}>
              <span className="item-main">
                <span className="item-title">Sempre usar para este estabelecimento</span>
                <span className="item-sub">Vale para as próximas transações sincronizadas</span>
              </span>
              <Switch checked={createRule} />
            </button>
            <button type="button" className="btn" onClick={saveCategory} disabled={recategorize.isPending}>
              {recategorize.isPending ? 'Salvando…' : 'Salvar categoria'}
            </button>
            {recategorize.error && <p className="small" style={{ color: 'var(--danger)', padding: '0 8px' }}>{recategorize.error.message}</p>}
          </div>
        )}
        {!categoryChanged && similar.data?.rule && (
          <span className="small muted">Regra ativa: este estabelecimento vai sempre para {similar.data.rule.category.name}.</span>
        )}
      </section>

      <section className="stack" style={{ gap: 10 }} aria-label="Como conta">
        {splitting ? (
          <SplitEditor
            tx={tx}
            categories={categories}
            onDone={(t) => {
              if (t) onChange(t);
              setSplitting(false);
            }}
          />
        ) : (
          <div className="list" style={{ background: 'var(--fill)' }}>
            {tx.amountCents < 0 && !tx.isTransfer && (
              <button type="button" className="item" onClick={() => setSplitting(true)}>
                <Split size={18} strokeWidth={1.8} aria-hidden="true" />
                <span className="item-main">
                  <span className="item-title">{tx.split ? 'Dividida em duas categorias' : 'Dividir em duas categorias'}</span>
                  {tx.split && (
                    <span className="item-sub">
                      {tx.split.category.name}: <Money cents={tx.split.cents} /> · {tx.category?.name ?? 'Sem categoria'}: <Money cents={-tx.amountCents - tx.split.cents} />
                    </span>
                  )}
                </span>
                <ChevronRight className="item-chevron" size={18} aria-hidden="true" />
              </button>
            )}
            <button
              type="button"
              className="item"
              role="switch"
              aria-checked={tx.ignored}
              disabled={update.isPending}
              onClick={() => update.mutate({ id: tx.id, ignored: !tx.ignored }, { onSuccess: onChange, onError: (e) => toast(`Não salvou: ${e.message}`) })}
            >
              <EyeOff size={18} strokeWidth={1.8} aria-hidden="true" />
              <span className="item-main">
                <span className="item-title">Ignorar nos totais</span>
                <span className="item-sub">Continua no extrato, mas não conta como gasto ou entrada</span>
              </span>
              <Switch checked={tx.ignored} />
            </button>
          </div>
        )}
      </section>

      <section className="stack" style={{ gap: 10 }} aria-label="Notas e tags">
        <label className="small muted" htmlFor="tx-notes" style={{ fontWeight: 500 }}>
          Notas
        </label>
        <textarea
          id="tx-notes"
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          rows={2}
          maxLength={1000}
          placeholder="Ex.: presente de aniversário"
          style={{ border: 0, borderRadius: 18, background: 'var(--fill)', padding: '14px 16px', fontFamily: 'inherit', fontSize: 16, resize: 'none', outline: 'none' }}
        />
        <label className="small muted" htmlFor="tx-tags" style={{ fontWeight: 500 }}>
          Tags (separadas por vírgula)
        </label>
        <input
          id="tx-tags"
          value={tags}
          onChange={(e) => setTags(e.target.value)}
          placeholder="viagem, trabalho"
          autoCapitalize="none"
          style={{ height: 50, border: 0, borderRadius: 18, background: 'var(--fill)', padding: '0 16px', fontSize: 16, outline: 'none' }}
        />
        {notesChanged && (
          <button type="button" className="btn" onClick={saveNotes} disabled={update.isPending}>
            Salvar notas
          </button>
        )}
      </section>

      <div className="stack" style={{ gap: 4 }}>
        {!tx.reviewed && (
          <button type="button" className="btn btn-2" onClick={markReviewed} disabled={update.isPending}>
            <Check size={18} strokeWidth={2.2} aria-hidden="true" />
            Marcar como revisada
          </button>
        )}
        {tx.manual &&
          (confirmDelete ? (
            <div className="stack" style={{ gap: 4 }}>
              <SlideConfirm
                tone="danger"
                label="Deslize para apagar"
                doneLabel="Apagado"
                busy={remove.isPending}
                failed={remove.isError}
                onConfirm={() =>
                  remove.mutate(tx.id, {
                    onSuccess: () => {
                      toast(`Lançamento de ${formatBRL(Math.abs(tx.amountCents))} apagado`);
                      onClose();
                    },
                  })
                }
              />
              <button type="button" className="btn btn-ghost" onClick={() => setConfirmDelete(false)}>
                Cancelar
              </button>
            </div>
          ) : (
            <button type="button" className="btn btn-danger" onClick={() => setConfirmDelete(true)}>
              Apagar lançamento
            </button>
          ))}
      </div>
    </>
  );
}

const SNAPS = [25, 50, 75];
/** Distância, em pontos percentuais, em que a barra gruda em 25, 50 e 75 */
const SNAP_NEAR = 3;

/** Divide o gasto em duas categorias: barra com paradas em 25/50/75% ou o valor exato. */
function SplitEditor({ tx, categories, onDone }: { tx: TransactionDTO; categories: CategoryDTO[]; onDone: (t?: TransactionDTO) => void }) {
  const total = -tx.amountCents;
  const options = categories.filter((c) => c.kind === 'EXPENSE' && c.id !== tx.category?.id);
  const [categoryId, setCategoryId] = useState(tx.split?.category.id ?? null);
  const [cents, setCents] = useState(tx.split?.cents ?? Math.round(total / 2));
  const [text, setText] = useState(formatAmount(cents));
  const update = useUpdateTransaction();
  const toast = useToast();
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    void root.current?.scrollIntoView({ block: 'center' });
  }, []);

  const second = options.find((c) => c.id === categoryId);
  const valid = cents > 0 && cents < total;
  const set = (value: number) => {
    setCents(value);
    setText(formatAmount(value));
  };
  const onRange = (pct: number) => {
    const snap = SNAPS.find((s) => Math.abs(s - pct) <= SNAP_NEAR);
    const next = Math.round((total * (snap ?? pct)) / 100);
    if (snap && next !== cents) haptic('selection');
    set(Math.max(1, Math.min(total - 1, next)));
  };
  const save = (split: { categoryId: string; cents: number } | null) =>
    update.mutate(
      { id: tx.id, split },
      {
        onSuccess: (t) => {
          toast(split ? 'Gasto dividido' : 'Divisão desfeita');
          onDone(t);
        },
      },
    );

  return (
    <div className="stack fu" ref={root} style={{ gap: 14, background: 'var(--fill)', borderRadius: 20, padding: 16 }}>
      <div className="between">
        <h3 className="item-title" style={{ margin: 0 }}>
          Dividir em duas categorias
        </h3>
        <button type="button" className="link" style={{ padding: '4px 0' }} onClick={() => onDone()}>
          Cancelar
        </button>
      </div>
      {/* A segunda categoria fica à esquerda, do lado em que a barra é pintada com a cor dela */}
      <div className="between" style={{ gap: 12, alignItems: 'flex-end', flexDirection: 'row-reverse' }}>
        <span className="stack" style={{ gap: 4, minWidth: 0, alignItems: 'flex-end' }}>
          <span className="small muted item-title" style={{ fontWeight: 400 }}>
            {tx.category?.name ?? 'Sem categoria'}
          </span>
          <Money cents={Math.max(0, total - cents)} style={{ fontSize: 18, fontWeight: 600 }} />
        </span>
        <label className="stack" style={{ gap: 4, minWidth: 0 }}>
          <span className="small muted">{second?.name ?? 'Escolha a outra'}</span>
          <input
            value={text}
            inputMode="decimal"
            aria-label="Valor da segunda categoria"
            onChange={(e) => {
              setText(e.target.value);
              try {
                setCents(toCents(e.target.value));
              } catch {
                setCents(0);
              }
            }}
            onBlur={() => valid && setText(formatAmount(cents))}
            style={{ width: 120, height: 36, border: 0, borderRadius: 10, background: 'var(--s3)', padding: '0 12px', fontSize: 18, fontWeight: 600, outline: 'none' }}
          />
        </label>
      </div>
      <input
        type="range"
        className="split-range cat"
        min={1}
        max={99}
        value={Math.max(1, Math.min(99, Math.round((cents / total) * 100)))}
        onChange={(e) => onRange(Number(e.target.value))}
        aria-label="Parte da segunda categoria"
        aria-valuetext={formatBRL(Math.max(0, cents))}
        style={{ '--p': `${Math.max(0, Math.min(100, (cents / total) * 100))}%`, ...catVars(second?.icon) } as CSSProperties}
      />
      <div className="row" style={{ gap: 8 }} role="group" aria-label="Partes prontas">
        {SNAPS.map((s) => (
          <button key={s} type="button" className="chip" style={{ flex: 1, background: 'var(--s3)' }} onClick={() => onRange(s)}>
            {s}%
          </button>
        ))}
      </div>
      <div className="row" style={{ flexWrap: 'wrap', gap: 8 }} role="group" aria-label="Segunda categoria">
        {options.map((c) => (
          <button key={c.id} type="button" className="chip cat" style={{ ...catVars(c.icon), ...(c.id === categoryId ? {} : { background: 'var(--s3)' }) }} aria-pressed={c.id === categoryId} onClick={() => setCategoryId(c.id)}>
            <CategoryIcon icon={c.icon} size={16} />
            {c.name}
          </button>
        ))}
      </div>
      {update.error && (
        <p className="small" style={{ color: 'var(--danger)' }}>
          {update.error.message}
        </p>
      )}
      <button type="button" className="btn" disabled={!second || !valid || update.isPending} onClick={() => save({ categoryId: second!.id, cents })}>
        {update.isPending ? 'Salvando…' : 'Salvar divisão'}
      </button>
      {tx.split && (
        <button type="button" className="btn btn-danger" disabled={update.isPending} onClick={() => save(null)}>
          Desfazer divisão
        </button>
      )}
    </div>
  );
}
