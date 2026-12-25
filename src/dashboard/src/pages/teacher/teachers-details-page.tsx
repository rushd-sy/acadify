import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Pencil, Trash2 } from 'lucide-react';

import DeleteModal from '@/components/ui/delete-modal';
import { Card, CardContent } from '@/components/ui/card';
import { PageHeader } from '@/components/ui/page-header';
import { teacherService } from '@/services/teacher.service';
import { useNumericParam } from '@/hooks/use-numeric-param';
import type { TeacherDetailsDto } from 'dtos';
import TeacherModal from '@/components/teacher/teacher-modal';
import { useDeleteModal } from '@/hooks/use-delete-modal';
import { useTranslation } from 'react-i18next';

export default function TeachersDetailsPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const teacherId = useNumericParam('id');
  const [teacher, setTeacher] = useState<TeacherDetailsDto | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [isTeacherModalOpen, setIsTeacherModalOpen] = useState(false);

  const {
    itemToDelete: teacherToDelete,
    isDeleting,
    deleteError,
    openDeleteModal,
    closeDeleteModal,
    handleDelete,
  } = useDeleteModal<TeacherDetailsDto>(t('pages.teachers.failedDelete'));

  useEffect(() => {
    const fetchTeacher = async () => {
      if (!teacherId) {
        setFetchError(
          t('common.messages.invalidId', {
            entity: t('common.entities.teacher'),
          }),
        );
        setIsLoading(false);
        return;
      }

      try {
        setIsLoading(true);
        setFetchError(null);

        const data = await teacherService.getTeacherById(teacherId);
        setTeacher(data);
      } catch (error) {
        console.error('Failed to fetch teacher:', error);
        setTeacher(null);
        setFetchError(t('pages.teachers.failedLoadDetails'));
      } finally {
        setIsLoading(false);
      }
    };

    fetchTeacher();
  }, [teacherId, t]);

  const handleConfirmDelete = async () => {
    await handleDelete(
      (teacherToRemove) => teacherService.deleteTeacher(teacherToRemove.userId),
      () => {
        navigate('/teachers');
      },
    );
  };

  if (isLoading) {
    return (
      <div className="mt-20 text-center text-2xl">
        {t('pages.teachers.loadingDetails')}
      </div>
    );
  }

  if (fetchError) {
    return (
      <div className="mt-20 text-center text-2xl text-red-600">
        {fetchError}
      </div>
    );
  }

  if (!teacher) {
    return (
      <div className="mt-20 text-center text-2xl">
        {t('pages.teachers.notFound')}
      </div>
    );
  }

  return (
    <div className="space-y-8">
      <PageHeader
        title={`${teacher.firstName} ${teacher.lastName}`}
        description={t('pages.teachers.detailDescription')}
        backTo={{
          href: '/teachers',
          label: t('pages.teachers.backToTeachers'),
        }}
        actions={[
          {
            label: t('common.actions.edit'),
            variant: 'secondary',
            icon: <Pencil className="size-4" />,
            onClick: () => setIsTeacherModalOpen(true),
          },
          {
            label: t('common.actions.delete'),
            variant: 'destructive',
            icon: <Trash2 className="size-4" />,
            onClick: () => openDeleteModal(teacher),
          },
        ]}
      />

      <Card>
        <CardContent className="p-6 sm:p-8">
          <div className="grid grid-cols-1 gap-8 sm:grid-cols-2">
            <div className="flex flex-col gap-1">
              <span className="text-sm font-medium text-gray-500">
                {t('common.fields.firstName')}
              </span>
              <span className="text-lg font-semibold">{teacher.firstName}</span>
            </div>

            <div className="flex flex-col gap-1">
              <span className="text-sm font-medium text-gray-500">
                {t('common.fields.lastName')}
              </span>
              <span className="text-lg font-semibold">{teacher.lastName}</span>
            </div>

            <div className="flex flex-col gap-1">
              <span className="text-sm font-medium text-gray-500">
                {t('common.fields.phoneNumber')}
              </span>
              <span className="text-lg font-semibold">
                {teacher.phoneNumber}
              </span>
            </div>

            <div className="flex flex-col gap-1">
              <span className="text-sm font-medium text-gray-500">
                {t('common.fields.email')}
              </span>
              <span className="text-lg font-semibold">{teacher.email}</span>
            </div>
          </div>
        </CardContent>
      </Card>

      <TeacherModal
        open={isTeacherModalOpen}
        teacher={teacher}
        onUpdateSuccess={(updatedTeacher) => {
          setTeacher(updatedTeacher);
          setIsTeacherModalOpen(false);
        }}
        onCreateSuccess={() => {}}
        onClose={() => setIsTeacherModalOpen(false)}
      />

      <DeleteModal
        open={teacherToDelete !== null}
        title={t('common.messages.confirmDelete')}
        message={t('common.messages.deleteConfirmation', {
          item: `${t('common.entities.teacher')} ${teacher.firstName} ${teacher.lastName}`,
        })}
        onConfirm={handleConfirmDelete}
        onClose={closeDeleteModal}
        isLoading={isDeleting}
        error={deleteError}
      />
    </div>
  );
}
