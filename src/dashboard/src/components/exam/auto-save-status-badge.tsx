import { AlertCircle, AlertTriangle, CheckCircle2, Clock } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Spinner } from '@/components/ui/spinner';
import type { AutoSaveStatus } from '@/hooks/use-auto-save-exam-marks';
import type { getUnsavedChangesState } from '@/utils/exam-mark.util';

export function AutoSaveStatusBadge({
  saveStatus,
  unsavedState,
  onRetry,
}: {
  saveStatus: AutoSaveStatus;
  unsavedState: ReturnType<typeof getUnsavedChangesState>;
  onRetry: () => Promise<void>;
}) {
  const { t } = useTranslation();
  if (saveStatus === 'saving') {
    return (
      <div
        className="inline-flex items-center gap-1.5 rounded-md border border-border bg-background px-2.5 py-1 text-xs font-medium text-foreground"
        role="status"
      >
        <Spinner className="size-3.5" />
        <span>{t('forms.marks.saving')}</span>
      </div>
    );
  }

  if (saveStatus === 'error') {
    return (
      <button
        type="button"
        onClick={() => void onRetry()}
        className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-destructive/30 bg-destructive/10 px-2.5 py-1 text-xs font-medium text-destructive hover:bg-destructive/15"
      >
        <AlertCircle className="size-3.5" />
        <span>{t('forms.marks.saveFailedRetry')}</span>
      </button>
    );
  }

  if (unsavedState.invalidCount > 0) {
    return (
      <div
        className="inline-flex items-center gap-1.5 rounded-md border border-amber-300 bg-amber-50 px-2.5 py-1 text-xs font-medium text-amber-900"
        role="status"
      >
        <AlertTriangle className="size-3.5 text-amber-700" />
        <span>{t('forms.marks.fixInvalid')}</span>
      </div>
    );
  }

  if (unsavedState.clearedExistingCount > 0) {
    return (
      <div
        className="inline-flex items-center gap-1.5 rounded-md border border-amber-300 bg-amber-50 px-2.5 py-1 text-xs font-medium text-amber-900"
        role="status"
      >
        <AlertTriangle className="size-3.5 text-amber-700" />
        <span>{t('forms.marks.clearedRestored')}</span>
      </div>
    );
  }

  if (saveStatus === 'pending' || unsavedState.pendingValidCount > 0) {
    return (
      <div
        className="inline-flex items-center gap-1.5 rounded-md border border-border bg-background px-2.5 py-1 text-xs font-medium text-muted-foreground"
        role="status"
      >
        <Clock className="size-3.5" />
        <span>{t('forms.marks.pendingSave')}</span>
      </div>
    );
  }

  if (saveStatus === 'saved') {
    return (
      <div
        className="inline-flex items-center gap-1.5 rounded-md border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-800"
        role="status"
      >
        <CheckCircle2 className="size-3.5 text-emerald-600" />
        <span>{t('forms.marks.allSaved')}</span>
      </div>
    );
  }

  return (
    <div className="inline-flex items-center gap-1.5 rounded-md border border-border/70 bg-background/60 px-2.5 py-1 text-xs text-muted-foreground">
      <span>{t('forms.marks.autosaveOn')}</span>
    </div>
  );
}
