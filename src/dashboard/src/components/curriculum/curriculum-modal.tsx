import { CurriculumForm } from './curriculum-form';
import type { CurriculumDto } from 'dtos';
import { FormDialog } from '../ui/form-dialog';
import { useTranslation } from 'react-i18next';

type CurriculumModalProps = {
  open: boolean;
  curriculum?: CurriculumDto;
  onClose: () => void;
  onUpdateSuccess: (updateCurriculum: CurriculumDto) => void;
  onCreateSuccess: (createCurriculum: CurriculumDto) => void;
};

export default function CurriculumModal({
  open,
  curriculum,
  onClose,
  onUpdateSuccess,
  onCreateSuccess,
}: CurriculumModalProps) {
  const { t } = useTranslation();
  return (
    <FormDialog
      open={open}
      onClose={onClose}
      title={t(
        curriculum
          ? 'forms.curriculum.updateTitle'
          : 'forms.curriculum.createTitle',
      )}
      description={
        curriculum
          ? t('forms.curriculum.updateDescription')
          : t('forms.curriculum.createDescription')
      }
    >
      <CurriculumForm
        key={curriculum ? curriculum.id : -1}
        onCancel={onClose}
        curriculum={curriculum}
        onUpdateSuccess={onUpdateSuccess}
        onCreateSuccess={onCreateSuccess}
      />
    </FormDialog>
  );
}
