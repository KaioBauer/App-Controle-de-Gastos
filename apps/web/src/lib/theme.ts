export type Theme = 'auto' | 'light' | 'dark';

const KEY = 'theme';
const BG = { light: '#EDEDE8', dark: '#050506' };

export function readTheme(): Theme {
  try {
    const t = localStorage.getItem(KEY);
    return t === 'light' || t === 'dark' ? t : 'auto';
  } catch {
    return 'auto';
  }
}

/** Aplica o tema (automático = segue o sistema) e acerta a cor da barra de status. */
export function applyTheme(theme: Theme) {
  const root = document.documentElement;
  if (theme === 'auto') delete root.dataset.theme;
  else root.dataset.theme = theme;
  document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]').forEach((m) => {
    const own = m.media.includes('dark') ? 'dark' : 'light';
    m.content = BG[theme === 'auto' ? own : theme];
  });
}

export function saveTheme(theme: Theme) {
  try {
    localStorage.setItem(KEY, theme);
  } catch {
    // armazenamento indisponível: vale só para a sessão
  }
  applyTheme(theme);
}
