import { useEffect, useState } from 'react';
import { Pencil, Trash2 } from 'lucide-react';

import { DataTable } from '@/components/ui/data-table';
import type { DataTableColumn } from '@/components/ui/data-table';
import { RowActionsMenu } from '@/components/ui/dropdown-menu';
import DeleteModal from '@/components/ui/delete-modal';
import GradeModal from '@/components/grade/grade-modal';
import { PageHeader } from '@/components/ui/page-header';
import { useDeleteModal } from '@/hooks/use-delete-modal';
import { gradeService } from '@/services/grade.service';

import type { GradeDto } from 'dtos';
import { useTranslation } from 'react-i18next';

export default function GradePage() {
  const { t } = useTranslation();
  const [grades, setGrades] = useState<GradeDto[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [isGradeModalOpen, setIsGradeModalOpen] = useState(false);
  const [gradeToEdit, setGradeToEdit] = useState<GradeDto | null>(null);

  const {
    itemToDelete: gradeToDelete,
    isDeleting,
    deleteError,
    openDeleteModal,
    closeDeleteModal,
    handleDelete,
  } = useDeleteModal<GradeDto>(t('pages.grades.failedDelete'));

  useEffect(() => {
    const loadGrades = async () => {
      try {
        setIsLoading(true);
        setFetchError(null);

        const data = await gradeService.getAllGrades();
        setGrades(data);
      } catch (error) {
        console.error('Failed to load grades:', error);
        setFetchError(t('pages.grades.failedLoad'));
      } finally {
        setIsLoading(false);
      }
    };

    loadGrades();
  }, [t]);

  const handleGradeSaved = (savedGrade: GradeDto) => {
    if (gradeToEdit) {
      setGrades((current) =>
        current.map((grade) =>
          grade.id === savedGrade.id ? savedGrade : grade,
        ),
      );
    } else {
      setGrades((current) => [...current, savedGrade]);
    }

    setGradeToEdit(null);
    setIsGradeModalOpen(false);
  };

  const handleConfirmDelete = async () => {
    await handleDelete(
      (grade) => gradeService.deleteGrade(grade.id),
      (deletedGrade) => {
        setGrades((current) => current.filter((g) => g.id !== deletedGrade.id));
      },
    );
  };

  const columns: DataTableColumn<GradeDto>[] = [
    {
      id: 'id',
      header: t('common.fields.id'),
      accessorKey: 'id',
    },
    {
      id: 'name',
      header: t('forms.grade.name'),
      accessorKey: 'name',
    },
  ];

  return (
    <>
      <div>
        <PageHeader
          title={t('pages.grades.title')}
          description={t('pages.grades.description')}
          action={{
            label: t('pages.grades.add'),
            onClick: () => {
              setGradeToEdit(null);
              setIsGradeModalOpen(true);
            },
          }}
        />

        <DataTable
          columns={columns}
          data={grades}
          rowKey="id"
          isLoading={isLoading}
          loadingMessage={t('pages.grades.loading')}
          error={fetchError ?? undefined}
          emptyMessage={t('pages.grades.empty')}
          actions={(grade) => (
            <RowActionsMenu
              label={t('common.messages.actionsFor', { name: grade.name })}
              items={[
                {
                  label: t('common.actions.edit'),
                  icon: (
                    <Pencil className="size-4 shrink-0" aria-hidden="true" />
                  ),
                  onSelect: () => {
                    setGradeToEdit(grade);
                    setIsGradeModalOpen(true);
                  },
                },
                {
                  label: t('common.actions.delete'),
                  icon: (
                    <Trash2 className="size-4 shrink-0" aria-hidden="true" />
                  ),
                  variant: 'destructive',
                  onSelect: () => openDeleteModal(grade),
                },
              ]}
            />
          )}
        />
      </div>

      <GradeModal
        open={isGradeModalOpen}
        grade={gradeToEdit ?? undefined}
        onClose={() => {
          setGradeToEdit(null);
          setIsGradeModalOpen(false);
        }}
        onCreateSuccess={handleGradeSaved}
        onUpdateSuccess={handleGradeSaved}
      />

      <DeleteModal
        open={gradeToDelete !== null}
        title={t('common.messages.confirmDelete')}
        message={t('common.messages.deleteConfirmation', {
          item: `${t('common.entities.grade')} ${gradeToDelete?.name ?? ''}`,
        })}
        onConfirm={handleConfirmDelete}
        onClose={closeDeleteModal}
        isLoading={isDeleting}
        error={deleteError}
      />
    </>
  );
}
