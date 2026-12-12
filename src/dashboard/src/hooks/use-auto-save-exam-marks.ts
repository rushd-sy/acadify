import { useCallback, useEffect, useRef, useState } from 'react';
import type { ExamStudentMarkDto } from 'dtos';
import i18n from '@/i18n';
import { getApiErrorMessage } from '@/lib/api-error.util';
import { examService } from '@/services/exam.service';
import {
  buildDraftMarksFromSaved,
  getModifiedValidMarks,
  getUnsavedChangesState,
  normalizeSavedMark,
  validateMarkInput,
} from '@/utils/exam-mark.util';

export type AutoSaveStatus = 'idle' | 'pending' | 'saving' | 'saved' | 'error';

const AUTO_SAVE_DEBOUNCE_MS = 600;
const MAX_MARKS_PER_REQUEST = 40;

type UseAutoSaveExamMarksParams = {
  examSectionId: number;
  maxScore: number;
  students: ExamStudentMarkDto[];
};

export function useAutoSaveExamMarks({
  examSectionId,
  maxScore,
  students,
}: UseAutoSaveExamMarksParams) {
  const [draftMarks, setDraftMarks] = useState<Record<number, string>>({});
  const [savedMarks, setSavedMarks] = useState<Record<number, number>>({});
  const [saveStatus, setSaveStatus] = useState<AutoSaveStatus>('idle');
  const [saveError, setSaveError] = useState<string | null>(null);

  const studentsRef = useRef<ExamStudentMarkDto[]>(students);
  const maxScoreRef = useRef<number>(maxScore);
  const latestDraftMarksRef = useRef<Record<number, string>>({});
  const savedMarksRef = useRef<Record<number, number>>({});
  const saveErrorRef = useRef<string | null>(null);
  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const inFlightPromiseRef = useRef<Promise<boolean> | null>(null);
  const isMountedRef = useRef(true);
  const draftRevisionRef = useRef(0);
  const discardRequestedRef = useRef(false);

  useEffect(() => {
    studentsRef.current = students;
  }, [students]);

  useEffect(() => {
    maxScoreRef.current = maxScore;
  }, [maxScore]);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      if (debounceTimerRef.current !== null) {
        clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = null;
      }
    };
  }, []);

  const clearDebounceTimer = useCallback(() => {
    if (debounceTimerRef.current !== null) {
      clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
  }, []);

  const initializeMarks = useCallback(
    (initialSavedMarks: Record<number, number>) => {
      clearDebounceTimer();
      discardRequestedRef.current = false;
      draftRevisionRef.current = 0;

      const initialDraft = buildDraftMarksFromSaved(initialSavedMarks);
      savedMarksRef.current = initialSavedMarks;
      latestDraftMarksRef.current = initialDraft;
      saveErrorRef.current = null;

      setSavedMarks(initialSavedMarks);
      setDraftMarks(initialDraft);
      setSaveError(null);
      setSaveStatus('idle');
    },
    [clearDebounceTimer],
  );

  const flushPendingMarks = useCallback(
    async function flushMarks(): Promise<boolean> {
      clearDebounceTimer();

      if (inFlightPromiseRef.current) {
        return inFlightPromiseRef.current;
      }

      const runSaveLoop = async (): Promise<boolean> => {
        while (isMountedRef.current && !discardRequestedRef.current) {
          const batch = getModifiedValidMarks(
            studentsRef.current,
            latestDraftMarksRef.current,
            savedMarksRef.current,
            maxScoreRef.current,
          ).slice(0, MAX_MARKS_PER_REQUEST);

          if (batch.length === 0) {
            setSaveStatus((previous) =>
              saveErrorRef.current !== null
                ? 'error'
                : previous === 'idle'
                  ? 'idle'
                  : 'saved',
            );
            return saveErrorRef.current === null;
          }

          setSaveStatus('saving');
          saveErrorRef.current = null;
          setSaveError(null);
          const requestRevision = draftRevisionRef.current;

          try {
            const savedResponse = await examService.saveSectionMarks(
              examSectionId,
              { marks: batch },
            );

            if (!isMountedRef.current) {
              return true;
            }

            const confirmed = new Map(
              savedResponse
                .filter((item) => item.examSectionId === examSectionId)
                .map((item) => [item.studentId, normalizeSavedMark(item.mark)]),
            );
            if (
              batch.some((item) => confirmed.get(item.studentId) !== item.mark)
            ) {
              throw new Error(i18n.t('forms.marks.unconfirmedSave'));
            }

            const nextSaved = { ...savedMarksRef.current };
            for (const item of batch) {
              nextSaved[item.studentId] = item.mark;
            }
            savedMarksRef.current = nextSaved;
            setSavedMarks(nextSaved);
          } catch (error: unknown) {
            if (!isMountedRef.current) {
              return false;
            }

            const message =
              getApiErrorMessage(error) ?? i18n.t('forms.marks.failedSave');
            saveErrorRef.current = message;
            setSaveError(message);
            setSaveStatus('error');

            // A newer edit must get its own debounced attempt after this failure.
            // Without another edit, leave failures for explicit Retry instead of
            // repeatedly retrying an unchanged batch while the API is unavailable.
            if (
              !discardRequestedRef.current &&
              draftRevisionRef.current > requestRevision &&
              getModifiedValidMarks(
                studentsRef.current,
                latestDraftMarksRef.current,
                savedMarksRef.current,
                maxScoreRef.current,
              ).length > 0
            ) {
              debounceTimerRef.current = setTimeout(() => {
                debounceTimerRef.current = null;
                void flushMarks();
              }, AUTO_SAVE_DEBOUNCE_MS);
            }
            return false;
          }
        }

        return true;
      };

      const promise = runSaveLoop().finally(() => {
        if (inFlightPromiseRef.current === promise) {
          inFlightPromiseRef.current = null;
        }
      });

      inFlightPromiseRef.current = promise;
      return promise;
    },
    [clearDebounceTimer, examSectionId],
  );

  const handleMarkChange = useCallback(
    (studentId: number, value: string) => {
      if (discardRequestedRef.current) {
        return;
      }
      draftRevisionRef.current += 1;
      const nextDraft = {
        ...latestDraftMarksRef.current,
        [studentId]: value,
      };
      latestDraftMarksRef.current = nextDraft;
      setDraftMarks(nextDraft);

      saveErrorRef.current = null;
      setSaveError(null);
      clearDebounceTimer();

      if (inFlightPromiseRef.current) {
        return;
      }

      const modifiedValid = getModifiedValidMarks(
        studentsRef.current,
        nextDraft,
        savedMarksRef.current,
        maxScoreRef.current,
      );

      if (modifiedValid.length > 0) {
        setSaveStatus('pending');

        debounceTimerRef.current = setTimeout(() => {
          debounceTimerRef.current = null;
          void flushPendingMarks();
        }, AUTO_SAVE_DEBOUNCE_MS);
      } else {
        setSaveStatus((prev) => (prev === 'saved' ? 'saved' : 'idle'));
      }
    },
    [clearDebounceTimer, flushPendingMarks],
  );

  const saveMarkNow = useCallback(
    async (studentId: number, value: string): Promise<boolean> => {
      handleMarkChange(studentId, value);
      // An earlier request can already be in flight. Flush again after it
      // settles so this student's latest value is confirmed before returning.
      await flushPendingMarks();
      await flushPendingMarks();
      return (
        saveErrorRef.current === null &&
        savedMarksRef.current[studentId] === Number(value)
      );
    },
    [flushPendingMarks, handleMarkChange],
  );

  const restoreClearedMarks = useCallback((studentId?: number) => {
    const nextDraft = { ...latestDraftMarksRef.current };
    let restored = false;
    for (const [id, mark] of Object.entries(savedMarksRef.current)) {
      const savedStudentId = Number(id);
      if (
        (studentId === undefined || studentId === savedStudentId) &&
        (nextDraft[savedStudentId] ?? '').trim() === ''
      ) {
        nextDraft[savedStudentId] = String(mark);
        restored = true;
      }
    }
    if (restored) {
      draftRevisionRef.current += 1;
      latestDraftMarksRef.current = nextDraft;
      setDraftMarks(nextDraft);
    }
  }, []);

  const flushBeforeClose = useCallback(async () => {
    await flushPendingMarks();
    // Include marks first persisted by the request we just awaited. Clearing
    // has no API operation, so it must not trap the user in an unsaved state.
    restoreClearedMarks();

    const currentErrors: Record<number, string> = {};
    for (const student of studentsRef.current) {
      const rawValue = latestDraftMarksRef.current[student.studentId] ?? '';
      const error = validateMarkInput(rawValue, maxScoreRef.current);
      if (error) {
        currentErrors[student.studentId] = error;
      }
    }

    const summary = getUnsavedChangesState(
      studentsRef.current,
      latestDraftMarksRef.current,
      savedMarksRef.current,
      currentErrors,
    );

    return {
      ...summary,
      saveError: saveErrorRef.current,
      canClose: !summary.hasUnsavedChanges && saveErrorRef.current === null,
    };
  }, [flushPendingMarks, restoreClearedMarks]);

  const discardPendingMarks = useCallback(async () => {
    discardRequestedRef.current = true;
    clearDebounceTimer();
    // Stop queued batches, but keep the dialog mounted until a sent request
    // settles. A request cannot be undone by unmounting the editor.
    await inFlightPromiseRef.current;
  }, [clearDebounceTimer]);

  return {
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
  };
}
