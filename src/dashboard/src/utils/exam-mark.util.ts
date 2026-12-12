import type { ExamStudentMarkDto, StudentExamMarkItemDto } from 'dtos';
import type { TFunction } from 'i18next';
import i18n from '@/i18n';

const MARK_FORMAT_REGEX = /^\d+(\.\d{1,2})?$/;
export const MAX_DECIMAL_MARK = 999.99;

export function normalizeSavedMark(value: unknown): number | null {
  if (
    (typeof value !== 'number' && typeof value !== 'string') ||
    String(value).trim() === ''
  ) {
    return null;
  }
  const mark = Number(value);
  return Number.isFinite(mark) ? mark : null;
}

export function isValidMarkFormat(rawValue: string): boolean {
  return MARK_FORMAT_REGEX.test(rawValue.trim());
}

export function validateMarkInput(
  rawValue: string,
  maxScore: number,
  t: TFunction = i18n.t,
): string | null {
  const trimmed = rawValue.trim();
  if (trimmed === '') {
    return null;
  }

  if (!isValidMarkFormat(trimmed)) {
    return t('forms.marks.invalidMark');
  }

  const numericValue = Number(trimmed);
  if (!Number.isFinite(numericValue)) {
    return t('forms.marks.finiteMark');
  }

  const allowedMax = Math.min(maxScore, MAX_DECIMAL_MARK);
  if (numericValue > allowedMax) {
    return t('forms.marks.markExceedsMax', { max: allowedMax });
  }

  return null;
}

export function buildSavedMarksMap(
  examSectionId: number,
  initialMarks?: ExamStudentMarkDto[],
): Record<number, number> {
  if (!initialMarks?.length) {
    return {};
  }

  const saved: Record<number, number> = {};
  for (const item of initialMarks) {
    const mark = normalizeSavedMark(item.mark);
    if (item.examSectionId === examSectionId && mark !== null) {
      saved[item.studentId] = mark;
    }
  }
  return saved;
}

export function buildDraftMarksFromSaved(
  savedMarks: Record<number, number>,
): Record<number, string> {
  const draft: Record<number, string> = {};
  for (const [studentId, mark] of Object.entries(savedMarks)) {
    draft[Number(studentId)] = String(mark);
  }
  return draft;
}

export function getModifiedValidMarks(
  students: ExamStudentMarkDto[],
  draftMarks: Record<number, string>,
  savedMarks: Record<number, number>,
  maxScore: number,
): StudentExamMarkItemDto[] {
  const marksToSave: StudentExamMarkItemDto[] = [];

  for (const student of students) {
    const rawValue = (draftMarks[student.studentId] ?? '').trim();
    if (rawValue === '') {
      continue;
    }

    if (validateMarkInput(rawValue, maxScore) !== null) {
      continue;
    }

    const numericValue = Number(rawValue);
    const savedValue = savedMarks[student.studentId];

    if (savedValue === undefined || numericValue !== savedValue) {
      marksToSave.push({
        studentId: student.studentId,
        mark: numericValue,
      });
    }
  }

  return marksToSave;
}

export function getUnsavedChangesState(
  students: ExamStudentMarkDto[],
  draftMarks: Record<number, string>,
  savedMarks: Record<number, number>,
  validationErrors: Record<number, string>,
): {
  pendingValidCount: number;
  invalidCount: number;
  clearedExistingCount: number;
  hasUnsavedChanges: boolean;
} {
  let pendingValidCount = 0;
  let clearedExistingCount = 0;
  const invalidCount = Object.keys(validationErrors).length;

  for (const student of students) {
    const studentId = student.studentId;
    if (validationErrors[studentId]) {
      continue;
    }

    const rawValue = (draftMarks[studentId] ?? '').trim();
    const savedValue = savedMarks[studentId];

    if (rawValue === '') {
      if (savedValue !== undefined) {
        clearedExistingCount += 1;
      }
      continue;
    }

    const numericValue = Number(rawValue);
    if (savedValue === undefined || numericValue !== savedValue) {
      pendingValidCount += 1;
    }
  }

  return {
    pendingValidCount,
    invalidCount,
    clearedExistingCount,
    hasUnsavedChanges:
      pendingValidCount > 0 || invalidCount > 0 || clearedExistingCount > 0,
  };
}
