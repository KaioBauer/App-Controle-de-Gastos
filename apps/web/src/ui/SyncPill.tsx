import { useQueryClient } from '@tanstack/react-query';
import { ArrowDown, Check, RefreshCw } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router';
import { api } from '../lib/api';
import { haptic } from '../lib/haptics';

const ARM_AT = 88;
const HOLD = 56;
const DONE_MS = 6000;
/** Telas em que puxar para baixo atualiza */
const PATHS = new Set(['/', '/cartoes', '/analise', '/transacoes']);

/**
 * Puxar para atualizar (no app instalado o iPhone não tem o gesto do navegador): busca no banco
 * e mostra o andamento numa pílula no topo.
 */
export function SyncPill() {
  const qc = useQueryClient();
  const { pathname } = useLocation();
  const enabled = PATHS.has(pathname);
  const [pull, setPull] = useState(0);
  const [state, setState] = useState<'idle' | 'syncing' | string>('idle');
  const busy = useRef(false);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  useEffect(() => {
    if (!enabled) return;
    let start: { x: number; y: number } | null = null;
    let dist = 0;

    const run = async () => {
      busy.current = true;
      setState('syncing');
      let text = 'Tudo em dia';
      try {
        const r = await api<{ synced: number; created?: number }>('/pluggy/refresh', { method: 'POST' });
        if (r.created) text = r.created === 1 ? '1 nova' : `${r.created} novas`;
      } catch {
        text = navigator.onLine ? 'O banco não respondeu' : 'Sem internet';
      }
      await qc.invalidateQueries({ predicate: (q) => q.queryKey[0] !== 'me' });
      busy.current = false;
      setState(text);
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => setState('idle'), DONE_MS);
    };

    const onStart = (e: TouchEvent) => {
      // Só no topo, com um dedo e sem folha aberta
      const ok = window.scrollY <= 0 && e.touches.length === 1 && !busy.current && !document.querySelector('.sheet') && !(e.target as Element).closest('.stack-handle');
      start = ok ? { x: e.touches[0]!.clientX, y: e.touches[0]!.clientY } : null;
      dist = 0;
    };
    const onMove = (e: TouchEvent) => {
      if (!start) return;
      const dy = e.touches[0]!.clientY - start.y;
      const dx = Math.abs(e.touches[0]!.clientX - start.x);
      if (dist === 0 && (dy < 8 || dx > dy)) {
        if (dx > 12 || dy < -8) start = null;
        return;
      }
      const next = window.scrollY > 0 ? 0 : Math.max(0, dy);
      if (dist < ARM_AT && next >= ARM_AT) haptic('light');
      dist = next;
      setPull(next);
    };
    const onEnd = () => {
      if (start && dist >= ARM_AT) void run();
      start = null;
      dist = 0;
      setPull(0);
    };
    window.addEventListener('touchstart', onStart, { passive: true });
    window.addEventListener('touchmove', onMove, { passive: true });
    window.addEventListener('touchend', onEnd);
    window.addEventListener('touchcancel', onEnd);
    return () => {
      window.removeEventListener('touchstart', onStart);
      window.removeEventListener('touchmove', onMove);
      window.removeEventListener('touchend', onEnd);
      window.removeEventListener('touchcancel', onEnd);
      setPull(0);
    };
  }, [enabled, qc]);

  const visible = pull > 12 || state !== 'idle';
  if (!visible) return null;
  const armed = pull >= ARM_AT;
  return (
    <div className="sync-pill" role="status" data-pulling={pull > 0} style={{ translate: `-50% ${pull > 0 ? Math.min(HOLD, pull * 0.5) : 0}px` }}>
      {pull > 0 ? (
        <>
          <ArrowDown size={14} strokeWidth={2.2} aria-hidden="true" style={{ transition: 'transform .2s', transform: armed ? 'rotate(180deg)' : undefined }} />
          {armed ? 'Solte para atualizar' : 'Puxe para atualizar'}
        </>
      ) : state === 'syncing' ? (
        <>
          <RefreshCw size={14} strokeWidth={2.2} aria-hidden="true" style={{ animation: 'spin 1s linear infinite' }} />
          Sincronizando…
        </>
      ) : (
        <>
          <Check size={14} strokeWidth={2.6} aria-hidden="true" />
          {state}
        </>
      )}
    </div>
  );
}
