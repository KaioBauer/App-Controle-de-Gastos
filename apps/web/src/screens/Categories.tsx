import type { CategoryDTO } from '@financas/shared';
import { Plus } from 'lucide-react';
import { useState } from 'react';
import { useCategories } from '../lib/queries';
import { CategoryForm } from '../ui/CategoryForm';
import { OfflineBanner, PageHeader } from '../ui/common';
import { CategoryIcon } from '../ui/icons';
import { Sheet, useSheet } from '../ui/Sheet';

export function Categories() {
  const { data = [], error } = useCategories();
  const sheet = useSheet();
  const [editing, setEditing] = useState<CategoryDTO | null>(null);
  const [newKind, setNewKind] = useState<'EXPENSE' | 'INCOME'>('EXPENSE');

  const groups: { label: string; kind: 'EXPENSE' | 'INCOME' }[] = [
    { label: 'Gastos', kind: 'EXPENSE' },
    { label: 'Entradas', kind: 'INCOME' },
  ];

  return (
    <main className="page">
      <PageHeader title="Categorias" back="/ajustes" subtitle="Renomeie, troque o ícone ou crie as suas." />
      <OfflineBanner />
      {error && <p className="muted">Não foi possível carregar. {error.message}</p>}

      {groups.map((g) => (
        <section key={g.kind} className="stack" style={{ gap: 10 }}>
          <h2 className="small muted" style={{ fontWeight: 500, paddingLeft: 4 }}>
            {g.label}
          </h2>
          <div className="list fu">
            {data
              .filter((c) => c.kind === g.kind)
              .map((c) => (
                <button
                  key={c.id}
                  type="button"
                  className="item"
                  onClick={() => {
                    setEditing(c);
                    sheet.open();
                  }}
                >
                  <div className="tile">
                    <CategoryIcon icon={c.icon} />
                  </div>
                  <div className="item-main">
                    <span className="item-title">{c.name}</span>
                    {c.isDefault && <span className="item-sub">Padrão</span>}
                  </div>
                </button>
              ))}
            <button
              type="button"
              className="item"
              onClick={() => {
                setEditing(null);
                setNewKind(g.kind);
                sheet.open();
              }}
            >
              <div className="tile tile-accent">
                <Plus size={20} strokeWidth={2} aria-hidden="true" />
              </div>
              <span className="item-main">
                <span className="item-title">Nova categoria de {g.label.toLowerCase()}</span>
              </span>
            </button>
          </div>
        </section>
      ))}
      <p className="small muted" style={{ padding: '0 8px', lineHeight: 1.45 }}>
        As categorias padrão são usadas na classificação automática das transações do banco: dá para renomear, mas não excluir.
      </p>

      <Sheet state={sheet.state} onClose={sheet.close} title={editing ? 'Editar categoria' : 'Nova categoria'}>
        <CategoryForm key={editing?.id ?? `new-${newKind}`} category={editing} kind={newKind} onDone={sheet.close} />
      </Sheet>
    </main>
  );
}
