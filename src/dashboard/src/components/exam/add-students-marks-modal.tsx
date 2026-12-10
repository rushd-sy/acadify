import { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertCircle, Check, FileText, Search, User, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type {
  ExamDto,
  ExamSectionDto,
  ExamStudentMarkDto,
  SectionDto,
  SubmitStudentExamMarkDto,
} from 'dtos';

import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Spinner } from '@/components/ui/spinner';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { getApiErrorMessage } from '@/lib/api-error.util';
import { cn } from '@/lib/utils';
import { sectionService } from '@/services/section.service';
import {
  buildInitialDraftMarks,
  validateMarkInput,
} from '@/utils/exam-mark.util';
import { getStudentFullName } from '@/utils/student.util';

type AddStudentsMarksModalProps = {
  open: boolean;
  exam: ExamDto;
  examSection?: ExamSectionDto | null;
  initialMarks?: ExamStudentMarkDto[];
  onSaveMarks?: (marks: SubmitStudentExamMarkDto[]) => Promise<void> | void;
  onClose: () => void;
};

type AddStudentsMarksContentProps = {
  exam: ExamDto;
  examSection: ExamSectionDto;
  initialMarks?: ExamStudentMarkDto[];
  onSaveMarks?: (marks: SubmitStudentExamMarkDto[]) => Promise<void> | void;
  onClose: () => void;
};

function AddStudentsMarksContent({
  exam,
  examSection,
  initialMarks,
  onSaveMarks,
  onClose,
}: AddStudentsMarksContentProps) {
  const { t } = useTranslation();
  const [section, setSection] = useState<SectionDto | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [reloadTrigger, setReloadTrigger] = useState(0);

  const [searchQuery, setSearchQuery] = useState('');
  const [draftMarks, setDraftMarks] = useState<Record<number, string>>(() =>
    buildInitialDraftMarks(examSection.id, initialMarks),
  );
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  useEffect(() => {
    let isMounted = true;

    const loadSectionStudents = async (): Promise<void> => {
      try {
        setIsLoading(true);
        setFetchError(null);

        const data = await sectionService.getSectionById(examSection.sectionId);

        if (isMounted) {
          setSection(data);
        }
      } catch (error: unknown) {
        console.error('Failed to load section students:', error);
        if (isMounted) {
          setFetchError(
            getApiErrorMessage(error) ??
              t('forms.marks.failedLoad'),
          );
        }
      } finally {
        if (isMounted) {
          setIsLoading(false);
        }
      }
    };

    void loadSectionStudents();

    return () => {
      isMounted = false;
    };
  }, [examSection.sectionId, reloadTrigger, t]);

  const students = useMemo(() => section?.students ?? [], [section]);

  const indexedStudents = useMemo(
    () =>
      students.map((student, index) => ({
        student,
        rowNumber: index + 1,
        fullName: getStudentFullName(
          student.studentFirstName,
          student.studentLastName,
        ),
        studentIdText: String(student.studentId),
      })),
    [students],
  );

  const filteredStudents = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    if (!query) {
      return indexedStudents;
    }

    return indexedStudents.filter(
      ({ fullName, studentIdText }) =>
        fullName.toLowerCase().includes(query) ||
        studentIdText.toLowerCase().includes(query),
    );
  }, [indexedStudents, searchQuery]);

  const validationErrors = useMemo(() => {
    const errors: Record<number, string> = {};
    for (const student of students) {
      const rawValue = draftMarks[student.studentId] ?? '';
      const error = validateMarkInput(rawValue, exam.maxScore, t);
      if (error) {
        errors[student.studentId] = error;
      }
    }
    return errors;
  }, [students, draftMarks, exam.maxScore, t]);

  const hasValidationErrors = Object.keys(validationErrors).length > 0;

  const totalStudents = students.length;
  const enteredCount = useMemo(
    () =>
      students.filter(
        (student) => (draftMarks[student.studentId] ?? '').trim() !== '',
      ).length,
    [students, draftMarks],
  );
  const remainingCount = Math.max(0, totalStudents - enteredCount);
  const progressPercentage =
    totalStudents > 0 ? Math.round((enteredCount / totalStudents) * 100) : 0;

  const sectionDisplayName =
    examSection.sectionName ??
    section?.name ??
    t('common.formats.sectionId', { id: examSection.sectionId });

  const handleMarkChange = useCallback((studentId: number, value: string) => {
    setSaveError(null);
    setDraftMarks((prev) => ({
      ...prev,
      [studentId]: value,
    }));
  }, []);

  const handleRetry = () => {
    setReloadTrigger((prev) => prev + 1);
  };

  const handleSave = async () => {
    if (hasValidationErrors || isLoading || isSaving) {
      return;
    }

    const marksToSave: SubmitStudentExamMarkDto[] = students.reduce<
      SubmitStudentExamMarkDto[]
    >((acc, student) => {
      const rawValue = (draftMarks[student.studentId] ?? '').trim();
      if (rawValue !== '') {
        acc.push({
          examSectionId: examSection.id,
          studentId: student.studentId,
          mark: Number(rawValue),
        });
      }
      return acc;
    }, []);

    if (!onSaveMarks) {
      onClose();
      return;
    }

    try {
      setIsSaving(true);
      setSaveError(null);
      await onSaveMarks(marksToSave);
      onClose();
    } catch (error: unknown) {
      setSaveError(
        getApiErrorMessage(error) ??
          t('forms.marks.failedSave'),
      );
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <>
      <DialogHeader className="pe-8">
        <DialogTitle className="text-xl font-bold text-foreground">
          {t('forms.marks.title')}
        </DialogTitle>
        <DialogDescription className="text-sm text-muted-foreground">
          {t('forms.marks.description')}
        </DialogDescription>
      </DialogHeader>

      {/* Exam & Section Summary Banner */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border/80 bg-background/80 px-4 py-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-secondary/50 text-primary">
            <FileText className="size-5" />
          </div>
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold text-foreground sm:text-base">
              {exam.title}
            </p>
            <p className="truncate text-xs text-muted-foreground">
              {sectionDisplayName}
              {!isLoading && !fetchError && (
                <>
                  {' '}
                  • {totalStudents}{' '}
                  {t('forms.marks.students', { count: totalStudents })}
                </>
              )}
            </p>
          </div>
        </div>

        <div className="sm:border-s sm:border-border sm:ps-4">
          <span className="inline-flex items-center rounded-md bg-secondary/75 px-3 py-1 text-xs font-semibold text-foreground">
            {t('forms.marks.maxScore', { score: exam.maxScore })}
          </span>
        </div>
      </div>

      {/* Body States: Loading / Error / Empty / Table */}
      {isLoading ? (
        <div className="flex min-h-[260px] flex-col items-center justify-center gap-3 rounded-xl border border-border bg-white p-8">
          <Spinner />
          <p className="text-sm text-muted-foreground" role="status">
            {t('forms.marks.loading')}
          </p>
        </div>
      ) : fetchError ? (
        <div className="flex min-h-[260px] flex-col items-center justify-center gap-3 rounded-xl border border-destructive/30 bg-destructive/5 p-8 text-center">
          <AlertCircle className="size-8 text-destructive" />
          <div className="space-y-1">
            <p className="text-sm font-semibold text-destructive">
              {t('forms.marks.loadFailedTitle')}
            </p>
            <p className="text-xs text-muted-foreground">{fetchError}</p>
          </div>
          <Button type="button" variant="secondary" onClick={handleRetry}>
            {t('common.actions.tryAgain')}
          </Button>
        </div>
      ) : totalStudents === 0 ? (
        <div className="flex min-h-[260px] flex-col items-center justify-center gap-1 rounded-xl border border-border bg-white p-8 text-center">
          <p className="text-sm font-medium text-foreground">
            {t('forms.marks.empty')}
          </p>
          <p className="text-xs text-muted-foreground">
            {t('forms.marks.emptyHint', { section: sectionDisplayName })}
          </p>
        </div>
      ) : (
        <div className="flex min-h-0 flex-1 flex-col gap-3">
          {/* Search Input */}
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 start-3 size-4 -translate-y-1/2 text-muted-foreground/70" />
            <Input
              type="text"
              value={searchQuery}
              onChange={(event) => setSearchQuery(event.target.value)}
              placeholder={t('forms.marks.search')}
              aria-label={t('forms.marks.searchAria')}
              className="h-9 bg-white ps-9 pe-8"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute top-1/2 end-2.5 -translate-y-1/2 cursor-pointer rounded p-0.5 text-muted-foreground hover:text-foreground"
                aria-label={t('forms.marks.clearSearch')}
              >
                <X className="size-3.5" />
              </button>
            )}
          </div>

          {/* Dynamic Progress Bar */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs sm:text-sm">
              <span className="font-semibold text-foreground">
                {t('forms.marks.progress')}
              </span>
              <span className="font-medium tabular-nums text-foreground">
                {enteredCount} / {totalStudents}
              </span>
            </div>
            <div
              role="progressbar"
              aria-label={t('forms.marks.progress')}
              aria-valuemin={0}
              aria-valuemax={totalStudents}
              aria-valuenow={enteredCount}
              className="h-2.5 w-full overflow-hidden rounded-full bg-secondary/60"
            >
              <div
                className="h-full rounded-full bg-primary transition-all duration-200 rtl:ms-auto"
                style={{ width: `${progressPercentage}%` }}
              />
            </div>
          </div>

          {/* Students Table */}
          <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl border border-border bg-white">
            <div className="max-h-[290px] overflow-y-auto">
              <Table>
                <TableHeader className="sticky top-0 z-10 bg-background">
                  <TableRow className="hover:bg-background">
                    <TableHead className="w-12 text-center text-xs font-semibold text-muted-foreground">
                      #
                    </TableHead>
                    <TableHead className="text-xs font-semibold text-muted-foreground">
                      {t('common.fields.student')}
                    </TableHead>
                    <TableHead className="w-40 pe-4 text-end text-xs font-semibold text-muted-foreground">
                      {t('common.fields.mark')} / {exam.maxScore}
                    </TableHead>
                  </TableRow>
                </TableHeader>

                <TableBody>
                  {filteredStudents.length === 0 ? (
                    <TableRow className="hover:bg-transparent">
                      <TableCell colSpan={3} className="py-10 text-center">
                        <p className="text-sm font-medium text-foreground">
                          {t('forms.marks.noMatch', {
                            query: searchQuery.trim(),
                          })}
                        </p>
                        <Button
                          type="button"
                          variant="link"
                          onClick={() => setSearchQuery('')}
                          className="mt-1 h-auto p-0 text-xs"
                        >
                          {t('common.actions.clearSearch')}
                        </Button>
                      </TableCell>
                    </TableRow>
                  ) : (
                    filteredStudents.map(
                      ({ student, rowNumber, fullName, studentIdText }) => {
                        const rawValue = draftMarks[student.studentId] ?? '';
                        const inputError = validationErrors[student.studentId];

                        return (
                          <TableRow
                            key={student.studentId}
                            className="hover:bg-background/40"
                          >
                            <TableCell className="text-center font-medium tabular-nums text-muted-foreground">
                              {rowNumber}
                            </TableCell>

                            <TableCell>
                              <div className="flex items-center gap-3">
                                <div
                                  aria-hidden="true"
                                  className="flex size-8 shrink-0 items-center justify-center rounded-full bg-secondary/45 text-muted-foreground"
                                >
                                  <User className="size-4" />
                                </div>
                                <div className="min-w-0">
                                  <p className="truncate font-semibold text-foreground">
                                    {fullName}
                                  </p>
                                  <p className="text-xs tabular-nums text-muted-foreground">
                                    {studentIdText}
                                  </p>
                                </div>
                              </div>
                            </TableCell>

                            <TableCell className="pe-4 text-end">
                              <div className="inline-flex flex-col items-end gap-1">
                                <input
                                  type="number"
                                  min={0}
                                  max={exam.maxScore}
                                  step="0.01"
                                  placeholder="—"
                                  aria-label={t('forms.marks.markFor', {
                                    name: fullName,
                                  })}
                                  aria-invalid={Boolean(inputError)}
                                  value={rawValue}
                                  onChange={(event) =>
                                    handleMarkChange(
                                      student.studentId,
                                      event.target.value,
                                    )
                                  }
                                  disabled={isSaving}
                                  className={cn(
                                    'h-8 w-28 [appearance:textfield] rounded-lg border bg-white px-2.5 text-sm font-medium tabular-nums text-foreground transition-colors outline-none placeholder:text-muted-foreground/60 focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/40 disabled:cursor-not-allowed disabled:opacity-50 [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none',
                                    inputError
                                      ? 'border-destructive focus-visible:border-destructive focus-visible:ring-destructive/20'
                                      : 'border-input',
                                  )}
                                />
                                {inputError && (
                                  <span className="text-[11px] font-medium text-destructive">
                                    {inputError}
                                  </span>
                                )}
                              </div>
                            </TableCell>
                          </TableRow>
                        );
                      },
                    )
                  )}
                </TableBody>
              </Table>
            </div>
          </div>

          {/* Entered / Remaining Summary */}
          <div className="space-y-1.5 rounded-xl border border-border/80 bg-background/80 px-4 py-3 text-sm">
            <div className="flex items-center gap-3">
              <span
                aria-hidden="true"
                className="flex size-4 shrink-0 items-center justify-center rounded bg-primary text-primary-foreground"
              >
                <Check className="size-3 stroke-[3]" />
              </span>
              <span className="w-24 text-muted-foreground">
                {t('forms.marks.entered')}
              </span>
              <span className="font-semibold tabular-nums text-foreground">
                {enteredCount}
              </span>
            </div>

            <div className="flex items-center gap-3">
              <span
                aria-hidden="true"
                className="size-4 shrink-0 rounded-full border border-muted-foreground/45 bg-white"
              />
              <span className="w-24 text-muted-foreground">
                {t('forms.marks.remaining')}
              </span>
              <span className="font-semibold tabular-nums text-foreground">
                {remainingCount}
              </span>
            </div>
          </div>
        </div>
      )}

      {saveError && (
        <p className="text-sm font-medium text-destructive" role="alert">
          {saveError}
        </p>
      )}

      <DialogFooter className="pt-1">
        <Button
          type="button"
          variant="ghost"
          onClick={onClose}
          disabled={isSaving}
        >
          {t('common.actions.cancel')}
        </Button>

        <Button
          type="button"
          variant="secondary"
          onClick={handleSave}
          disabled={
            isLoading ||
            Boolean(fetchError) ||
            totalStudents === 0 ||
            hasValidationErrors ||
            isSaving
          }
        >
          {isSaving ? t('forms.marks.saving') : t('common.actions.saveMarks')}
        </Button>
      </DialogFooter>
    </>
  );
}

export default function AddStudentsMarksModal({
  open,
  exam,
  examSection,
  initialMarks,
  onSaveMarks,
  onClose,
}: AddStudentsMarksModalProps) {
  return (
    <Dialog
      open={open}
      onOpenChange={(isOpen) => {
        if (!isOpen) {
          onClose();
        }
      }}
    >
      <DialogContent
        className="flex max-h-[90vh] flex-col gap-4 bg-card p-6 sm:max-w-[680px]"
        onPointerDownOutside={(event) => event.preventDefault()}
        onInteractOutside={(event) => event.preventDefault()}
      >
        {open && examSection && (
          <AddStudentsMarksContent
            key={examSection.id}
            exam={exam}
            examSection={examSection}
            initialMarks={initialMarks}
            onSaveMarks={onSaveMarks}
            onClose={onClose}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}
