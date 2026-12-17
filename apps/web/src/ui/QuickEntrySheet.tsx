import { addDays, formatBRL, localDate } from '@financas/shared';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { catVars } from '../lib/category-color';
import { haptic } from '../lib/haptics';
import { Money } from '../lib/privacy';
import { useCategories, useCreateTransaction } from '../lib/queries';
import { parseQuick } from '../lib/quick';
import { CategoryIcon, CategoryTile } from './icons';
import { BIG_CENTS } from './NewExpenseSheet';
import { Sheet } from './Sheet';
import { SlideConfirm } from './SlideConfirm';
import { useToast } from './Toast';

const dayMonth = new Intl.DateTimeFormat('pt-BR', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });

/** Lançar escrevendo (ou ditando pelo microfone do teclado): "53,90 posto ontem". */
export function QuickEntrySheet({ state, onClose, onSaved }: { state: 'closed' | 'open' | 'closing'; onClose: () => void; onSaved?: () => void }) {
  const { data: categories = [] } = useCategories();
  const [text, setText] = useState('');
  const [picked, setPicked] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const create = useCreateTransaction();
  const toast = useToast();

  useEffect(() => {
    if (state !== 'open') return;
    setText('');
    setPicked(null);
    create.reset();
    input.current?.focus();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state]);

  const today = localDate(new Date());
  const entry = parseQuick(text, categories, today);
  const options = categories.filter((c) => c.kind === (entry?.kind === 'income' ? 'INCOME' : 'EXPENSE'));
  const category = options.find((c) => c.id === picked) ?? options.find((c) => c.id === entry?.categoryId);
  const when = entry && (entry.localDate === today ? 'Hoje' : entry.localDate === addDays(today, -1) ? 'Ontem' : dayMonth.format(new Date(`${entry.localDate}T12:00:00Z`)).replace(/\./g, ''));

  const big = !!entry && entry.cents > BIG_CENTS;
  const save = () => {
    if (!entry || !category) return;
    create.mutate(
      { amountCents: entry.cents, kind: entry.kind, categoryId: category.id, localDate: entry.localDate, description: entry.description || undefined },
      {
        onSuccess: () => {
          haptic('success');
          toast(entry.kind === 'expense' ? `Gasto de ${formatBRL(entry.cents)} adicionado` : `Entrada de ${formatBRL(entry.cents)} adicionada`);
          onClose();
          onSaved?.();
        },
      },
    );
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    // Valor alto só entra pelo gesto de confirmar
    if (!big) save();
  };

  return (
    <Sheet state={state} onClose={onClose} title="Lançar rápido">
      <form onSubmit={submit} className="stack" style={{ gap: 18 }}>
        <label className="search" style={{ background: 'var(--fill)', height: 56 }}>
          <span className="visually-hidden">O que foi?</span>
          <input
            ref={input}
            value={text}
            onChange={(e) => setText(e.target.value)}
            maxLength={120}
            placeholder="53,90 posto ontem"
            enterKeyHint="done"
            autoComplete="off"
          />
        </label>

        {entry && category ? (
          <>
            <div className="stack" style={{ gap: 10 }} aria-live="polite">
              <h3 className="overline">O Kaixa entendeu</h3>
              <div className="row" style={{ gap: 12, background: 'var(--fill)', borderRadius: 20, padding: 14 }}>
                <CategoryTile icon={category.icon} />
                <span className="item-main">
                  <span className="item-title">{entry.description || category.name}</span>
                  <span className="item-sub">
                    {category.name} · {when}
                  </span>
                </span>
                <Money
                  cents={entry.kind === 'expense' ? -entry.cents : entry.cents}
                  sign="auto"
                  style={{ fontSize: 18, fontWeight: 600, color: entry.kind === 'income' ? 'var(--positive)' : undefined }}
                />
              </div>
            </div>
            <div className="chips" role="group" aria-label="Categoria">
              {options.map((c) => (
                <button key={c.id} type="button" className="chip cat" style={catVars(c.icon)} aria-pressed={c.id === category.id} onClick={() => setPicked(c.id)}>
                  <CategoryIcon icon={c.icon} size={16} />
                  {c.name}
                </button>
              ))}
            </div>
          </>
        ) : (
          <p className="small muted" style={{ lineHeight: 1.5 }}>
            {text.trim() ? 'Falta o valor. Escreva quanto foi, como 53,90.' : 'Escreva ou dite o valor, onde foi e quando. Também vale “recebi 200 do João” ou “32 almoço dia 12”.'}
          </p>
        )}

        {create.error && (
          <p className="small" style={{ color: 'var(--danger)' }}>
            {create.error.message}
          </p>
        )}
        {big ? (
          <SlideConfirm label="Deslize para adicionar" doneLabel="Adicionado" busy={create.isPending} failed={create.isError} disabled={!category} onConfirm={save} />
        ) : (
          <button type="submit" className="btn" disabled={!entry || !category || create.isPending}>
            {create.isPending ? 'Salvando…' : 'Adicionar'}
          </button>
        )}
      </form>
    </Sheet>
  );
}
