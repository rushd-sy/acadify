import { Card, CardContent } from '@/components/ui/card';
import { PageHeader } from '@/components/ui/page-header';
import { useNumericParam } from '@/hooks/use-numeric-param';
import { useTranslation } from 'react-i18next';

export default function TeacherFeedbackDetailsPage() {
  const { t } = useTranslation();
  const feedbackId = useNumericParam('id');

  if (!feedbackId) {
    return (
      <div className="mt-20 text-center text-2xl text-red-600">
        {t('pages.feedback.invalidId')}
      </div>
    );
  }

  return (
    <div className="space-y-8">
      <PageHeader
        title={t('pages.feedback.detailTitle', { id: feedbackId })}
        description={t('pages.feedback.detailDescription')}
        backTo={{
          href: '/teacher-feedback',
          label: t('pages.feedback.backToFeedback'),
        }}
      />

      <Card>
        <CardContent className="p-6 sm:p-8">
          <div className="text-sm text-muted-foreground">
            {t('pages.feedback.detailsPlaceholder', { id: feedbackId })}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
