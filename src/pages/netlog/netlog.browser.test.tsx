import { render } from 'vitest-browser-react';
import { expect, test, vi } from 'vitest';

import NetlogPage from './index';

const state = vi.hoisted(() => {
  const calls: [string, Record<string, unknown> | undefined][] = [];
  const toasts: string[] = [];
  let projects = [
    {
      id: 'p1',
      name: 'HIS',
      bases: [{ id: 'b1', base: 'https://his.djsd.kcguoyi.com/businessApi' }],
    },
  ];
  return {
    calls,
    toasts,
    get projects() {
      return projects;
    },
    setProjects(next: typeof projects) {
      projects = next;
    },
  };
});

// 页面只用了 success / error，隔离测试里没有挂 Toaster
vi.mock('sonner', () => ({
  toast: {
    success: (message: string) => state.toasts.push(message),
    error: (message: string) => state.toasts.push(message),
  },
}));

vi.mock('@tauri-apps/api/core', () => ({
  invoke: async (cmd: string, args?: Record<string, unknown>) => {
    state.calls.push([cmd, args]);
    switch (cmd) {
      case 'netlog_port':
        return 4789;
      case 'netlog_projects':
        return state.projects;
      case 'netlog_days':
        return ['2026-12-14'];
      case 'project_list':
        return [
          { name: 'nvm-desktop', path: 'D:/code/nvm-desktop' },
          { name: 'problemSolving', path: 'D:/code/problemSolving' },
          { name: 'HIS', path: 'D:/code/his' },
        ];
      case 'netlog_hits':
        return [
          {
            id: 'h1',
            at: new Date(2026, 11, 14, 10, 0, 0).getTime(),
            day: '2026-12-14',
            method: 'POST',
            url: 'https://his.djsd.kcguoyi.com/businessApi/patient/list?page=1',
            host: 'his.djsd.kcguoyi.com',
            path: '/businessApi/patient/list',
            query: 'page=1',
            status: 200,
            ms: 32,
            size: 128,
            error: null,
            projectId: 'p1',
            reqHeaders: [['authorization', 'Bearer t']],
            resHeaders: [],
            reqType: 'application/json',
            reqBody: '{"name":"张三"}',
            reqTruncated: false,
            resType: 'application/json',
            resBody: '{"total":2}',
            resTruncated: false,
          },
        ];
      case 'netlog_replay':
        return {
          id: 'h2',
          at: new Date(2026, 11, 14, 10, 1, 0).getTime(),
          day: '2026-12-14',
          method: 'POST',
          url: 'https://his.djsd.kcguoyi.com/businessApi/patient/list?page=1',
          host: 'his.djsd.kcguoyi.com',
          path: '/businessApi/patient/list',
          query: 'page=1',
          status: 200,
          ms: 12,
          size: 128,
          error: null,
          projectId: 'p1',
          reqHeaders: [],
          resHeaders: [],
          reqType: 'application/json',
          reqBody: '{"name":"张三"}',
          reqTruncated: false,
          resType: 'application/json',
          resBody: '{"total":2}',
          resTruncated: false,
        };
      case 'netlog_import_projects': {
        const names = (args?.names ?? []) as string[];
        const next = [
          ...state.projects,
          ...names.map((name, index) => ({
            id: `new${index}`,
            name,
            bases: [],
          })),
        ];
        state.setProjects(next);
        return next;
      }
      default:
        return null;
    }
  },
}));

vi.mock('@tauri-apps/api/event', () => ({
  listen: async () => () => {},
}));

vi.mock('react-i18next', () => {
  const translate = (key: string, options?: Record<string, unknown>) =>
    options && 'n' in options ? `${key} ${String(options.n)}` : key;
  return { useTranslation: () => ({ t: translate }) };
});

test('项目可以从 Node 项目列表拉过来', async () => {
  const screen = await render(<NetlogPage />);

  await expect.element(screen.getByTitle('HIS')).toBeVisible();

  await screen.getByTitle('Netlog-New-Project').click();
  // Node 项目列表是点开新建面板时才拉的
  await expect.element(screen.getByText('Netlog-From-Node')).toBeVisible();
  await expect.element(screen.getByText('nvm-desktop')).toBeVisible();
  await expect.element(screen.getByText('problemSolving')).toBeVisible();

  await screen.getByText('nvm-desktop').click();
  await vi.waitFor(() => {
    expect(
      state.calls.some(
        ([cmd, args]) =>
          cmd === 'netlog_import_projects' &&
          JSON.stringify(args?.names) === JSON.stringify(['nvm-desktop']),
      ),
    ).toBe(true);
  });
});

test('请求参数可以复制成 JSON', async () => {
  // 无头浏览器不给剪贴板权限，这里自己接住写进去的内容
  const copied: string[] = [];
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: {
      writeText: async (text: string) => {
        copied.push(text);
      },
    },
  });

  const screen = await render(<NetlogPage />);

  // 分组默认展开，直接点这条请求把它摊开
  await screen.getByText('?page=1').click();

  // 请求头是单独一块，不跟参数混在一起
  await expect.element(screen.getByText('Netlog-Req-Headers')).toBeVisible();
  await expect.element(screen.getByText('authorization:')).toBeVisible();

  const buttons = screen.getByTitle('Netlog-Copy-Json').all();
  // 参数、请求头、返回参数
  expect(buttons.length).toBe(3);
  await buttons[0].click();

  // 复制出去的是 query + body，头不在里面
  await vi.waitFor(() => {
    expect(state.toasts).toContain('Netlog-Copied-Json');
    const payload = JSON.parse(copied[0]) as Record<string, unknown>;
    expect(payload.query).toEqual({ page: '1' });
    expect(payload.body).toEqual({ name: '张三' });
    expect(payload.headers).toBeUndefined();
  });
});

test('可以按原参数重新发起', async () => {
  const screen = await render(<NetlogPage />);

  await screen.getByText('?page=1').click();
  await screen.getByText('Netlog-Replay').click();

  await vi.waitFor(() => {
    expect(
      state.calls.some(
        ([cmd, args]) => cmd === 'netlog_replay' && args?.id === 'h1',
      ),
    ).toBe(true);
    expect(state.toasts).toContain('Netlog-Replayed');
  });
});
