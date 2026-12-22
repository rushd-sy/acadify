import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Spinner } from '@/components/ui/spinner';
import { Textarea } from '@/components/ui/textarea';
import { getApiErrorMessage } from '@/lib/api-error.util';
import { curriculumService } from '@/services/curriculum.service';
import { teacherFeedbackService } from '@/services/teacher-feedback.service';

import type { CurriculumDto, SectionDto } from 'dtos';

const NO_CURRICULUM_VALUE = '__none__';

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
  const [curriculums, setCurriculums] = useState<CurriculumDto[]>([]);
  const [isLoadingCurriculums, setIsLoadingCurriculums] = useState(false);
  const [feedbackCurriculumsError, setFeedbackCurriculumsError] = useState<
    string | null
  >(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [feedbackFormError, setFeedbackFormError] = useState<string | null>(
    null,
  );

  const resetForm = () => {
    setStudentId('');
    setCurriculumId('');
    setSummary('');
    setFeedbackCurriculumsError(null);
    setFeedbackFormError(null);
  };

  useEffect(() => {
    if (!open) {
      return;
    }

    let isMounted = true;

    const loadCurriculums = async () => {
      try {
        setIsLoadingCurriculums(true);
        setFeedbackCurriculumsError(null);
        const data = await curriculumService.getAllCurriculums();

        if (isMounted) {
          setCurriculums(data);
        }
      } catch (err) {
        console.error('Failed to load curriculums for feedback:', err);
        if (isMounted) {
          setFeedbackCurriculumsError(
            t('pages.sections.failedLoadCurriculums'),
          );
        }
      } finally {
        if (isMounted) {
          setIsLoadingCurriculums(false);
        }
      }
    };

    void loadCurriculums();

    return () => {
      isMounted = false;
    };
  }, [open, t]);

  const handleClose = () => {
    if (isSubmitting) {
      return;
    }
    resetForm();
    onClose();
  };

  const handleSubmit = async () => {
    if (!studentId) {
      setFeedbackFormError(t('pages.sections.studentRequired'));
      return;
    }

    const trimmedSummary = summary.trim();
    if (!trimmedSummary) {
      setFeedbackFormError(t('pages.sections.summaryRequired'));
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
        getApiErrorMessage(err) ?? t('pages.sections.failedAddFeedback'),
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
              value={studentId}
              onValueChange={(value) => {
                setStudentId(value);
                if (feedbackFormError) {
                  setFeedbackFormError(null);
                }
              }}
              disabled={isSubmitting || students.length === 0}
            >
              <SelectTrigger id="feedback-student" className="w-full">
                <SelectValue
                  placeholder={
                    students.length === 0
                      ? t('pages.sections.noStudents')
                      : t('pages.sections.selectStudent')
                  }
                />
              </SelectTrigger>

              <SelectContent>
                {students.map((student) => (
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
              value={curriculumId}
              onValueChange={setCurriculumId}
              disabled={isLoadingCurriculums || isSubmitting}
            >
              <SelectTrigger id="feedback-curriculum" className="w-full">
                <SelectValue
                  placeholder={
                    isLoadingCurriculums
                      ? t('common.loading')
                      : t('pages.sections.selectCurriculum')
                  }
                />
              </SelectTrigger>

              <SelectContent>
                <SelectItem value={NO_CURRICULUM_VALUE}>
                  {t('pages.sections.generalFeedbackOption')}
                </SelectItem>
                {curriculums.map((curriculum) => (
                  <SelectItem key={curriculum.id} value={String(curriculum.id)}>
                    {curriculum.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            {feedbackCurriculumsError && (
              <p className="text-sm text-destructive">
                {feedbackCurriculumsError}
              </p>
            )}
          </div>

          <div className="space-y-2">
            <Label htmlFor="feedback-summary">
              {t('common.fields.summary')}
            </Label>
            <Textarea
              id="feedback-summary"
              value={summary}
              onChange={(event) => {
                setSummary(event.target.value);
                if (feedbackFormError) {
                  setFeedbackFormError(null);
                }
              }}
              placeholder={t('pages.sections.summaryPlaceholder')}
              disabled={isSubmitting}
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
            {isSubmitting ? <Spinner /> : t('pages.sections.addFeedback')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
