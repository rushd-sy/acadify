import { Field, FieldError, FieldGroup, FieldLabel } from '../ui/field';
import { Input } from '../ui/input';
import { Textarea } from '../ui/textarea';
import { Button } from '../ui/button';
import { useActionState, useRef } from 'react';
import { curriculumService } from '@/services/curriculum.service';
import type { CurriculumDto } from 'dtos';
import {
  getApiErrorMessage,
  getApiValidationErrors,
} from '@/lib/api-error.util';
import { Spinner } from '../ui/spinner';
import { getFormString } from '@/forms/form-data.util';
import { createInitialFormState, type FormState } from '@/forms/state';
import { DialogFooter } from '../ui/dialog';
import { useFocusFirstError } from '@/hooks/use-focus-first-error';
import { useTranslation } from 'react-i18next';

type CurriculumFormProps = {
  onCancel: () => void;
  onUpdateSuccess: (updatedCurriculum: CurriculumDto) => void;
  onCreateSuccess: (createdCurriculum: CurriculumDto) => void;
  curriculum?: CurriculumDto;
};

type CurriculumFormData = {
  name: string;
  description: string;
};

const curriculumFormFields = ['name', 'description'];

type CurriculumFormState = FormState<CurriculumFormData>;

const initialFormState = createInitialFormState<CurriculumFormData>();

export function CurriculumForm({
  onCancel,
  onUpdateSuccess,
  onCreateSuccess,
  curriculum,
}: CurriculumFormProps) {
  const { t } = useTranslation();
  const validateCurriculumForm = (data: CurriculumFormData) => {
    const errors: Record<string, string> = {};
    if (!data.name.trim()) errors.name = t('forms.curriculum.nameRequired');
    return errors;
  };

  const curriculumAction = async (
    _prevState: CurriculumFormState,
    formData: FormData,
  ): Promise<CurriculumFormState> => {
    const curriculumData: CurriculumFormData = {
      name: getFormString(formData, 'name'),
      description: getFormString(formData, 'description'),
    };
    const validationErrors = validateCurriculumForm(curriculumData);
    if (Object.keys(validationErrors).length > 0) {
      return {
        success: false,
        fieldErrors: validationErrors,
        formError: null,
        values: curriculumData,
      };
    }

    try {
      if (curriculum) {
        const updateCurriculum = await curriculumService.updateCurriculumById(
          curriculum.id,
          curriculumData,
        );

        onUpdateSuccess(updateCurriculum);
      } else {
        const createCurriculum =
          await curriculumService.createCurriculum(curriculumData);

        onCreateSuccess(createCurriculum);
      }

      onCancel();

      return { success: true, fieldErrors: {}, formError: null };
    } catch (error: unknown) {
      console.error('Failed to save curriculum', error);

      const apiFieldErrors = getApiValidationErrors(
        error,
        curriculumFormFields,
      );
      if (Object.keys(apiFieldErrors).length > 0) {
        return {
          success: false,
          fieldErrors: apiFieldErrors,
          formError: null,
          values: curriculumData,
        };
      }

      return {
        success: false,
        fieldErrors: {},
        formError:
          getApiErrorMessage(error) ??
          t('common.messages.failedSave', {
            entity: t('common.entities.curriculum'),
          }),
        values: curriculumData,
      };
    }
  };

  const [state, formAction, isPending] = useActionState(
    curriculumAction,
    initialFormState,
  );

  const formRef = useRef<HTMLFormElement>(null);
  useFocusFirstError(formRef, state.fieldErrors);

  return (
    <form ref={formRef} action={formAction} className="flex flex-col gap-4">
      <FieldGroup>
        <Field>
          <FieldLabel htmlFor="name">{t('forms.curriculum.name')}</FieldLabel>
          <Input
            id="name"
            placeholder={t('forms.curriculum.namePlaceholder')}
            name="name"
            defaultValue={state.values?.name ?? curriculum?.name}
            aria-invalid={!!state.fieldErrors.name}
          />
          <FieldError>{state.fieldErrors.name}</FieldError>
        </Field>

        <Field>
          <FieldLabel htmlFor="description">
            {t('common.fields.description')}
          </FieldLabel>
          <Textarea
            id="description"
            placeholder={t('forms.curriculum.descriptionPlaceholder')}
            name="description"
            rows={3}
            defaultValue={state.values?.description ?? curriculum?.description}
            aria-invalid={!!state.fieldErrors.description}
          />
          <FieldError>{state.fieldErrors.description}</FieldError>
        </Field>

        {state.formError && <FieldError>{state.formError}</FieldError>}
      </FieldGroup>
      <DialogFooter className="pt-2">
        <Button type="button" variant="ghost" onClick={onCancel}>
          {t('common.actions.cancel')}
        </Button>
        <Button type="submit" disabled={isPending}>
          {isPending ? (
            <Spinner className="text-black" />
          ) : (
            t(curriculum ? 'common.actions.save' : 'common.actions.add')
          )}
        </Button>
      </DialogFooter>
    </form>
  );
}
