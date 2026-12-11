import type { TeacherDetailsDto, TeacherDto } from 'dtos';
import { TeacherForm } from './teacher-form';
import { FormDialog } from '../ui/form-dialog';
import { useTranslation } from 'react-i18next';

type TeacherModalProps = {
  open: boolean;
  teacher?: TeacherDetailsDto;
  onUpdateSuccess: (updatedTeacher: TeacherDetailsDto) => void;
  onCreateSuccess: (createdTeacher: TeacherDto) => void;
  onClose: () => void;
};

export default function TeacherModal({
  open,
  teacher,
  onUpdateSuccess,
  onCreateSuccess,
  onClose,
}: TeacherModalProps) {
  const { t } = useTranslation();
  return (
    <FormDialog
      open={open}
      onClose={onClose}
      title={t(
        teacher ? 'forms.teacher.updateTitle' : 'forms.teacher.createTitle',
      )}
      description={
        teacher
          ? t('forms.teacher.updateDescription')
          : t('forms.teacher.createDescription')
      }
    >
      <TeacherForm
        onCancel={onClose}
        teacher={teacher}
        onUpdateSuccess={onUpdateSuccess}
        onCreateSuccess={onCreateSuccess}
      />
    </FormDialog>
  );
}
