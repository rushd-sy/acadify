import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { curriculumService } from '@/services/curriculum.service';

import type { CurriculumDto } from 'dtos';

export const NO_CURRICULUM_VALUE = '__none__';

export type FeedbackSelectOption = {
  id: number;
  name: string;
};

type UseCurriculumOptionsParams = {
  enabled: boolean;
  fallbackCurriculumId?: number;
  fallbackCurriculumName?: string;
};

export function useCurriculumOptions({
  enabled,
  fallbackCurriculumId,
  fallbackCurriculumName,
}: UseCurriculumOptionsParams) {
  const { t } = useTranslation();
  const [curriculums, setCurriculums] = useState<CurriculumDto[]>([]);
  const [isLoadingCurriculums, setIsLoadingCurriculums] = useState(false);
  const [curriculumsError, setCurriculumsError] = useState<string | null>(null);

  useEffect(() => {
    if (!enabled) {
      return;
    }

    let isMounted = true;

    const loadCurriculums = async () => {
      try {
        setIsLoadingCurriculums(true);
        setCurriculumsError(null);
        const data = await curriculumService.getAllCurriculums();

        if (isMounted) {
          setCurriculums(data);
        }
      } catch (err) {
        console.error('Failed to load curriculums for feedback:', err);
        if (isMounted) {
          setCurriculumsError(t('forms.feedback.failedLoadCurriculums'));
        }
      } finally {
        if (isMounted) {
          setIsLoadingCurriculums(false);
        }
      }
    };

    void loadCurriculums();

    return () => {
      isMounted = false;
    };
  }, [enabled, t]);

  const curriculumOptions = useMemo(() => {
    const mapped: FeedbackSelectOption[] = curriculums.map((curriculum) => ({
      id: curriculum.id,
      name: curriculum.name,
    }));

    if (
      fallbackCurriculumId != null &&
      fallbackCurriculumName &&
      !mapped.some((curriculum) => curriculum.id === fallbackCurriculumId)
    ) {
      mapped.unshift({
        id: fallbackCurriculumId,
        name: fallbackCurriculumName,
      });
    }

    return mapped;
  }, [curriculums, fallbackCurriculumId, fallbackCurriculumName]);

  return {
    curriculumOptions,
    isLoadingCurriculums,
    curriculumsError,
  };
}
