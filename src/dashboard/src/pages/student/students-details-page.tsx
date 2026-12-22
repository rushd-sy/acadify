import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';

import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import DeleteModal from '@/components/ui/delete-modal';
import UpdateStudentModal from '@/components/student/student-modal';
import { studentService } from '@/services/student.service';
import type { StudentDetailsDto } from 'dtos';
import { useDeleteModal } from '@/hooks/use-delete-modal';
import { useTranslation } from 'react-i18next';

export default function StudentsDetailsPage() {
  const { t } = useTranslation();
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();

  const [student, setStudent] = useState<StudentDetailsDto | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [isUpdateOpen, setIsUpdateOpen] = useState(false);

  const userId = Number(id);

  const {
    itemToDelete: studentToDelete,
    isDeleting,
    deleteError,
    openDeleteModal,
    closeDeleteModal,
    handleDelete,
  } = useDeleteModal<StudentDetailsDto>(t('pages.students.failedDelete'));
  useEffect(() => {
    const fetchStudent = async () => {
      if (!id) {
        setFetchError(t('pages.students.missingId'));
        setIsLoading(false);
        return;
      }

      if (!Number.isInteger(userId) || userId <= 0) {
        setFetchError(
          t('common.messages.invalidId', {
            entity: t('common.entities.student'),
          }),
        );
        setIsLoading(false);
        return;
      }

      try {
        setIsLoading(true);
        setFetchError(null);

        const data = await studentService.getStudentById(userId);
        setStudent(data);
      } catch (error) {
        console.error('Failed to fetch student:', error);
        setStudent(null);
        setFetchError(t('pages.students.failedLoadDetails'));
      } finally {
        setIsLoading(false);
      }
    };

    fetchStudent();
  }, [id, userId, t]);

  const handleConfirmDelete = async () => {
    await handleDelete(
      (studentToRemove) =>
        studentService.deleteStudentById(studentToRemove.userId),
      () => {
        navigate('/students');
      },
    );
  };

  if (isLoading) {
    return (
      <div className="mt-20 text-center text-2xl">
        {t('pages.students.loadingDetails')}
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

  if (!student) {
    return (
      <div className="mt-20 text-center text-2xl">
        {t('pages.students.notFound')}
      </div>
    );
  }

  const handleUpdateSuccess = (updatedStudent: StudentDetailsDto) => {
    setStudent(updatedStudent);
  };

  return (
    <div className="w-full min-h-screen bg-white p-8">
      <Card className="border-0 shadow-none">
        <CardHeader className="border-b bg-white pb-6 px-0">
          <CardTitle className="mx-auto text-2xl font-bold">
            <h1>{t('pages.students.details')}</h1>
          </CardTitle>
        </CardHeader>

        <CardContent className="pt-10 px-0">
          <div className="mx-auto grid w-full max-w-3xl grid-cols-1 gap-8 sm:grid-cols-2">
            <div className="flex flex-col gap-1">
              <span className="text-sm font-medium text-gray-500">
                {t('common.fields.firstName')}
              </span>
              <span className="text-lg font-semibold">{student.firstName}</span>
            </div>

            <div className="flex flex-col gap-1">
              <span className="text-sm font-medium text-gray-500">
                {t('common.fields.lastName')}
              </span>
              <span className="text-lg font-semibold">{student.lastName}</span>
            </div>

            <div className="flex flex-col gap-1">
              <span className="text-sm font-medium text-gray-500">
                {t('common.fields.phoneNumber')}
              </span>
              <span className="text-lg font-semibold">
                {student.phoneNumber}
              </span>
            </div>

            <div className="flex flex-col gap-1">
              <span className="text-sm font-medium text-gray-500">
                {t('common.fields.email')}
              </span>
              <span className="text-lg font-semibold">{student.email}</span>
            </div>
          </div>
        </CardContent>

        <CardFooter className="flex justify-end gap-3 border-t bg-gray-50/50 pt-6">
          <Button variant="secondary" onClick={() => setIsUpdateOpen(true)}>
            {t('common.actions.edit')}
          </Button>

          <Button variant="secondary" onClick={() => openDeleteModal(student)}>
            {t('common.actions.delete')}
          </Button>
        </CardFooter>
      </Card>

      <DeleteModal
        open={studentToDelete !== null}
        title={t('common.messages.confirmDelete')}
        message={t('common.messages.deleteConfirmation', {
          item: `${t('common.entities.student')} ${studentToDelete?.firstName ?? ''}`,
        })}
        onConfirm={handleConfirmDelete}
        onClose={closeDeleteModal}
        isLoading={isDeleting}
        error={deleteError}
      />

      <UpdateStudentModal
        open={isUpdateOpen}
        student={student}
        onClose={() => setIsUpdateOpen(false)}
        onUpdateSuccess={handleUpdateSuccess}
        onCreateSuccess={() => {}}
      />
    </div>
  );
}
