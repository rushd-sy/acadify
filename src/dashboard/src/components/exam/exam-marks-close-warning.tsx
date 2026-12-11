import { AlertTriangle } from 'lucide-react';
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
  return (
    <div
      className="space-y-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950"
      role="alert"
    >
      <div className="flex items-start gap-2">
        <AlertTriangle className="mt-0.5 size-4 shrink-0 text-amber-700" />
        <div className="space-y-1">
          <p className="font-semibold">Some changes remain unsaved</p>
          <p className="text-xs text-amber-900">
            {warning.saveError && 'The latest save request failed. '}
            {warning.invalidCount > 0 &&
              `${warning.invalidCount} ${warning.invalidCount === 1 ? 'mark has' : 'marks have'} validation errors and cannot be saved. `}
            {warning.pendingValidCount > 0 &&
              `${warning.pendingValidCount} modified ${warning.pendingValidCount === 1 ? 'mark is' : 'marks are'} still pending. `}
            {warning.clearedExistingCount > 0 &&
              `${warning.clearedExistingCount} cleared ${warning.clearedExistingCount === 1 ? 'field will' : 'fields will'} not overwrite existing saved marks.`}
          </p>
          <p className="text-xs text-amber-900">
            Closing discards only changes not yet sent. It does not undo saved
            marks. A failed request may also have reached the server.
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
          Keep Editing
        </Button>
        {(warning.saveError !== null || warning.pendingValidCount > 0) && (
          <Button
            type="button"
            variant="secondary"
            className="h-7 px-2.5 text-xs"
            onClick={() => void onRetry()}
            disabled={isSaving}
          >
            Retry Save
          </Button>
        )}
        <Button
          type="button"
          variant="destructive"
          className="h-7 bg-destructive/80 px-2.5 text-xs"
          onClick={onDiscard}
          disabled={isSaving}
        >
          Discard &amp; Close
        </Button>
      </div>
    </div>
  );
}
