export type TerminalSuggestionKind = 'history' | 'script' | 'command';

export type TerminalSuggestion = {
  value: string;
  kind: TerminalSuggestionKind;
};

const HISTORY_LIMIT = 60;
const HISTORY_PREFIX = 'nvmd-terminal-history:';

const COMMON_COMMANDS: TerminalSuggestion[] = [
  { value: 'git status', kind: 'command' },
  { value: 'git diff', kind: 'command' },
  { value: 'git log --oneline -5', kind: 'command' },
  { value: 'git pull', kind: 'command' },
  { value: 'git push', kind: 'command' },
  { value: 'git checkout -', kind: 'command' },
  { value: 'npm install', kind: 'command' },
  { value: 'npm run', kind: 'command' },
  { value: 'pnpm install', kind: 'command' },
  { value: 'pnpm dev', kind: 'command' },
  { value: 'pnpm build', kind: 'command' },
  { value: 'pnpm test', kind: 'command' },
  { value: 'node -v', kind: 'command' },
  { value: 'npm -v', kind: 'command' },
  { value: 'pnpm -v', kind: 'command' },
  { value: 'ls', kind: 'command' },
  { value: 'ls -la', kind: 'command' },
  { value: 'dir', kind: 'command' },
  { value: 'pwd', kind: 'command' },
  { value: 'cd ..', kind: 'command' },
  { value: 'clear', kind: 'command' },
  { value: 'cls', kind: 'command' },
  { value: 'code .', kind: 'command' },
];

/** 按前缀优先、包含其次排序，去重；已完整输入的命令不再提示。 */
export function filterTerminalSuggestions(
  input: string,
  candidates: TerminalSuggestion[],
  limit = 8,
): TerminalSuggestion[] {
  const query = input.trim().toLowerCase();
  if (!query) return [];

  const seen = new Set<string>();
  const ranked: Array<{ item: TerminalSuggestion; rank: number; order: number }> = [];

  [...candidates, ...COMMON_COMMANDS].forEach((item, order) => {
    const value = item.value.trim();
    if (!value) return;
    const key = value.toLowerCase();
    if (seen.has(key) || key === query) return;
    const rank = key.startsWith(query) ? 0 : key.includes(query) ? 1 : -1;
    if (rank < 0) return;
    seen.add(key);
    ranked.push({ item: { ...item, value }, rank, order });
  });

  ranked.sort((a, b) => a.rank - b.rank || a.order - b.order);
  return ranked.slice(0, limit).map(({ item }) => item);
}

export function readTerminalHistory(projectPath: string): string[] {
  try {
    if (typeof localStorage === 'undefined') return [];
    const raw = localStorage.getItem(HISTORY_PREFIX + projectPath);
    const list: unknown = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(list)) return [];
    return list
      .filter((value): value is string => typeof value === 'string' && value.trim() !== '')
      .slice(0, HISTORY_LIMIT);
  } catch {
    return [];
  }
}

export function rememberTerminalCommand(
  projectPath: string,
  command: string,
  current: string[],
): string[] {
  const trimmed = command.trim();
  if (!trimmed) return current;
  const next = [
    trimmed,
    ...current.filter((value) => value !== trimmed),
  ].slice(0, HISTORY_LIMIT);
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(HISTORY_PREFIX + projectPath, JSON.stringify(next));
    }
  } catch {
    // 存储被禁用或写满时，仅本次会话内使用
  }
  return next;
}
