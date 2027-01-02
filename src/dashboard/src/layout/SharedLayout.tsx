import { Navigate, Outlet } from 'react-router-dom';
import LeftNavbar from './LeftNavbar';
import UpperNavbar from './UpperNavbar';
import { useAuth } from '../providers/auth.context';
import { useTranslation } from 'react-i18next';

export default function SharedLayout() {
  const { t } = useTranslation();
  const { isAuthenticated, loading } = useAuth();

  if (loading) {
    return (
      <div className="flex h-screen items-center justify-center">
        <h2 className="text-xl font-bold">{t('common.loading')}</h2>
      </div>
    );
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" replace />;
  }

  return (
    <div className="flex min-h-screen w-full bg-background">
      <aside className="w-60 shrink-0 border-e border-sidebar-border bg-sidebar">
        <LeftNavbar />
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="h-16 shrink-0 border-b border-border bg-background">
          <UpperNavbar />
        </header>

        <main className="min-w-0 flex-1 overflow-y-auto bg-card p-8">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
