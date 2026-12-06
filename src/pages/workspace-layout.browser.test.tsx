import { render } from 'vitest-browser-react';
import { page } from 'vitest/browser';
import { expect, test, vi } from 'vitest';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { TooltipProvider } from '@/components/ui';
import '@/services/i18n';
import { Component as Projects } from './projects';
import { Component as Groups } from './groups';

vi.mock('@/app-context', () => ({
  useAppContext: () => ({ settings: { directory: '/tmp/nvmd' } }),
}));
vi.mock('@/services/api', async (original) => ({
  ...(await original<typeof import('@/services/api')>()),
  getCurrent: () => ({ listen: async () => () => {} }),
}));
vi.mock('@/services/cmds', async (original) => ({
  ...(await original<typeof import('@/services/cmds')>()),
  installedList: async () => ['24.22.1'],
  projectList: async () => [],
  updateProjects: async () => {},
  updateProjectsWithoutTray: async () => {},
  updateGroups: async () => {},
  openDir: async () => {},
  openWithVSCode: async () => {},
  openWithWebStorm: async () => {},
}));
const projects = [
  {
    name: 'A project with a long name',
    path: '/tmp/a/very/long/project/path',
    version: '24.22.1',
    active: true,
    createAt: '',
    updateAt: '',
  },
];
const groups = [
  {
    name: 'Development group',
    desc: 'A long group description',
    version: '24.22.1',
    projects: [projects[0].path],
  },
];

const renderPage = (Component: React.FC) => {
  const router = createMemoryRouter([
    {
      path: '/',
      Component,
      loader: () => [projects, groups, ['24.22.1']],
      HydrateFallback: () => null,
    },
  ]);

  return render(
    <TooltipProvider>
      <div className='group/sidebar-wrapper h-screen p-6'>
        <aside data-slot='sidebar' data-state='collapsed' hidden />
        <RouterProvider router={router} />
      </div>
    </TooltipProvider>,
  );
};

test('Projects render as cards that never overflow a narrow window', async () => {
  const screen = await renderPage(Projects);

  await expect
    .element(screen.getByText('A project with a long name'))
    .toBeVisible();
  await expect
    .element(screen.getByText('/tmp/a/very/long/project/path'))
    .toBeVisible();
  expect(document.querySelectorAll('#project-catalog article').length).toBe(1);

  for (const width of [1000, 800, 420]) {
    await page.viewport(width, 720);
    await vi.waitFor(() => {
      expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(
        document.documentElement.clientWidth + 1,
      );
    });
  }

  await screen.unmount();
});

test('Groups render as cards that never overflow a narrow window', async () => {
  const screen = await renderPage(Groups);

  await expect.element(screen.getByText('Development group')).toBeVisible();
  await expect
    .element(screen.getByText('A long group description'))
    .toBeVisible();
  expect(document.querySelectorAll('#group-catalog article').length).toBe(1);

  for (const width of [1000, 800, 420]) {
    await page.viewport(width, 720);
    await vi.waitFor(() => {
      expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(
        document.documentElement.clientWidth + 1,
      );
    });
  }

  await screen.unmount();
});

test('A project name can be renamed inline', async () => {
  const screen = await renderPage(Projects);

  await screen
    .getByRole('button', { name: /Edit display name/ })
    .first()
    .click();

  const input = screen.getByRole('textbox', { name: 'Display name' });
  await expect.element(input).toBeVisible();
  await input.fill('Frontend app');
  input.element().blur();

  await expect.element(screen.getByText('Frontend app')).toBeVisible();
  // The folder name stays visible underneath the custom name.
  await expect
    .element(screen.getByText('A project with a long name', { exact: true }))
    .toBeVisible();

  await screen.unmount();
});
