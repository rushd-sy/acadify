
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import axios from 'axios';
import { CheckCircle2, Eye, Pencil, Trash2, X } from 'lucide-react';

import EditFeedbackModal from '@/components/teacher-feedback/edit-feedback-modal';
import { Avatar } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { DataTable } from '@/components/ui/data-table';
import type { DataTableColumn } from '@/components/ui/data-table';
import DeleteModal from '@/components/ui/delete-modal';
import { RowActionsMenu } from '@/components/ui/dropdown-menu';
import { PageHeader } from '@/components/ui/page-header';
import { useDeleteModal } from '@/hooks/use-delete-modal';
import { getApiErrorMessage } from '@/lib/api-error.util';
import { useAuth } from '@/providers/auth.context';
import { teacherFeedbackService } from '@/services/teacher-feedback.service';
import { formatDateTime } from '@/utils/date.util';

import type { TeacherFeedbackDto } from 'dtos';
import { useTranslation } from 'react-i18next';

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

export default function TeacherFeedbackPage() {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const { user } = useAuth();

  const [feedbackEntries, setFeedbackEntries] = useState<TeacherFeedbackDto[]>(
    [],
  );
  const [feedbackToEdit, setFeedbackToEdit] =
    useState<TeacherFeedbackDto | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [retryCount, setRetryCount] = useState(0);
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
    let isMounted = true;

    teacherFeedbackService
      .getAllFeedback()
      .then((data) => {
        if (isMounted) {
          setFeedbackEntries(data);
        }
      })
      .catch((error) => {
        console.error('Failed to fetch teacher feedback:', error);

        if (isMounted) {
          setFeedbackEntries([]);
          setFetchError(
            getApiErrorMessage(error) ?? t('pages.feedback.failedLoad'),
          );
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
  }, [retryCount, t]);

  const handleRetry = () => {
    setIsLoading(true);
    setFetchError(null);
    setSuccessMessage(null);
    setRetryCount((previous) => previous + 1);
  };

  const handleUpdateSuccess = (updatedFeedback: TeacherFeedbackDto) => {
    setFeedbackEntries((previous) =>
      previous.map((entry) =>
        entry.id === updatedFeedback.id ? updatedFeedback : entry,
      ),
    );
    setFeedbackToEdit(null);
    setSuccessMessage(t('pages.feedback.updateSuccess'));
  };

  const handleConfirmDelete = async () => {
    await handleDelete(
      (entryToRemove) =>
        teacherFeedbackService.deleteFeedback(entryToRemove.id),
      (deletedEntry) => {
        setFeedbackEntries((previous) =>
          previous.filter((entry) => entry.id !== deletedEntry.id),
        );
        setSuccessMessage(t('pages.feedback.deleteSuccess'));
      },
    );
  };

  const columns: DataTableColumn<TeacherFeedbackDto>[] = [
    {
      id: 'student',
      header: t('common.fields.student'),
      cell: (entry) => (
        <div className="flex items-center gap-3">
          <Avatar
            firstName={entry.student.firstName}
            lastName={entry.student.lastName}
            size="sm"
          />

          <div className="flex flex-col">
            <span className="font-medium">
              {entry.student.firstName} {entry.student.lastName}
            </span>

            <span className="text-xs text-muted-foreground">
              {entry.student.email}
            </span>
          </div>
        </div>
      ),
    },
    {
      id: 'generatedBy',
      header: t('common.fields.author'),
      cell: (entry) => (
        <div className="flex flex-col">
          <span className="font-medium">
            {entry.generatedByUser.firstName} {entry.generatedByUser.lastName}
          </span>

          <span className="text-xs text-muted-foreground">
            {entry.generatedByUser.email}
          </span>
        </div>
      ),
    },
    {
      id: 'curriculum',
      header: t('common.fields.curriculum'),
      cell: (entry) => entry.curriculumName ?? t('pages.feedback.generalNote'),
    },
    {
      id: 'summary',
      header: t('common.fields.summary'),
      accessorKey: 'summary',
      className: 'max-w-md whitespace-normal break-words text-sm',
      cell: (entry) => <p className="line-clamp-2">{entry.summary}</p>,
    },
    {
      id: 'createdAt',
      header: t('common.fields.createdAt'),
      accessorKey: 'createdAt',
      cell: (entry) => (
        <span className="whitespace-nowrap text-sm text-muted-foreground">
          {formatDateTime(entry.createdAt, i18n.resolvedLanguage)}
        </span>
      ),
    },
  ];

  return (
    <div>
      <PageHeader
        title={t('pages.feedback.title')}
        description={t('pages.feedback.description')}
      />

      {successMessage && (
        <div
          role="status"
          className="mt-4 flex items-center justify-between rounded-md border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800"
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

      <DataTable
        columns={columns}
        data={feedbackEntries}
        rowKey="id"
        isLoading={isLoading}
        loadingMessage={t('pages.feedback.loading')}
        onRowClick={(entry) => navigate(`/teacher-feedback/${entry.id}`)}
        actions={(entry) => (
          <RowActionsMenu
            label={t('common.messages.actionsFor', {
              name: `${entry.student.firstName} ${entry.student.lastName}`,
            })}
            items={[
              {
                label: t('common.actions.viewDetails'),
                icon: <Eye className="size-4 shrink-0" aria-hidden="true" />,
                onSelect: () => navigate(`/teacher-feedback/${entry.id}`),
              },
              ...(user?.id === entry.generatedBy
                ? [
                    {
                      label: t('common.actions.edit'),
                      icon: (
                        <Pencil
                          className="size-4 shrink-0"
                          aria-hidden="true"
                        />
                      ),
                      onSelect: () => {
                        setSuccessMessage(null);
                        setFeedbackToEdit(entry);
                      },
                    },
                    {
                      label: t('common.actions.delete'),
                      icon: (
                        <Trash2
                          className="size-4 shrink-0"
                          aria-hidden="true"
                        />
                      ),
                      variant: 'destructive' as const,
                      onSelect: () => {
                        setSuccessMessage(null);
                        openDeleteModal(entry);
                      },
                    },
                  ]
                : []),
            ]}
          />
        )}
        error={
          fetchError ? (
            <div className="flex flex-col items-center justify-center gap-3 py-6">
              <p className="text-sm font-medium">{fetchError}</p>

              <Button variant="outline" onClick={handleRetry}>
                {t('pages.feedback.tryAgain')}
              </Button>
            </div>
          ) : undefined
        }
        emptyMessage={
          searchQuery.trim() ? (
            <div className="flex flex-col items-center justify-center gap-2 py-6 text-muted-foreground">
              <p className="text-sm font-medium">
                {t('pages.feedback.emptySearch')}
              </p>

              <Button variant="outline" onClick={() => setSearchQuery('')}>
                {t('common.actions.clearSearch')}
              </Button>
            </div>
          ) : (
            t('pages.feedback.empty')
          )
        }
        search={{
          value: searchQuery,
          placeholder: t('pages.feedback.search'),
          onChange: setSearchQuery,
          filter: (entry, query) => {
            const normalized = query.trim().toLowerCase();

            if (!normalized) return true;

            const searchableValues = [
              `${entry.student.firstName} ${entry.student.lastName}`,
              entry.student.email,
              `${entry.generatedByUser.firstName} ${entry.generatedByUser.lastName}`,
              entry.generatedByUser.email,
              entry.curriculumName,
              entry.summary,
            ];

            return searchableValues.some(
              (value) => value?.toLowerCase().includes(normalized) ?? false,
            );
          },
        }}
      />

      <EditFeedbackModal
        open={feedbackToEdit !== null}
        feedback={feedbackToEdit}
        onClose={() => setFeedbackToEdit(null)}
        onUpdateSuccess={handleUpdateSuccess}
      />

      <DeleteModal
        open={feedbackToDelete !== null}
        title={t('common.messages.confirmDelete')}
        message={t('pages.feedback.deleteConfirmation', {
          student: feedbackToDelete
            ? `${feedbackToDelete.student.firstName} ${feedbackToDelete.student.lastName}`
            : '',
        })}
        onConfirm={handleConfirmDelete}
        onClose={closeDeleteModal}
        isLoading={isDeleting}
        error={deleteError}
      />
    </div>
  );
}
