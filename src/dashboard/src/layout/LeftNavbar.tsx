import { GraduationCap, LogOut } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { NavLink, useNavigate } from 'react-router-dom';

import { Button } from '@/components/ui/button';
import { useAuth } from '../providers/auth.context';
import { NAVBAR_ELEMENTS } from './navigation';

export default function LeftNavbar() {
  const navigate = useNavigate();
  const { logout } = useAuth();
  const { t } = useTranslation();

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  return (
    <nav className="flex h-full flex-col bg-sidebar text-sidebar-foreground">
      {/* Brand */}
      <div className="flex h-16 items-center gap-3 border-b border-sidebar-border/30 px-4">
        <div className="flex size-9 items-center justify-center rounded-lg bg-sidebar-primary text-sidebar-primary-foreground">
          <GraduationCap className="size-5" />
        </div>

        <div className="flex flex-col">
          <span className="text-sm font-semibold text-sidebar-foreground">
            Acadify
          </span>
          <span className="text-xs text-sidebar-foreground/70">
            {t('brand.tagline')}
          </span>
        </div>
      </div>

      {/* Navigation */}
      <div className="flex-1 space-y-6 p-3">
        <div>
          <p className="mb-3 px-3 text-xs font-medium text-sidebar-muted-foreground">
            {t('navigation.platform')}
          </p>

          <div className="space-y-1">
            {NAVBAR_ELEMENTS.map(({ name, path, icon: Icon }) => (
              <NavLink
                key={path}
                to={path}
                end={path === '/home'}
                className="block"
              >
                {({ isActive }) => (
                  <Button
                    variant="secondary"
                    className={`w-full justify-start gap-3 border-0 transition-colors ${
                      isActive
                        ? 'bg-sidebar-accent font-semibold text-sidebar-accent-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground'
                        : 'bg-transparent text-sidebar-foreground/80 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground'
                    }`}
                  >
                    <Icon className="size-4 shrink-0" />
                    <span>{t(name)}</span>
                  </Button>
                )}
              </NavLink>
            ))}
          </div>
        </div>
      </div>

      {/* Logout */}
      <div className="border-t border-sidebar-border/30 p-3">
        <Button
          variant="secondary"
          className="w-full justify-start gap-3 border-0 bg-transparent text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
          onClick={handleLogout}
        >
          <LogOut className="size-4 shrink-0" />
          <span>{t('navigation.logout')}</span>
        </Button>
      </div>
    </nav>
  );
}
