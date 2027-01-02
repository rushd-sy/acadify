import { useEffect, useState } from 'react';
import { Pencil, Trash2 } from 'lucide-react';

import { DataTable } from '@/components/ui/data-table';
import type { DataTableColumn } from '@/components/ui/data-table';
import { RowActionsMenu } from '@/components/ui/dropdown-menu';
import DeleteModal from '@/components/ui/delete-modal';
import CurriculumModal from '@/components/curriculum/curriculum-modal';
import { PageHeader } from '@/components/ui/page-header';
import { useDeleteModal } from '@/hooks/use-delete-modal';
import { curriculumService } from '@/services/curriculum.service';

import type { CurriculumDto } from 'dtos';
import { useTranslation } from 'react-i18next';

export default function CurriculumsPage() {
  const { t } = useTranslation();
  const [curriculums, setCurriculums] = useState<CurriculumDto[]>([]);
  const [curriculumToEdit, setCurriculumToEdit] =
    useState<CurriculumDto | null>(null);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const {
    itemToDelete: curriculumToDelete,
    isDeleting,
    deleteError,
    openDeleteModal,
    closeDeleteModal,
    handleDelete,
  } = useDeleteModal<CurriculumDto>(t('pages.curriculums.failedDelete'));

  const fetchCurriculums = async () => {
    try {
      setIsLoading(true);
      setError(null);
      const data = await curriculumService.getAllCurriculums();
      setCurriculums(data);
    } catch {
      setError(t('pages.curriculums.failedLoad'));
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    let isMounted = true;

    curriculumService
      .getAllCurriculums()
      .then((data) => {
        if (isMounted) {
          setCurriculums(data);
          setIsLoading(false);
        }
      })
      .catch(() => {
        if (isMounted) {
          setError(t('pages.curriculums.failedLoad'));
          setIsLoading(false);
        }
      });

    return () => {
      isMounted = false;
    };
  }, [t]);

  const handleConfirmDelete = async () => {
    await handleDelete(
      (curriculum) => curriculumService.deleteCurriculumById(curriculum.id),
      (deletedCurriculum) => {
        setCurriculums((prev) =>
          prev.filter((c) => c.id !== deletedCurriculum.id),
        );
      },
    );
  };

  const handleFormSuccess = () => {
    setIsModalOpen(false);
    setCurriculumToEdit(null);
    fetchCurriculums();
  };

  const handleCreateSuccess = (createdCurriculum: CurriculumDto) => {
    setCurriculums((previousCurriculums) => [
      ...previousCurriculums,
      createdCurriculum,
    ]);
  };

  const columns: DataTableColumn<CurriculumDto>[] = [
    {
      id: 'name',
      header: t('common.fields.name'),
      accessorKey: 'name',
    },
    {
      id: 'description',
      header: t('common.fields.description'),
      accessorKey: 'description',
    },
  ];

  return (
    <div>
      <PageHeader
        title={t('pages.curriculums.title')}
        description={t('pages.curriculums.description')}
        action={{
          label: t('pages.curriculums.add'),
          onClick: () => setIsModalOpen(true),
        }}
      />

      <DataTable
        columns={columns}
        data={curriculums}
        rowKey="id"
        isLoading={isLoading}
        loadingMessage={t('pages.curriculums.loading')}
        error={error ?? undefined}
        emptyMessage={t('pages.curriculums.empty')}
        actions={(curriculum) => (
          <RowActionsMenu
            label={t('common.messages.actionsFor', { name: curriculum.name })}
            items={[
              {
                label: t('common.actions.edit'),
                icon: <Pencil className="size-4 shrink-0" aria-hidden="true" />,
                onSelect: () => {
                  setCurriculumToEdit(curriculum);
                  setIsModalOpen(true);
                },
              },
              {
                label: t('common.actions.delete'),
                icon: <Trash2 className="size-4 shrink-0" aria-hidden="true" />,
                variant: 'destructive',
                onSelect: () => openDeleteModal(curriculum),
              },
            ]}
          />
        )}
      />

      <DeleteModal
        open={curriculumToDelete !== null}
        title={t('common.messages.confirmDelete')}
        message={t('common.messages.deleteConfirmation', {
          item: `${t('common.entities.curriculum')} ${curriculumToDelete?.name ?? ''}`,
        })}
        onConfirm={handleConfirmDelete}
        onClose={closeDeleteModal}
        isLoading={isDeleting}
        error={deleteError}
      />

      <CurriculumModal
        open={isModalOpen}
        curriculum={curriculumToEdit || undefined}
        onClose={() => {
          setIsModalOpen(false);
          setCurriculumToEdit(null);
        }}
        onUpdateSuccess={handleFormSuccess}
        onCreateSuccess={handleCreateSuccess}
      />
    </div>
  );
}
