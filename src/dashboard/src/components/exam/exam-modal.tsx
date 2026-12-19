import type { ExamDto } from 'dtos';
import { ExamForm } from './exam-form';
import { FormDialog } from '../ui/form-dialog';
import { useTranslation } from 'react-i18next';

type ExamModalProps = {
  open: boolean;
  exam?: ExamDto;
  onUpdateSuccess?: (updatedExam: ExamDto) => void;
  onCreateSuccess?: (createdExam: ExamDto) => void;
  onClose: () => void;
};

export default function ExamModal({
  open,
  exam,
  onUpdateSuccess,
  onCreateSuccess,
  onClose,
}: ExamModalProps) {
  const { t } = useTranslation();
  return (
    <FormDialog
      open={open}
      onClose={onClose}
      title={t(exam ? 'forms.exam.updateTitle' : 'forms.exam.createTitle')}
      description={
        exam
          ? t('forms.exam.updateDescription')
          : t('forms.exam.createDescription')
      }
    >
      <ExamForm
        key={exam?.id ?? 'new'}
        onCancel={onClose}
        exam={exam}
        onUpdateSuccess={onUpdateSuccess}
        onCreateSuccess={onCreateSuccess}
      />
    </FormDialog>
  );
}
