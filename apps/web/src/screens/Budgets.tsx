import type { BudgetDTO, BudgetsDTO, BudgetSuggestionDTO, CategoryDTO } from '@financas/shared';
import { daysInMonth, formatAmount, formatBRL, localDate, monthName } from '@financas/shared';
import { ChevronRight, Plus, Sparkles } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { catVars } from '../lib/category-color';
import { Money, usePrivacy } from '../lib/privacy';
import { haptic } from '../lib/haptics';
import { useBudgets, useBudgetSuggestions, useDeleteBudget, useSetBudget } from '../lib/queries';
import { NewCategoryChip } from '../ui/CategoryForm';
import { Ring } from '../ui/charts';
import { ListSkeleton, OfflineBanner, PageHeader, Switch } from '../ui/common';
import { CategoryIcon, CategoryTile } from '../ui/icons';
import { Keypad, useCentsInput } from '../ui/Keypad';
import { Sheet, useSheet } from '../ui/Sheet';
import { useToast } from '../ui/Toast';
import { Goals } from './Goals';

/** Âmbar a partir de 80% do limite, vermelho quando passa; abaixo disso, a cor da categoria. */
const budgetColor = (b: BudgetDTO) => (b.status === 'over' ? 'var(--danger)' : b.pct >= 80 ? 'var(--warn)' : 'var(--cat)');

function BudgetTag({ b }: { b: BudgetDTO }) {
  const { hidden } = usePrivacy();
  if (b.status === 'over') return <span className="tag tag-neg">{hidden ? 'R$ ••••' : formatBRL(b.spentCents - b.limitCents)} acima</span>;
  if (b.pct >= 80) return <span className="tag tag-warn">{Math.round(b.pct)}%</span>;
  return <span className="small muted num">{Math.round(b.pct)}%</span>;
}

/** Total do mês + anéis das categorias mais perto do limite. */
function BudgetSummary({ data }: { data: BudgetsDTO }) {
  const day = Number(localDate(new Date()).slice(8, 10));
  const daysLeft = daysInMonth(data.month) - day;
  const over = data.budgets.filter((b) => b.status === 'over').length;
  const pct = data.totalLimitCents > 0 ? (data.totalSpentCents / data.totalLimitCents) * 100 : 0;
  const month = monthName(data.month);
  const top = [...data.budgets].sort((a, b) => b.pct - a.pct).slice(0, 4);
  return (
    <section className="card-lg stack fu" style={{ gap: 14 }} aria-label="Resumo dos orçamentos">
      <div className="between">
        <span className="small muted">
          {month.charAt(0).toUpperCase() + month.slice(1)} · {daysLeft === 0 ? 'último dia' : daysLeft === 1 ? '1 dia restante' : `${daysLeft} dias restantes`}
        </span>
        {over > 0 && (
          <span className="tag tag-neg">
            {over} {over === 1 ? 'estourado' : 'estourados'}
          </span>
        )}
      </div>
      <span>
        <Money cents={data.totalSpentCents} style={{ fontSize: 24, fontWeight: 600 }} />{' '}
        <span className="small muted">
          de <Money cents={data.totalLimitCents} />
        </span>
      </span>
      <div className="track" role="progressbar" aria-label="Total dos orçamentos" aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100}>
        <div className="gx" style={{ width: `${Math.min(100, pct)}%`, background: pct > 100 ? 'var(--danger)' : pct >= 80 ? 'var(--warn)' : undefined }} />
      </div>
      {top.length > 1 && (
        <div style={{ display: 'grid', gridTemplateColumns: `repeat(${top.length}, minmax(0, 1fr))`, gap: 8 }}>
          {top.map((b) => (
            <span key={b.categoryId} className="stack cat" style={{ ...catVars(b.icon), alignItems: 'center', gap: 6, minWidth: 0 }}>
              <Ring pct={b.pct} color={budgetColor(b)} label={b.name} />
              <span className="muted" style={{ fontSize: 12, maxWidth: '100%', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {b.name}
              </span>
            </span>
          ))}
        </div>
      )}
    </section>
  );
}

export function Budgets() {
  const { data, error } = useBudgets();
  const sheet = useSheet();
  const suggest = useSheet();
  const suggestions = useBudgetSuggestions(!!data?.available.length).data ?? [];
  const [editing, setEditing] = useState<BudgetDTO | null>(null);

  const openNew = () => {
    setEditing(null);
    sheet.open();
  };
  const openEdit = (b: BudgetDTO) => {
    setEditing(b);
    sheet.open();
  };

  return (
    <main className="page">
      <PageHeader title="Orçamentos" back="/analise" />
      <OfflineBanner />

      {error && !data && <p className="muted">Não foi possível carregar. {error.message}</p>}

      {!data && !error && <ListSkeleton />}
      {data && data.budgets.length === 0 && (
        <div className="card-lg empty fu">
          <span style={{ color: 'var(--ink)', fontWeight: 600 }}>Nenhum orçamento ainda</span>
          <span className="small">Defina um limite mensal por categoria e acompanhe o quanto já foi gasto.</span>
        </div>
      )}

      {data && data.budgets.length > 0 && (
        <>
          <BudgetSummary data={data} />
          <div className="section-title">
            <h2 className="h2">Por categoria</h2>
            <span className="small muted">
              {data.budgets.length} {data.budgets.length === 1 ? 'orçamento' : 'orçamentos'}
            </span>
          </div>
          <div className="list fu">
            {data.budgets.map((b, i) => (
              <button
                key={b.categoryId}
                type="button"
                className="item cat"
                onClick={() => openEdit(b)}
                style={{ ...catVars(b.icon), flexWrap: 'wrap', rowGap: 12, padding: '14px 16px' }}
                aria-label={`${b.name}: editar orçamento`}
              >
                <CategoryTile icon={b.icon} />
                <span className="item-main" style={{ gap: 2 }}>
                  <span className="item-title">{b.name}</span>
                  <span className="small muted">
                    <Money cents={b.spentCents} style={{ color: 'var(--ink)', fontWeight: 500 }} /> de <Money cents={b.limitCents} />
                  </span>
                </span>
                <BudgetTag b={b} />
                <div className="track" style={{ width: '100%', height: 6 }}>
                  <div className="gx" style={{ width: `${Math.min(100, b.pct)}%`, background: budgetColor(b), animationDelay: `${200 + i * 40}ms` }} />
                </div>
                {b.status !== 'over' && b.projectedCents > b.limitCents && (
                  <span className="small muted" style={{ width: '100%' }}>
                    No ritmo atual: <Money cents={b.projectedCents} /> até o fim do mês
                  </span>
                )}
              </button>
            ))}
          </div>
        </>
      )}

      {suggestions.length > 0 && (
        <button type="button" className={data?.budgets.length ? 'card row press fu' : 'btn fu'} style={data?.budgets.length ? { gap: 12, textAlign: 'left' } : undefined} onClick={suggest.open}>
          <Sparkles size={18} strokeWidth={1.8} aria-hidden="true" />
          {data?.budgets.length ? (
            <>
              <span className="item-main">
                <span className="item-title">
                  {suggestions.length === 1 ? '1 orçamento sugerido' : `${suggestions.length} orçamentos sugeridos`}
                </span>
                <span className="item-sub">Pela sua média dos últimos meses</span>
              </span>
              <ChevronRight className="item-chevron" size={18} aria-hidden="true" />
            </>
          ) : (
            'Sugerir pela minha média'
          )}
        </button>
      )}

      {data && data.available.length > 0 && (
        <button type="button" className="btn fu" onClick={openNew} style={data.budgets.length > 0 || suggestions.length > 0 ? { background: 'var(--fill)', color: 'var(--ink)' } : undefined}>
          <Plus size={20} strokeWidth={2} aria-hidden="true" />
          Novo orçamento
        </button>
      )}

      <Goals />

      <SuggestSheet state={suggest.state} onClose={suggest.close} items={suggestions} />
      <BudgetSheet state={sheet.state} onClose={sheet.close} editing={editing} available={data?.available ?? []} />
    </main>
  );
}

/** Cria vários orçamentos de uma vez a partir da média de gasto de cada categoria. */
function SuggestSheet({ state, onClose, items }: { state: 'closed' | 'open' | 'closing'; onClose: () => void; items: BudgetSuggestionDTO[] }) {
  // Guarda a lista da abertura: ela encolhe no servidor conforme os orçamentos são criados
  const [list, setList] = useState(items);
  const [off, setOff] = useState<Set<string>>(new Set());
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const save = useSetBudget();
  const toast = useToast();
  useEffect(() => {
    if (state !== 'open') return;
    setList(items);
    setOff(new Set());
    setError(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state]);
  const on = list.filter((s) => !off.has(s.categoryId));

  const create = async () => {
    setBusy(true);
    setError(null);
    try {
      for (const s of on) await save.mutateAsync({ categoryId: s.categoryId, limitCents: s.suggestedCents });
      haptic('success');
      toast(on.length === 1 ? '1 orçamento criado' : `${on.length} orçamentos criados`);
      onClose();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet state={state} onClose={onClose} title="Orçamentos sugeridos">
      <p className="small muted">Limites mensais um pouco acima da sua média. Dá para mudar cada um depois.</p>
      <div className="list" style={{ background: 'var(--fill)', flexShrink: 0 }}>
        {list.map((s, i) => {
          const checked = !off.has(s.categoryId);
          return (
            <button
              key={s.categoryId}
              type="button"
              className="item fu"
              role="switch"
              aria-checked={checked}
              style={{ animationDelay: `${i * 40}ms` }}
              onClick={() =>
                setOff((o) => {
                  const next = new Set(o);
                  if (!next.delete(s.categoryId)) next.add(s.categoryId);
                  return next;
                })
              }
            >
              <CategoryTile icon={s.icon} />
              <span className="item-main">
                <span className="item-title">{s.name}</span>
                <span className="item-sub">
                  Média <Money cents={s.averageCents} />
                </span>
              </span>
              <Money cents={s.suggestedCents} className="item-amt" />
              <Switch checked={checked} />
            </button>
          );
        })}
      </div>
      {error && (
        <p className="small" style={{ color: 'var(--danger)' }}>
          {error}
        </p>
      )}
      <button type="button" className="btn" style={{ flexShrink: 0 }} disabled={!on.length || busy} onClick={() => void create()}>
        {busy ? 'Criando…' : on.length === 1 ? 'Criar 1 orçamento' : `Criar ${on.length} orçamentos`}
      </button>
    </Sheet>
  );
}

function BudgetSheet({
  state,
  onClose,
  editing,
  available,
}: {
  state: 'closed' | 'open' | 'closing';
  onClose: () => void;
  editing: BudgetDTO | null;
  available: CategoryDTO[];
}) {
  const { cents, setCents, press } = useCentsInput();
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const save = useSetBudget();
  const remove = useDeleteBudget();
  const toast = useToast();

  useEffect(() => {
    if (state !== 'open') return;
    setCents(editing?.limitCents ?? 0);
    setCategoryId(editing?.categoryId ?? available[0]?.id ?? null);
    save.reset();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state]);

  const name = editing?.name ?? available.find((c) => c.id === categoryId)?.name ?? '';
  const submit = () => {
    if (!cents || !categoryId) return;
    save.mutate(
      { categoryId, limitCents: cents },
      {
        onSuccess: () => {
          toast(`Orçamento de ${name} salvo`);
          onClose();
        },
      },
    );
  };

  return (
    <Sheet state={state} onClose={onClose} title={editing ? editing.name : 'Novo orçamento'}>
      <div className="stack" style={{ alignItems: 'center', gap: 6, padding: '8px 0' }}>
        <span className="num" style={{ fontSize: 52, fontWeight: 600, lineHeight: 1, color: cents ? 'var(--ink)' : 'var(--ink-4)' }} aria-live="polite">
          <span style={{ fontSize: 24, marginRight: 6, color: 'var(--ink-3)' }}>R$</span>
          {formatAmount(cents)}
        </span>
        <span className="small muted">Limite mensal{name ? ` · ${name}` : ''}</span>
        {editing && (
          <Link to={`/transacoes?categoryId=${editing.categoryId}&period=month`} className="link row" style={{ gap: 2, marginTop: 4 }}>
            Ver gastos do mês
            <ChevronRight size={14} aria-hidden="true" />
          </Link>
        )}
      </div>

      {!editing && (
        <div className="chips" role="group" aria-label="Categoria">
          {available.map((c) => (
            <button key={c.id} type="button" className="chip cat" style={catVars(c.icon)} aria-pressed={c.id === categoryId} onClick={() => setCategoryId(c.id)}>
              <CategoryIcon icon={c.icon} size={16} />
              {c.name}
            </button>
          ))}
          <NewCategoryChip kind="EXPENSE" onCreated={setCategoryId} />
        </div>
      )}

      <Keypad onPress={press} />

      {save.error && (
        <p className="small" style={{ color: 'var(--danger)', textAlign: 'center' }}>
          {save.error.message}
        </p>
      )}
      <div className="stack" style={{ gap: 4 }}>
        <button type="button" className="btn" onClick={submit} disabled={!cents || !categoryId || save.isPending}>
          {save.isPending ? 'Salvando…' : 'Salvar limite'}
        </button>
        {editing && (
          <button
            type="button"
            className="btn btn-danger"
            disabled={remove.isPending}
            onClick={() =>
              remove.mutate(editing.categoryId, {
                onSuccess: () => {
                  toast(`Orçamento de ${editing.name} removido`);
                  onClose();
                },
              })
            }
          >
            Remover orçamento
          </button>
        )}
      </div>
    </Sheet>
  );
}
