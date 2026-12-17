import type { GoalDTO } from '@financas/shared';
import { formatAmount, formatBRL, toCents } from '@financas/shared';
import { Plus, Target, Trash2 } from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent, type PointerEvent } from 'react';
import { haptic } from '../lib/haptics';
import { Money, reducedMotion, usePrivacy } from '../lib/privacy';
import { useGoalAction, useGoals } from '../lib/queries';
import { Ring } from '../ui/charts';
import { AmountDisplay, Keypad, useCentsInput, useShake } from '../ui/Keypad';
import { Sheet, useSheet } from '../ui/Sheet';
import { SlideConfirm } from '../ui/SlideConfirm';
import { useToast } from '../ui/Toast';

const monthYear = new Intl.DateTimeFormat('pt-BR', { month: 'short', year: 'numeric', timeZone: 'UTC' });
const dayMonth = new Intl.DateTimeFormat('pt-BR', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const fmtMonth = (ymd: string) => monthYear.format(new Date(`${ymd}T12:00:00Z`)).replace('.', '').replace(' de ', '/');
const fmtDay = (ymd: string) => dayMonth.format(new Date(`${ymd}T12:00:00Z`)).replace('.', '').replace(' de ', ' ');

const STATUS: Record<GoalDTO['status'], { label: string; cls: string }> = {
  done: { label: 'Concluída', cls: 'tag-pos' },
  'on-track': { label: 'No ritmo', cls: 'tag-pos' },
  behind: { label: 'Abaixo do ritmo', cls: 'tag-warn' },
  late: { label: 'Prazo passou', cls: 'tag-neg' },
  'no-deadline': { label: 'Sem prazo', cls: '' },
  new: { label: 'Comece a guardar', cls: '' },
};

function goalHint(g: GoalDTO, hidden: boolean) {
  const m = (c: number) => (hidden ? 'R$ ••••' : formatBRL(c));
  if (g.status === 'done') return 'Meta atingida 🎉';
  if (g.status === 'no-deadline') return `Faltam ${m(g.remainingCents)}`;
  if (g.status === 'late') return `Faltam ${m(g.remainingCents)} · o prazo era ${fmtMonth(g.deadline!)}`;
  return `Guarde ${m(g.perMonthCents!)}/mês até ${fmtMonth(g.deadline!)}`;
}

/** Seção de metas de economia (aba Orçamentos). */
export function Goals() {
  const { data } = useGoals();
  const { hidden } = usePrivacy();
  const detail = useSheet();
  const form = useSheet();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [editing, setEditing] = useState<GoalDTO | null>(null);
  const selected = data?.find((g) => g.id === selectedId) ?? null;

  return (
    <section className="stack" style={{ gap: 12 }} aria-label="Metas">
      <div className="section-title">
        <h2 className="h2">Metas</h2>
      </div>
      {data && data.length === 0 && (
        <div className="card-lg empty fu">
          <Target size={32} strokeWidth={1.5} aria-hidden="true" />
          <span style={{ color: 'var(--ink)', fontWeight: 600 }}>Nenhuma meta ainda</span>
          <span className="small">Viagem, reserva de emergência, um celular novo… defina o valor e o prazo.</span>
        </div>
      )}
      {data?.map((g, i) => (
        <button
          key={g.id}
          type="button"
          className="card stack fu press"
          style={{ gap: 12, padding: 18, textAlign: 'left', animationDelay: `${i * 70}ms` }}
          onClick={() => {
            setSelectedId(g.id);
            detail.open();
          }}
          aria-label={`${g.name}: abrir meta`}
        >
          <div className="row" style={{ gap: 12, width: '100%' }}>
            <div className="tile tile-sm">
              <Target size={18} strokeWidth={1.8} aria-hidden="true" />
            </div>
            <div className="item-main" style={{ gap: 2 }}>
              <span className="item-title">{g.name}</span>
              <span className="small muted">
                <Money cents={g.savedCents} /> de <Money cents={g.targetCents} />
              </span>
            </div>
            <span className={`tag ${STATUS[g.status].cls}`}>{STATUS[g.status].label}</span>
          </div>
          <div className="track" style={{ width: '100%' }} role="progressbar" aria-valuenow={Math.round(g.pct)} aria-valuemin={0} aria-valuemax={100} aria-label={`${g.name}: ${Math.round(g.pct)}%`}>
            <div className="gx" style={{ width: `${g.pct}%` }} />
          </div>
          <span className="small muted">{goalHint(g, hidden)}</span>
        </button>
      ))}
      <button
        type="button"
        className="btn fu"
        style={{ background: 'var(--fill)', color: 'var(--ink)' }}
        onClick={() => {
          setEditing(null);
          form.open();
        }}
      >
        <Plus size={20} strokeWidth={2} aria-hidden="true" />
        Nova meta
      </button>

      <Sheet state={detail.state} onClose={detail.close} title={selected?.name ?? 'Meta'}>
        {selected && (
          <GoalDetail
            goal={selected}
            onEdit={() => {
              setEditing(selected);
              detail.close();
              form.open();
            }}
          />
        )}
      </Sheet>
      <Sheet state={form.state} onClose={form.close} title={editing ? 'Editar meta' : 'Nova meta'}>
        <GoalForm key={editing?.id ?? 'new'} goal={editing} onDone={form.close} />
      </Sheet>
    </section>
  );
}

/** Distância do centro da meta em que a moeda cai dentro */
const DROP_PX = 72;

function GoalDetail({ goal, onEdit }: { goal: GoalDTO; onEdit: () => void }) {
  const [kind, setKind] = useState<'deposit' | 'withdraw'>('deposit');
  const { cents, setCents, press } = useCentsInput();
  const action = useGoalAction();
  const toast = useToast();
  const { hidden } = usePrivacy();
  const amount = useShake<HTMLDivElement>();
  const jar = useRef<HTMLDivElement>(null);
  const coin = useRef<HTMLButtonElement>(null);
  const grab = useRef<{ x: number; y: number } | null>(null);
  const dragged = useRef(false);
  const [over, setOver] = useState(false);
  const [busy, setBusy] = useState(false);

  /** Do centro da moeda (parada) ao centro da meta */
  const toJar = () => {
    const a = jar.current!.getBoundingClientRect();
    const b = coin.current!.getBoundingClientRect();
    return { x: a.left + a.width / 2 - (b.left + b.width / 2), y: a.top + a.height / 2 - (b.top + b.height / 2) };
  };
  const place = (x: number, y: number, animate: boolean) => {
    if (!coin.current) return;
    coin.current.style.transition = animate ? 'translate 0.415s cubic-bezier(0.2, 0.9, 0.3, 1.2)' : 'none';
    coin.current.style.translate = x || y ? `${x}px ${y}px` : '';
  };
  /** A moeda cai na meta e só então o valor é guardado */
  const drop = async () => {
    if (busy) return;
    setBusy(true);
    if (coin.current && jar.current && !reducedMotion()) {
      const d = toJar();
      await coin.current
        .animate([{ transform: 'none' }, { transform: `translate(${d.x}px, ${d.y}px) scale(0.4)`, opacity: 0.2 }], { duration: 415, easing: 'cubic-bezier(0.4, 0, 0.6, 1)' })
        .finished.catch(() => {});
      jar.current?.animate([{ scale: 1 }, { scale: 1.12 }, { scale: 1 }], { duration: 270, easing: 'ease-out' });
    }
    haptic('success');
    submit();
  };
  const onCoinMove = (e: PointerEvent) => {
    const g = grab.current;
    if (!g) return;
    const x = e.clientX - g.x;
    const y = e.clientY - g.y;
    if (Math.hypot(x, y) > 6) dragged.current = true;
    place(x, y, false);
    const d = toJar();
    const near = Math.hypot(d.x, d.y) < DROP_PX;
    if (near && !over) haptic('selection');
    setOver(near);
  };
  const onCoinUp = (e: PointerEvent) => {
    if (!grab.current) return;
    grab.current = null;
    setOver(false);
    const d = toJar();
    if (e.type === 'pointerup' && dragged.current && Math.hypot(d.x, d.y) < DROP_PX) void drop();
    else place(0, 0, true);
  };

  const submit = () =>
    action.mutate(
      { type: 'contribute', id: goal.id, amountCents: cents, kind },
      {
        onSuccess: () => {
          toast(kind === 'deposit' ? `${formatBRL(cents)} guardados em ${goal.name}` : `${formatBRL(cents)} retirados de ${goal.name}`);
          setCents(0);
        },
        onSettled: () => {
          setBusy(false);
          place(0, 0, false);
        },
      },
    );

  return (
    <>
      <div className="stack" style={{ alignItems: 'center', gap: 6 }}>
        <div ref={jar} className="jar" data-over={over}>
          <Ring pct={goal.pct} color="var(--pos)" size={88} label="Progresso da meta" />
        </div>
        <span className="small muted" style={{ marginTop: 4 }}>
          Guardado
        </span>
        <Money cents={goal.savedCents} style={{ fontSize: 24, fontWeight: 600, lineHeight: 1 }} />
        <span className="small muted">
          de <Money cents={goal.targetCents} /> · {goalHint(goal, hidden)}
        </span>
      </div>

      <div className="segmented" role="group" aria-label="Tipo de movimento">
        <div className="seg-i" style={{ width: 'calc(50% - 4px)', transform: kind === 'deposit' ? 'none' : 'translateX(100%)' }} />
        <button type="button" className="seg" aria-pressed={kind === 'deposit'} onClick={() => setKind('deposit')}>
          Guardar
        </button>
        <button type="button" className="seg" aria-pressed={kind === 'withdraw'} onClick={() => setKind('withdraw')}>
          Retirar
        </button>
      </div>
      <div ref={amount.ref} className="stack" style={{ alignItems: 'center', position: 'relative', minHeight: 56, justifyContent: 'center' }}>
        <AmountDisplay cents={cents} />
        {kind === 'deposit' && cents > 0 && (
          <button
            ref={coin}
            type="button"
            className="coin"
            aria-label={`Guardar ${formatBRL(cents)}`}
            disabled={busy}
            onPointerDown={(e) => {
              if (busy) return;
              dragged.current = false;
              grab.current = { x: e.clientX, y: e.clientY };
              e.currentTarget.setPointerCapture(e.pointerId);
            }}
            onPointerMove={onCoinMove}
            onPointerUp={onCoinUp}
            onPointerCancel={onCoinUp}
            onClick={() => !dragged.current && void drop()}
          >
            R$
          </button>
        )}
      </div>
      {kind === 'deposit' && cents > 0 && (
        <span className="small muted" style={{ textAlign: 'center', marginTop: -10 }}>
          Arraste a moeda até a meta ou toque em Guardar
        </span>
      )}
      <Keypad onPress={press} />
      {action.error && <p className="small" style={{ color: 'var(--danger)', textAlign: 'center' }}>{action.error.message}</p>}
      {kind === 'deposit' ? (
        <button type="button" className="btn" disabled={busy || action.isPending} onClick={() => (cents ? void drop() : amount.shake())}>
          Guardar
        </button>
      ) : (
        <SlideConfirm
          label="Deslize para retirar"
          doneLabel="Retirado"
          busy={action.isPending}
          failed={action.isError}
          validate={() => {
            if (!cents) amount.shake();
            return cents > 0;
          }}
          onConfirm={submit}
        />
      )}

      {goal.contributions.length > 0 && (
        <section className="stack" style={{ gap: 6 }} aria-label="Histórico">
          <h3 className="small muted" style={{ margin: 0, fontWeight: 500 }}>
            Histórico
          </h3>
          {goal.contributions.slice(0, 10).map((c) => (
            <div key={c.id} className="row" style={{ gap: 10, padding: '6px 0' }}>
              <span className="item-main small">{fmtDay(c.localDate)}</span>
              <Money cents={c.amountCents} sign="auto" className="small" style={{ fontWeight: 600, color: c.amountCents > 0 ? 'var(--positive)' : 'var(--ink)' }} />
              <button
                type="button"
                className="round-btn press"
                style={{ background: 'var(--fill)', width: 36, height: 36 }}
                aria-label="Desfazer este movimento"
                onClick={() => action.mutate({ type: 'undo', id: goal.id, contributionId: c.id })}
              >
                <Trash2 size={16} aria-hidden="true" />
              </button>
            </div>
          ))}
        </section>
      )}
      <button type="button" className="btn btn-ghost" onClick={onEdit}>
        Editar meta
      </button>
    </>
  );
}

function GoalForm({ goal, onDone }: { goal: GoalDTO | null; onDone: () => void }) {
  const [name, setName] = useState(goal?.name ?? '');
  const [target, setTarget] = useState(goal ? formatAmount(goal.targetCents) : '');
  const [hasDeadline, setHasDeadline] = useState(goal ? !!goal.deadline : true);
  const [deadline, setDeadline] = useState(goal?.deadline ?? '');
  const [error, setError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const action = useGoalAction();
  const toast = useToast();
  useEffect(() => setError(null), [name, target, deadline]);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    let targetCents: number;
    try {
      targetCents = toCents(target);
    } catch {
      return setError('Valor inválido');
    }
    if (targetCents <= 0) return setError('Valor inválido');
    if (hasDeadline && !deadline) return setError('Escolha a data do prazo');
    action.mutate(
      { type: 'save', id: goal?.id, name: name.trim(), targetCents, deadline: hasDeadline ? deadline : null },
      {
        onSuccess: () => {
          toast(goal ? 'Meta atualizada' : 'Meta criada');
          onDone();
        },
      },
    );
  };

  const input = { height: 50, border: 0, borderRadius: 16, background: 'var(--fill)', padding: '0 16px', fontSize: 16, outline: 'none', width: '100%' } as const;
  return (
    <form onSubmit={submit} className="stack" style={{ gap: 14 }}>
      <label className="stack small muted" style={{ gap: 6 }}>
        Nome
        <input value={name} onChange={(e) => setName(e.target.value)} required maxLength={60} placeholder="Ex.: Viagem de férias" style={input} />
      </label>
      <label className="stack small muted" style={{ gap: 6 }}>
        Valor da meta
        <input value={target} onChange={(e) => setTarget(e.target.value)} inputMode="decimal" required placeholder="0,00" style={input} />
      </label>
      <div className="segmented" role="group" aria-label="Prazo">
        <div className="seg-i" style={{ width: 'calc(50% - 4px)', transform: hasDeadline ? 'none' : 'translateX(100%)' }} />
        <button type="button" className="seg" aria-pressed={hasDeadline} onClick={() => setHasDeadline(true)}>
          Com prazo
        </button>
        <button type="button" className="seg" aria-pressed={!hasDeadline} onClick={() => setHasDeadline(false)}>
          Sem prazo
        </button>
      </div>
      {hasDeadline && (
        <label className="stack small muted" style={{ gap: 6 }}>
          Até quando
          <input type="date" value={deadline} onChange={(e) => setDeadline(e.target.value)} style={input} />
        </label>
      )}
      {(error || action.error) && <p className="small" style={{ color: 'var(--danger)' }}>{error ?? action.error!.message}</p>}
      <div className="stack" style={{ gap: 4 }}>
        <button type="submit" className="btn" disabled={!name.trim() || action.isPending}>
          {goal ? 'Salvar' : 'Criar meta'}
        </button>
        {goal &&
          (confirmDelete ? (
            <SlideConfirm
              tone="danger"
              label="Deslize para excluir"
              doneLabel="Excluída"
              busy={action.isPending}
              failed={action.isError}
              onConfirm={() => action.mutate({ type: 'delete', id: goal.id }, { onSuccess: () => { toast('Meta excluída'); onDone(); } })}
            />
          ) : (
            <button type="button" className="btn btn-danger" onClick={() => setConfirmDelete(true)}>
              Excluir meta
            </button>
          ))}
      </div>
    </form>
  );
}
