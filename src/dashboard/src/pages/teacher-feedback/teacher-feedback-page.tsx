import { useEffect, useState } from 'react';

import { Avatar } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { DataTable } from '@/components/ui/data-table';
import type { DataTableColumn } from '@/components/ui/data-table';
import { PageHeader } from '@/components/ui/page-header';
import { getApiErrorMessage } from '@/lib/api-error.util';
import { teacherFeedbackService } from '@/services/teacher-feedback.service';

import type { TeacherFeedbackDto } from 'dtos';
import { useTranslation } from 'react-i18next';

function formatFeedbackDate(value: Date | string, language?: string): string {
  const date = new Date(value);

  if (!Number.isFinite(date.getTime())) {
    return '—';
  }

  return date.toLocaleString(language, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export default function TeacherFeedbackPage() {
  const { t, i18n } = useTranslation();
  const [feedbackEntries, setFeedbackEntries] = useState<TeacherFeedbackDto[]>(
    [],
  );
  const [isLoading, setIsLoading] = useState(true);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [retryCount, setRetryCount] = useState(0);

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
            getApiErrorMessage(error) ??
              t('pages.feedback.failedLoad'),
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
    setRetryCount((previous) => previous + 1);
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
    },
    {
      id: 'createdAt',
      header: t('common.fields.createdAt'),
      accessorKey: 'createdAt',
      cell: (entry) => (
        <span className="whitespace-nowrap text-sm text-muted-foreground">
          {formatFeedbackDate(entry.createdAt, i18n.resolvedLanguage)}
        </span>
      ),
    },
  ];

  return (
    <div className="w-full min-h-screen bg-white p-8">
      <PageHeader
        title={t('pages.feedback.title')}
        description={t('pages.feedback.description')}
      />

      <DataTable
        columns={columns}
        data={feedbackEntries}
        rowKey="id"
        isLoading={isLoading}
        loadingMessage={t('pages.feedback.loading')}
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
    </div>
  );
}
