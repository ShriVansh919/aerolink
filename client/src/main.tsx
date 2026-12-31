import { MotionConfig } from 'motion/react';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { createBrowserRouter, Navigate, RouterProvider } from 'react-router';
import './index.css';
import { load, sayTrouble } from './links';
import { Toast } from './ui/toast';

/** Each page's code is fetched when it is first opened. The page before it stays until then. */
const page = (fetch: () => Promise<{ default: React.ComponentType }>) => ({ lazy: async () => ({ Component: (await fetch()).default }), hydrateFallbackElement: <></> });

const router = createBrowserRouter([
  { path: '/', ...page(() => import('./start')) },
  { path: '/dashboard/*', ...page(() => import('./desk')) },
  { path: '/visitors', element: <Navigate to="/dashboard" replace /> },
  { path: '/privacy', ...page(() => import('./privacy')) },
  { path: '*', ...page(() => import('./nowhere')) },
]);

void load();
sayTrouble();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <MotionConfig reducedMotion="user" transition={{ type: 'spring', duration: 0.4, bounce: 0 }}>
      {/* Transitions would make a click wait for the moving threads. */}
      <RouterProvider router={router} useTransitions={false} />
      <Toast />
    </MotionConfig>
  </StrictMode>,
);
