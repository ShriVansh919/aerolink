import { lazy, Suspense } from 'react';
import { Navigate, useParams } from 'react-router';
import Common from './dashboard';
import { useStore } from './links';

// Until the server says who this is, whoever was here last is the best guess. Their page is fetched before anything shows.
const wasAdmin = localStorage.getItem('admin') === 'true';
const Admin = wasAdmin ? (await import('./admin')).default : lazy(() => import('./admin'));

/** One address for everyone: the admin gets their own dashboard, all others the common one. */
export default function Desk() {
  const { me, links } = useStore();
  const deeper = useParams()['*'];
  if (me ? me.admin : !links && wasAdmin)
    return (
      <Suspense>
        <Admin />
      </Suspense>
    );
  return deeper && links ? <Navigate to="/dashboard" replace /> : <Common />;
}
