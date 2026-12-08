import { useCallback, useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';

import { Avatar } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { DataTable } from '@/components/ui/data-table';
import type { DataTableColumn } from '@/components/ui/data-table';
import DeleteModal from '@/components/ui/delete-modal';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { RowActionsMenu } from '@/components/ui/dropdown-menu';
import { Spinner } from '@/components/ui/spinner';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';

import SectionModal from '@/components/section/section-modal';

import { useDeleteModal } from '@/hooks/use-delete-modal';

import { curriculumService } from '@/services/curriculum.service';
import { sectionService } from '@/services/section.service';
import { studentService } from '@/services/student.service';
import { teacherService } from '@/services/teacher.service';

import type { CurriculumDto, SectionDto, StudentDto, TeacherDto } from 'dtos';

type SectionTeacher = NonNullable<SectionDto['teachers']>[number];
type SectionStudent = NonNullable<SectionDto['students']>[number];

const getStudentNumber = (student: SectionStudent) =>
  `202300${student.studentId}`;

export default function SectionDetailsPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();

  const sectionId = Number(id);

  const [section, setSection] = useState<SectionDto | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [isAddStudentModalOpen, setIsAddStudentModalOpen] = useState(false);
  const [isAddTeacherModalOpen, setIsAddTeacherModalOpen] = useState(false);

  const [studentSearch, setStudentSearch] = useState('');
  const [teacherSearch, setTeacherSearch] = useState('');

  const [students, setStudents] = useState<StudentDto[]>([]);
  const [teachers, setTeachers] = useState<TeacherDto[]>([]);
  const [curriculums, setCurriculums] = useState<CurriculumDto[]>([]);

  const [selectedStudentId, setSelectedStudentId] = useState('');
  const [selectedTeacherId, setSelectedTeacherId] = useState('');
  const [selectedCurriculumId, setSelectedCurriculumId] = useState('');

  const [isLoadingOptions, setIsLoadingOptions] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const {
    itemToDelete: studentToRemove,
    isDeleting: isRemovingStudent,
    deleteError: removeStudentError,
    openDeleteModal: openRemoveStudentModal,
    closeDeleteModal: closeRemoveStudentModal,
    handleDelete: handleRemoveStudent,
  } = useDeleteModal<SectionStudent>(
    'Failed to remove the student from this section. Please try again.',
  );

  const {
    itemToDelete: teacherToRemove,
    isDeleting: isRemovingTeacher,
    deleteError: removeTeacherError,
    openDeleteModal: openRemoveTeacherModal,
    closeDeleteModal: closeRemoveTeacherModal,
    handleDelete: handleRemoveTeacher,
  } = useDeleteModal<SectionTeacher>(
    'Failed to remove the teacher from this section. Please try again.',
  );

  const fetchSection = useCallback(async () => {
    if (!Number.isInteger(sectionId) || sectionId <= 0) {
      setError('Invalid section ID.');
      return;
    }

    try {
      setError(null);
      const data = await sectionService.getSectionById(sectionId);
      setSection(data);
    } catch (err) {
      console.error('Failed to fetch section details:', err);
      setError('Failed to load section details. Please try again.');
    }
  }, [sectionId]);

  useEffect(() => {
    let isMounted = true;

    const loadSection = async () => {
      if (!Number.isInteger(sectionId) || sectionId <= 0) {
        setError('Invalid section ID.');
        setIsLoading(false);
        return;
      }

      try {
        const data = await sectionService.getSectionById(sectionId);

        if (isMounted) {
          setSection(data);
        }
      } catch (err) {
        console.error('Failed to fetch section details:', err);

        if (isMounted) {
          setError('Failed to load section details. Please try again.');
        }
      } finally {
        if (isMounted) {
          setIsLoading(false);
        }
      }
    };

    loadSection();

    return () => {
      isMounted = false;
    };
  }, [sectionId]);

  const loadStudentOptions = async () => {
    try {
      setIsLoadingOptions(true);
      setFormError(null);
      setSelectedStudentId('');

      const data = await studentService.getAllStudents();
      setStudents(data);
    } catch (err) {
      console.error('Failed to load students:', err);
      setFormError('Failed to load students. Please try again.');
    } finally {
      setIsLoadingOptions(false);
    }
  };

  const loadTeacherOptions = async () => {
    try {
      setIsLoadingOptions(true);
      setFormError(null);
      setSelectedTeacherId('');
      setSelectedCurriculumId('');

      const [teachersData, curriculumsData] = await Promise.all([
        teacherService.getAllTeachers(),
        curriculumService.getAllCurriculums(),
      ]);

      setTeachers(teachersData);
      setCurriculums(curriculumsData);
    } catch (err) {
      console.error('Failed to load teachers or curriculums:', err);
      setFormError('Failed to load teachers or curriculums. Please try again.');
    } finally {
      setIsLoadingOptions(false);
    }
  };

  const handleAddStudent = async () => {
    if (!selectedStudentId) return;

    try {
      setIsSubmitting(true);
      setFormError(null);

      await sectionService.addStudentToSection(sectionId, {
        studentId: Number(selectedStudentId),
      });

      setIsAddStudentModalOpen(false);
      setSelectedStudentId('');
      await fetchSection();
    } catch (err) {
      console.error('Failed to add student to section:', err);
      setFormError('Failed to add student. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleAddTeacher = async () => {
    if (!selectedTeacherId || !selectedCurriculumId) return;

    try {
      setIsSubmitting(true);
      setFormError(null);

      await sectionService.addTeacherToSection(sectionId, {
        teacherId: Number(selectedTeacherId),
        curriculumId: Number(selectedCurriculumId),
      });

      setIsAddTeacherModalOpen(false);
      setSelectedTeacherId('');
      setSelectedCurriculumId('');
      await fetchSection();
    } catch (err) {
      console.error('Failed to assign teacher to section:', err);
      setFormError('Failed to assign teacher. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleConfirmRemoveStudent = async () => {
    await handleRemoveStudent(
      (student) =>
        sectionService.removeStudentFromSection(sectionId, student.studentId),
      async () => {
        await fetchSection();
      },
    );
  };

  const handleConfirmRemoveTeacher = async () => {
    await handleRemoveTeacher(
      (teacher) =>
        sectionService.removeTeacherFromSection(
          sectionId,
          teacher.teacherId,
          teacher.curriculumId,
        ),
      async () => {
        await fetchSection();
      },
    );
  };

  if (isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-white">
        <Spinner />
      </div>
    );
  }

  if (error || !section) {
    return (
      <div className="p-8 text-center text-destructive">
        {error || 'Section not found.'}
      </div>
    );
  }

  const teachersList = section.teachers ?? [];
  const studentsList = section.students ?? [];

  const assignedStudentIds = new Set(
    studentsList.map((student) => student.studentId),
  );

  const assignedTeacherCurriculumIds = new Set(
    teachersList.map(
      (teacher) => `${teacher.teacherId}-${teacher.curriculumId}`,
    ),
  );

  const availableStudents = students.filter(
    (student) => !assignedStudentIds.has(student.userId),
  );

  const availableCurriculums = curriculums.filter(
    (curriculum) =>
      !assignedTeacherCurriculumIds.has(
        `${selectedTeacherId}-${curriculum.id}`,
      ),
  );

  const filteredTeachers = teachersList.filter((teacher) =>
    `${teacher.teacherFirstName} ${teacher.teacherLastName}`
      .toLowerCase()
      .includes(teacherSearch.toLowerCase()),
  );

  const filteredStudents = studentsList.filter((student) => {
    const searchValue = studentSearch.toLowerCase();

    return (
      `${student.studentFirstName} ${student.studentLastName}`
        .toLowerCase()
        .includes(searchValue) ||
      student.email.toLowerCase().includes(searchValue) ||
      getStudentNumber(student).includes(searchValue)
    );
  });

  const teacherColumns: DataTableColumn<SectionTeacher>[] = [
    {
      id: 'name',
      header: 'Teacher',
      cell: (teacher) => (
        <div className="flex items-center gap-3">
          <Avatar
            firstName={teacher.teacherFirstName}
            lastName={teacher.teacherLastName}
          />

          <div>
            <p className="font-medium text-foreground">
              {teacher.teacherFirstName} {teacher.teacherLastName}
            </p>

            <p className="text-sm text-muted-foreground">
              {teacher.curriculumName}
            </p>
          </div>
        </div>
      ),
    },
  ];

  const studentColumns: DataTableColumn<SectionStudent>[] = [
    {
      id: 'name',
      header: 'Name',
      cell: (student) => (
        <div className="flex items-center gap-3">
          <Avatar
            firstName={student.studentFirstName}
            lastName={student.studentLastName}
          />

          <span className="font-medium">
            {student.studentFirstName} {student.studentLastName}
          </span>
        </div>
      ),
    },
    {
      id: 'number',
      header: 'Number',
      cell: (student) => getStudentNumber(student),
    },
    {
      id: 'email',
      header: 'Email',
      accessorKey: 'email',
    },
  ];

  return (
    <div className="min-h-screen w-full bg-white p-8">
      <header className="mb-8 flex flex-wrap items-center justify-between gap-4 border-b border-border pb-6">
        <div>
          <h1 className="text-2xl font-bold text-foreground">{section.name}</h1>

          <p className="mt-1 text-sm text-muted-foreground">
            Overview and members of this section.
          </p>
        </div>

        <Button
          variant="secondary"
          onClick={() => setIsEditModalOpen(true)}
          className="shrink-0 gap-2"
        >
          Edit Section
        </Button>
      </header>

      <section className="mb-8 border-b border-border pb-8">
        <h2 className="mb-4 text-lg font-semibold text-foreground">
          Section Overview
        </h2>

        <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <span className="text-sm font-medium text-muted-foreground">
              Academic Year
            </span>
            <p className="mt-1 text-lg font-semibold text-foreground">
              {section.academicYear}
            </p>
          </div>

          <div>
            <span className="text-sm font-medium text-muted-foreground">
              Grade
            </span>
            <p className="mt-1 text-lg font-semibold text-foreground">
              {section.gradeId}
            </p>
          </div>

          <div>
            <span className="text-sm font-medium text-muted-foreground">
              Teachers
            </span>
            <p className="mt-1 text-lg font-semibold text-foreground">
              {teachersList.length}
            </p>
          </div>

          <div>
            <span className="text-sm font-medium text-muted-foreground">
              Students
            </span>
            <p className="mt-1 text-lg font-semibold text-foreground">
              {studentsList.length}
            </p>
          </div>
        </div>
      </section>

      <section className="mb-8">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-4">
          <h2 className="text-lg font-semibold text-foreground">Teachers</h2>

          <div className="flex flex-wrap items-center gap-3">
            <Input
              type="search"
              value={teacherSearch}
              onChange={(event) => setTeacherSearch(event.target.value)}
              placeholder="Search teachers by name..."
              className="w-full sm:w-80"
            />

            <Button
              type="button"
              className="shrink-0 gap-2"
              onClick={() => {
                setIsAddTeacherModalOpen(true);
                void loadTeacherOptions();
              }}
            >
              Add Teacher
            </Button>
          </div>
        </div>

        <DataTable
          columns={teacherColumns}
          data={filteredTeachers}
          rowKey={(teacher) => `${teacher.teacherId}-${teacher.curriculumId}`}
          emptyMessage="No teachers assigned to this section yet."
          onRowClick={(teacher) => navigate(`/teachers/${teacher.teacherId}`)}
          actions={(teacher) => (
            <div className="flex w-full justify-end">
              <RowActionsMenu
                label={`Actions for ${teacher.teacherFirstName} ${teacher.teacherLastName}`}
                items={[
                  {
                    label: 'View Profile',
                    onSelect: () => navigate(`/teachers/${teacher.teacherId}`),
                  },
                  {
                    label: 'Remove from Section',
                    variant: 'destructive',
                    onSelect: () => openRemoveTeacherModal(teacher),
                  },
                ]}
              />
            </div>
          )}
        />
      </section>

      <section>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-4">
          <h2 className="text-lg font-semibold text-foreground">Students</h2>

          <div className="flex flex-wrap items-center gap-3">
            <Input
              type="search"
              value={studentSearch}
              onChange={(event) => setStudentSearch(event.target.value)}
              placeholder="Search students by name, email, or number..."
              className="w-full sm:w-80"
            />

            <Button
              type="button"
              className="gap-2"
              onClick={() => {
                setIsAddStudentModalOpen(true);
                void loadStudentOptions();
              }}
            >
              Add Student
            </Button>
          </div>
        </div>

        <DataTable
          columns={studentColumns}
          data={filteredStudents}
          rowKey="studentId"
          emptyMessage="No students found in this section."
          onRowClick={(student) => navigate(`/students/${student.studentId}`)}
          actions={(student) => (
            <div className="flex w-full justify-end">
              <RowActionsMenu
                label={`Actions for ${student.studentFirstName} ${student.studentLastName}`}
                items={[
                  {
                    label: 'View',
                    onSelect: () => navigate(`/students/${student.studentId}`),
                  },
                  {
                    label: 'Remove from Section',
                    variant: 'destructive',
                    onSelect: () => openRemoveStudentModal(student),
                  },
                ]}
              />
            </div>
          )}
        />
      </section>

      <SectionModal
        open={isEditModalOpen}
        onClose={() => setIsEditModalOpen(false)}
        onUpdateSuccess={() => {
          setIsEditModalOpen(false);
          void fetchSection();
        }}
        onCreateSuccess={() => {}}
        section={section}
      />

      <Dialog
        open={isAddStudentModalOpen}
        onOpenChange={(open) => {
          setIsAddStudentModalOpen(open);

          if (!open) {
            setSelectedStudentId('');
            setFormError(null);
          }
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Add Student</DialogTitle>
            <DialogDescription>
              Select a student to add to this section.
            </DialogDescription>
          </DialogHeader>

          <Select
            value={selectedStudentId}
            onValueChange={setSelectedStudentId}
            disabled={isLoadingOptions || isSubmitting}
          >
            <SelectTrigger className="w-full">
              <SelectValue
                placeholder={
                  isLoadingOptions ? 'Loading students...' : 'Select a student'
                }
              />
            </SelectTrigger>

            <SelectContent>
              {availableStudents.map((student) => (
                <SelectItem key={student.userId} value={String(student.userId)}>
                  {student.firstName} {student.lastName}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          {!isLoadingOptions &&
            students.length > 0 &&
            availableStudents.length === 0 && (
              <p className="text-sm text-muted-foreground">
                There are no available students to add.
              </p>
            )}

          {formError && <p className="text-sm text-destructive">{formError}</p>}

          <DialogFooter>
            <Button
              type="button"
              variant="ghost"
              onClick={() => setIsAddStudentModalOpen(false)}
              disabled={isSubmitting}
            >
              Cancel
            </Button>

            <Button
              type="button"
              onClick={handleAddStudent}
              disabled={!selectedStudentId || isLoadingOptions || isSubmitting}
            >
              {isSubmitting ? <Spinner /> : 'Add Student'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={isAddTeacherModalOpen}
        onOpenChange={(open) => {
          setIsAddTeacherModalOpen(open);

          if (!open) {
            setSelectedTeacherId('');
            setSelectedCurriculumId('');
            setFormError(null);
          }
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Assign Teacher</DialogTitle>
            <DialogDescription>
              Select a teacher and the curriculum they will teach in this
              section.
            </DialogDescription>
          </DialogHeader>

          <Select
            value={selectedTeacherId}
            onValueChange={(value) => {
              setSelectedTeacherId(value);
              setSelectedCurriculumId('');
            }}
            disabled={isLoadingOptions || isSubmitting}
          >
            <SelectTrigger className="w-full">
              <SelectValue
                placeholder={
                  isLoadingOptions ? 'Loading teachers...' : 'Select a teacher'
                }
              />
            </SelectTrigger>

            <SelectContent>
              {teachers.map((teacher) => (
                <SelectItem key={teacher.userId} value={String(teacher.userId)}>
                  {teacher.firstName} {teacher.lastName}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Select
            value={selectedCurriculumId}
            onValueChange={setSelectedCurriculumId}
            disabled={!selectedTeacherId || isLoadingOptions || isSubmitting}
          >
            <SelectTrigger className="w-full">
              <SelectValue placeholder="Select a curriculum" />
            </SelectTrigger>

            <SelectContent>
              {availableCurriculums.map((curriculum) => (
                <SelectItem key={curriculum.id} value={String(curriculum.id)}>
                  {curriculum.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          {selectedTeacherId &&
            availableCurriculums.length === 0 &&
            !isLoadingOptions && (
              <p className="text-sm text-muted-foreground">
                This teacher is already assigned to all available curriculums.
              </p>
            )}

          {formError && <p className="text-sm text-destructive">{formError}</p>}

          <DialogFooter>
            <Button
              type="button"
              variant="ghost"
              onClick={() => setIsAddTeacherModalOpen(false)}
              disabled={isSubmitting}
            >
              Cancel
            </Button>

            <Button
              type="button"
              onClick={handleAddTeacher}
              disabled={
                !selectedTeacherId ||
                !selectedCurriculumId ||
                isLoadingOptions ||
                isSubmitting
              }
            >
              {isSubmitting ? <Spinner /> : 'Assign Teacher'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <DeleteModal
        open={studentToRemove !== null}
        title="Remove Student"
        message={
          <>
            Are you sure you want to remove{' '}
            <span className="font-semibold">
              {studentToRemove?.studentFirstName}{' '}
              {studentToRemove?.studentLastName}
            </span>{' '}
            from this section?
          </>
        }
        onConfirm={handleConfirmRemoveStudent}
        onClose={closeRemoveStudentModal}
        isLoading={isRemovingStudent}
        error={removeStudentError}
      />

      <DeleteModal
        open={teacherToRemove !== null}
        title="Remove Teacher"
        message={
          <>
            Are you sure you want to remove{' '}
            <span className="font-semibold">
              {teacherToRemove?.teacherFirstName}{' '}
              {teacherToRemove?.teacherLastName}
            </span>{' '}
            from this section for{' '}
            <span className="font-semibold">
              {teacherToRemove?.curriculumName}
            </span>
            ?
          </>
        }
        onConfirm={handleConfirmRemoveTeacher}
        onClose={closeRemoveTeacherModal}
        isLoading={isRemovingTeacher}
        error={removeTeacherError}
      />
    </div>
  );
}
