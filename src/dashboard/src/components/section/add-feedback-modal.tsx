import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { FeedbackFormFields } from '@/components/teacher-feedback/feedback-form-fields';
import {
  NO_CURRICULUM_VALUE,
  useCurriculumOptions,
} from '@/hooks/use-curriculum-options';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Spinner } from '@/components/ui/spinner';
import { getApiErrorMessage } from '@/lib/api-error.util';
import { teacherFeedbackService } from '@/services/teacher-feedback.service';

import type { SectionDto } from 'dtos';

type SectionStudent = NonNullable<SectionDto['students']>[number];

type AddFeedbackModalProps = {
  open: boolean;
  onClose: () => void;
  students: SectionStudent[];
};

export default function AddFeedbackModal({
  open,
  onClose,
  students,
}: AddFeedbackModalProps) {
  const { t } = useTranslation();

  const [studentId, setStudentId] = useState('');
  const [curriculumId, setCurriculumId] = useState('');
  const [summary, setSummary] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [feedbackFormError, setFeedbackFormError] = useState<string | null>(
    null,
  );

  const { curriculumOptions, isLoadingCurriculums, curriculumsError } =
    useCurriculumOptions({ enabled: open });

  const studentOptions = useMemo(
    () =>
      students.map((student) => ({
        id: student.studentId,
        name: `${student.studentFirstName} ${student.studentLastName}`,
      })),
    [students],
  );

  const resetForm = () => {
    setStudentId('');
    setCurriculumId('');
    setSummary('');
    setFeedbackFormError(null);
  };

  const handleClose = () => {
    if (isSubmitting) {
      return;
    }
    resetForm();
    onClose();
  };

  const handleSubmit = async () => {
    if (!studentId) {
      setFeedbackFormError(t('forms.feedback.studentRequired'));
      return;
    }

    const trimmedSummary = summary.trim();
    if (!trimmedSummary) {
      setFeedbackFormError(t('forms.feedback.summaryRequired'));
      return;
    }

    try {
      setIsSubmitting(true);
      setFeedbackFormError(null);

      await teacherFeedbackService.createFeedback({
        studentId: Number(studentId),
        ...(curriculumId && curriculumId !== NO_CURRICULUM_VALUE
          ? { curriculumId: Number(curriculumId) }
          : {}),
        summary: trimmedSummary,
      });

      resetForm();
      onClose();
    } catch (err) {
      console.error('Failed to create teacher feedback:', err);
      setFeedbackFormError(
        getApiErrorMessage(err) ?? t('forms.feedback.failedCreate'),
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) {
          handleClose();
        }
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t('forms.feedback.createTitle')}</DialogTitle>
          <DialogDescription>
            {t('forms.feedback.createDescription')}
          </DialogDescription>
        </DialogHeader>

        <FeedbackFormFields
          idPrefix="feedback"
          studentId={studentId}
          onStudentChange={(value) => {
            setStudentId(value);
            if (feedbackFormError) {
              setFeedbackFormError(null);
            }
          }}
          studentOptions={studentOptions}
          emptyStudentsPlaceholder={t('pages.sections.noStudents')}
          curriculumId={curriculumId}
          onCurriculumChange={setCurriculumId}
          curriculumOptions={curriculumOptions}
          isLoadingCurriculums={isLoadingCurriculums}
          curriculumsError={curriculumsError}
          summary={summary}
          onSummaryChange={(value) => {
            setSummary(value);
            if (feedbackFormError) {
              setFeedbackFormError(null);
            }
          }}
          formError={feedbackFormError}
          isSubmitting={isSubmitting}
        />

        <DialogFooter>
          <Button
            type="button"
            variant="ghost"
            onClick={handleClose}
            disabled={isSubmitting}
          >
            {t('common.actions.cancel')}
          </Button>

          <Button
            type="button"
            onClick={() => void handleSubmit()}
            disabled={isSubmitting || students.length === 0 || !summary.trim()}
          >
            {isSubmitting ? <Spinner /> : t('forms.feedback.createTitle')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
