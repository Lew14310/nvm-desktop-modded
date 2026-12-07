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
        path: 'fehelper',
        lazy: () => import('./pages/fehelper'),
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
