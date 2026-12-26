import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Pencil, Trash2 } from 'lucide-react';

import { Card, CardContent } from '@/components/ui/card';
import { PageHeader } from '@/components/ui/page-header';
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
    <div className="space-y-8">
      <PageHeader
        title={`${student.firstName} ${student.lastName}`}
        description={t('pages.students.detailDescription')}
        backTo={{
          href: '/students',
          label: t('pages.students.backToStudents'),
        }}
        actions={[
          {
            label: t('common.actions.edit'),
            variant: 'secondary',
            icon: <Pencil className="size-4" />,
            onClick: () => setIsUpdateOpen(true),
          },
          {
            label: t('common.actions.delete'),
            variant: 'destructive',
            icon: <Trash2 className="size-4" />,
            onClick: () => openDeleteModal(student),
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
