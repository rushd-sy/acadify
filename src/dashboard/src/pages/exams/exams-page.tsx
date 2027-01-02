import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Eye, Pencil, Trash2 } from 'lucide-react';

import { DataTable } from '@/components/ui/data-table';
import type { DataTableColumn } from '@/components/ui/data-table';
import { RowActionsMenu } from '@/components/ui/dropdown-menu';
import { PageHeader } from '@/components/ui/page-header';
import DeleteModal from '@/components/ui/delete-modal';
import ExamModal from '@/components/exam/exam-modal';
import { useDeleteModal } from '@/hooks/use-delete-modal';
import { examService } from '@/services/exam.service';
import { formatDate } from '@/utils/date.util';
import type { ExamDto } from 'dtos';
import { useTranslation } from 'react-i18next';

export default function ExamsPage() {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const [exams, setExams] = useState<ExamDto[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [examToEdit, setExamToEdit] = useState<ExamDto | null>(null);
  const [isFetchingDetails, setIsFetchingDetails] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const {
    itemToDelete: examToDelete,
    isDeleting,
    deleteError,
    openDeleteModal,
    closeDeleteModal,
    handleDelete,
  } = useDeleteModal<ExamDto>(t('pages.exams.failedDelete'));

  useEffect(() => {
    let isMounted = true;

    const loadExams = async () => {
      try {
        setIsLoading(true);
        setFetchError(null);

        const data = await examService.getAllExams();

        if (isMounted) {
          setExams(data);
        }
      } catch (error) {
        console.error('Failed to load exams:', error);

        if (isMounted) {
          setFetchError(t('pages.exams.failedLoad'));
        }
      } finally {
        if (isMounted) {
          setIsLoading(false);
        }
      }
    };

    loadExams();

    return () => {
      isMounted = false;
    };
  }, [t]);

  const handleEditExam = async (exam: ExamDto) => {
    if (isFetchingDetails) return;
    setActionError(null);

    try {
      setIsFetchingDetails(true);
      const examDetails = await examService.getExamById(exam.id);
      setExamToEdit(examDetails);
      setIsModalOpen(true);
    } catch (error) {
      console.error('Failed to fetch exam details:', error);
      setActionError(t('pages.exams.failedLoadDetails'));
    } finally {
      setIsFetchingDetails(false);
    }
  };

  const handleConfirmDelete = async () => {
    await handleDelete(
      (examToRemove) => examService.deleteExamById(examToRemove.id),
      (deletedExam) => {
        setExams((prev) => prev.filter((exam) => exam.id !== deletedExam.id));
      },
    );
  };

  const handleCreateSuccess = (createdExam: ExamDto) => {
    setExams((previousExams) => [...previousExams, createdExam]);
  };

  const handleUpdateSuccess = (updatedExam: ExamDto) => {
    setExams((prev) =>
      prev.map((exam) => (exam.id === updatedExam.id ? updatedExam : exam)),
    );
  };

  const handleCloseModal = () => {
    setIsModalOpen(false);
    setExamToEdit(null);
  };

  const columns: DataTableColumn<ExamDto>[] = [
    {
      id: 'title',
      header: t('common.fields.title'),
      accessorKey: 'title',
      sortable: true,
    },
    {
      id: 'date',
      header: t('common.fields.date'),
      accessorKey: 'date',
      sortable: true,
      cell: (exam) => formatDate(exam.date, i18n.resolvedLanguage),
      sortValue: (exam) => new Date(exam.date).getTime(),
    },
    {
      id: 'curriculum',
      header: t('common.fields.curriculum'),
      sortable: true,
      cell: (exam) => exam.curriculum?.name ?? '—',
      sortValue: (exam) => exam.curriculum?.name ?? null,
    },
    {
      id: 'minScore',
      header: t('common.fields.minScore'),
      accessorKey: 'minScore',
      sortable: true,
    },
    {
      id: 'maxScore',
      header: t('common.fields.maxScore'),
      accessorKey: 'maxScore',
      sortable: true,
    },
    {
      id: 'document',
      header: t('common.fields.document'),
      cell: (exam) =>
        exam.documentUrl ? (
          <a
            href={exam.documentUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="break-all text-primary underline underline-offset-4"
            onClick={(event) => event.stopPropagation()}
          >
            {t('pages.exams.viewDocument')}
          </a>
        ) : (
          '—'
        ),
    },
  ];

  return (
    <div>
      <div className="w-full min-w-0">
        <PageHeader
          title={t('pages.exams.title')}
          description={t('pages.exams.description')}
          action={{
            label: t('pages.exams.add'),
            onClick: () => {
              setExamToEdit(null);
              setIsModalOpen(true);
            },
          }}
        />

        {actionError && (
          <div className="mt-4 flex items-center justify-between rounded-md border border-red-200 bg-red-50 p-4 text-sm text-red-600">
            <span>{actionError}</span>
            <button
              type="button"
              onClick={() => setActionError(null)}
              className="ms-4 font-semibold text-red-500 hover:text-red-700"
            >
              ✕
            </button>
          </div>
        )}

        <div className="mt-8 w-full min-w-0">
          <DataTable
            columns={columns}
            data={exams}
            rowKey="id"
            isLoading={isLoading}
            loadingMessage={t('pages.exams.loading')}
            error={fetchError}
            emptyMessage={t('pages.exams.empty')}
            onRowClick={(exam) => navigate(`/exams/${exam.id}`)}
            actions={(exam) => (
              <RowActionsMenu
                label={t('common.messages.actionsFor', { name: exam.title })}
                items={[
                  {
                    label: t('common.actions.viewDetails'),
                    icon: (
                      <Eye className="size-4 shrink-0" aria-hidden="true" />
                    ),
                    onSelect: () => navigate(`/exams/${exam.id}`),
                  },
                  {
                    label: t('common.actions.edit'),
                    icon: (
                      <Pencil className="size-4 shrink-0" aria-hidden="true" />
                    ),
                    onSelect: () => handleEditExam(exam),
                  },
                  {
                    label: t('common.actions.delete'),
                    icon: (
                      <Trash2 className="size-4 shrink-0" aria-hidden="true" />
                    ),
                    variant: 'destructive',
                    onSelect: () => openDeleteModal(exam),
                  },
                ]}
              />
            )}
          />
        </div>
      </div>

      <DeleteModal
        open={examToDelete !== null}
        title={t('common.messages.confirmDelete')}
        message={t('common.messages.deleteConfirmation', {
          item: `${t('common.entities.exam')} ${examToDelete?.title ?? ''}`,
        })}
        onConfirm={handleConfirmDelete}
        onClose={closeDeleteModal}
        isLoading={isDeleting}
        error={deleteError}
      />

      <ExamModal
        open={isModalOpen}
        exam={examToEdit ?? undefined}
        onUpdateSuccess={handleUpdateSuccess}
        onCreateSuccess={handleCreateSuccess}
        onClose={handleCloseModal}
      />
    </div>
  );
}
