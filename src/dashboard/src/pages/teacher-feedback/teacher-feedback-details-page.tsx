import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import axios from 'axios';
import { CheckCircle2, Pencil, Trash2, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import EditFeedbackModal from '@/components/teacher-feedback/edit-feedback-modal';
import { Avatar } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import DeleteModal from '@/components/ui/delete-modal';
import { PageHeader } from '@/components/ui/page-header';
import { Separator } from '@/components/ui/separator';
import { useDeleteModal } from '@/hooks/use-delete-modal';
import { useNumericParam } from '@/hooks/use-numeric-param';
import { useAuth } from '@/providers/auth.context';
import { teacherFeedbackService } from '@/services/teacher-feedback.service';
import { formatDateTime } from '@/utils/date.util';

import type { TeacherFeedbackDto } from 'dtos';

function getDeleteFeedbackErrorMessage(
  error: unknown,
  t: (key: string) => string,
): string {
  if (axios.isAxiosError(error)) {
    const status = error.response?.status;

    if (status === 403) {
      return t('pages.feedback.forbiddenDelete');
    }

    if (status === 404) {
      return t('pages.feedback.notFoundDelete');
    }
  }

  return t('pages.feedback.failedDelete');
}

export default function TeacherFeedbackDetailsPage() {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const { user } = useAuth();
  const feedbackId = useNumericParam('id');

  const [feedback, setFeedback] = useState<TeacherFeedbackDto | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [isNotFound, setIsNotFound] = useState(false);
  const [retryCount, setRetryCount] = useState(0);
  const [isEditOpen, setIsEditOpen] = useState(false);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const {
    itemToDelete: feedbackToDelete,
    isDeleting,
    deleteError,
    openDeleteModal,
    closeDeleteModal,
    handleDelete,
  } = useDeleteModal<TeacherFeedbackDto>(t('pages.feedback.failedDelete'), {
    resolveErrorMessage: (error) => getDeleteFeedbackErrorMessage(error, t),
  });

  useEffect(() => {
    if (!feedbackId) {
      return;
    }

    let isMounted = true;

    teacherFeedbackService
      .getFeedbackById(feedbackId)
      .then((data) => {
        if (isMounted) {
          setFeedback(data);
          setFetchError(null);
          setIsNotFound(false);
        }
      })
      .catch((error) => {
        console.error('Failed to fetch teacher feedback details:', error);

        if (isMounted) {
          setFeedback(null);
          if (axios.isAxiosError(error) && error.response?.status === 404) {
            setIsNotFound(true);
            setFetchError(null);
          } else {
            setIsNotFound(false);
            setFetchError(t('pages.feedback.failedLoadDetails'));
          }
        }
      })
      .finally(() => {
        if (isMounted) {
          setIsLoading(false);
        }
      });

    return () => {
      isMounted = false;
    };
  }, [feedbackId, retryCount, t]);

  const handleRetry = () => {
    setIsLoading(true);
    setFetchError(null);
    setIsNotFound(false);
    setRetryCount((previous) => previous + 1);
  };

  const handleUpdateSuccess = (updatedFeedback: TeacherFeedbackDto) => {
    setFeedback(updatedFeedback);
    setIsEditOpen(false);
    setSuccessMessage(t('pages.feedback.updateSuccess'));
  };

  const handleConfirmDelete = async () => {
    await handleDelete(
      (entryToRemove) =>
        teacherFeedbackService.deleteFeedback(entryToRemove.id),
      () => {
        navigate('/teacher-feedback');
      },
    );
  };

  if (!feedbackId) {
    return (
      <div className="mt-20 text-center text-2xl text-red-600">
        {t('pages.feedback.invalidId')}
      </div>
    );
  }

  if (isLoading) {
    return (
      <div className="mt-20 text-center text-2xl">
        {t('pages.feedback.loadingDetails')}
      </div>
    );
  }

  if (isNotFound) {
    return (
      <div className="mt-20 text-center text-2xl">
        {t('pages.feedback.notFound')}
      </div>
    );
  }

  if (fetchError) {
    return (
      <div className="mt-20 flex flex-col items-center justify-center gap-4 text-center">
        <p className="text-2xl text-red-600">{fetchError}</p>
        <Button variant="outline" onClick={handleRetry}>
          {t('pages.feedback.tryAgain')}
        </Button>
      </div>
    );
  }

  if (!feedback) {
    return (
      <div className="mt-20 text-center text-2xl">
        {t('pages.feedback.notFound')}
      </div>
    );
  }

  const isOwner = user?.id === feedback.generatedBy;

  return (
    <div className="space-y-8">
      <PageHeader
        title={t('pages.feedback.detailTitle', { id: feedback.id })}
        description={t('pages.feedback.detailDescription')}
        backTo={{
          href: '/teacher-feedback',
          label: t('pages.feedback.backToFeedback'),
        }}
        actions={
          isOwner
            ? [
                {
                  label: t('common.actions.edit'),
                  variant: 'secondary',
                  icon: <Pencil className="size-4" />,
                  onClick: () => {
                    setSuccessMessage(null);
                    setIsEditOpen(true);
                  },
                },
                {
                  label: t('common.actions.delete'),
                  variant: 'destructive',
                  icon: <Trash2 className="size-4" />,
                  onClick: () => {
                    setSuccessMessage(null);
                    openDeleteModal(feedback);
                  },
                },
              ]
            : undefined
        }
      />

      {successMessage && (
        <div
          role="status"
          className="flex items-center justify-between rounded-md border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800"
        >
          <div className="flex items-center gap-2">
            <CheckCircle2 className="size-4 shrink-0 text-emerald-600" />
            <span>{successMessage}</span>
          </div>

          <button
            type="button"
            onClick={() => setSuccessMessage(null)}
            aria-label={t('common.messages.close')}
            className="ms-4 cursor-pointer text-emerald-700 hover:text-emerald-900"
          >
            <X className="size-4" />
          </button>
        </div>
      )}

      <Card>
        <CardContent className="space-y-8 p-6 sm:p-8">
          <div className="grid grid-cols-1 gap-8 sm:grid-cols-2">
            <div className="flex flex-col gap-2">
              <span className="text-sm font-medium text-muted-foreground">
                {t('common.fields.student')}
              </span>
              <Link
                to={`/students/${feedback.student.userId}`}
                className="group flex w-fit items-center gap-3"
              >
                <Avatar
                  firstName={feedback.student.firstName}
                  lastName={feedback.student.lastName}
                  size="sm"
                />
                <div className="flex flex-col">
                  <span className="text-lg font-semibold text-primary group-hover:underline">
                    {feedback.student.firstName} {feedback.student.lastName}
                  </span>
                  <span className="text-xs text-muted-foreground">
                    {feedback.student.email}
                  </span>
                </div>
              </Link>
            </div>

            <div className="flex flex-col gap-2">
              <span className="text-sm font-medium text-muted-foreground">
                {t('common.fields.author')}
              </span>
              {feedback.generatedByUser.isTeacher ? (
                <Link
                  to={`/teachers/${feedback.generatedByUser.id}`}
                  className="group flex w-fit items-center gap-3"
                >
                  <Avatar
                    firstName={feedback.generatedByUser.firstName}
                    lastName={feedback.generatedByUser.lastName}
                    size="sm"
                  />
                  <div className="flex flex-col">
                    <span className="text-lg font-semibold text-primary group-hover:underline">
                      {feedback.generatedByUser.firstName}{' '}
                      {feedback.generatedByUser.lastName}
                    </span>
                    <span className="text-xs text-muted-foreground">
                      {feedback.generatedByUser.email}
                    </span>
                  </div>
                </Link>
              ) : (
                <div className="flex w-fit items-center gap-3">
                  <Avatar
                    firstName={feedback.generatedByUser.firstName}
                    lastName={feedback.generatedByUser.lastName}
                    size="sm"
                  />
                  <div className="flex flex-col">
                    <span className="text-lg font-semibold">
                      {feedback.generatedByUser.firstName}{' '}
                      {feedback.generatedByUser.lastName}
                    </span>
                    <span className="text-xs text-muted-foreground">
                      {feedback.generatedByUser.email}
                    </span>
                  </div>
                </div>
              )}
            </div>

            <div className="flex flex-col gap-1">
              <span className="text-sm font-medium text-muted-foreground">
                {t('common.fields.curriculum')}
              </span>
              <span className="text-lg font-semibold">
                {feedback.curriculumName ?? t('pages.feedback.generalNote')}
              </span>
            </div>

            <div className="flex flex-col gap-1">
              <span className="text-sm font-medium text-muted-foreground">
                {t('common.fields.createdAt')}
              </span>
              <span className="text-lg font-semibold">
                {formatDateTime(feedback.createdAt, i18n.resolvedLanguage)}
              </span>
            </div>
          </div>

          <Separator />

          <div className="flex flex-col gap-2">
            <span className="text-sm font-medium text-muted-foreground">
              {t('common.fields.summary')}
            </span>
            <p className="whitespace-pre-wrap break-words text-base leading-relaxed">
              {feedback.summary}
            </p>
          </div>
        </CardContent>
      </Card>

      <EditFeedbackModal
        open={isEditOpen}
        feedback={feedback}
        onClose={() => setIsEditOpen(false)}
        onUpdateSuccess={handleUpdateSuccess}
      />

      <DeleteModal
        open={feedbackToDelete !== null}
        title={t('common.messages.confirmDelete')}
        message={t('pages.feedback.deleteConfirmation', {
          student: `${feedback.student.firstName} ${feedback.student.lastName}`,
        })}
        onConfirm={handleConfirmDelete}
        onClose={closeDeleteModal}
        isLoading={isDeleting}
        error={deleteError}
      />
    </div>
  );
}
