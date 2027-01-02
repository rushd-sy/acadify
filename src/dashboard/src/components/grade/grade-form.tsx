import { Field, FieldError, FieldGroup, FieldLabel } from '../ui/field';
import { Input } from '../ui/input';
import { Button } from '../ui/button';
import { useActionState, useRef } from 'react';
import { gradeService } from '@/services/grade.service';
import type { GradeDto } from 'dtos';
import { DialogFooter } from '@/components/ui/dialog';
import {
  getApiErrorMessage,
  getApiValidationErrors,
} from '@/lib/api-error.util';
import { Spinner } from '../ui/spinner';
import { getFormString } from '@/forms/form-data.util';
import { createInitialFormState, type FormState } from '@/forms/state';
import { useFocusFirstError } from '@/hooks/use-focus-first-error';
import { useTranslation } from 'react-i18next';

type GradeFormProps = {
  onCancel: () => void;
  onUpdateSuccess: (updatedGrade: GradeDto) => void;
  onCreateSuccess: (createdGrade: GradeDto) => void;
  grade?: GradeDto;
};

type GradeFormData = {
  name: string;
};

const gradeFormFields = ['name'];

type GradeFormState = FormState<GradeFormData>;

const initialFormState = createInitialFormState<GradeFormData>();

export function GradeForm({
  onCancel,
  onUpdateSuccess,
  onCreateSuccess,
  grade,
}: GradeFormProps) {
  const { t } = useTranslation();
  const validateGradeForm = (data: GradeFormData) => {
    const errors: Record<string, string> = {};
    if (!data.name.trim()) errors.name = t('forms.grade.nameRequired');
    return errors;
  };

  const gradeAction = async (
    _prevState: GradeFormState,
    formData: FormData,
  ): Promise<GradeFormState> => {
    const gradeData: GradeFormData = {
      name: getFormString(formData, 'name'),
    };

    const validationErrors = validateGradeForm(gradeData);
    if (Object.keys(validationErrors).length > 0) {
      return {
        success: false,
        fieldErrors: validationErrors,
        formError: null,
        values: gradeData,
      };
    }

    try {
      if (grade) {
        const updateGrade = await gradeService.updateGrade(grade.id, gradeData);

        onUpdateSuccess(updateGrade);
      } else {
        const createGrade = await gradeService.createGrade(gradeData);
        onCreateSuccess(createGrade);
      }

      onCancel();

      return { success: true, fieldErrors: {}, formError: null };
    } catch (error: unknown) {
      console.error('Failed to save grade:', error);

      const apiFieldErrors = getApiValidationErrors(error, gradeFormFields);
      if (Object.keys(apiFieldErrors).length > 0) {
        return {
          success: false,
          fieldErrors: apiFieldErrors,
          formError: null,
          values: gradeData,
        };
      }

      return {
        success: false,
        fieldErrors: {},
        formError:
          getApiErrorMessage(error) ??
          t('common.messages.failedSave', {
            entity: t('common.entities.grade'),
          }),
        values: gradeData,
      };
    }
  };

  const [state, formAction, isPending] = useActionState(
    gradeAction,
    initialFormState,
  );

  const formRef = useRef<HTMLFormElement>(null);
  useFocusFirstError(formRef, state.fieldErrors);

  return (
    <form ref={formRef} action={formAction} className="flex flex-col gap-4">
      <FieldGroup>
        <Field>
          <FieldLabel htmlFor="name">{t('forms.grade.name')}</FieldLabel>
          <Input
            id="name"
            placeholder={t('forms.grade.namePlaceholder')}
            name="name"
            defaultValue={state.values?.name ?? grade?.name}
            aria-invalid={!!state.fieldErrors.name}
          />
          <FieldError>{state.fieldErrors.name}</FieldError>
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
            t(grade ? 'common.actions.save' : 'common.actions.add')
          )}
        </Button>
      </DialogFooter>
    </form>
  );
}
