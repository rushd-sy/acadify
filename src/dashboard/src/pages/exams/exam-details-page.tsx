import { useEffect, useState, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { Search, ExternalLink, Pencil } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/spinner';
import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
  CardFooter,
} from '@/components/ui/card';
import DeleteModal from '@/components/ui/delete-modal';
import ExamModal from '@/components/exam/exam-modal';
import { ExamSectionCard } from '@/components/exam/exam-section-card';
import AddStudentsMarksModal from '@/components/exam/add-students-marks-modal';
import { useNumericParam } from '@/hooks/use-numeric-param';
import { useDeleteModal } from '@/hooks/use-delete-modal';
import { examService } from '@/services/exam.service';
import type { ExamDto, ExamSectionDto } from 'dtos';
import AssignSectionsModal from '@/components/exam/assign-sections.modal';
import { useTranslation } from 'react-i18next';

export default function ExamDetailsPage() {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const examId = useNumericParam('id');
  const [exam, setExam] = useState<ExamDto | null>(null);
  const [assignedSections, setAssignedSections] = useState<ExamSectionDto[]>(
    [],
  );
  const [sectionsError, setSectionsError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [isAssignModalOpen, setIsAssignModalOpen] = useState(false);
  const [marksSection, setMarksSection] = useState<ExamSectionDto | null>(null);

  const {
    itemToDelete: examToDelete,
    isDeleting,
    deleteError,
    openDeleteModal,
    closeDeleteModal,
    handleDelete,
  } = useDeleteModal<ExamDto>(t('pages.exams.failedDelete'));

  const {
    itemToDelete: sectionToDelete,
    isDeleting: isRemovingSection,
    deleteError: removeSectionError,
    openDeleteModal: openRemoveSectionModal,
    closeDeleteModal: closeRemoveSectionModal,
    handleDelete: handleRemoveSection,
  } = useDeleteModal<ExamSectionDto>(t('pages.sections.failedDelete'));

  useEffect(() => {
    let isMounted = true;

    const loadExamData = async () => {
      if (!examId) {
        if (isMounted) {
          setFetchError(t('pages.exams.invalidId'));
          setIsLoading(false);
        }
        return;
      }

      setFetchError(null);
      setSectionsError(null);

      const [examResult, sectionsResult] = await Promise.allSettled([
        examService.getExamById(examId),
        examService.getAssignedSections(examId),
      ]);

      if (!isMounted) return;

      if (examResult.status === 'fulfilled') {
        setExam(examResult.value);
      } else {
        console.error('Failed to load exam details:', examResult.reason);
        setFetchError(t('pages.exams.failedLoadDetails'));
      }

      if (sectionsResult.status === 'fulfilled') {
        setAssignedSections(sectionsResult.value);
      } else {
        console.error(
          'Failed to load assigned sections:',
          sectionsResult.reason,
        );
        setSectionsError(t('pages.exams.failedLoadSections'));
      }

      setIsLoading(false);
    };

    loadExamData();

    return () => {
      isMounted = false;
    };
  }, [examId, t]);

  const handleConfirmDelete = async () => {
    if (!exam) return;
    await handleDelete(
      () => examService.deleteExamById(exam.id),
      () => navigate('/exams'),
    );
  };

  const handleConfirmRemoveSection = async () => {
    if (!examId) return;
    await handleRemoveSection(
      (sectionToRemove) =>
        examService.removeSectionFromExam(examId, sectionToRemove.sectionId),
      (removedSection) => {
        setAssignedSections((prev) =>
          prev.filter((s) => s.sectionId !== removedSection.sectionId),
        );
      },
    );
  };

  const handleUpdateSuccess = (updatedExam: ExamDto) => {
    setExam(updatedExam);
    setIsEditModalOpen(false);
  };

  const displayedSections = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    if (!query) return assignedSections;

    return assignedSections.filter((s) => {
      const sectionName = (
        s.sectionName ?? t('common.formats.sectionId', { id: s.sectionId })
      ).toLowerCase();
      const academicYear = (s.academicYear ?? '').toLowerCase();
      const grade =
        s.gradeId !== undefined
          ? t('common.formats.gradeId', { id: s.gradeId }).toLowerCase()
          : '';
      const gradeNumber = s.gradeId !== undefined ? String(s.gradeId) : '';

      return (
        sectionName.includes(query) ||
        academicYear.includes(query) ||
        grade.includes(query) ||
        gradeNumber.includes(query)
      );
    });
  }, [assignedSections, searchQuery, t]);

  const handleAssignSuccess = async (): Promise<void> => {
    if (!examId) return;

    try {
      const sections = await examService.getAssignedSections(examId);
      setAssignedSections(sections);
      setSectionsError(null);
    } catch {
      setSectionsError(t('pages.exams.failedRefreshSections'));
    }
  };

  if (isLoading) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center">
        <Spinner />
      </div>
    );
  }

  if (fetchError && !exam) {
    return (
      <div className="flex min-h-[60vh] flex-col items-center justify-center p-8">
        <div className="text-center text-red-600">
          <p className="text-lg font-medium">{fetchError}</p>
          <Button
            variant="secondary"
            onClick={() => navigate('/exams')}
            className="mt-4"
          >
            {t('pages.exams.backToExams')}
          </Button>
        </div>
      </div>
    );
  }

  if (!exam) return null;

  return (
    <div className="w-full p-8 space-y-8">
      <Card className="border-0 shadow-none">
        <CardHeader className="border-b bg-white pb-6 px-0">
          <CardTitle className="mx-auto text-2xl font-bold">
            <h1>{exam.title}</h1>
          </CardTitle>
        </CardHeader>

        <CardContent className="pt-10 px-0">
          <div className="mx-auto grid w-full max-w-3xl grid-cols-1 gap-8 sm:grid-cols-2">
            <div className="flex flex-col gap-1">
              <span className="text-sm font-medium text-gray-500">
                {t('common.fields.date')}
              </span>
              <span className="text-lg font-semibold">
                {new Date(exam.date).toLocaleDateString(i18n.resolvedLanguage, {
                  year: 'numeric',
                  month: 'short',
                  day: 'numeric',
                })}
              </span>
            </div>

            <div className="flex flex-col gap-1">
              <span className="text-sm font-medium text-gray-500">
                {t('common.fields.passingMaxScore')}
              </span>
              <span className="text-lg font-semibold">
                {exam.minScore} / {exam.maxScore} {t('common.units.points')}
              </span>
            </div>

            <div className="flex flex-col gap-1">
              <span className="text-sm font-medium text-gray-500">
                {t('common.fields.curriculum')}
              </span>
              <span className="text-lg font-semibold">
                {exam.curriculumId
                  ? t('common.formats.curriculumId', { id: exam.curriculumId })
                  : '—'}
              </span>
            </div>

            <div className="flex flex-col gap-1">
              <span className="text-sm font-medium text-gray-500">
                {t('common.fields.assessmentSheet')}
              </span>
              <span className="text-lg font-semibold">
                {exam.documentUrl ? (
                  <a
                    href={exam.documentUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 text-primary underline underline-offset-4 hover:text-primary/80"
                  >
                    {t('pages.exams.viewDocument')}
                    <ExternalLink className="size-3.5" />
                  </a>
                ) : (
                  <span className="text-gray-400 font-normal text-base">
                    {t('pages.exams.noDocument')}
                  </span>
                )}
              </span>
            </div>
          </div>
        </CardContent>

        <CardFooter className="flex justify-end gap-3 border-t bg-gray-50/50 pt-6">
          <Button variant="secondary" onClick={() => setIsEditModalOpen(true)}>
            <Pencil className="size-4" />
            {t('pages.exams.edit')}
          </Button>

          <Button variant="secondary" onClick={() => openDeleteModal(exam)}>
            {t('common.actions.delete')}
          </Button>
        </CardFooter>
      </Card>

      <Card className="border-0 shadow-none">
        <CardHeader className="border-b bg-white p-6 sm:p-8 pb-6">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <CardTitle className="text-2xl font-bold">
                {t('pages.exams.assignedSections', {
                  count: displayedSections.length,
                })}
              </CardTitle>
              <CardDescription className="mt-1 text-sm text-gray-500">
                {t('pages.exams.assignedSectionsDescription')}
              </CardDescription>
            </div>

            <div className="flex w-full flex-col gap-3 sm:w-auto sm:flex-row sm:items-center">
              <Button onClick={() => setIsAssignModalOpen(true)}>
                {t('common.actions.assignSections')}
              </Button>

              <div className="relative w-full sm:w-64">
                <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-gray-400" />

                <input
                  type="text"
                  placeholder={t('pages.exams.filterSections')}
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full rounded-md border border-gray-200 bg-white py-1.5 ps-9 pe-8 text-sm text-gray-900 placeholder:text-gray-400 focus:border-gray-400 focus:outline-none"
                />

                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    className="absolute end-2.5 top-1/2 -translate-y-1/2 cursor-pointer text-xs text-gray-400 hover:text-gray-600"
                    aria-label={t('common.actions.clearSearch')}
                  >
                    ✕
                  </button>
                )}
              </div>
            </div>
          </div>
        </CardHeader>

        <CardContent className="p-6 sm:p-8">
          {sectionsError ? (
            <div className="py-12 text-center text-red-600">
              <p className="text-base font-medium">{sectionsError}</p>
            </div>
          ) : displayedSections.length === 0 ? (
            <div className="py-12 text-center text-gray-500">
              <p className="text-base font-medium">
                {searchQuery
                  ? t('pages.exams.noMatchingSections')
                  : t('pages.exams.noAssignedSections')}
              </p>
              <p className="mt-1 text-sm text-gray-400">
                {searchQuery
                  ? t('pages.exams.clearSearchHint')
                  : t('pages.exams.assignHint')}
              </p>
              {searchQuery && (
                <Button
                  variant="secondary"
                  onClick={() => setSearchQuery('')}
                  className="mt-3 text-xs"
                >
                  {t('common.actions.clearSearch')}
                </Button>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {displayedSections.map((sec) => (
                <ExamSectionCard
                  key={sec.id}
                  section={sec}
                  onAddMarks={setMarksSection}
                  onDelete={openRemoveSectionModal}
                />
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      <DeleteModal
        open={examToDelete !== null}
        title={t('common.messages.confirmDelete')}
        message={t('common.messages.deleteConfirmation', {
          item: `${t('common.entities.exam')} ${examToDelete?.title ?? ''}`,
        })}
        onConfirm={handleConfirmDelete}
        onClose={closeDeleteModal}
        isLoading={isDeleting}
        error={deleteError}
      />

      <DeleteModal
        open={sectionToDelete !== null}
        title={t('pages.exams.removeAssignedSection')}
        message={t('pages.exams.removeSectionConfirmation', {
          section:
            sectionToDelete?.sectionName ??
            t('common.formats.sectionId', { id: sectionToDelete?.sectionId }),
          exam: exam.title,
        })}
        confirmLabel={t('common.actions.remove')}
        onConfirm={handleConfirmRemoveSection}
        onClose={closeRemoveSectionModal}
        isLoading={isRemovingSection}
        error={removeSectionError}
      />

      <ExamModal
        open={isEditModalOpen}
        exam={exam ?? undefined}
        onUpdateSuccess={handleUpdateSuccess}
        onClose={() => setIsEditModalOpen(false)}
      />

      <AssignSectionsModal
        open={isAssignModalOpen}
        examId={exam.id}
        onClose={() => setIsAssignModalOpen(false)}
        onAssignSuccess={handleAssignSuccess}
      />

      <AddStudentsMarksModal
        open={marksSection !== null}
        exam={exam}
        examSection={marksSection}
        onClose={() => setMarksSection(null)}
      />
    </div>
  );
}
