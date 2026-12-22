import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { useTranslation } from 'react-i18next';

export default function HomePage() {
  const { t } = useTranslation();

  return (
    <div className="flex flex-col items-center justify-center min-h-[80vh] p-8 w-full">
      <Card className="w-full max-w-3xl text-center shadow-sm border-gray-100">
        <CardHeader className="pb-4">
          <CardTitle className="text-4xl font-bold text-gray-900 tracking-tight">
            <h1>{t('home.title')}</h1>
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-6">
          <p className="text-lg text-gray-600 leading-relaxed">
            {t('home.description')}
          </p>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 pt-8 mt-8 border-t border-gray-100">
            <div className="p-4 rounded-lg bg-gray-50">
              <h3 className="font-semibold text-gray-900 mb-2">
                {t('home.features.trackProgress.title')}
              </h3>
              <p className="text-sm text-gray-500">
                {t('home.features.trackProgress.description')}
              </p>
            </div>
            <div className="p-4 rounded-lg bg-gray-50">
              <h3 className="font-semibold text-gray-900 mb-2">
                {t('home.features.manageSections.title')}
              </h3>
              <p className="text-sm text-gray-500">
                {t('home.features.manageSections.description')}
              </p>
            </div>
            <div className="p-4 rounded-lg bg-gray-50">
              <h3 className="font-semibold text-gray-900 mb-2">
                {t('home.features.generateReports.title')}
              </h3>
              <p className="text-sm text-gray-500">
                {t('home.features.generateReports.description')}
              </p>
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
