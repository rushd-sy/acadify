import {
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  AlertCircle,
  Check,
  FileText,
  RefreshCw,
  Search,
  User,
  X,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type {
  ExamDto,
  ExamSectionDto,
  ExamStudentMarksResponseDto,
} from 'dtos';

import { AutoSaveStatusBadge } from './auto-save-status-badge';
import { QuickMarksEntry } from './quick-marks-entry';
import { ExamMarksCloseWarning } from './exam-marks-close-warning';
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
import { useAutoSaveExamMarks } from '@/hooks/use-auto-save-exam-marks';
import { getApiErrorMessage } from '@/lib/api-error.util';
import { cn } from '@/lib/utils';
import { examService } from '@/services/exam.service';
import {
  buildSavedMarksMap,
  getUnsavedChangesState,
  validateMarkInput,
} from '@/utils/exam-mark.util';

type AddStudentsMarksModalProps = {
  open: boolean;
  exam: ExamDto;
  examSection?: ExamSectionDto | null;
  onClose: () => void;
};

type AddStudentsMarksContentProps = {
  exam: ExamDto;
  examSection: ExamSectionDto;
  onClose: () => void;
  closeHandleRef: React.RefObject<AddStudentsMarksContentHandle | null>;
};

type AddStudentsMarksContentHandle = {
  requestClose: () => void;
};

function AddStudentsMarksContent({
  exam,
  examSection,
  onClose,
  closeHandleRef,
}: AddStudentsMarksContentProps) {
  const { t } = useTranslation();
  const [marksData, setMarksData] =
    useState<ExamStudentMarksResponseDto | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [reloadTrigger, setReloadTrigger] = useState(0);
  const [searchQuery, setSearchQuery] = useState('');
  const [quickMode, setQuickMode] = useState(false);
  const [isClosing, setIsClosing] = useState(false);
  const isClosingRef = useRef(false);
  const [showCloseWarning, setShowCloseWarning] = useState(false);
  const markInputRefs = useRef(new Map<number, HTMLInputElement>());

  const students = useMemo(() => marksData?.marks ?? [], [marksData]);
  const maxScore = marksData?.maxScore ?? exam.maxScore;

  const {
    draftMarks,
    savedMarks,
    saveStatus,
    saveError,
    initializeMarks,
    handleMarkChange,
    saveMarkNow,
    restoreClearedMarks,
    discardPendingMarks,
    flushPendingMarks,
    flushBeforeClose,
  } = useAutoSaveExamMarks({
    examSectionId: examSection.id,
    maxScore,
    students,
  });

  useEffect(() => {
    let isMounted = true;

    const loadData = async (): Promise<void> => {
      try {
        setIsLoading(true);
        setFetchError(null);
        setShowCloseWarning(false);

        const data = await examService.getSectionMarks(examSection.id);

        if (isMounted) {
          setMarksData(data);
          initializeMarks(buildSavedMarksMap(examSection.id, data.marks));
        }
      } catch (error: unknown) {
        console.error('Failed to load section students or marks:', error);
        if (isMounted) {
          setFetchError(
            getApiErrorMessage(error) ?? t('forms.marks.failedLoad'),
          );
        }
      } finally {
        if (isMounted) {
          setIsLoading(false);
        }
      }
    };

    void loadData();

    return () => {
      isMounted = false;
    };
  }, [examSection.id, initializeMarks, reloadTrigger, t]);

  const indexedStudents = useMemo(
    () =>
      students.map((student, index) => ({
        student,
        rowNumber: index + 1,
        fullName: student.studentName,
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
      const error = validateMarkInput(rawValue, maxScore, t);
      if (error) {
        errors[student.studentId] = error;
      }
    }
    return errors;
  }, [students, draftMarks, maxScore, t]);

  const unsavedState = useMemo(
    () =>
      getUnsavedChangesState(
        students,
        draftMarks,
        savedMarks,
        validationErrors,
      ),
    [students, draftMarks, savedMarks, validationErrors],
  );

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
    t('common.formats.sectionId', { id: examSection.sectionId });

  useEffect(() => {
    const shouldWarnBeforeUnload =
      saveStatus === 'saving' ||
      saveStatus === 'pending' ||
      saveStatus === 'error' ||
      unsavedState.hasUnsavedChanges;

    if (!shouldWarnBeforeUnload) {
      return;
    }

    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };

    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => {
      window.removeEventListener('beforeunload', handleBeforeUnload);
    };
  }, [saveStatus, unsavedState.hasUnsavedChanges]);

  const onMarkInputChange = useCallback(
    (studentId: number, value: string) => {
      setShowCloseWarning(false);
      handleMarkChange(studentId, value);
    },
    [handleMarkChange],
  );

  const handleLoadRetry = () => {
    setReloadTrigger((prev) => prev + 1);
  };

  const handleSaveRetry = async () => {
    setShowCloseWarning(false);
    await flushPendingMarks();
  };

  const handleRequestClose = useCallback(async () => {
    if (isClosingRef.current) {
      return;
    }

    if (isLoading || fetchError || totalStudents === 0) {
      onClose();
      return;
    }

    isClosingRef.current = true;
    setIsClosing(true);
    try {
      const result = await flushBeforeClose();
      if (result.canClose) {
        setShowCloseWarning(false);
        onClose();
        return;
      }

      setShowCloseWarning(true);
    } finally {
      isClosingRef.current = false;
      setIsClosing(false);
    }
  }, [fetchError, flushBeforeClose, isLoading, onClose, totalStudents]);

  const handleDiscardClose = async () => {
    if (isClosingRef.current) return;
    isClosingRef.current = true;
    setIsClosing(true);
    try {
      await discardPendingMarks();
      onClose();
    } finally {
      isClosingRef.current = false;
      setIsClosing(false);
    }
  };

  useImperativeHandle(
    closeHandleRef,
    () => ({
      requestClose: () => {
        void handleRequestClose();
      },
    }),
    [handleRequestClose],
  );

  return (
    <>
      <DialogHeader className="pe-8">
        <DialogTitle className="text-xl font-bold text-foreground">
          {t('forms.marks.title')}
        </DialogTitle>
        <DialogDescription className="text-sm text-muted-foreground">
          {t('forms.marks.autosaveDescription')}
        </DialogDescription>
      </DialogHeader>

      {/* Exam & Section Summary Banner */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border/80 bg-background/80 px-4 py-3">
        <div className="flex min-w-0 items-center gap-3">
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
                <> • {t('forms.marks.students', { count: totalStudents })}</>
              )}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 sm:border-s sm:border-border sm:ps-4">
          <span className="inline-flex items-center rounded-md bg-secondary/75 px-3 py-1 text-xs font-semibold text-foreground">
            {t('forms.marks.maxScore', { score: maxScore })}
          </span>
        </div>
      </div>

      {!isLoading && !fetchError && totalStudents > 0 && (
        <div
          className="flex gap-2"
          role="group"
          aria-label={t('forms.marks.entryMode')}
        >
          <Button
            type="button"
            variant={quickMode ? 'secondary' : 'default'}
            aria-pressed={!quickMode}
            onClick={() => setQuickMode(false)}
          >
            {t('forms.marks.tableMode')}
          </Button>
          <Button
            type="button"
            variant={quickMode ? 'default' : 'secondary'}
            aria-pressed={quickMode}
            onClick={() => setQuickMode(true)}
          >
            {t('forms.marks.quickMode')}
          </Button>
        </div>
      )}

      {/* Body States: Loading / Error / Empty / Table */}
      {isLoading ? (
        <div className="flex min-h-[260px] flex-col items-center justify-center gap-3 rounded-xl border border-border bg-white p-8">
          <Spinner />
          <p className="text-sm text-muted-foreground" role="status">
            {t('forms.marks.loadingMarks')}
          </p>
        </div>
      ) : fetchError ? (
        <div className="flex min-h-[260px] flex-col items-center justify-center gap-3 rounded-xl border border-destructive/30 bg-destructive/5 p-8 text-center">
          <AlertCircle className="size-8 text-destructive" />
          <div className="space-y-1">
            <p className="text-sm font-semibold text-destructive">
              {t('forms.marks.loadMarksFailedTitle')}
            </p>
            <p className="text-xs text-muted-foreground">{fetchError}</p>
          </div>
          <Button type="button" variant="secondary" onClick={handleLoadRetry}>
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
      ) : quickMode ? (
        <QuickMarksEntry
          students={students}
          maxScore={maxScore}
          disabled={isClosing}
          saveMark={saveMarkNow}
        />
      ) : (
        <div className="flex min-h-0 flex-1 flex-col gap-3">
          {/* Search Input & Auto-save Status */}
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div className="relative flex-1">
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

            <AutoSaveStatusBadge
              saveStatus={saveStatus}
              unsavedState={unsavedState}
              onRetry={handleSaveRetry}
            />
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
                    <TableHead className="w-44 pe-4 text-end text-xs font-semibold text-muted-foreground">
                      {t('common.fields.mark')} / {maxScore}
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
                        const savedValue = savedMarks[student.studentId];
                        const inputError = validationErrors[student.studentId];
                        const isClearedExisting =
                          rawValue.trim() === '' && savedValue !== undefined;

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
                              <div className="inline-flex flex-col items-end gap-1 rtl:items-start">
                                <input
                                  ref={(node) => {
                                    if (node) {
                                      markInputRefs.current.set(
                                        student.studentId,
                                        node,
                                      );
                                    } else {
                                      markInputRefs.current.delete(
                                        student.studentId,
                                      );
                                    }
                                  }}
                                  type="number"
                                  min={0}
                                  max={maxScore}
                                  step="0.01"
                                  placeholder="—"
                                  aria-label={t('forms.marks.markFor', {
                                    name: fullName,
                                  })}
                                  aria-invalid={Boolean(inputError)}
                                  value={rawValue}
                                  onChange={(event) =>
                                    onMarkInputChange(
                                      student.studentId,
                                      event.target.value,
                                    )
                                  }
                                  onBlur={() =>
                                    restoreClearedMarks(student.studentId)
                                  }
                                  onKeyDown={(event) => {
                                    if (event.key !== 'Enter' || isClosing)
                                      return;
                                    event.preventDefault();
                                    if (
                                      validateMarkInput(
                                        event.currentTarget.value,
                                        maxScore,
                                        t,
                                      )
                                    ) {
                                      return;
                                    }

                                    const nextStudent = filteredStudents.find(
                                      ({ rowNumber: nextRow }) =>
                                        nextRow > rowNumber,
                                    );
                                    if (nextStudent) {
                                      const nextInput =
                                        markInputRefs.current.get(
                                          nextStudent.student.studentId,
                                        );
                                      nextInput?.focus();
                                      nextInput?.select();
                                    } else if (
                                      rowNumber === indexedStudents.length
                                    ) {
                                      void handleRequestClose();
                                    }
                                  }}
                                  disabled={isClosing}
                                  className={cn(
                                    'h-8 w-28 [appearance:textfield] rounded-lg border bg-white px-2.5 text-sm font-medium tabular-nums text-foreground transition-colors outline-none placeholder:text-muted-foreground/60 focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/40 disabled:cursor-not-allowed disabled:opacity-50 [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none',
                                    inputError
                                      ? 'border-destructive focus-visible:border-destructive focus-visible:ring-destructive/20'
                                      : isClearedExisting
                                        ? 'border-amber-500 focus-visible:border-amber-500 focus-visible:ring-amber-500/20'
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
        <div
          className="flex items-center justify-between gap-3 rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive"
          role="alert"
        >
          <div className="flex items-center gap-2">
            <AlertCircle className="size-4 shrink-0" />
            <span className="font-medium">{saveError}</span>
          </div>
          <Button
            type="button"
            variant="secondary"
            className="h-7 px-2.5 text-xs"
            onClick={() => void handleSaveRetry()}
            disabled={saveStatus === 'saving'}
          >
            <RefreshCw className="size-3.5" />
            {t('forms.marks.retry')}
          </Button>
        </div>
      )}

      {showCloseWarning && (unsavedState.hasUnsavedChanges || saveError) && (
        <ExamMarksCloseWarning
          warning={{ ...unsavedState, saveError }}
          isSaving={saveStatus === 'saving' || isClosing}
          onKeepEditing={() => setShowCloseWarning(false)}
          onRetry={handleSaveRetry}
          onDiscard={() => void handleDiscardClose()}
        />
      )}

      <DialogFooter className="pt-1">
        <Button
          type="button"
          variant="ghost"
          onClick={() => void handleRequestClose()}
          disabled={isClosing}
        >
          {t('common.actions.cancel')}
        </Button>

        <Button
          type="button"
          variant="secondary"
          onClick={() => void handleRequestClose()}
          disabled={
            isLoading ||
            Boolean(fetchError) ||
            totalStudents === 0 ||
            unsavedState.invalidCount > 0 ||
            isClosing
          }
        >
          {isClosing ? t('forms.marks.saving') : t('common.actions.saveMarks')}
        </Button>
      </DialogFooter>
    </>
  );
}

export default function AddStudentsMarksModal({
  open,
  exam,
  examSection,
  onClose,
}: AddStudentsMarksModalProps) {
  const closeHandleRef = useRef<AddStudentsMarksContentHandle | null>(null);

  return (
    <Dialog
      open={open}
      onOpenChange={(isOpen) => {
        if (!isOpen) {
          if (closeHandleRef.current) {
            closeHandleRef.current.requestClose();
          } else {
            onClose();
          }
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
            onClose={onClose}
            closeHandleRef={closeHandleRef}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}
