import { AlertTriangle } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';

export type CloseWarningState = {
  pendingValidCount: number;
  invalidCount: number;
  clearedExistingCount: number;
  saveError: string | null;
};

export function ExamMarksCloseWarning({
  warning,
  isSaving,
  onKeepEditing,
  onRetry,
  onDiscard,
}: {
  warning: CloseWarningState;
  isSaving: boolean;
  onKeepEditing: () => void;
  onRetry: () => Promise<void>;
  onDiscard: () => void;
}) {
  const { t } = useTranslation();
  return (
    <div
      className="space-y-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950"
      role="alert"
    >
      <div className="flex items-start gap-2">
        <AlertTriangle className="mt-0.5 size-4 shrink-0 text-amber-700" />
        <div className="space-y-1">
          <p className="font-semibold">{t('forms.marks.unsavedTitle')}</p>
          <p className="text-xs text-amber-900">
            {warning.saveError && t('forms.marks.latestSaveFailed')}{' '}
            {warning.invalidCount > 0 &&
              t('forms.marks.invalidCount', {
                count: warning.invalidCount,
              })}{' '}
            {warning.pendingValidCount > 0 &&
              t('forms.marks.pendingCount', {
                count: warning.pendingValidCount,
              })}{' '}
            {warning.clearedExistingCount > 0 &&
              t('forms.marks.clearedCount', {
                count: warning.clearedExistingCount,
              })}
          </p>
          <p className="text-xs text-amber-900">
            {t('forms.marks.discardExplanation')}
          </p>
        </div>
      </div>

      <div className="flex flex-wrap justify-end gap-2">
        <Button
          type="button"
          variant="ghost"
          className="h-7 px-2.5 text-xs"
          onClick={onKeepEditing}
        >
          {t('forms.marks.keepEditing')}
        </Button>
        {(warning.saveError !== null || warning.pendingValidCount > 0) && (
          <Button
            type="button"
            variant="secondary"
            className="h-7 px-2.5 text-xs"
            onClick={() => void onRetry()}
            disabled={isSaving}
          >
            {t('forms.marks.retrySave')}
          </Button>
        )}
        <Button
          type="button"
          variant="destructive"
          className="h-7 bg-destructive/80 px-2.5 text-xs"
          onClick={onDiscard}
          disabled={isSaving}
        >
          {t('forms.marks.discardClose')}
        </Button>
      </div>
    </div>
  );
}
