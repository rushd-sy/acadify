import { Languages } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useLocation } from 'react-router-dom';

import { Button } from '@/components/ui/button';
import { NAVBAR_ELEMENTS } from './navigation';

export default function UpperNavbar() {
  const { t, i18n } = useTranslation();
  const { pathname } = useLocation();

  const firstSegment = pathname.split('/')[1];
  const currentNavItem = NAVBAR_ELEMENTS.find(
    (item) => item.path === `/${firstSegment}`,
  );
  const pageTitle = t(currentNavItem?.name ?? 'common.dashboard');

  const currentLanguage = i18n.resolvedLanguage;
  const isArabic = currentLanguage === 'ar';

  const toggleLanguage = async () => {
    await i18n.changeLanguage(isArabic ? 'en' : 'ar');
  };

  return (
    <div className="flex h-full items-center justify-between gap-4 px-6">
      <div className="flex items-center gap-3">
        <p className="text-lg font-semibold">{pageTitle}</p>
      </div>

      <div className="flex items-center gap-3">
        <Button variant="secondary" className="gap-2" onClick={toggleLanguage}>
          <Languages className="size-4" />
          <span>{t(isArabic ? 'languages.english' : 'languages.arabic')}</span>
        </Button>
      </div>
    </div>
  );
}
