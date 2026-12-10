import { useEffect, useState } from 'react';

import { Avatar } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { DataTable } from '@/components/ui/data-table';
import type { DataTableColumn } from '@/components/ui/data-table';
import { PageHeader } from '@/components/ui/page-header';
import { getApiErrorMessage } from '@/lib/api-error.util';
import { teacherFeedbackService } from '@/services/teacher-feedback.service';

import type { TeacherFeedbackDto } from 'dtos';

function formatFeedbackDate(value: Date | string): string {
  const date = new Date(value);

  if (!Number.isFinite(date.getTime())) {
    return '—';
  }

  return date.toLocaleString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export default function TeacherFeedbackPage() {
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
              'Failed to load teacher feedback. Please try again later.',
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
  }, [retryCount]);

  const handleRetry = () => {
    setIsLoading(true);
    setFetchError(null);
    setRetryCount((previous) => previous + 1);
  };

  const columns: DataTableColumn<TeacherFeedbackDto>[] = [
    {
      id: 'student',
      header: 'Student',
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
      header: 'Author',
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
      header: 'Curriculum',
      cell: (entry) => entry.curriculumName ?? 'General note',
    },
    {
      id: 'summary',
      header: 'Summary',
      accessorKey: 'summary',
      className: 'max-w-md whitespace-normal break-words text-sm',
    },
    {
      id: 'createdAt',
      header: 'Created At',
      accessorKey: 'createdAt',
      cell: (entry) => (
        <span className="whitespace-nowrap text-sm text-muted-foreground">
          {formatFeedbackDate(entry.createdAt)}
        </span>
      ),
    },
  ];

  return (
    <div className="w-full min-h-screen bg-white p-8">
      <PageHeader
        title="Teacher Feedback"
        description="Review students' academic feedback entries."
      />

      <DataTable
        columns={columns}
        data={feedbackEntries}
        rowKey="id"
        isLoading={isLoading}
        loadingMessage="Loading teacher feedback..."
        error={
          fetchError ? (
            <div className="flex flex-col items-center justify-center gap-3 py-6">
              <p className="text-sm font-medium">{fetchError}</p>

              <Button variant="outline" onClick={handleRetry}>
                Try again
              </Button>
            </div>
          ) : undefined
        }
        emptyMessage={
          searchQuery.trim() ? (
            <div className="flex flex-col items-center justify-center gap-2 py-6 text-muted-foreground">
              <p className="text-sm font-medium">
                No feedback entries match your search.
              </p>

              <Button variant="outline" onClick={() => setSearchQuery('')}>
                Clear search
              </Button>
            </div>
          ) : (
            'No teacher feedback entries available.'
          )
        }
        search={{
          value: searchQuery,
          placeholder: 'Search by student, author, or summary...',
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
