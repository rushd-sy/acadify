import type { GradeDto } from 'dtos';
import { GradeForm } from './grade-form';
import { FormDialog } from '@/components/ui/form-dialog';
import { useTranslation } from 'react-i18next';

type GradeModalProps = {
  open: boolean;
  grade?: GradeDto;
  onUpdateSuccess: (updatedGrade: GradeDto) => void;
  onCreateSuccess: (createdGrade: GradeDto) => void;
  onClose: () => void;
};

export default function GradeModal({
  open,
  grade,
  onUpdateSuccess,
  onCreateSuccess,
  onClose,
}: GradeModalProps) {
  const { t } = useTranslation();
  if (!open) {
    return null;
  }

  const title = t(
    grade ? 'forms.grade.updateTitle' : 'forms.grade.createTitle',
  );
  const description = grade
    ? t('forms.grade.updateDescription')
    : t('forms.grade.createDescription');

  return (
    <FormDialog
      open={open}
      onClose={onClose}
      title={title}
      description={description}
    >
      <GradeForm
        onCancel={onClose}
        grade={grade}
        onUpdateSuccess={onUpdateSuccess}
        onCreateSuccess={onCreateSuccess}
      />
    </FormDialog>
  );
}
