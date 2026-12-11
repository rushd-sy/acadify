import { useTranslation } from 'react-i18next';

export default function ErrorPage() {
  const { t } = useTranslation();
  return (
    <div>
      <h1>{t('pages.error.notFound')}</h1>
    </div>
  );
}
