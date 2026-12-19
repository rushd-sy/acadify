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
import { Label } from '@/components/ui/label';
import { RowActionsMenu } from '@/components/ui/dropdown-menu';
import { Spinner } from '@/components/ui/spinner';
import { Textarea } from '@/components/ui/textarea';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';

import SectionModal from '@/components/section/section-modal';

import { useDeleteModal } from '@/hooks/use-delete-modal';
import { getApiErrorMessage } from '@/lib/api-error.util';

import { curriculumService } from '@/services/curriculum.service';
import { sectionService } from '@/services/section.service';
import { studentService } from '@/services/student.service';
import { teacherFeedbackService } from '@/services/teacher-feedback.service';
import { teacherService } from '@/services/teacher.service';

import type { CurriculumDto, SectionDto, StudentDto, TeacherDto } from 'dtos';
import { useTranslation } from 'react-i18next';

type SectionTeacher = NonNullable<SectionDto['teachers']>[number];
type SectionStudent = NonNullable<SectionDto['students']>[number];

const getStudentNumber = (student: SectionStudent) =>
  `202300${student.studentId}`;

export default function SectionDetailsPage() {
  const { t } = useTranslation();
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();

  const sectionId = Number(id);

  const [section, setSection] = useState<SectionDto | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [isAddStudentModalOpen, setIsAddStudentModalOpen] = useState(false);
  const [isAddTeacherModalOpen, setIsAddTeacherModalOpen] = useState(false);
  const [isAddFeedbackModalOpen, setIsAddFeedbackModalOpen] = useState(false);

  const [studentSearch, setStudentSearch] = useState('');
  const [teacherSearch, setTeacherSearch] = useState('');

  const [students, setStudents] = useState<StudentDto[]>([]);
  const [teachers, setTeachers] = useState<TeacherDto[]>([]);
  const [curriculums, setCurriculums] = useState<CurriculumDto[]>([]);

  const [selectedStudentId, setSelectedStudentId] = useState('');
  const [selectedTeacherId, setSelectedTeacherId] = useState('');
  const [selectedCurriculumId, setSelectedCurriculumId] = useState('');

  const [feedbackStudentId, setFeedbackStudentId] = useState('');
  const [feedbackCurriculumId, setFeedbackCurriculumId] = useState('');
  const [feedbackSummary, setFeedbackSummary] = useState('');
  const [isLoadingFeedbackCurriculums, setIsLoadingFeedbackCurriculums] =
    useState(false);
  const [isSubmittingFeedback, setIsSubmittingFeedback] = useState(false);
  const [feedbackFormError, setFeedbackFormError] = useState<string | null>(
    null,
  );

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
  } = useDeleteModal<SectionStudent>(t('pages.sections.failedRemoveStudent'));

  const {
    itemToDelete: teacherToRemove,
    isDeleting: isRemovingTeacher,
    deleteError: removeTeacherError,
    openDeleteModal: openRemoveTeacherModal,
    closeDeleteModal: closeRemoveTeacherModal,
    handleDelete: handleRemoveTeacher,
  } = useDeleteModal<SectionTeacher>(t('pages.sections.failedRemoveTeacher'));

  const fetchSection = useCallback(async () => {
    if (!Number.isInteger(sectionId) || sectionId <= 0) {
      setError(
        t('common.messages.invalidId', {
          entity: t('common.entities.section'),
        }),
      );
      return;
    }

    try {
      setError(null);
      const data = await sectionService.getSectionById(sectionId);
      setSection(data);
    } catch (err) {
      console.error('Failed to fetch section details:', err);
      setError(t('pages.sections.failedLoadDetails'));
    }
  }, [sectionId, t]);

  useEffect(() => {
    let isMounted = true;

    const loadSection = async () => {
      if (!Number.isInteger(sectionId) || sectionId <= 0) {
        setError(
          t('common.messages.invalidId', {
            entity: t('common.entities.section'),
          }),
        );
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
          setError(t('pages.sections.failedLoadDetails'));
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
  }, [sectionId, t]);

  const loadStudentOptions = async () => {
    try {
      setIsLoadingOptions(true);
      setFormError(null);
      setSelectedStudentId('');

      const data = await studentService.getAllStudents();
      setStudents(data);
    } catch (err) {
      console.error('Failed to load students:', err);
      setFormError(t('pages.sections.failedLoadStudents'));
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
      setFormError(t('pages.sections.failedLoadTeachersCurriculums'));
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
      setFormError(t('pages.sections.failedAddStudent'));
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
      setFormError(t('pages.sections.failedAssignTeacher'));
    } finally {
      setIsSubmitting(false);
    }
  };

  const resetFeedbackForm = () => {
    setFeedbackStudentId('');
    setFeedbackCurriculumId('');
    setFeedbackSummary('');
    setFeedbackFormError(null);
  };

  const openAddFeedbackModal = async () => {
    resetFeedbackForm();
    setIsAddFeedbackModalOpen(true);

    try {
      setIsLoadingFeedbackCurriculums(true);
      const curriculumsData = await curriculumService.getAllCurriculums();
      setCurriculums(curriculumsData);
    } catch (err) {
      console.error('Failed to load curriculums for feedback:', err);
      setFeedbackFormError(t('pages.sections.failedLoadCurriculums'));
    } finally {
      setIsLoadingFeedbackCurriculums(false);
    }
  };

  const handleAddFeedback = async () => {
    const parsedStudentId = Number(feedbackStudentId);
    const sectionStudents = section?.students ?? [];

    if (
      !feedbackStudentId ||
      !Number.isInteger(parsedStudentId) ||
      parsedStudentId <= 0 ||
      !sectionStudents.some((s) => s.studentId === parsedStudentId)
    ) {
      setFeedbackFormError(t('pages.sections.studentRequired'));
      return;
    }

    const trimmedSummary = feedbackSummary.trim();
    if (!trimmedSummary) {
      setFeedbackFormError(t('pages.sections.summaryRequired'));
      return;
    }

    try {
      setIsSubmittingFeedback(true);
      setFeedbackFormError(null);

      await teacherFeedbackService.createFeedback({
        studentId: parsedStudentId,
        ...(feedbackCurriculumId && feedbackCurriculumId !== '__none__'
          ? { curriculumId: Number(feedbackCurriculumId) }
          : {}),
        summary: trimmedSummary,
      });

      setIsAddFeedbackModalOpen(false);
      resetFeedbackForm();
    } catch (err) {
      console.error('Failed to create teacher feedback:', err);
      setFeedbackFormError(
        getApiErrorMessage(err) ?? t('pages.sections.failedAddFeedback'),
      );
    } finally {
      setIsSubmittingFeedback(false);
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
        {error || t('pages.sections.studentNotFound')}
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
      header: t('common.fields.teacher'),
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
      header: t('common.fields.name'),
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
      header: t('common.fields.number'),
      cell: (student) => getStudentNumber(student),
    },
    {
      id: 'email',
      header: t('common.fields.email'),
      accessorKey: 'email',
    },
  ];

  return (
    <div className="min-h-screen w-full bg-white p-8">
      <header className="mb-8 flex flex-wrap items-center justify-between gap-4 border-b border-border pb-6">
        <div>
          <h1 className="text-2xl font-bold text-foreground">{section.name}</h1>

          <p className="mt-1 text-sm text-muted-foreground">
            {t('pages.sections.overviewDescription')}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <Button
            type="button"
            onClick={() => void openAddFeedbackModal()}
            className="shrink-0 gap-2"
          >
            {t('pages.sections.addFeedback')}
          </Button>

          <Button
            variant="secondary"
            onClick={() => setIsEditModalOpen(true)}
            className="shrink-0 gap-2"
          >
            {t('pages.sections.edit')}
          </Button>
        </div>
      </header>

      <section className="mb-8 border-b border-border pb-8">
        <h2 className="mb-4 text-lg font-semibold text-foreground">
          {t('pages.sections.overview')}
        </h2>

        <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <span className="text-sm font-medium text-muted-foreground">
              {t('common.fields.academicYear')}
            </span>
            <p className="mt-1 text-lg font-semibold text-foreground">
              {section.academicYear}
            </p>
          </div>

          <div>
            <span className="text-sm font-medium text-muted-foreground">
              {t('common.fields.grade')}
            </span>
            <p className="mt-1 text-lg font-semibold text-foreground">
              {section.gradeId}
            </p>
          </div>

          <div>
            <span className="text-sm font-medium text-muted-foreground">
              {t('pages.sections.teachers')}
            </span>
            <p className="mt-1 text-lg font-semibold text-foreground">
              {teachersList.length}
            </p>
          </div>

          <div>
            <span className="text-sm font-medium text-muted-foreground">
              {t('pages.sections.students')}
            </span>
            <p className="mt-1 text-lg font-semibold text-foreground">
              {studentsList.length}
            </p>
          </div>
        </div>
      </section>

      <section className="mb-8">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-4">
          <h2 className="text-lg font-semibold text-foreground">
            {t('pages.sections.teachers')}
          </h2>

          <div className="flex flex-wrap items-center gap-3">
            <Input
              type="search"
              value={teacherSearch}
              onChange={(event) => setTeacherSearch(event.target.value)}
              placeholder={t('pages.sections.searchTeachers')}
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
              {t('pages.sections.addTeacher')}
            </Button>
          </div>
        </div>

        <DataTable
          columns={teacherColumns}
          data={filteredTeachers}
          rowKey={(teacher) => `${teacher.teacherId}-${teacher.curriculumId}`}
          emptyMessage={t('pages.sections.noTeachers')}
          onRowClick={(teacher) => navigate(`/teachers/${teacher.teacherId}`)}
          actions={(teacher) => (
            <div className="flex w-full justify-end">
              <RowActionsMenu
                label={t('common.messages.actionsFor', {
                  name: `${teacher.teacherFirstName} ${teacher.teacherLastName}`,
                })}
                items={[
                  {
                    label: t('common.actions.viewProfile'),
                    onSelect: () => navigate(`/teachers/${teacher.teacherId}`),
                  },
                  {
                    label: t('common.actions.removeFromSection'),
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
          <h2 className="text-lg font-semibold text-foreground">
            {t('pages.sections.students')}
          </h2>

          <div className="flex flex-wrap items-center gap-3">
            <Input
              type="search"
              value={studentSearch}
              onChange={(event) => setStudentSearch(event.target.value)}
              placeholder={t('pages.sections.searchStudents')}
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
              {t('pages.sections.addStudent')}
            </Button>
          </div>
        </div>

        <DataTable
          columns={studentColumns}
          data={filteredStudents}
          rowKey="studentId"
          emptyMessage={t('pages.sections.noStudents')}
          onRowClick={(student) => navigate(`/students/${student.studentId}`)}
          actions={(student) => (
            <div className="flex w-full justify-end">
              <RowActionsMenu
                label={t('common.messages.actionsFor', {
                  name: `${student.studentFirstName} ${student.studentLastName}`,
                })}
                items={[
                  {
                    label: t('common.actions.view'),
                    onSelect: () => navigate(`/students/${student.studentId}`),
                  },
                  {
                    label: t('common.actions.removeFromSection'),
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
            <DialogTitle>{t('pages.sections.addStudent')}</DialogTitle>
            <DialogDescription>
              {t('pages.sections.selectStudentDescription')}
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
                  isLoadingOptions
                    ? t('pages.students.loading')
                    : t('pages.sections.selectStudent')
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
                {t('pages.sections.noAvailableStudents')}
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
              {t('common.actions.cancel')}
            </Button>

            <Button
              type="button"
              onClick={handleAddStudent}
              disabled={!selectedStudentId || isLoadingOptions || isSubmitting}
            >
              {isSubmitting ? <Spinner /> : t('pages.sections.addStudent')}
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
            <DialogTitle>{t('pages.sections.assignTeacher')}</DialogTitle>
            <DialogDescription>
              {t('pages.sections.selectTeacherDescription')}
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
                  isLoadingOptions
                    ? t('pages.teachers.loading')
                    : t('pages.sections.selectTeacher')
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
              <SelectValue placeholder={t('pages.sections.selectCurriculum')} />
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
                {t('pages.sections.teacherHasAllCurriculums')}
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
              {t('common.actions.cancel')}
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
              {isSubmitting ? <Spinner /> : t('pages.sections.assignTeacher')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <DeleteModal
        open={studentToRemove !== null}
        title={t('common.actions.removeFromSection')}
        message={t('common.messages.removeStudentConfirmation', {
          name: `${studentToRemove?.studentFirstName ?? ''} ${studentToRemove?.studentLastName ?? ''}`,
        })}
        onConfirm={handleConfirmRemoveStudent}
        onClose={closeRemoveStudentModal}
        isLoading={isRemovingStudent}
        error={removeStudentError}
      />

      <DeleteModal
        open={teacherToRemove !== null}
        title={t('common.actions.removeFromSection')}
        message={t('common.messages.removeTeacherConfirmation', {
          name: `${teacherToRemove?.teacherFirstName ?? ''} ${teacherToRemove?.teacherLastName ?? ''}`,
          curriculum: teacherToRemove?.curriculumName ?? '',
        })}
        onConfirm={handleConfirmRemoveTeacher}
        onClose={closeRemoveTeacherModal}
        isLoading={isRemovingTeacher}
        error={removeTeacherError}
      />

      <Dialog
        open={isAddFeedbackModalOpen}
        onOpenChange={(open) => {
          if (!open && isSubmittingFeedback) {
            return;
          }
          setIsAddFeedbackModalOpen(open);
          if (!open) {
            resetFeedbackForm();
          }
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t('pages.sections.addFeedback')}</DialogTitle>
            <DialogDescription>
              {t('pages.sections.addFeedbackDescription')}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="feedback-student">
                {t('common.fields.student')}
              </Label>
              <Select
                value={feedbackStudentId}
                onValueChange={(value) => {
                  setFeedbackStudentId(value);
                  if (feedbackFormError) {
                    setFeedbackFormError(null);
                  }
                }}
                disabled={isSubmittingFeedback || studentsList.length === 0}
              >
                <SelectTrigger id="feedback-student" className="w-full">
                  <SelectValue
                    placeholder={
                      studentsList.length === 0
                        ? t('pages.sections.noStudents')
                        : t('pages.sections.selectStudent')
                    }
                  />
                </SelectTrigger>

                <SelectContent>
                  {studentsList.map((student) => (
                    <SelectItem
                      key={student.studentId}
                      value={String(student.studentId)}
                    >
                      {student.studentFirstName} {student.studentLastName}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <Label htmlFor="feedback-curriculum">
                {t('pages.sections.curriculumOptional')}
              </Label>
              <Select
                value={feedbackCurriculumId}
                onValueChange={setFeedbackCurriculumId}
                disabled={isLoadingFeedbackCurriculums || isSubmittingFeedback}
              >
                <SelectTrigger id="feedback-curriculum" className="w-full">
                  <SelectValue
                    placeholder={
                      isLoadingFeedbackCurriculums
                        ? t('common.loading')
                        : t('pages.sections.selectCurriculum')
                    }
                  />
                </SelectTrigger>

                <SelectContent>
                  <SelectItem value="__none__">
                    {t('pages.sections.generalFeedbackOption')}
                  </SelectItem>
                  {curriculums.map((curriculum) => (
                    <SelectItem
                      key={curriculum.id}
                      value={String(curriculum.id)}
                    >
                      {curriculum.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <Label htmlFor="feedback-summary">
                {t('common.fields.summary')}
              </Label>
              <Textarea
                id="feedback-summary"
                value={feedbackSummary}
                onChange={(event) => {
                  setFeedbackSummary(event.target.value);
                  if (feedbackFormError) {
                    setFeedbackFormError(null);
                  }
                }}
                placeholder={t('pages.sections.summaryPlaceholder')}
                disabled={isSubmittingFeedback}
                rows={4}
              />
            </div>

            {feedbackFormError && (
              <p className="text-sm text-destructive">{feedbackFormError}</p>
            )}
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="ghost"
              onClick={() => {
                setIsAddFeedbackModalOpen(false);
                resetFeedbackForm();
              }}
              disabled={isSubmittingFeedback}
            >
              {t('common.actions.cancel')}
            </Button>

            <Button
              type="button"
              onClick={() => void handleAddFeedback()}
              disabled={isSubmittingFeedback || studentsList.length === 0}
            >
              {isSubmittingFeedback ? (
                <Spinner />
              ) : (
                t('pages.sections.addFeedback')
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
