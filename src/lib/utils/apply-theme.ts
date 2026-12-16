import { SystemTheme } from '@/types';

export function applyTheme(theme: SystemTheme) {
  const root = window.document.documentElement;

  // design.css 以 data-theme 匹配深色 token，与 .dark 类保持同步
  if (root.dataset.theme !== theme) root.dataset.theme = theme;

  if (root.classList.contains(theme)) return;

  root.classList.remove('light', 'dark');
  root.classList.add(theme);
  root.style.colorScheme = theme;
}
