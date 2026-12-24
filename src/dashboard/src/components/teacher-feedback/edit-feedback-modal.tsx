import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { FeedbackFormFields } from '@/components/teacher-feedback/feedback-form-fields';
import {
  NO_CURRICULUM_VALUE,
  useCurriculumOptions,
} from '@/hooks/use-curriculum-options';
import type { FeedbackSelectOption } from '@/hooks/use-curriculum-options';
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
import { sectionService } from '@/services/section.service';
import { teacherFeedbackService } from '@/services/teacher-feedback.service';

import type { TeacherFeedbackDto, UpdateFeedbackDto } from 'dtos';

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

  const [sectionStudents, setSectionStudents] = useState<
    FeedbackSelectOption[]
  >([]);
  const [isLoadingStudents, setIsLoadingStudents] = useState(false);
  const [studentsError, setStudentsError] = useState<string | null>(null);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const { curriculumOptions, isLoadingCurriculums, curriculumsError } =
    useCurriculumOptions({
      enabled: true,
      fallbackCurriculumId: feedback.curriculumId,
      fallbackCurriculumName: feedback.curriculumName,
    });

  useEffect(() => {
    let isMounted = true;

    const loadSameSectionStudents = async () => {
      try {
        setIsLoadingStudents(true);
        setStudentsError(null);

        const sections = await sectionService.getAllSections();
        const detailedSections = await Promise.all(
          sections.map((section) => sectionService.getSectionById(section.id)),
        );

        const studentSections = detailedSections.filter((section) =>
          section.students?.some(
            (student) => student.studentId === feedback.studentId,
          ),
        );

        const authorStudentSections = studentSections.filter((section) =>
          section.teachers?.some(
            (teacher) => teacher.teacherId === feedback.generatedBy,
          ),
        );

        const relevantSections =
          authorStudentSections.length > 0
            ? authorStudentSections
            : studentSections;

        const uniqueStudents = new Map<number, FeedbackSelectOption>();
        for (const section of relevantSections) {
          for (const student of section.students ?? []) {
            if (!uniqueStudents.has(student.studentId)) {
              uniqueStudents.set(student.studentId, {
                id: student.studentId,
                name: `${student.studentFirstName} ${student.studentLastName}`,
              });
            }
          }
        }

        if (isMounted) {
          setSectionStudents(Array.from(uniqueStudents.values()));
        }
      } catch (err) {
        console.error(
          'Failed to load section students for feedback edit:',
          err,
        );
        if (isMounted) {
          setStudentsError(t('forms.feedback.failedLoadStudents'));
        }
      } finally {
        if (isMounted) {
          setIsLoadingStudents(false);
        }
      }
    };

    void loadSameSectionStudents();

    return () => {
      isMounted = false;
    };
  }, [feedback.generatedBy, feedback.studentId, t]);

  const studentOptions = useMemo(() => {
    const options = [...sectionStudents];

    if (!options.some((student) => student.id === feedback.studentId)) {
      options.unshift({
        id: feedback.studentId,
        name: `${feedback.student.firstName} ${feedback.student.lastName}`,
      });
    }

    return options;
  }, [sectionStudents, feedback]);

  const trimmedSummary = summary.trim();
  const parsedStudentId = Number(studentId);
  const parsedCurriculumId =
    curriculumId !== NO_CURRICULUM_VALUE ? Number(curriculumId) : null;

  const isStudentChanged = parsedStudentId !== feedback.studentId;
  const isCurriculumChanged =
    parsedCurriculumId !== (feedback.curriculumId ?? null);
  const isSummaryChanged = trimmedSummary !== feedback.summary;
  const hasChanges =
    isStudentChanged || isCurriculumChanged || isSummaryChanged;

  const handleClose = () => {
    if (isSubmitting) {
      return;
    }
    setFormError(null);
    onClose();
  };

  const handleSubmit = async () => {
    if (!studentId) {
      setFormError(t('forms.feedback.studentRequired'));
      return;
    }

    if (!trimmedSummary) {
      setFormError(t('forms.feedback.summaryRequired'));
      return;
    }

    if (!hasChanges) {
      return;
    }

    const payload: UpdateFeedbackDto = {
      ...(isStudentChanged ? { studentId: parsedStudentId } : {}),
      ...(isCurriculumChanged ? { curriculumId: parsedCurriculumId } : {}),
      ...(isSummaryChanged ? { summary: trimmedSummary } : {}),
    };

    try {
      setIsSubmitting(true);
      setFormError(null);

      const updatedFeedback = await teacherFeedbackService.updateFeedback(
        feedback.id,
        payload,
      );

      onUpdateSuccess(updatedFeedback);
    } catch (err) {
      console.error('Failed to update teacher feedback:', err);
      setFormError(getApiErrorMessage(err) ?? t('forms.feedback.failedUpdate'));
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
          <DialogTitle>{t('forms.feedback.updateTitle')}</DialogTitle>
          <DialogDescription>
            {t('forms.feedback.updateDescription')}
          </DialogDescription>
        </DialogHeader>

        <FeedbackFormFields
          idPrefix="edit-feedback"
          studentId={studentId}
          onStudentChange={(value) => {
            setStudentId(value);
            if (formError) {
              setFormError(null);
            }
          }}
          studentOptions={studentOptions}
          isLoadingStudents={isLoadingStudents}
          studentsError={studentsError}
          curriculumId={curriculumId}
          onCurriculumChange={setCurriculumId}
          curriculumOptions={curriculumOptions}
          isLoadingCurriculums={isLoadingCurriculums}
          curriculumsError={curriculumsError}
          summary={summary}
          onSummaryChange={(value) => {
            setSummary(value);
            if (formError) {
              setFormError(null);
            }
          }}
          formError={formError}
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
            disabled={
              isSubmitting || !studentId || !trimmedSummary || !hasChanges
            }
          >
            {isSubmitting ? <Spinner /> : t('common.actions.save')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
