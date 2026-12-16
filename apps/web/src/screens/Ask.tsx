import type { AskDTO } from '@financas/shared';
import { ArrowUp, ChevronRight } from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { cleanName } from '../lib/names';
import { Money, usePrivacy } from '../lib/privacy';
import { useAsk } from '../lib/queries';
import { PageHeader } from '../ui/common';
import { CategoryTile } from '../ui/icons';

const EXAMPLES = [
  'Quanto gastei este mês?',
  'Onde gastei mais no mês passado?',
  'Quando vence a fatura?',
  'Quanto gastei com mercado?',
  'Qual foi meu maior gasto?',
  'Quanto sobrou em novembro?',
  'Média com transporte',
  'Quanto pago de assinaturas?',
];

interface Turn {
  id: number;
  question: string;
  reply: AskDTO | null;
  error?: string;
}

/** Perguntas sobre os próprios dados, respondidas por regras no servidor (nada vai para fora). */
export function Ask() {
  const [turns, setTurns] = useState<Turn[]>([]);
  const [text, setText] = useState('');
  const ask = useAsk();
  const { hidden } = usePrivacy();
  const end = useRef<HTMLDivElement>(null);
  // Com chaves: nos navegadores novos scrollIntoView devolve uma Promise, e o efeito não pode devolver nada
  useEffect(() => {
    void end.current?.scrollIntoView({ block: 'end', behavior: 'smooth' });
  }, [turns]);

  const send = (question: string) => {
    const q = question.trim();
    if (!q || ask.isPending) return;
    const id = Date.now();
    setText('');
    setTurns((t) => [...t, { id, question: q, reply: null }]);
    const finish = (p: Partial<Turn>) => setTurns((t) => t.map((x) => (x.id === id ? { ...x, ...p } : x)));
    ask.mutate(q, { onSuccess: (reply) => finish({ reply }), onError: (e) => finish({ error: e.message }) });
  };
  /** As frases já vêm com o valor escrito: no modo oculto ele também some. */
  const mask = (s: string) => (hidden ? s.replace(/R\$\s?[\d.]+,\d{2}/g, 'R$ ••••') : s);

  return (
    <main className="page page-search" style={{ paddingBottom: 'calc(max(var(--safe-bottom), 12px) + 90px)' }}>
      <PageHeader title="Pergunte ao Kaixa" back="/" subtitle="Respostas na hora, só com os seus dados." />

      {turns.length === 0 && (
        <div className="row fu" style={{ flexWrap: 'wrap', gap: 8 }}>
          {EXAMPLES.map((e) => (
            <button key={e} type="button" className="chip" onClick={() => send(e)}>
              {e}
            </button>
          ))}
        </div>
      )}

      <div className="stack" style={{ gap: 14 }} aria-live="polite">
        {turns.map((t) => (
          <div key={t.id} className="stack" style={{ gap: 10 }}>
            <span className="ask-q fu">{t.question}</span>
            {t.error ? (
              <p className="small" style={{ color: 'var(--danger)' }}>
                {t.error}
              </p>
            ) : !t.reply ? (
              <div className="skel" style={{ height: 72 }} />
            ) : (
              <div className="card stack fu" style={{ gap: 12 }}>
                <div className="stack" style={{ gap: 4 }}>
                  <span style={{ fontSize: 18, fontWeight: 600, lineHeight: 1.35 }}>{t.reply.answer ? mask(t.reply.answer) : 'Essa eu ainda não sei responder.'}</span>
                  <span className="small muted" style={{ lineHeight: 1.45 }}>
                    {t.reply.answer ? t.reply.detail && mask(t.reply.detail) : 'Pergunte sobre gastos, entradas, saldo, fatura ou assinaturas, com um mês ou uma categoria.'}
                  </span>
                </div>
                {t.reply.rows.map((r, i) => (
                  <div key={i} className="row" style={{ gap: 12 }}>
                    <CategoryTile icon={r.icon ?? undefined} small />
                    <span className="item-main item-title" style={{ display: 'block' }}>
                      {cleanName(r.label)}
                    </span>
                    <Money cents={r.cents} className="item-amt" />
                  </div>
                ))}
                {t.reply.link && (
                  <Link to={t.reply.link} className="link" style={{ padding: 0 }}>
                    Ver detalhes
                    <ChevronRight size={14} aria-hidden="true" />
                  </Link>
                )}
              </div>
            )}
          </div>
        ))}
        <div ref={end} style={{ scrollMarginBottom: 110 }} />
      </div>

      <form
        className="search-dock"
        style={{ bottom: 'calc(max(var(--safe-bottom), 12px) + 12px)' }}
        onSubmit={(e: FormEvent) => {
          e.preventDefault();
          send(text);
        }}
      >
        <div className="search" style={{ height: 56, borderRadius: 28, paddingRight: 8 }}>
          <label className="visually-hidden" htmlFor="ask">
            Pergunta
          </label>
          <input id="ask" value={text} onChange={(e) => setText(e.target.value)} maxLength={200} placeholder="Quanto gastei com…" enterKeyHint="send" autoComplete="off" />
          <button type="submit" className="round-btn" style={{ width: 40, height: 40, background: text.trim() ? 'var(--accent)' : 'var(--s3)', color: text.trim() ? 'var(--on-accent)' : 'var(--ink-3)' }} aria-label="Perguntar" disabled={!text.trim() || ask.isPending}>
            <ArrowUp size={20} strokeWidth={2.2} aria-hidden="true" />
          </button>
        </div>
      </form>
    </main>
  );
}
