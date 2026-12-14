import { createMemoryRouter, type RouteObject } from 'react-router';

import { ErrorBoundary } from '@/components/error-boundary';
import Home from '@/pages/home';
import { Versions, loader as VersionsLoader } from './pages/versions';

const routes: RouteObject[] = [
  {
    path: '/',
    element: <Home />,
    hydrateFallbackElement: <div />,
    errorElement: <ErrorBoundary />,
    children: [
      {
        path: 'versions',
        loader: VersionsLoader,
        element: <Versions />,
        errorElement: <ErrorBoundary />,
      },
      {
        path: 'installed',
        lazy: () => import('@/pages/installed'),
        errorElement: <ErrorBoundary />,
      },
      {
        path: 'projects',
        lazy: () => import('./pages/projects'),
        errorElement: <ErrorBoundary />,
      },
      {
        path: 'groups',
        lazy: () => import('./pages/groups'),
        errorElement: <ErrorBoundary />,
      },
      {
        path: 'jdk',
        lazy: () => import('./pages/jdk'),
        errorElement: <ErrorBoundary />,
      },
      {
        path: 'cloud-project',
        lazy: () => import('./pages/cloud-project'),
        errorElement: <ErrorBoundary />,
      },
      {
        path: 'memos',
        lazy: () => import('./pages/memos'),
        errorElement: <ErrorBoundary />,
      },
      {
        path: 'clipboard',
        lazy: () => import('./pages/clipboard'),
        errorElement: <ErrorBoundary />,
      },
      {
        path: 'novels',
        lazy: () => import('./pages/novel'),
        errorElement: <ErrorBoundary />,
      },
      {
        path: 'bookmarks',
        lazy: () => import('./pages/bookmarks'),
        errorElement: <ErrorBoundary />,
      },
      {
        path: 'tools',
        lazy: () => import('./pages/tools'),
        errorElement: <ErrorBoundary />,
      },
      {
        path: 'commands',
        lazy: () => import('./pages/commands'),
        errorElement: <ErrorBoundary />,
      },
      {
        path: 'netlog',
        lazy: () => import('./pages/netlog'),
        errorElement: <ErrorBoundary />,
      },
      {
        path: 'game',
        lazy: () => import('./pages/game'),
        errorElement: <ErrorBoundary />,
      },
      // 原来挂在导航底部的浮层入口，现在都是独立页面
      // （「版本与更新」并进设置页，不再有 /update 路由）
      {
        path: 'theme',
        lazy: () => import('./pages/home/theme'),
        errorElement: <ErrorBoundary />,
      },
      {
        path: 'tip',
        lazy: () => import('./pages/home/tip'),
        errorElement: <ErrorBoundary />,
      },
      {
        path: 'configuration',
        lazy: () => import('./pages/home/configuration'),
        errorElement: <ErrorBoundary />,
      },
      {
        path: 'mcp',
        lazy: () => import('./pages/home/mcp'),
        errorElement: <ErrorBoundary />,
      },
      {
        path: 'menu',
        lazy: () => import('./pages/home/nav-settings'),
        errorElement: <ErrorBoundary />,
      },
      {
        path: 'launcher',
        lazy: () => import('./pages/home/launcher'),
        errorElement: <ErrorBoundary />,
      },
      {
        path: 'setting',
        lazy: () => import('./pages/home/setting'),
        errorElement: <ErrorBoundary />,
      },
    ],
  },
];

const router = createMemoryRouter(routes, {
  // 默认落在收藏夹
  initialEntries: ['/bookmarks'],
});

export { router };
