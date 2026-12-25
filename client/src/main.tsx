import { MotionConfig } from 'motion/react';
import { lazy, StrictMode, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import { createBrowserRouter, RouterProvider } from 'react-router';
import './index.css';
import { load } from './links';
import { Toast } from './ui/toast';

const Start = lazy(() => import('./start'));
const Dashboard = lazy(() => import('./dashboard'));
const Nowhere = lazy(() => import('./nowhere'));

const router = createBrowserRouter([
  { path: '/', element: <Start /> },
  { path: '/dashboard', element: <Dashboard /> },
  { path: '*', element: <Nowhere /> },
]);

void load();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <MotionConfig reducedMotion="user" transition={{ type: 'spring', duration: 0.4, bounce: 0 }}>
      <Suspense>
        <RouterProvider router={router} />
      </Suspense>
      <Toast />
    </MotionConfig>
  </StrictMode>,
);
