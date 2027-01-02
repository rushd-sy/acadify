import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Pencil, Trash2 } from 'lucide-react';

import DeleteModal from '@/components/ui/delete-modal';
import { DataTable } from '@/components/ui/data-table';
import type { DataTableColumn } from '@/components/ui/data-table';
import { Avatar } from '@/components/ui/avatar';
import { RowActionsMenu } from '@/components/ui/dropdown-menu';
import { PageHeader } from '@/components/ui/page-header';
import StudentModal from '@/components/student/student-modal';
import { useDeleteModal } from '@/hooks/use-delete-modal';
import { studentService } from '@/services/student.service';

import type { StudentDetailsDto, StudentDto } from 'dtos';
import { useTranslation } from 'react-i18next';

export default function StudentsPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();

  const [students, setStudents] = useState<StudentDto[]>([]);
  const [studentToUpdateData, setStudentToUpdateData] =
    useState<StudentDetailsDto | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [isStudentModalOpen, setIsStudentModalOpen] = useState(false);

  const {
    itemToDelete: studentToDelete,
    isDeleting,
    deleteError,
    openDeleteModal,
    closeDeleteModal,
    handleDelete,
  } = useDeleteModal<StudentDto>(t('pages.students.failedDelete'));

  useEffect(() => {
    const fetchStudents = async () => {
      try {
        setIsLoading(true);
        setFetchError(null);

        const data = await studentService.getAllStudents();
        setStudents(data);
      } catch (error) {
        console.error('Failed to fetch students:', error);
        setStudents([]);
        setFetchError(t('pages.students.failedLoad'));
      } finally {
        setIsLoading(false);
      }
    };

    fetchStudents();
  }, [t]);

  const handleConfirmDelete = async () => {
    await handleDelete(
      (studentToRemove) =>
        studentService.deleteStudentById(studentToRemove.userId),
      (deletedStudent) => {
        setStudents((prev) =>
          prev.filter((student) => student.userId !== deletedStudent.userId),
        );
      },
    );
  };

  const handleUpdateSuccess = (updatedStudent: StudentDetailsDto) => {
    setStudents((previousStudents) =>
      previousStudents.map((student) =>
        student.userId === updatedStudent.userId ? updatedStudent : student,
      ),
    );
  };

  const handleCreateSuccess = (createdStudent: StudentDetailsDto) => {
    setStudents((previousStudent) => [...previousStudent, createdStudent]);
  };

  const columns: DataTableColumn<StudentDto>[] = [
    {
      id: 'name',
      header: t('common.fields.name'),
      cell: (student) => (
        <div className="flex items-center gap-3">
          <Avatar firstName={student.firstName} lastName={student.lastName} />

          <span className="font-medium">
            {student.firstName} {student.lastName}
          </span>
        </div>
      ),
    },
    {
      id: 'email',
      header: t('common.fields.email'),
      accessorKey: 'email',
    },
  ];

  return (
    <div>
      <PageHeader
        title={t('pages.students.title')}
        description={t('pages.students.description')}
        action={{
          label: t('pages.students.add'),
          onClick: () => {
            setStudentToUpdateData(null);
            setIsStudentModalOpen(true);
          },
        }}
      />

      <DataTable
        columns={columns}
        data={students}
        rowKey="userId"
        isLoading={isLoading}
        loadingMessage={t('pages.students.loading')}
        error={fetchError ?? undefined}
        emptyMessage={t('pages.students.empty')}
        onRowClick={(student) => navigate(`/students/${student.userId}`)}
        actions={(student) => (
          <RowActionsMenu
            label={t('common.messages.actionsFor', {
              name: `${student.firstName} ${student.lastName}`,
            })}
            items={[
              {
                label: t('common.actions.edit'),
                icon: <Pencil className="size-4 shrink-0" aria-hidden="true" />,
                onSelect: async () => {
                  try {
                    const studentDetails = await studentService.getStudentById(
                      student.userId,
                    );
                    setStudentToUpdateData(studentDetails);
                    setIsStudentModalOpen(true);
                  } catch (error) {
                    console.error(`Failed to fetch student details: ${error}`);
                  }
                },
              },
              {
                label: t('common.actions.delete'),
                icon: <Trash2 className="size-4 shrink-0" aria-hidden="true" />,
                variant: 'destructive',
                onSelect: () => openDeleteModal(student),
              },
            ]}
          />
        )}
      />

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

      <StudentModal
        open={isStudentModalOpen}
        student={studentToUpdateData ?? undefined}
        onUpdateSuccess={handleUpdateSuccess}
        onCreateSuccess={handleCreateSuccess}
        onClose={() => {
          setIsStudentModalOpen(false);
          setStudentToUpdateData(null);
        }}
      />
    </div>
  );
}
