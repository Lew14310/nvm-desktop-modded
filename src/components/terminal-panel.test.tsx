import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, expect, test, vi } from 'vitest';
import { TerminalPanel } from './terminal-panel';

type SpawnOptions = {
  id: string;
  cwd: string;
  cols: number;
  rows: number;
  script?: string;
  onEvent: (event: { type: string; data: string | number }) => void;
};

const mocks = vi.hoisted(() => ({
  isTauriRuntime: vi.fn(() => true),
  ptySpawn: vi.fn<(options: SpawnOptions) => Promise<{ close: () => void }>>(
    async () => ({ close: () => {} }),
  ),
  ptyWrite: vi.fn<(id: string, data: string) => Promise<void>>(async () => {}),
  ptyResize: vi.fn<(id: string, cols: number, rows: number) => Promise<void>>(
    async () => {},
  ),
  ptyKill: vi.fn<(id: string) => Promise<void>>(async () => {}),
  projectScripts: vi.fn<
    (path: string) => Promise<Array<{ name: string; script: string }>>
  >(async () => []),
}));
vi.mock('@/services/pty', () => mocks);
vi.mock('@/services/cmds', () => ({
  projectScripts: mocks.projectScripts,
}));

const xterm = vi.hoisted(() => ({
  data: null as null | ((data: string) => void),
  resize: null as null | ((size: { cols: number; rows: number }) => void),
  write: vi.fn(),
  dispose: vi.fn(),
  fit: vi.fn(),
  clear: vi.fn(),
}));
vi.mock('@xterm/xterm', () => ({
  Terminal: class {
    cols = 80;
    rows = 24;
    options: Record<string, unknown> = {};
    loadAddon = vi.fn();
    open = vi.fn();
    write = xterm.write;
    clear = xterm.clear;
    dispose = xterm.dispose;
    focus = vi.fn();
    getSelection = vi.fn(() => '');
    onData = (callback: (data: string) => void) => {
      xterm.data = callback;
      return { dispose() {} };
    };
    onResize = (callback: (size: { cols: number; rows: number }) => void) => {
      xterm.resize = callback;
      return { dispose() {} };
    };
    attachCustomKeyEventHandler = vi.fn();
  },
}));
vi.mock('@xterm/addon-fit', () => ({
  FitAddon: class {
    fit = xterm.fit;
  },
}));
vi.mock('@xterm/addon-web-links', () => ({
  WebLinksAddon: class {},
}));
vi.mock('@tauri-apps/plugin-shell', () => ({ open: vi.fn() }));
vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, options?: { code?: number }) =>
      options?.code === undefined ? key : `${key}:${options.code}`,
  }),
}));

beforeEach(() => {
  vi.clearAllMocks();
  xterm.data = null;
  xterm.resize = null;
  mocks.isTauriRuntime.mockReturnValue(true);
  mocks.projectScripts.mockResolvedValue([]);
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe = vi.fn();
      unobserve = vi.fn();
      disconnect = vi.fn();
    },
  );
});

const writeText = (chunk: unknown) =>
  typeof chunk === 'string'
    ? chunk
    : new TextDecoder().decode(chunk as Uint8Array);

const lastWrite = () => writeText(xterm.write.mock.calls.at(-1)?.[0]);

const allWritten = () =>
  xterm.write.mock.calls.map(([chunk]) => writeText(chunk)).join('');

test('spawns a PTY for the project and forwards input, resize and output', async () => {
  render(
    <TerminalPanel
      path='/work/demo'
      name='Demo'
      script='dev'
      onClose={() => {}}
    />,
  );

  expect(mocks.ptySpawn).toHaveBeenCalledTimes(1);
  const spawnOptions = mocks.ptySpawn.mock.calls[0]![0];
  expect(spawnOptions).toMatchObject({
    cwd: '/work/demo',
    cols: 80,
    rows: 24,
    script: 'dev',
  });

  act(() => xterm.data?.('ls\r'));
  expect(mocks.ptyWrite).toHaveBeenCalledWith(spawnOptions.id, 'ls\r');

  act(() => xterm.resize?.({ cols: 120, rows: 30 }));
  expect(mocks.ptyResize).toHaveBeenCalledWith(spawnOptions.id, 120, 30);

  act(() => spawnOptions.onEvent({ type: 'Data', data: btoa('hello') }));
  expect(lastWrite()).toBe('hello');

  act(() => spawnOptions.onEvent({ type: 'Exit', data: 3 }));
  expect(lastWrite()).toContain('Project-Terminal-Exited:3');
});

test('restart and close release the previous session', async () => {
  const user = userEvent.setup();
  const onClose = vi.fn();
  const { unmount } = render(
    <TerminalPanel path='/work/demo' name='Demo' onClose={onClose} />,
  );
  const firstId = mocks.ptySpawn.mock.calls[0]![0].id;

  await user.click(
    screen.getByRole('button', { name: 'Project-Terminal-Restart' }),
  );
  expect(mocks.ptyKill).toHaveBeenCalledWith(firstId);
  expect(mocks.ptySpawn).toHaveBeenCalledTimes(2);
  const secondId = mocks.ptySpawn.mock.calls[1]![0].id;
  expect(secondId).not.toBe(firstId);

  unmount();
  expect(mocks.ptyKill).toHaveBeenCalledWith(secondId);
  expect(xterm.dispose).toHaveBeenCalled();

  render(<TerminalPanel path='/work/demo' name='Demo' onClose={onClose} />);
  await user.click(
    screen.getByRole('button', { name: 'Project-Terminal-Close' }),
  );
  expect(onClose).toHaveBeenCalledTimes(1);
});

test('suggests history and scripts and completes the line with Tab', async () => {
  mocks.projectScripts.mockResolvedValue([{ name: 'dev', script: 'vite' }]);
  render(<TerminalPanel path='/work/demo' name='Demo' onClose={() => {}} />);
  await act(async () => {});
  const spawnOptions = mocks.ptySpawn.mock.calls[0]![0];

  act(() => xterm.data?.('pnpm run d'));
  expect(screen.getByText('pnpm run dev')).toBeTruthy();
  expect(screen.getByText('Project-Terminal-Suggest-Script')).toBeTruthy();

  act(() => xterm.data?.('\t'));
  expect(mocks.ptyWrite).toHaveBeenLastCalledWith(spawnOptions.id, 'ev');

  // 没有可补全的候选时，Tab 仍交给 shell
  act(() => xterm.data?.('\t'));
  expect(mocks.ptyWrite).toHaveBeenLastCalledWith(spawnOptions.id, '\t');

  // 提交过的命令进入历史并优先提示
  act(() => xterm.data?.('\x03'));
  act(() => xterm.data?.('echo ok'));
  act(() => xterm.data?.('\r'));
  expect(mocks.ptyWrite).toHaveBeenLastCalledWith(spawnOptions.id, '\r');
  act(() => xterm.data?.('echo o'));
  expect(screen.getByText('echo ok')).toBeTruthy();
  expect(screen.getByText('Project-Terminal-Suggest-History')).toBeTruthy();
});

test('browser mode edits the line locally and submits whole commands', async () => {
  mocks.isTauriRuntime.mockReturnValue(false);
  render(<TerminalPanel path='/work/demo' name='Demo' onClose={() => {}} />);
  await act(async () => {});
  const spawnOptions = mocks.ptySpawn.mock.calls[0]![0];
  expect(allWritten()).toContain('demo');

  act(() => xterm.data?.('git st'));
  expect(screen.getByText('git status')).toBeTruthy();
  expect(mocks.ptyWrite).not.toHaveBeenCalled();

  act(() => xterm.data?.('\t'));
  expect(screen.queryByText('git status')).toBeNull();
  expect(mocks.ptyWrite).not.toHaveBeenCalled();

  act(() => xterm.data?.('\r'));
  expect(mocks.ptyWrite).toHaveBeenCalledWith(spawnOptions.id, 'git status\r');

  act(() =>
    spawnOptions.onEvent({
      type: 'Data',
      data: btoa('On branch main\r\n'),
    }),
  );
  expect(allWritten()).toContain('On branch main');

  act(() => spawnOptions.onEvent({ type: 'Exit', data: 0 }));
  expect(lastWrite()).toContain('demo');
});

test('desktop switches scripts by interrupting current run and launching only the latest', async () => {
  let runner: ((script: string) => void) | null = null;
  render(
    <TerminalPanel
      path='/work/demo'
      name='Demo'
      onClose={() => {}}
      onRunnerChange={(run) => {
        runner = run;
      }}
    />,
  );
  await act(async () => {});
  const spawn = mocks.ptySpawn.mock.calls[0]![0];
  const prompt = btoa('PS C://demo> ');

  act(() => spawn.onEvent({ type: 'Data', data: prompt }));
  act(() => runner?.('dev'));
  expect(mocks.ptyWrite).toHaveBeenLastCalledWith(spawn.id, 'npm run dev\r');

  act(() =>
    spawn.onEvent({ type: 'Data', data: btoa('vite dev running\r\n') }),
  );
  act(() => runner?.('build'));
  expect(mocks.ptyWrite).toHaveBeenLastCalledWith(spawn.id, '\x03');
  act(() => runner?.('test'));
  const interrupts = mocks.ptyWrite.mock.calls.filter(
    ([, data]) => data === '\x03',
  ).length;
  expect(interrupts).toBe(1);
  expect(
    mocks.ptyWrite.mock.calls.some(([, data]) => data === 'npm run build\r'),
  ).toBe(false);

  act(() => spawn.onEvent({ type: 'Data', data: prompt }));
  expect(mocks.ptyWrite).toHaveBeenLastCalledWith(spawn.id, 'npm run test\r');
  expect(
    mocks.ptyWrite.mock.calls.some(([, data]) => data === 'npm run build\r'),
  ).toBe(false);
});

test('browser mode interrupts the current script and runs only the latest on exit', async () => {
  mocks.isTauriRuntime.mockReturnValue(false);
  let runner: ((script: string) => void) | null = null;
  render(
    <TerminalPanel
      path='/work/demo'
      name='Demo'
      onClose={() => {}}
      onRunnerChange={(run) => {
        runner = run;
      }}
    />,
  );
  await act(async () => {});
  const spawn = mocks.ptySpawn.mock.calls[0]![0];

  act(() => runner?.('dev'));
  expect(mocks.ptyWrite).toHaveBeenLastCalledWith(spawn.id, 'npm run dev\r');

  act(() => runner?.('build'));
  expect(mocks.ptyWrite).toHaveBeenLastCalledWith(spawn.id, '\x03');
  act(() => runner?.('test'));
  const interrupts = mocks.ptyWrite.mock.calls.filter(
    ([, data]) => data === '\x03',
  ).length;
  expect(interrupts).toBe(1);

  act(() => spawn.onEvent({ type: 'Exit', data: 130 }));
  expect(mocks.ptyWrite).toHaveBeenLastCalledWith(spawn.id, 'npm run test\r');
  expect(
    mocks.ptyWrite.mock.calls.some(([, data]) => data === 'npm run build\r'),
  ).toBe(false);
});
