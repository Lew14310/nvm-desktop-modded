import { afterEach, expect, test, vi } from 'vitest';
import {
  filterTerminalSuggestions,
  readTerminalHistory,
  rememberTerminalCommand,
} from './terminal-suggest';

afterEach(() => {
  vi.unstubAllGlobals();
});

test('prefers prefix matches, drops exact input and falls back to contains', () => {
  const result = filterTerminalSuggestions('git s', []);
  expect(result[0]).toEqual({ value: 'git status', kind: 'command' });
  expect(result.some((item) => item.value === 'git checkout -')).toBe(false);

  expect(filterTerminalSuggestions('git status', [])).toEqual([]);
  expect(filterTerminalSuggestions('   ', [])).toEqual([]);

  const contains = filterTerminalSuggestions('dev', [
    { value: 'npm run dev', kind: 'script' },
    { value: 'pnpm dev', kind: 'command' },
  ]);
  expect(contains.map((item) => item.value)).toEqual([
    'npm run dev',
    'pnpm dev',
  ]);
});

test('dedupes candidates and keeps history ahead of scripts', () => {
  const result = filterTerminalSuggestions('pnpm run b', [
    { value: 'pnpm run build', kind: 'history' },
    { value: 'pnpm run build', kind: 'script' },
    { value: 'pnpm run build:watch', kind: 'script' },
  ]);
  expect(result).toEqual([
    { value: 'pnpm run build', kind: 'history' },
    { value: 'pnpm run build:watch', kind: 'script' },
  ]);
});

test('remembers recent commands once per project', () => {
  const store = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => {
      store.set(key, value);
    },
  });

  let history = readTerminalHistory('/work/demo');
  expect(history).toEqual([]);
  history = rememberTerminalCommand('/work/demo', '  git status ', history);
  history = rememberTerminalCommand('/work/demo', 'npm test', history);
  history = rememberTerminalCommand('/work/demo', 'git status', history);
  expect(history).toEqual(['git status', 'npm test']);
  expect(readTerminalHistory('/work/demo')).toEqual(['git status', 'npm test']);
  expect(readTerminalHistory('/work/other')).toEqual([]);
});
