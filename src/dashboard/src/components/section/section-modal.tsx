import { FormDialog } from '../ui/form-dialog';
import { SectionForm } from './section-form';
import type { SectionDto } from 'dtos';
import { useTranslation } from 'react-i18next';

type SectionModalProps = {
  open: boolean;
  onClose: () => void;
  onUpdateSuccess: (updateSection: SectionDto) => void;
  onCreateSuccess: (createSection: SectionDto) => void;
  section?: SectionDto;
};

export default function SectionModal({
  open,
  onClose,
  onUpdateSuccess,
  onCreateSuccess,
  section,
}: SectionModalProps) {
  const { t } = useTranslation();
  return (
    <FormDialog
      open={open}
      onClose={onClose}
      title={t(
        section ? 'forms.section.updateTitle' : 'forms.section.createTitle',
      )}
      description={
        section
          ? t('forms.section.updateDescription')
          : t('forms.section.createDescription')
      }
    >
      <SectionForm
        onCancel={onClose}
        onCreateSuccess={onCreateSuccess}
        onUpdateSuccess={onUpdateSuccess}
        section={section}
      />
    </FormDialog>
  );
}
