import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Bell, CalendarClock, ChevronRight, EyeOff, Landmark, LogOut, Moon, Shapes, ShieldCheck, Wand2, type LucideIcon } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { api, clearOfflineData } from '../lib/api';
import { setBadge } from '../lib/platform';
import { usePrivacy } from '../lib/privacy';
import { readTheme, saveTheme, type Theme } from '../lib/theme';
import { OfflineBanner, PageHeader, Switch } from '../ui/common';

const buildDate = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short', timeZone: 'America/Sao_Paulo' });

const THEMES: { id: Theme; label: string }[] = [
  { id: 'auto', label: 'Automático' },
  { id: 'light', label: 'Claro' },
  { id: 'dark', label: 'Escuro' },
];

function Group({ label, children }: { label: string; children: ReactNode }) {
  return (
    <section className="stack fu" style={{ gap: 10 }} aria-label={label}>
      <h2 className="overline">{label}</h2>
      <div className="list">{children}</div>
    </section>
  );
}

function Row({ to, icon: Icon, title, sub }: { to: string; icon: LucideIcon; title: string; sub: string }) {
  return (
    <Link to={to} className="item">
      <span className="tile">
        <Icon size={18} strokeWidth={1.8} aria-hidden="true" />
      </span>
      <span className="item-main">
        <span className="item-title">{title}</span>
        <span className="item-sub">{sub}</span>
      </span>
      <ChevronRight className="item-chevron" size={18} aria-hidden="true" />
    </Link>
  );
}

export function Settings() {
  const qc = useQueryClient();
  const me = qc.getQueryData<{ username: string; appLock?: boolean }>(['me']);
  const name = me?.username ? me.username.charAt(0).toUpperCase() + me.username.slice(1) : '';
  const [theme, setTheme] = useState(readTheme);
  const { hidden, toggle } = usePrivacy();

  const logout = useMutation({
    mutationFn: () => api('/auth/logout', { method: 'POST' }),
    onSettled: async () => {
      // Primeiro a tela vai para o login; qc.clear() antes descartaria a consulta que o App observa
      qc.setQueryData(['me'], null);
      qc.removeQueries({ predicate: (q) => q.queryKey[0] !== 'me' });
      await clearOfflineData();
      await setBadge(0);
    },
  });

  return (
    <main className="page">
      <PageHeader title="Ajustes" back="/" />
      <OfflineBanner />

      <Link to="/ajustes/seguranca" className="list fu press">
        <span className="item" style={{ padding: 16 }}>
          <span className="avatar" aria-hidden="true">
            {name.charAt(0) || 'K'}
          </span>
          <span className="item-main">
            <span style={{ fontSize: 18, fontWeight: 600 }}>{name}</span>
            <span className="item-sub">{me?.appLock ? 'Entrando com Face ID' : 'Senha e Face ID'}</span>
          </span>
          <ChevronRight className="item-chevron" size={18} aria-hidden="true" />
        </span>
      </Link>

      <Group label="Conta e dados">
        <Row to="/ajustes/conexoes" icon={Landmark} title="Conexões bancárias" sub="Status e sincronização" />
        <Row to="/ajustes/notificacoes" icon={Bell} title="Notificações" sub="Faturas, orçamentos e resumo semanal" />
        <Row to="/ajustes/seguranca" icon={ShieldCheck} title="Segurança" sub="Face ID neste aparelho" />
      </Group>

      <Group label="Organização">
        <Row to="/ajustes/categorias" icon={Shapes} title="Categorias" sub="Nomes e ícones" />
        <Row to="/ajustes/regras" icon={Wand2} title="Regras de categoria" sub="Categorias automáticas por estabelecimento" />
        <Row to="/contas" icon={CalendarClock} title="Contas a pagar" sub="Vencimentos e recorrentes" />
      </Group>

      <Group label="Preferências">
        <button type="button" className="item" role="switch" aria-checked={hidden} onClick={toggle}>
          <span className="tile">
            <EyeOff size={18} strokeWidth={1.8} aria-hidden="true" />
          </span>
          <span className="item-main">
            <span className="item-title">Ocultar valores</span>
            <span className="item-sub">Mostra R$ •••• no lugar dos valores</span>
          </span>
          <Switch checked={hidden} />
        </button>
        <div className="item" style={{ flexWrap: 'wrap', rowGap: 12 }}>
          <span className="tile">
            <Moon size={18} strokeWidth={1.8} aria-hidden="true" />
          </span>
          <span className="item-main">
            <span className="item-title">Tema</span>
          </span>
          <div className="segmented" role="group" aria-label="Tema" style={{ width: '100%', background: 'var(--fill)' }}>
            <div className="seg-i" style={{ width: 'calc((100% - 8px) / 3)', transform: `translateX(${THEMES.findIndex((t) => t.id === theme) * 100}%)` }} />
            {THEMES.map((t) => (
              <button
                key={t.id}
                type="button"
                className="seg"
                aria-pressed={theme === t.id}
                onClick={() => {
                  saveTheme(t.id);
                  setTheme(t.id);
                }}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>
      </Group>

      <div className="list fu">
        <button type="button" className="item" onClick={() => logout.mutate()} disabled={logout.isPending}>
          <span className="tile" style={{ color: 'var(--danger)' }}>
            <LogOut size={18} strokeWidth={1.8} aria-hidden="true" />
          </span>
          <span className="item-main">
            <span className="item-title" style={{ color: 'var(--danger)' }}>
              Sair
            </span>
          </span>
        </button>
      </div>
      <p className="small muted" style={{ textAlign: 'center' }}>
        Kaixa · versão de {buildDate.format(new Date(__APP_BUILD__))}
      </p>
    </main>
  );
}
