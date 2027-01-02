import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Pencil, Trash2 } from 'lucide-react';

import DeleteModal from '@/components/ui/delete-modal';
import { DataTable } from '@/components/ui/data-table';
import type { DataTableColumn } from '@/components/ui/data-table';
import { Avatar } from '@/components/ui/avatar';
import { RowActionsMenu } from '@/components/ui/dropdown-menu';
import { PageHeader } from '@/components/ui/page-header';
import TeacherModal from '@/components/teacher/teacher-modal';
import { useDeleteModal } from '@/hooks/use-delete-modal';
import { teacherService } from '@/services/teacher.service';

import type { TeacherDetailsDto, TeacherDto } from 'dtos';
import { useTranslation } from 'react-i18next';

export default function TeachersPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();

  const [teachers, setTeachers] = useState<TeacherDto[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [teacherToEditData, setTeacherToEditData] =
    useState<TeacherDetailsDto | null>(null);
  const [isTeacherModalOpen, setIsTeacherModalOpen] = useState(false);

  const {
    itemToDelete: teacherToDelete,
    isDeleting,
    deleteError,
    openDeleteModal,
    closeDeleteModal,
    handleDelete,
  } = useDeleteModal<TeacherDto>(t('pages.teachers.failedDelete'));

  useEffect(() => {
    const fetchTeachers = async () => {
      try {
        setIsLoading(true);
        setFetchError(null);

        const data = await teacherService.getAllTeachers();

        setTeachers(data);
      } catch (error) {
        console.error('Failed to fetch teachers:', error);
        setTeachers([]);
        setFetchError(t('pages.teachers.failedLoad'));
      } finally {
        setIsLoading(false);
      }
    };

    fetchTeachers();
  }, [t]);

  const handleConfirmDelete = async () => {
    await handleDelete(
      (teacherToRemove) => teacherService.deleteTeacher(teacherToRemove.userId),
      (deletedTeacher) => {
        setTeachers((current) =>
          current.filter((teacher) => teacher.userId !== deletedTeacher.userId),
        );
      },
    );
  };

  const handleUpdateSuccess = (updatedTeacher: TeacherDetailsDto) => {
    setTeachers((previousTeachers) =>
      previousTeachers.map((teacher) =>
        teacher.userId === updatedTeacher.userId ? updatedTeacher : teacher,
      ),
    );
  };

  const handleCreateSuccess = (createdTeacher: TeacherDto) => {
    setTeachers((previousTeachers) => [...previousTeachers, createdTeacher]);
  };

  const columns: DataTableColumn<TeacherDto>[] = [
    {
      id: 'name',
      header: t('common.fields.name'),
      cell: (teacher) => (
        <div className="flex items-center gap-3">
          <Avatar firstName={teacher.firstName} lastName={teacher.lastName} />

          <span className="font-medium">
            {teacher.firstName} {teacher.lastName}
          </span>
        </div>
      ),
    },
    {
      id: 'email',
      header: t('common.fields.email'),
      accessorKey: 'email',
    },
    {
      id: 'degree',
      header: t('common.fields.degree'),
      accessorKey: 'degree',
    },
  ];

  return (
    <div>
      <PageHeader
        title={t('pages.teachers.title')}
        description={t('pages.teachers.description')}
        action={{
          label: t('pages.teachers.add'),
          onClick: () => {
            setTeacherToEditData(null);
            setIsTeacherModalOpen(true);
          },
        }}
      />

      <DataTable
        columns={columns}
        data={teachers}
        rowKey="userId"
        isLoading={isLoading}
        loadingMessage={t('pages.teachers.loading')}
        error={fetchError ?? undefined}
        emptyMessage={t('pages.teachers.empty')}
        onRowClick={(teacher) => navigate(`/teachers/${teacher.userId}`)}
        actions={(teacher) => (
          <RowActionsMenu
            label={t('common.messages.actionsFor', {
              name: `${teacher.firstName} ${teacher.lastName}`,
            })}
            items={[
              {
                label: t('common.actions.edit'),
                icon: <Pencil className="size-4 shrink-0" aria-hidden="true" />,
                onSelect: async () => {
                  try {
                    const teacherDetails = await teacherService.getTeacherById(
                      teacher.userId,
                    );

                    setTeacherToEditData(teacherDetails);
                    setIsTeacherModalOpen(true);
                  } catch (error) {
                    console.error('Failed to fetch teacher details:', error);
                  }
                },
              },
              {
                label: t('common.actions.delete'),
                icon: <Trash2 className="size-4 shrink-0" aria-hidden="true" />,
                variant: 'destructive',
                onSelect: () => openDeleteModal(teacher),
              },
            ]}
          />
        )}
      />

      <DeleteModal
        open={teacherToDelete !== null}
        title={t('common.messages.confirmDelete')}
        message={t('common.messages.deleteConfirmation', {
          item: `${t('common.entities.teacher')} ${teacherToDelete?.firstName ?? ''} ${teacherToDelete?.lastName ?? ''}`,
        })}
        onConfirm={handleConfirmDelete}
        onClose={closeDeleteModal}
        isLoading={isDeleting}
        error={deleteError}
      />

      <TeacherModal
        open={isTeacherModalOpen}
        teacher={teacherToEditData ?? undefined}
        onUpdateSuccess={handleUpdateSuccess}
        onCreateSuccess={handleCreateSuccess}
        onClose={() => {
          setIsTeacherModalOpen(false);
          setTeacherToEditData(null);
        }}
      />
    </div>
  );
}
