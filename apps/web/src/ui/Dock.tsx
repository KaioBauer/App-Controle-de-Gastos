import { ArrowDownLeft, ArrowUpRight, Keyboard } from 'lucide-react';
import { useEffect, useLayoutEffect, useRef, useState, type MouseEvent, type PointerEvent, type RefObject } from 'react';
import { flushSync } from 'react-dom';
import { NavLink, useLocation, useNavigate } from 'react-router';
import { haptic } from '../lib/haptics';
import { TabIcon } from './icons';
import { NewExpenseSheet } from './NewExpenseSheet';
import { QuickEntrySheet } from './QuickEntrySheet';
import { useSheet } from './Sheet';

const TABS = [
  { to: '/', label: 'Início', icon: 'home', end: true },
  { to: '/cartoes', label: 'Cartões', icon: 'card' },
  { to: '/analise', label: 'Análise', icon: 'chart' },
  { to: '/transacoes', label: 'Extrato', icon: 'list' },
] as const;

/** Do mais perto do polegar para o mais longe */
const FAN = [
  { id: 'expense', label: 'Gasto', icon: ArrowUpRight },
  { id: 'income', label: 'Entrada', icon: ArrowDownLeft },
  { id: 'text', label: 'Por texto', icon: Keyboard },
] as const;
const HOLD_MS = 250;

/** Telas cheias, com o próprio rodapé */
const NO_DOCK = ['/ajustes', '/revisar', '/semana', '/perguntar'];

const HIDE_AFTER = 24;
const SHOW_AFTER = 12;

/**
 * A barra desce ao rolar para baixo e volta assim que o dedo volta. O aviso vai direto na barra e
 * na busca: marcado no <html>, o iPhone reavaliava o estilo da tela toda no meio da rolagem.
 */
function useHideOnScroll(pathname: string, dock: RefObject<HTMLElement | null>) {
  useEffect(() => {
    if (NO_DOCK.some((p) => pathname.startsWith(p))) return;
    const root = document.documentElement;
    let last = window.scrollY;
    let turn = last;
    let away = false;
    const set = (next: boolean) => {
      if (next === away) return;
      away = next;
      for (const el of [dock.current, document.querySelector('.search-dock')]) el?.toggleAttribute('data-away', next);
    };
    const onScroll = () => {
      const y = Math.max(0, window.scrollY);
      // Virou o sentido: conta a distância a partir daqui
      if ((y > last && turn > last) || (y < last && turn < last)) turn = last;
      last = y;
      const bottom = y + window.innerHeight >= root.scrollHeight - 40;
      if (y < 40 || bottom || turn - y > SHOW_AFTER) set(false);
      else if (y - turn > HIDE_AFTER) set(true);
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      set(false);
    };
  }, [pathname, dock]);
}

/** Aba só com o ícone: 22px de ícone + 11px de cada lado. */
const ICON_TAB = 44;
const LABEL_GAP = 6;
const BAR_PADDING = 6;

function tabIndexFor(pathname: string) {
  // Orçamentos e metas abrem por dentro de Análise
  if (pathname === '/orcamentos') return 2;
  const i = TABS.findIndex((t) => ('end' in t ? pathname === t.to : pathname === t.to || pathname.startsWith(`${t.to}/`)));
  return i;
}

interface Layout {
  xs: number[];
  widths: number[];
  /** Tela estreita demais para o nome da aba: fica só o ícone */
  compact: boolean;
}

/**
 * Posição final de cada aba com `active` aberta, distribuídas como space-between.
 * Calculada de uma vez: a animação é só transform (roda fora da thread principal no iPhone).
 */
function computeLayout(barWidth: number, labelWidths: number[], active: number): Layout {
  const inner = barWidth - BAR_PADDING * 2;
  const widthsFor = (compact: boolean) =>
    TABS.map((_, i) => (i === active && !compact ? ICON_TAB + LABEL_GAP + labelWidths[i]! : ICON_TAB));
  let compact = false;
  let widths = widthsFor(false);
  if (widths.reduce((s, w) => s + w, 0) > inner) {
    compact = true;
    widths = widthsFor(true);
  }
  const gap = (inner - widths.reduce((s, w) => s + w, 0)) / (TABS.length - 1);
  const xs: number[] = [];
  let x = BAR_PADDING;
  for (const w of widths) {
    xs.push(x);
    x += w + gap;
  }
  return { xs, widths, compact };
}

/** Tab bar flutuante + botão de adicionar gasto. */
export function Dock() {
  const sheet = useSheet();
  const quick = useSheet();
  const [kind, setKind] = useState<'expense' | 'income'>('expense');
  const [fan, setFan] = useState(false);
  const [hover, setHover] = useState<string | null>(null);
  const hold = useRef<{ timer: number; held: boolean } | null>(null);
  const swallowClick = useRef(false);
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const nav = useRef<HTMLElement>(null);
  const labels = useRef<(HTMLSpanElement | null)[]>([]);

  const dock = useRef<HTMLDivElement>(null);
  useHideOnScroll(pathname, dock);
  useEffect(() => setFan(false), [pathname]);
  useEffect(() => {
    if (!fan) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setFan(false);
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [fan]);

  const pick = (id: string) => {
    haptic('medium');
    setFan(false);
    setHover(null);
    if (id === 'text') return quick.open();
    setKind(id as 'expense' | 'income');
    sheet.open();
  };
  // Segurar abre o leque e o mesmo dedo escolhe ao soltar; tocar abre e espera o segundo toque
  const under = (e: PointerEvent) => document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>('[data-fan]')?.dataset.fan ?? null;
  const onFabDown = (e: PointerEvent<HTMLButtonElement>) => {
    if (e.button !== 0 || fan) return;
    const state = { held: false, timer: 0 };
    state.timer = window.setTimeout(() => {
      state.held = true;
      haptic('light');
      setFan(true);
    }, HOLD_MS);
    hold.current = state;
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const onFabMove = (e: PointerEvent) => {
    if (!hold.current?.held) return;
    const id = under(e);
    if (id && id !== hover) haptic('selection');
    setHover(id);
  };
  const onFabUp = (e: PointerEvent) => {
    const s = hold.current;
    hold.current = null;
    if (!s) return;
    window.clearTimeout(s.timer);
    if (!s.held) return;
    swallowClick.current = true;
    const id = e.type === 'pointerup' ? under(e) : null;
    setHover(null);
    if (id) pick(id);
  };

  const routeIndex = tabIndexFor(pathname);
  // A aba tocada vira ativa na hora; a rota troca um quadro depois, já com a animação andando
  const [pending, setPending] = useState<number | null>(null);
  const active = pending ?? routeIndex;

  const [size, setSize] = useState<{ bar: number; labels: number[] } | null>(null);
  // Na primeira medição tudo aparece no lugar, sem deslizar a partir da esquerda
  const [animate, setAnimate] = useState(false);

  useLayoutEffect(() => {
    const el = nav.current;
    if (!el) return;
    const measure = () => setSize({ bar: el.clientWidth, labels: labels.current.map((l) => l?.scrollWidth ?? 0) });
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    // A fonte pode chegar depois e mudar a largura dos nomes
    document.fonts?.ready.then(measure).catch(() => {});
    const raf = requestAnimationFrame(() => requestAnimationFrame(() => setAnimate(true)));
    return () => {
      ro.disconnect();
      cancelAnimationFrame(raf);
    };
  }, []);

  useLayoutEffect(() => {
    setPending(null);
  }, [pathname]);

  // Fora das abas (Contas…) nenhuma fica aberta: só os ícones
  const layout = size ? computeLayout(size.bar, size.labels, active) : null;
  const pillX = layout && active >= 0 ? layout.xs[active]! : 0;
  const pillW = layout && active >= 0 ? layout.widths[active]! : ICON_TAB;

  const go = (e: MouseEvent, i: number) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
    e.preventDefault();
    // Na própria aba não há troca; em Orçamentos, tocar em Análise volta para ela
    if (TABS[i]!.to === pathname) return;
    flushSync(() => setPending(i));
    // Força o cálculo de estilo: a transição começa antes do trabalho de montar a tela nova
    void nav.current?.getBoundingClientRect();
    // Próximo quadro (com uma rede de segurança se o navegador segurar os quadros)
    let done = false;
    const run = () => {
      if (done) return;
      done = true;
      navigate(TABS[i]!.to);
    };
    requestAnimationFrame(run);
    setTimeout(run, 50);
  };

  // Ajustes é uma área à parte (abre pelo avatar e tem o próprio voltar): sem barra
  const hidden = NO_DOCK.some((p) => pathname.startsWith(p));

  return (
    <>
      <div className="status-strip" aria-hidden="true" />
      {fan && <div className="fan-scrim" onClick={() => setFan(false)} />}
      <div className="dock" ref={dock} data-fan-open={fan} data-hidden={hidden} aria-hidden={hidden} inert={hidden}>
        <div className="dock-inner">
          <nav className="tabbar" aria-label="Navegação principal" ref={nav} data-animate={animate} data-ready={!!layout}>
            {/* Pílula em 3 partes (pontas + miolo esticado): muda de largura só com transform */}
            <span className="tab-pill" aria-hidden="true" style={{ opacity: active >= 0 && layout ? undefined : 0 }}>
              <span className="pill-cap" style={{ transform: `translateX(${pillX}px)` }} />
              <span className="pill-mid" style={{ transform: `translateX(${pillX + 22}px) scaleX(${Math.max(0, pillW - 44) / 100})` }} />
              <span className="pill-cap pill-cap-r" style={{ transform: `translateX(${pillX + pillW - 24}px)` }} />
            </span>
            {TABS.map((t, i) => (
              <NavLink
                key={t.to}
                to={t.to}
                end={'end' in t}
                className="tab"
                aria-label={t.label}
                data-active={i === active}
                onClick={(e) => go(e, i)}
                style={layout ? { transform: `translateX(${layout.xs[i]}px)`, width: layout.widths[i] } : undefined}
              >
                <TabIcon name={t.icon} />
                <span
                  className="lb"
                  aria-hidden="true"
                  ref={(el) => {
                    labels.current[i] = el;
                  }}
                  data-hidden={layout?.compact}
                >
                  {t.label}
                </span>
              </NavLink>
            ))}
          </nav>
          {fan && (
            <div className="fan" role="menu" aria-label="Novo lançamento">
              {FAN.map((f, i) => (
                <button key={f.id} type="button" role="menuitem" data-fan={f.id} data-hover={hover === f.id} style={{ animationDelay: `${i * 30}ms` }} onClick={() => pick(f.id)}>
                  {f.label}
                  <span aria-hidden="true">
                    <f.icon size={20} strokeWidth={2} />
                  </span>
                </button>
              ))}
            </div>
          )}
          <button
            type="button"
            className="fab"
            data-open={fan}
            aria-label="Novo lançamento"
            aria-haspopup="menu"
            aria-expanded={fan}
            onPointerDown={onFabDown}
            onPointerMove={onFabMove}
            onPointerUp={onFabUp}
            onPointerCancel={onFabUp}
            onContextMenu={(e) => e.preventDefault()}
            onClick={() => {
              if (swallowClick.current) {
                swallowClick.current = false;
                return;
              }
              haptic('light');
              setFan((v) => !v);
            }}
          >
            <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
              <path d="M12 5v14M5 12h14" />
            </svg>
          </button>
        </div>
      </div>
      <QuickEntrySheet state={quick.state} onClose={quick.close} onSaved={() => navigate('/')} />
      <NewExpenseSheet initialKind={kind} state={sheet.state} onClose={sheet.close} onSaved={() => navigate('/')} />
    </>
  );
}
