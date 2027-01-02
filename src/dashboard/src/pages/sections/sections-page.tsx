import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Pencil, Trash2 } from 'lucide-react';

import DeleteModal from '@/components/ui/delete-modal';
import { DataTable } from '@/components/ui/data-table';
import type { DataTableColumn } from '@/components/ui/data-table';
import { RowActionsMenu } from '@/components/ui/dropdown-menu';
import { PageHeader } from '@/components/ui/page-header';
import SectionModal from '@/components/section/section-modal';
import { useDeleteModal } from '@/hooks/use-delete-modal';
import { sectionService } from '@/services/section.service';

import type { SectionDto } from 'dtos';
import { useTranslation } from 'react-i18next';

export default function SectionsPage() {
  const { t } = useTranslation();
  const [sections, setSections] = useState<SectionDto[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [selectedSection, setSelectedSection] = useState<SectionDto | null>(
    null,
  );
  const [isSectionModalOpen, setIsSectionModalOpen] = useState(false);

  const navigate = useNavigate();

  const {
    itemToDelete: sectionToDelete,
    isDeleting,
    deleteError,
    openDeleteModal,
    closeDeleteModal,
    handleDelete,
  } = useDeleteModal<SectionDto>(t('pages.sections.failedDelete'));

  useEffect(() => {
    let isMounted = true;

    sectionService
      .getAllSections()
      .then((data) => {
        if (isMounted) {
          setSections(data);
          setIsLoading(false);
        }
      })
      .catch((error) => {
        console.error('Failed to fetch sections:', error);

        if (isMounted) {
          setSections([]);
          setFetchError(t('pages.sections.failedLoad'));
          setIsLoading(false);
        }
      });

    return () => {
      isMounted = false;
    };
  }, [t]);

  const handleEditSection = async (sectionId: number) => {
    try {
      const section = await sectionService.getSectionById(sectionId);

      setSelectedSection(section);
      setIsSectionModalOpen(true);
    } catch (error) {
      console.error('Failed to fetch section:', error);
    }
  };

  const handleCloseSectionModal = () => {
    setIsSectionModalOpen(false);
    setSelectedSection(null);
  };

  const handleSectionUpdateSuccess = (updatedSection: SectionDto) => {
    setSections((currentSections) =>
      currentSections.map((section) =>
        section.id === updatedSection.id ? updatedSection : section,
      ),
    );

    handleCloseSectionModal();
  };

  const handleCreateSection = (createdSection: SectionDto) => {
    setSections((previousSections) => [...previousSections, createdSection]);
    handleCloseSectionModal();
  };

  const handleConfirmDelete = async () => {
    await handleDelete(
      (sectionToRemove) => sectionService.deleteSection(sectionToRemove.id),
      (deletedSection) => {
        setSections((current) =>
          current.filter((section) => section.id !== deletedSection.id),
        );
      },
    );
  };

  const columns: DataTableColumn<SectionDto>[] = [
    {
      id: 'name',
      header: t('common.fields.name'),
      accessorKey: 'name',
    },
    {
      id: 'academicYear',
      header: t('common.fields.academicYear'),
      accessorKey: 'academicYear',
    },
    {
      id: 'grade',
      header: t('common.fields.grade'),
      cell: (section) => section.grade?.name ?? '—',
    },
  ];

  return (
    <div>
      <PageHeader
        title={t('pages.sections.title')}
        description={t('pages.sections.description')}
        action={{
          label: t('pages.sections.add'),
          onClick: () => {
            setSelectedSection(null);
            setIsSectionModalOpen(true);
          },
        }}
      />

      <DataTable
        columns={columns}
        data={sections}
        rowKey="id"
        isLoading={isLoading}
        loadingMessage={t('pages.sections.loading')}
        error={fetchError ?? undefined}
        emptyMessage={t('pages.sections.empty')}
        onRowClick={(section) => navigate(`${section.id}`)}
        actions={(section) => (
          <RowActionsMenu
            label={t('common.messages.actionsFor', { name: section.name })}
            items={[
              {
                label: t('common.actions.edit'),
                icon: <Pencil className="size-4 shrink-0" aria-hidden="true" />,
                onSelect: () => handleEditSection(section.id),
              },
              {
                label: t('common.actions.delete'),
                icon: <Trash2 className="size-4 shrink-0" aria-hidden="true" />,
                variant: 'destructive',
                onSelect: () => openDeleteModal(section),
              },
            ]}
          />
        )}
      />

      <DeleteModal
        open={sectionToDelete !== null}
        title={t('common.messages.confirmDelete')}
        message={t('common.messages.deleteConfirmation', {
          item: `${t('common.entities.section')} ${sectionToDelete?.name ?? ''}`,
        })}
        onConfirm={handleConfirmDelete}
        onClose={closeDeleteModal}
        isLoading={isDeleting}
        error={deleteError}
      />

      <SectionModal
        open={isSectionModalOpen}
        onClose={handleCloseSectionModal}
        onCreateSuccess={handleCreateSection}
        onUpdateSuccess={handleSectionUpdateSuccess}
        section={selectedSection ?? undefined}
      />
    </div>
  );
}
