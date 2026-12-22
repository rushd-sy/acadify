import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';

import { Button } from '@/components/ui/button';
import DeleteModal from '@/components/ui/delete-modal';
import {
  Card,
  CardContent,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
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
    <div className="w-full min-h-screen bg-white p-8">
      <Card className="border-0 shadow-none">
        <CardHeader className="border-b bg-white pb-6 px-0">
          <CardTitle className="mx-auto text-2xl font-bold">
            <h1>{t('pages.teachers.details')}</h1>
          </CardTitle>
        </CardHeader>

        <CardContent className="pt-10 px-0">
          <div className="mx-auto grid w-full max-w-3xl grid-cols-1 gap-8 sm:grid-cols-2">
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

        <CardFooter className="flex justify-end gap-3 border-t bg-gray-50/50 pt-6">
          <Button
            variant="secondary"
            onClick={() => setIsTeacherModalOpen(true)}
          >
            {t('common.actions.edit')}
          </Button>

          <Button variant="secondary" onClick={() => openDeleteModal(teacher)}>
            {t('common.actions.delete')}
          </Button>
        </CardFooter>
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
