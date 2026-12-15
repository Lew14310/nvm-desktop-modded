import { mockIPC } from '@tauri-apps/api/mocks';
import { expect, test, vi } from 'vitest';
import {
  batchUpdateProjectVersion,
  installedListWithTray,
  versionList,
  vSetCurrent,
} from './cmds';

test('version list hides pre-release builds the installer rejects', async () => {
  mockIPC(() => [
    { version: 'v27.0.0-alpha.0.2.0' },
    { version: 'v26.14.0' },
    { version: 'v25.9.0' },
  ]);
  const list = await versionList();
  expect(list.map((item) => item.version)).toEqual(['v26.14.0', 'v25.9.0']);
});

test('refreshing the tray requests fresh installed versions', async () => {
  const ipc = vi.fn(() => ['22.0.0']);
  mockIPC(ipc);
  await expect(installedListWithTray(true)).resolves.toEqual(['22.0.0']);
  expect(ipc).toHaveBeenCalledWith('installed_list', {
    fetch: true,
    tray: true,
  });
});

test('a failed version switch rejects so callers can retain their current state', async () => {
  mockIPC(() => {
    throw new Error('version is not installed');
  });
  await expect(vSetCurrent('22.0.0')).rejects.toThrow(
    'version is not installed',
  );
});

test('batch project writes preserve paths containing spaces and Unicode', async () => {
  const ipc = vi.fn(() => undefined);
  mockIPC(ipc);
  const paths = ['/projects/my app', '/projects/项目'];
  await batchUpdateProjectVersion(paths, '22.0.0');
  expect(ipc).toHaveBeenCalledWith('batch_update_project_version', {
    paths,
    version: '22.0.0',
  });
});
