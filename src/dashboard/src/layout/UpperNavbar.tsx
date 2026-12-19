import { Bell, Languages } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { Button } from '@/components/ui/button';

export default function UpperNavbar() {
  const { t, i18n } = useTranslation();

  const currentLanguage = i18n.resolvedLanguage;
  const isArabic = currentLanguage === 'ar';

  const toggleLanguage = async () => {
    await i18n.changeLanguage(isArabic ? 'en' : 'ar');
  };

  return (
    <div className="flex h-full items-center justify-between gap-4 px-6">
      <div className="flex items-center gap-3">
        <h1 className="text-lg font-semibold">{t('common.dashboard')}</h1>
      </div>

      <div className="flex items-center gap-3">
        <Button variant="secondary" className="gap-2" onClick={toggleLanguage}>
          <Languages className="size-4" />
          <span>{t(isArabic ? 'languages.english' : 'languages.arabic')}</span>
        </Button>

        <Button
          variant="secondary"
          className="size-9 p-0"
          aria-label={t('common.notifications')}
        >
          <Bell className="size-4" />
        </Button>
      </div>
    </div>
  );
}
