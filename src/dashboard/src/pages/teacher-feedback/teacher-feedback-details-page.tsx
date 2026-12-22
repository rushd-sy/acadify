import { useNavigate } from 'react-router-dom';

import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { useNumericParam } from '@/hooks/use-numeric-param';
import { useTranslation } from 'react-i18next';

export default function TeacherFeedbackDetailsPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const feedbackId = useNumericParam('id');

  if (!feedbackId) {
    return (
      <div className="mt-20 text-center text-2xl text-red-600">
        {t('pages.feedback.invalidId')}
      </div>
    );
  }

  return (
    <div className="w-full min-h-screen bg-white p-8">
      <Card className="border-0 shadow-none">
        <CardHeader className="border-b bg-white pb-6 px-0">
          <CardTitle className="mx-auto text-2xl font-bold">
            <h1>{t('pages.feedback.details')}</h1>
          </CardTitle>
        </CardHeader>

        <CardContent className="pt-10 px-0">
          <div className="mx-auto w-full max-w-3xl text-center text-sm text-muted-foreground">
            {t('pages.feedback.detailsPlaceholder', { id: feedbackId })}
          </div>
        </CardContent>

        <CardFooter className="flex justify-end gap-3 border-t bg-gray-50/50 pt-6">
          <Button
            variant="secondary"
            onClick={() => navigate('/teacher-feedback')}
          >
            {t('common.actions.back')}
          </Button>
        </CardFooter>
      </Card>
    </div>
  );
}
