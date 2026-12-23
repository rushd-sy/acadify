import { useEffect, useMemo, useState } from 'react';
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
import { studentService } from '@/services/student.service';
import { teacherFeedbackService } from '@/services/teacher-feedback.service';

import type { CurriculumDto, StudentDto, TeacherFeedbackDto } from 'dtos';

const NO_CURRICULUM_VALUE = '__none__';

type EditFeedbackModalProps = {
  open: boolean;
  feedback: TeacherFeedbackDto | null;
  onClose: () => void;
  onUpdateSuccess: (updatedFeedback: TeacherFeedbackDto) => void;
};

export default function EditFeedbackModal({
  open,
  feedback,
  onClose,
  onUpdateSuccess,
}: EditFeedbackModalProps) {
  if (!open || !feedback) {
    return null;
  }

  return (
    <EditFeedbackModalContent
      key={feedback.id}
      feedback={feedback}
      onClose={onClose}
      onUpdateSuccess={onUpdateSuccess}
    />
  );
}

type EditFeedbackModalContentProps = {
  feedback: TeacherFeedbackDto;
  onClose: () => void;
  onUpdateSuccess: (updatedFeedback: TeacherFeedbackDto) => void;
};

function EditFeedbackModalContent({
  feedback,
  onClose,
  onUpdateSuccess,
}: EditFeedbackModalContentProps) {
  const { t } = useTranslation();

  const [studentId, setStudentId] = useState(() => String(feedback.studentId));
  const [curriculumId, setCurriculumId] = useState(() =>
    feedback.curriculumId != null
      ? String(feedback.curriculumId)
      : NO_CURRICULUM_VALUE,
  );
  const [summary, setSummary] = useState(() => feedback.summary);

  const [students, setStudents] = useState<StudentDto[]>([]);
  const [isLoadingStudents, setIsLoadingStudents] = useState(false);
  const [studentsError, setStudentsError] = useState<string | null>(null);

  const [curriculums, setCurriculums] = useState<CurriculumDto[]>([]);
  const [isLoadingCurriculums, setIsLoadingCurriculums] = useState(false);
  const [curriculumsError, setCurriculumsError] = useState<string | null>(null);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    let isMounted = true;

    const loadStudents = async () => {
      try {
        setIsLoadingStudents(true);
        setStudentsError(null);
        const data = await studentService.getAllStudents();

        if (isMounted) {
          setStudents(data);
        }
      } catch (err) {
        console.error('Failed to load students for feedback edit:', err);
        if (isMounted) {
          setStudentsError(t('pages.feedback.failedLoadStudents'));
        }
      } finally {
        if (isMounted) {
          setIsLoadingStudents(false);
        }
      }
    };

    const loadCurriculums = async () => {
      try {
        setIsLoadingCurriculums(true);
        setCurriculumsError(null);
        const data = await curriculumService.getAllCurriculums();

        if (isMounted) {
          setCurriculums(data);
        }
      } catch (err) {
        console.error('Failed to load curriculums for feedback edit:', err);
        if (isMounted) {
          setCurriculumsError(t('pages.sections.failedLoadCurriculums'));
        }
      } finally {
        if (isMounted) {
          setIsLoadingCurriculums(false);
        }
      }
    };

    void loadStudents();
    void loadCurriculums();

    return () => {
      isMounted = false;
    };
  }, [t]);

  const studentOptions = useMemo(() => {
    const mapped = students.map((student) => ({
      id: student.userId,
      name: `${student.firstName} ${student.lastName}`,
    }));

    if (
      feedback &&
      !mapped.some((student) => student.id === feedback.studentId)
    ) {
      mapped.unshift({
        id: feedback.studentId,
        name: `${feedback.student.firstName} ${feedback.student.lastName}`,
      });
    }

    return mapped;
  }, [students, feedback]);

  const curriculumOptions = useMemo(() => {
    const mapped = curriculums.map((curriculum) => ({
      id: curriculum.id,
      name: curriculum.name,
    }));

    if (
      feedback?.curriculumId != null &&
      feedback.curriculumName &&
      !mapped.some((curriculum) => curriculum.id === feedback.curriculumId)
    ) {
      mapped.unshift({
        id: feedback.curriculumId,
        name: feedback.curriculumName,
      });
    }

    return mapped;
  }, [curriculums, feedback]);

  const handleClose = () => {
    if (isSubmitting) {
      return;
    }
    setFormError(null);
    onClose();
  };

  const handleSubmit = async () => {
    if (!studentId) {
      setFormError(t('pages.sections.studentRequired'));
      return;
    }

    const trimmedSummary = summary.trim();
    if (!trimmedSummary) {
      setFormError(t('pages.sections.summaryRequired'));
      return;
    }

    try {
      setIsSubmitting(true);
      setFormError(null);

      const updatedFeedback = await teacherFeedbackService.updateFeedback(
        feedback.id,
        {
          studentId: Number(studentId),
          curriculumId:
            curriculumId && curriculumId !== NO_CURRICULUM_VALUE
              ? Number(curriculumId)
              : null,
          summary: trimmedSummary,
        },
      );

      onUpdateSuccess(updatedFeedback);
      onClose();
    } catch (err) {
      console.error('Failed to update teacher feedback:', err);
      setFormError(
        getApiErrorMessage(err) ?? t('pages.feedback.failedUpdate'),
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Dialog
      open
      onOpenChange={(nextOpen) => {
        if (!nextOpen) {
          handleClose();
        }
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t('pages.feedback.editTitle')}</DialogTitle>
          <DialogDescription>
            {t('pages.feedback.editDescription')}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="edit-feedback-student">
              {t('common.fields.student')}
            </Label>
            <Select
              value={studentId}
              onValueChange={(value) => {
                setStudentId(value);
                if (formError) {
                  setFormError(null);
                }
              }}
              disabled={isLoadingStudents || isSubmitting}
            >
              <SelectTrigger id="edit-feedback-student" className="w-full">
                <SelectValue
                  placeholder={
                    isLoadingStudents
                      ? t('common.loading')
                      : t('pages.sections.selectStudent')
                  }
                />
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
            <Label htmlFor="edit-feedback-curriculum">
              {t('pages.sections.curriculumOptional')}
            </Label>
            <Select
              value={curriculumId}
              onValueChange={setCurriculumId}
              disabled={isLoadingCurriculums || isSubmitting}
            >
              <SelectTrigger id="edit-feedback-curriculum" className="w-full">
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
            <Label htmlFor="edit-feedback-summary">
              {t('common.fields.summary')}
            </Label>
            <Textarea
              id="edit-feedback-summary"
              value={summary}
              onChange={(event) => {
                setSummary(event.target.value);
                if (formError) {
                  setFormError(null);
                }
              }}
              placeholder={t('pages.sections.summaryPlaceholder')}
              disabled={isSubmitting}
              rows={4}
            />
          </div>

          {formError && (
            <p className="text-sm text-destructive">{formError}</p>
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
            disabled={isSubmitting || !studentId || !summary.trim()}
          >
            {isSubmitting ? <Spinner /> : t('common.actions.save')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
