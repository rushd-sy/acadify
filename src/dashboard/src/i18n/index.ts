import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';

import enTranslation from './locales/en/translation.json';
import arTranslation from './locales/ar/translation.json';

const savedLanguage = localStorage.getItem('language');
i18n.use(initReactI18next).init({
  resources: {
    en: {
      translation: enTranslation,
    },
    ar: {
      translation: arTranslation,
    },
  },
  lng: savedLanguage === 'ar' ? 'ar' : 'en',
  fallbackLng: 'en',
  interpolation: {
    escapeValue: false,
  },
});

const updateDocumentDirection = (language: string) => {
  const isArabic = language === 'ar';

  document.documentElement.lang = language;
  document.documentElement.dir = isArabic ? 'rtl' : 'ltr';
};

i18n.on('languageChanged', updateDocumentDirection);
i18n.on('languageChanged', (language: string) => {
  localStorage.setItem('language', language);
});

updateDocumentDirection(i18n.resolvedLanguage ?? i18n.language);

export default i18n;
