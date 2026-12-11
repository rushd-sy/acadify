import type { ExamStudentMarkDto } from 'dtos';
import type { TFunction } from 'i18next';

const MARK_FORMAT_REGEX = /^\d+(\.\d{1,2})?$/;

export function isValidMarkFormat(rawValue: string): boolean {
  return MARK_FORMAT_REGEX.test(rawValue.trim());
}

export function validateMarkInput(
  rawValue: string,
  maxScore: number,
  t: TFunction,
): string | null {
  const trimmed = rawValue.trim();
  if (trimmed === '') {
    return null;
  }

  if (!isValidMarkFormat(trimmed)) {
    return t('forms.marks.invalidMark');
  }

  const numericValue = Number(trimmed);
  if (numericValue > maxScore) {
    return t('forms.marks.markExceedsMax', { max: maxScore });
  }

  return null;
}

export function buildInitialDraftMarks(
  examSectionId: number,
  initialMarks?: ExamStudentMarkDto[],
): Record<number, string> {
  if (!initialMarks?.length) {
    return {};
  }

  const draft: Record<number, string> = {};
  for (const item of initialMarks) {
    if (item.examSectionId === examSectionId) {
      draft[item.studentId] = String(item.mark);
    }
  }
  return draft;
}
