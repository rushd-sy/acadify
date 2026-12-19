import type { StudentDetailsDto } from 'dtos';
import { StudentForm } from './student-form';
import { FormDialog } from '@/components/ui/form-dialog';
import { useTranslation } from 'react-i18next';

type StudentModalProps = {
  open: boolean;
  student?: StudentDetailsDto;
  onUpdateSuccess: (updatedStudent: StudentDetailsDto) => void;
  onCreateSuccess: (createdStudent: StudentDetailsDto) => void;
  onClose: () => void;
};

export default function StudentModal({
  open,
  student,
  onUpdateSuccess,
  onCreateSuccess,
  onClose,
}: StudentModalProps) {
  const { t } = useTranslation();
  const title = t(
    student ? 'forms.student.updateTitle' : 'forms.student.createTitle',
  );
  const description = student
    ? t('forms.student.updateDescription')
    : t('forms.student.createDescription');

  return (
    <FormDialog
      open={open}
      onClose={onClose}
      title={title}
      description={description}
    >
      <StudentForm
        onCancel={onClose}
        student={student}
        onUpdateSuccess={onUpdateSuccess}
        onCreateSuccess={onCreateSuccess}
      />
    </FormDialog>
  );
}
