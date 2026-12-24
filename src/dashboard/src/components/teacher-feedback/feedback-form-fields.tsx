import { useTranslation } from 'react-i18next';

import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { NO_CURRICULUM_VALUE } from '@/hooks/use-curriculum-options';
import type { FeedbackSelectOption } from '@/hooks/use-curriculum-options';

type FeedbackFormFieldsProps = {
  idPrefix: string;
  studentId: string;
  onStudentChange: (value: string) => void;
  studentOptions: FeedbackSelectOption[];
  isLoadingStudents?: boolean;
  studentsError?: string | null;
  emptyStudentsPlaceholder?: string;
  curriculumId: string;
  onCurriculumChange: (value: string) => void;
  curriculumOptions: FeedbackSelectOption[];
  isLoadingCurriculums: boolean;
  curriculumsError: string | null;
  summary: string;
  onSummaryChange: (value: string) => void;
  formError: string | null;
  isSubmitting: boolean;
};

export function FeedbackFormFields({
  idPrefix,
  studentId,
  onStudentChange,
  studentOptions,
  isLoadingStudents = false,
  studentsError = null,
  emptyStudentsPlaceholder,
  curriculumId,
  onCurriculumChange,
  curriculumOptions,
  isLoadingCurriculums,
  curriculumsError,
  summary,
  onSummaryChange,
  formError,
  isSubmitting,
}: FeedbackFormFieldsProps) {
  const { t } = useTranslation();

  const studentPlaceholder = isLoadingStudents
    ? t('common.loading')
    : studentOptions.length === 0 && emptyStudentsPlaceholder
      ? emptyStudentsPlaceholder
      : t('forms.feedback.selectStudent');

  return (
    <div className="space-y-4">
      <div className="space-y-2">
        <Label htmlFor={`${idPrefix}-student`}>
          {t('common.fields.student')}
        </Label>
        <Select
          value={studentId}
          onValueChange={onStudentChange}
          disabled={
            isLoadingStudents || isSubmitting || studentOptions.length === 0
          }
        >
          <SelectTrigger id={`${idPrefix}-student`} className="w-full">
            <SelectValue placeholder={studentPlaceholder} />
          </SelectTrigger>

          <SelectContent>
            {studentOptions.map((student) => (
              <SelectItem key={student.id} value={String(student.id)}>
                {student.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        {studentsError && (
          <p className="text-sm text-destructive">{studentsError}</p>
        )}
      </div>

      <div className="space-y-2">
        <Label htmlFor={`${idPrefix}-curriculum`}>
          {t('forms.feedback.curriculumOptional')}
        </Label>
        <Select
          value={curriculumId}
          onValueChange={onCurriculumChange}
          disabled={isLoadingCurriculums || isSubmitting}
        >
          <SelectTrigger id={`${idPrefix}-curriculum`} className="w-full">
            <SelectValue
              placeholder={
                isLoadingCurriculums
                  ? t('common.loading')
                  : t('forms.feedback.selectCurriculum')
              }
            />
          </SelectTrigger>

          <SelectContent>
            <SelectItem value={NO_CURRICULUM_VALUE}>
              {t('forms.feedback.generalFeedbackOption')}
            </SelectItem>
            {curriculumOptions.map((curriculum) => (
              <SelectItem key={curriculum.id} value={String(curriculum.id)}>
                {curriculum.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        {curriculumsError && (
          <p className="text-sm text-destructive">{curriculumsError}</p>
        )}
      </div>

      <div className="space-y-2">
        <Label htmlFor={`${idPrefix}-summary`}>
          {t('common.fields.summary')}
        </Label>
        <Textarea
          id={`${idPrefix}-summary`}
          value={summary}
          onChange={(event) => onSummaryChange(event.target.value)}
          placeholder={t('forms.feedback.summaryPlaceholder')}
          disabled={isSubmitting}
          rows={4}
        />
      </div>

      {formError && <p className="text-sm text-destructive">{formError}</p>}
    </div>
  );
}
