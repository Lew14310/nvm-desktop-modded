import { takeScreenshot } from '@/test/screenshot';
import { render } from 'vitest-browser-react';
import { page } from 'vitest/browser';
import { expect, test, vi } from 'vitest';
import { createMemoryRouter, RouterProvider } from 'react-router';
import '@/services/i18n';
import { InstallTasksProvider } from '@/components/install-tasks';
import { Versions } from './index';

vi.mock('@/app-context', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/app-context')>()),
  useAppContext: () => ({
    settings: { directory: '/tmp/nvmd', mirror: 'https://nodejs.org/dist' },
  }),
}));
vi.mock('@tauri-apps/api/core', async (original) => ({
  ...(await original<typeof import('@tauri-apps/api/core')>()),
  invoke: async (command: string) => {
    if (command === 'install_tasks') return [];
    throw new Error(command);
  },
}));
vi.mock('@/services/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/services/api')>()),
  getCurrent: () => ({ listen: async () => () => {} }),
}));
vi.mock('@/services/cmds', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/services/cmds')>()),
  installedList: async () => ['24.0.0'],
  installedListWithTray: async () => ['24.0.0'],
  vCurrent: async () => '24.0.0',
  versionList: async () => [],
  vSetCurrent: async () => {},
  uninstallNode: async () => {},
  installNode: async () => '',
  installNodeCancel: async () => {},
}));

const release = (version: string, supported = true): Nvmd.Version =>
  ({
    version,
    files: supported
      ? [
          'osx-arm64-tar',
          'osx-x64-tar',
          'linux-arm64',
          'linux-x64',
          'win-arm64-zip',
          'win-x64-zip',
        ]
      : [],
    date: '2026-01-01',
    lts: false,
    npm: '10.0.0',
    v8: '12.0.0',
  }) as Nvmd.Version;

const releases = [
  release('v24.1.0'),
  release('v24.0.0'),
  release('v22.12.0'),
  release('v20.0.0'),
  release('v18.0.0', false),
];

async function renderCatalog() {
  const router = createMemoryRouter([
    {
      path: '/',
      loader: () => ['24.0.0', releases, ['24.0.0']],
      Component: Versions,
      HydrateFallback: () => null,
    },
  ]);
  const screen = await render(
    <InstallTasksProvider>
      <div className='h-screen bg-background p-6 text-foreground'>
        <RouterProvider router={router} />
      </div>
    </InstallTasksProvider>,
  );
  return screen;
}

test('catalog groups releases into major cards sorted newest first', async () => {
  await page.viewport(1100, 800);
  const screen = await renderCatalog();

  await expect
    .element(screen.getByRole('tablist', { name: 'All versions' }))
    .toBeVisible();
  await expect.element(screen.getByText('Installed versions')).toBeVisible();
  await expect.element(screen.getByText('5 releases')).toBeVisible();

  const cards = screen
    .getByRole('button', { name: /^v\d+ · \d+ releases$/ })
    .all();
  expect(
    cards.map((card) => card.element().getAttribute('aria-label')),
  ).toEqual([
    'v24 · 2 releases',
    'v22 · 1 releases',
    'v20 · 1 releases',
    'v18 · 1 releases',
  ]);
  await takeScreenshot('nvmd-catalog-cards');
});

test('opening a major card shows its minor releases in a right drawer', async () => {
  await page.viewport(1100, 800);
  const screen = await renderCatalog();

  await screen.getByRole('button', { name: /^v24 / }).click();

  const drawer = screen.getByRole('dialog');
  await expect.element(drawer).toBeVisible();
  await expect
    .element(drawer.getByText('v24.1.0', { exact: true }))
    .toBeVisible();
  await expect
    .element(drawer.getByText('v24.0.0', { exact: true }))
    .toBeVisible();
  await expect
    .element(drawer.getByText('v22.12.0', { exact: true }))
    .not.toBeInTheDocument();
  // The installed release exposes actions instead of the install button.
  await expect
    .element(drawer.getByText('Current', { exact: true }))
    .toBeVisible();
  await expect
    .element(drawer.getByRole('button', { name: 'Install v24.1.0' }))
    .toBeVisible();
  await expect
    .element(drawer.getByRole('button', { name: 'More v24.0.0' }))
    .toBeVisible();
  await takeScreenshot('nvmd-catalog-drawer');
});

test('installing a minor release opens the install dialog', async () => {
  await page.viewport(1100, 800);
  const screen = await renderCatalog();

  await screen.getByRole('button', { name: /^v24 / }).click();
  await screen.getByRole('button', { name: 'Install v24.1.0' }).click();

  await expect
    .element(screen.getByRole('alertdialog', { name: 'Start install' }))
    .toBeVisible();
  await expect
    .element(screen.getByText('v24.1.0', { exact: true }))
    .toBeVisible();
});
