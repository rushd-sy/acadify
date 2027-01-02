import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
} from '../ui/field';
import type { TeacherDetailsDto, TeacherDto } from 'dtos';
import { teacherService } from '@/services/teacher.service';
import { useActionState, useRef } from 'react';
import { Input } from '../ui/input';
import { Button } from '../ui/button';
import {
  getApiErrorMessage,
  getApiValidationErrors,
} from '@/lib/api-error.util';
import { emailRegex, phoneRegex } from '@/forms/validation.util';
import { Spinner } from '../ui/spinner';
import { getFormString } from '@/forms/form-data.util';
import { createInitialFormState, type FormState } from '@/forms/state';
import { DialogFooter } from '../ui/dialog';
import { useFocusFirstError } from '@/hooks/use-focus-first-error';
import { useTranslation } from 'react-i18next';

type TeacherFormProps = {
  onCancel: () => void;
  teacher?: TeacherDetailsDto;
  onUpdateSuccess: (updatedTeacher: TeacherDetailsDto) => void;
  onCreateSuccess: (createdTeacher: TeacherDto) => void;
};

type TeacherFormData = {
  firstName: string;
  lastName: string;
  email: string;
  phoneNumber: string;
  degree: string;
  password: string;
};

const teacherFormFields = [
  'firstName',
  'lastName',
  'email',
  'phoneNumber',
  'password',
  'degree',
];

type TeacherFormState = FormState<TeacherFormData>;

const initialFormState = createInitialFormState<TeacherFormData>();

export function TeacherForm({
  onCancel,
  teacher,
  onUpdateSuccess,
  onCreateSuccess,
}: TeacherFormProps) {
  const { t } = useTranslation();
  const validateTeacherForm = (data: TeacherFormData) => {
    const errors: Record<string, string> = {};
    if (!data.firstName.trim())
      errors.firstName = t('common.messages.required', {
        field: t('common.fields.firstName').toLowerCase(),
      });
    if (!data.lastName.trim())
      errors.lastName = t('common.messages.required', {
        field: t('common.fields.lastName').toLowerCase(),
      });
    if (!data.email.trim()) {
      errors.email = t('common.messages.required', {
        field: t('common.fields.email').toLowerCase(),
      });
    } else if (!emailRegex.test(data.email)) {
      errors.email = t('common.messages.invalidEmail');
    }
    if (!data.phoneNumber.trim()) {
      errors.phoneNumber = t('common.messages.required', {
        field: t('common.fields.phoneNumber').toLowerCase(),
      });
    } else if (!phoneRegex.test(data.phoneNumber.trim())) {
      errors.phoneNumber = t('common.messages.invalidPhone');
    }
    if (!data.degree.trim()) errors.degree = t('forms.teacher.degreeRequired');
    if (!teacher && !data.password.trim())
      errors.password = t('forms.student.passwordRequired');
    return errors;
  };

  const teacherAction = async (
    _prevState: TeacherFormState,
    formData: FormData,
  ): Promise<TeacherFormState> => {
    const teacherData: TeacherFormData = {
      firstName: getFormString(formData, 'firstName'),
      lastName: getFormString(formData, 'lastName'),
      email: getFormString(formData, 'email'),
      phoneNumber: getFormString(formData, 'phoneNumber'),
      degree: getFormString(formData, 'degree'),
      password: getFormString(formData, 'password'),
    };

    const validationErrors = validateTeacherForm(teacherData);
    if (Object.keys(validationErrors).length > 0) {
      return {
        success: false,
        fieldErrors: validationErrors,
        formError: null,
        values: teacherData,
      };
    }

    try {
      if (teacher) {
        const { password, ...updateData } = teacherData;
        void password;

        const updatedTeacher = await teacherService.updateTeacherById(
          teacher.userId,
          updateData,
        );

        onUpdateSuccess(updatedTeacher);
      } else {
        const { password, ...rest } = teacherData;
        const createdTeacher = await teacherService.createTeacher({
          ...rest,
          hashedPassword: password,
        });
        onCreateSuccess(createdTeacher);
      }

      onCancel();
      return { success: true, fieldErrors: {}, formError: null };
    } catch (error: unknown) {
      console.error('Failed to save teacher:', error);

      const apiFieldErrors = getApiValidationErrors(error, teacherFormFields);

      if (Object.keys(apiFieldErrors).length > 0) {
        return {
          success: false,
          fieldErrors: apiFieldErrors,
          formError: null,
          values: teacherData,
        };
      }

      return {
        success: false,
        fieldErrors: {},
        formError:
          getApiErrorMessage(error) ??
          t('common.messages.failedSave', {
            entity: t('common.entities.teacher'),
          }),
        values: teacherData,
      };
    }
  };

  const [state, formAction, isPending] = useActionState(
    teacherAction,
    initialFormState,
  );

  const formRef = useRef<HTMLFormElement>(null);
  useFocusFirstError(formRef, state.fieldErrors);

  return (
    <form ref={formRef} action={formAction} className="flex flex-col gap-4">
      <FieldGroup>
        <div className="grid grid-cols-2 gap-3">
          <Field>
            <FieldLabel htmlFor="firstName">
              {t('common.fields.firstName')}
            </FieldLabel>
            <Input
              id="firstName"
              name="firstName"
              placeholder={t('forms.teacher.firstNamePlaceholder')}
              defaultValue={state.values?.firstName ?? teacher?.firstName}
              aria-invalid={!!state.fieldErrors.firstName}
            />
            <FieldError>{state.fieldErrors.firstName}</FieldError>
          </Field>

          <Field>
            <FieldLabel htmlFor="lastName">
              {t('common.fields.lastName')}
            </FieldLabel>
            <Input
              id="lastName"
              name="lastName"
              placeholder={t('forms.teacher.lastNamePlaceholder')}
              defaultValue={state.values?.lastName ?? teacher?.lastName}
              aria-invalid={!!state.fieldErrors.lastName}
            />
            <FieldError>{state.fieldErrors.lastName}</FieldError>
          </Field>
        </div>

        <Field>
          <FieldLabel htmlFor="email">{t('common.fields.email')}</FieldLabel>
          <FieldDescription>
            {t('forms.teacher.emailDescription')}
          </FieldDescription>
          <Input
            id="email"
            name="email"
            placeholder="test@gmail.com"
            defaultValue={state.values?.email ?? teacher?.email}
            aria-invalid={!!state.fieldErrors.email}
          />
          <FieldError>{state.fieldErrors.email}</FieldError>
        </Field>

        <Field>
          <FieldLabel htmlFor="phoneNumber">
            {t('common.fields.phoneNumber')}
          </FieldLabel>
          <FieldDescription>
            {t('forms.teacher.phoneDescription')}
          </FieldDescription>
          <Input
            id="phoneNumber"
            type="tel"
            name="phoneNumber"
            placeholder="+963-xxx-xxx-xxx"
            defaultValue={state.values?.phoneNumber ?? teacher?.phoneNumber}
            aria-invalid={!!state.fieldErrors.phoneNumber}
          />
          <FieldError>{state.fieldErrors.phoneNumber}</FieldError>
        </Field>

        <Field>
          <FieldLabel htmlFor="degree">{t('common.fields.degree')}</FieldLabel>
          <FieldDescription>
            {t('forms.teacher.degreeDescription')}
          </FieldDescription>
          <Input
            id="degree"
            name="degree"
            placeholder={t('forms.teacher.degreePlaceholder')}
            defaultValue={state.values?.degree ?? teacher?.degree}
            aria-invalid={!!state.fieldErrors.degree}
          />
          <FieldError>{state.fieldErrors.degree}</FieldError>
        </Field>

        {!teacher && (
          <Field>
            <FieldLabel htmlFor="password">
              {t('common.fields.password')}
            </FieldLabel>
            <Input
              id="password"
              type="password"
              name="password"
              placeholder={t('forms.teacher.passwordPlaceholder')}
              defaultValue={state.values?.password ?? ''}
              aria-invalid={!!state.fieldErrors.password}
            />
            <FieldError>{state.fieldErrors.password}</FieldError>
          </Field>
        )}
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
            t(teacher ? 'common.actions.save' : 'common.actions.add')
          )}
        </Button>
      </DialogFooter>
    </form>
  );
}
