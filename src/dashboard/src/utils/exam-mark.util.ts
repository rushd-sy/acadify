import type { ExamStudentMarkDto } from 'dtos';

export function validateMarkInput(
  rawValue: string,
  maxScore: number,
): string | null {
  const trimmed = rawValue.trim();
  if (trimmed === '') {
    return null;
  }

  const numericValue = Number(trimmed);
  if (!Number.isFinite(numericValue)) {
    return 'Enter a valid number.';
  }

  if (numericValue < 0) {
    return 'Mark cannot be negative.';
  }

  if (numericValue > maxScore) {
    return `Mark cannot exceed ${maxScore}.`;
  }

  const decimalParts = trimmed.split('.');
  if (decimalParts[1] && decimalParts[1].length > 2) {
    return 'Up to 2 decimal places allowed.';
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
