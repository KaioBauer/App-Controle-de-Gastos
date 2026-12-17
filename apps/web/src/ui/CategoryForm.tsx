import type { CategoryDTO } from '@financas/shared';
import { Plus } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { useCategoryAction } from '../lib/queries';
import { catVars } from '../lib/category-color';
import { CATEGORY_ICONS, CategoryIcon } from './icons';
import { Sheet, useSheet } from './Sheet';
import { SlideConfirm } from './SlideConfirm';
import { useToast } from './Toast';

/** Ícones oferecidos ao criar/editar (sem os reservados para entrada/transferência) */
const PICKABLE = Object.keys(CATEGORY_ICONS).filter((k) => k !== 'income' && k !== 'transfer');

/** Chip "Nova" dos seletores de categoria: cria sem sair da tela e devolve o id para já deixar selecionada. */
export function NewCategoryChip({ kind, onCreated }: { kind: 'EXPENSE' | 'INCOME'; onCreated: (id: string) => void }) {
  const sheet = useSheet();
  return (
    <>
      <button type="button" className="chip row" style={{ gap: 6 }} aria-label="Nova categoria" onClick={sheet.open}>
        <Plus size={16} strokeWidth={2} aria-hidden="true" />
        Nova
      </button>
      <Sheet state={sheet.state} onClose={sheet.close} title={kind === 'EXPENSE' ? 'Nova categoria de gasto' : 'Nova categoria de entrada'}>
        <CategoryForm category={null} kind={kind} onDone={sheet.close} onCreated={onCreated} />
      </Sheet>
    </>
  );
}

interface FormProps {
  category: CategoryDTO | null;
  kind: 'EXPENSE' | 'INCOME';
  onDone: () => void;
  onCreated?: (id: string) => void;
}

export function CategoryForm({ category, kind, onDone, onCreated }: FormProps) {
  const [name, setName] = useState(category?.name ?? '');
  const [icon, setIcon] = useState(category?.icon ?? 'other');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const action = useCategoryAction();
  const toast = useToast();

  const submit = (e: FormEvent) => {
    e.preventDefault();
    // O sheet é um portal: sem isto, o submit subiria para o formulário que o abriu (ex.: conta a pagar)
    e.stopPropagation();
    const done = () => {
      toast(category ? 'Categoria atualizada' : 'Categoria criada');
      onDone();
    };
    if (category) action.mutate({ type: 'update', id: category.id, name: name.trim(), icon }, { onSuccess: done });
    else action.mutate({ type: 'create', name: name.trim(), icon, kind }, {
      onSuccess: (r) => {
        if (r.id) onCreated?.(r.id);
        done();
      },
    });
  };

  return (
    <form onSubmit={submit} className="stack" style={{ gap: 14 }}>
      <div className="row" style={{ gap: 12 }}>
        <div className="tile cat" style={{ width: 52, height: 52, ...catVars(icon) }}>
          <CategoryIcon icon={icon} size={24} />
        </div>
        <label className="stack small muted" style={{ gap: 6, flex: 1 }}>
          Nome
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
            maxLength={40}
            placeholder="Ex.: Pet"
            style={{ height: 50, border: 0, borderRadius: 16, background: 'var(--fill)', padding: '0 16px', fontSize: 16, outline: 'none' }}
          />
        </label>
      </div>
      <div className="stack small muted" style={{ gap: 8 }}>
        Ícone
        <div role="radiogroup" aria-label="Ícone" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(48px, 1fr))', gap: 8 }}>
          {PICKABLE.map((k) => (
            <button
              key={k}
              type="button"
              role="radio"
              aria-checked={icon === k}
              aria-label={k}
              onClick={() => setIcon(k)}
              className="press cat"
              style={{
                ...catVars(k),
                height: 48,
                borderRadius: 14,
                display: 'grid',
                placeItems: 'center',
                border: `1px solid ${icon === k ? 'var(--cat)' : 'transparent'}`,
                background: icon === k ? 'color-mix(in srgb, var(--cat) var(--tint), var(--surface))' : 'var(--fill)',
                color: 'var(--cat)',
              }}
            >
              <CategoryIcon icon={k} />
            </button>
          ))}
        </div>
      </div>
      {action.error && <p className="small" style={{ color: 'var(--danger)' }}>{action.error.message}</p>}
      <div className="stack" style={{ gap: 4 }}>
        <button type="submit" className="btn" disabled={!name.trim() || action.isPending}>
          {category ? 'Salvar' : 'Criar categoria'}
        </button>
        {category &&
          !category.isDefault &&
          (confirmDelete ? (
            <SlideConfirm
              tone="danger"
              label="Deslize para excluir"
              doneLabel="Excluída"
              busy={action.isPending}
              failed={action.isError}
              onConfirm={() =>
                action.mutate(
                  { type: 'delete', id: category.id },
                  {
                    onSuccess: (r) => {
                      const n = r.uncategorized ?? 0;
                      toast(n ? `Categoria excluída · ${n} transações ficaram sem categoria` : 'Categoria excluída');
                      onDone();
                    },
                  },
                )
              }
            />
          ) : (
            <button type="button" className="btn btn-danger" onClick={() => setConfirmDelete(true)}>
              Excluir categoria
            </button>
          ))}
      </div>
    </form>
  );
}
