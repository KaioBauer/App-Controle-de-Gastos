import { addDays, formatBRL, localDate } from '@financas/shared';
import { CalendarDays, Tag } from 'lucide-react';
import { useEffect, useState } from 'react';
import { catVars } from '../lib/category-color';
import { haptic } from '../lib/haptics';
import { useCategories, useCreateTransaction } from '../lib/queries';
import { NewCategoryChip } from './CategoryForm';
import { CategoryIcon } from './icons';
import { AmountDisplay, Keypad, useCentsInput, useShake } from './Keypad';
import { Sheet } from './Sheet';
import { SlideConfirm } from './SlideConfirm';
import { useToast } from './Toast';

const dayMonth = new Intl.DateTimeFormat('pt-BR', { day: 'numeric', month: 'short', timeZone: 'UTC' });

/** Acima disto o lançamento pede o gesto de confirmar: um zero a mais passa despercebido */
export const BIG_CENTS = 100_000;

interface Props {
  initialKind?: 'expense' | 'income';
  state: 'closed' | 'open' | 'closing';
  onClose: () => void;
  onSaved?: () => void;
}

/** Lançamento manual (dinheiro em espécie): gasto ou entrada, com teclado numérico. */
export function NewExpenseSheet({ state, onClose, onSaved, initialKind = 'expense' }: Props) {
  const { data: categories } = useCategories();
  const [kind, setKind] = useState<'expense' | 'income'>('expense');
  const kindCats = categories?.filter((c) => c.kind === (kind === 'expense' ? 'EXPENSE' : 'INCOME')) ?? [];
  const { cents, setCents, press } = useCentsInput();
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const [day, setDay] = useState(() => localDate(new Date()));
  const [description, setDescription] = useState('');
  const create = useCreateTransaction();
  const toast = useToast();
  const amount = useShake<HTMLSpanElement>();

  // Cada abertura começa do zero
  useEffect(() => {
    if (state === 'open') {
      setCents(0);
      setKind(initialKind);
      setCategoryId(null);
      setDay(localDate(new Date()));
      setDescription('');
      create.reset();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state]);

  const selected = kindCats.find((c) => c.id === categoryId) ?? kindCats[0];

  const today = localDate(new Date());
  const short = dayMonth.format(new Date(`${day}T12:00:00Z`)).replace('.', '').replace(' de ', ' ');
  const dayLabel = day === today ? `Hoje, ${short}` : day === addDays(today, -1) ? `Ontem, ${short}` : short;

  const save = () => {
    if (!cents) return amount.shake();
    if (!selected) return;
    create.mutate(
      { amountCents: cents, categoryId: selected.id, kind, localDate: day, description: description.trim() || undefined },
      {
        onSuccess: () => {
          haptic('success');
          toast(kind === 'expense' ? `Gasto de ${formatBRL(cents)} adicionado` : `Entrada de ${formatBRL(cents)} adicionada`);
          onClose();
          onSaved?.();
        },
      },
    );
  };

  return (
    <Sheet state={state} onClose={onClose} title={kind === 'expense' ? 'Novo gasto' : 'Nova entrada'}>
      <div className="segmented" role="group" aria-label="Tipo">
        <div className="seg-i" style={{ width: 'calc(50% - 4px)', transform: kind === 'income' ? 'translateX(100%)' : 'none' }} />
        {(['expense', 'income'] as const).map((k) => (
          <button
            key={k}
            type="button"
            className="seg"
            aria-pressed={kind === k}
            onClick={() => {
              setKind(k);
              setCategoryId(null);
            }}
          >
            {k === 'expense' ? 'Gasto' : 'Entrada'}
          </button>
        ))}
      </div>
      <div className="stack" style={{ alignItems: 'center', gap: 6, padding: '8px 0' }}>
        <span ref={amount.ref}>
          <AmountDisplay cents={cents} caret style={kind === 'income' && cents ? { color: 'var(--positive)' } : undefined} />
        </span>
        {/* O seletor de data do sistema fica por cima do chip, invisível */}
        <label className="chip row" style={{ gap: 6, position: 'relative', marginTop: 8 }}>
          <CalendarDays size={16} strokeWidth={1.8} aria-hidden="true" />
          {dayLabel}
          <input
            type="date"
            aria-label="Data"
            value={day}
            max={today}
            onChange={(e) => setDay(e.target.value || today)}
            onClick={(e) => e.currentTarget.showPicker?.()}
            style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', opacity: 0, border: 0 }}
          />
        </label>
      </div>

      <div className="chips" role="group" aria-label="Categoria">
        {kindCats.map((c) => (
          <button key={c.id} type="button" className="chip cat" style={catVars(c.icon)} aria-pressed={c.id === selected?.id} onClick={() => setCategoryId(c.id)}>
            <CategoryIcon icon={c.icon} size={16} />
            {c.name}
          </button>
        ))}
        <NewCategoryChip kind={kind === 'expense' ? 'EXPENSE' : 'INCOME'} onCreated={setCategoryId} />
      </div>

      <label className="search" style={{ background: 'var(--fill)', flexShrink: 0 }}>
        <Tag size={16} strokeWidth={1.8} aria-hidden="true" />
        <input
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          maxLength={200}
          placeholder={kind === 'expense' ? 'Onde foi? (opcional)' : 'De onde veio? (opcional)'}
          aria-label="Descrição"
          enterKeyHint="done"
        />
      </label>

      <Keypad onPress={press} />

      {create.error && (
        <p className="small" style={{ color: 'var(--danger)', textAlign: 'center' }}>
          {create.error.message}
        </p>
      )}
      {cents > BIG_CENTS ? (
        <SlideConfirm
          label={kind === 'expense' ? 'Deslize para adicionar o gasto' : 'Deslize para adicionar a entrada'}
          doneLabel="Adicionado"
          busy={create.isPending}
          failed={create.isError}
          disabled={!selected}
          onConfirm={save}
        />
      ) : (
        <button type="button" className="btn" onClick={save} disabled={!selected || create.isPending}>
          {create.isPending ? 'Salvando…' : kind === 'expense' ? 'Adicionar gasto' : 'Adicionar entrada'}
        </button>
      )}
    </Sheet>
  );
}
