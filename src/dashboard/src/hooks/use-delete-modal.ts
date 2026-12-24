import { useState, useCallback } from 'react';
import { useTranslation } from 'react-i18next';

type UseDeleteModalOptions = {
  resolveErrorMessage?: (error: unknown) => string | undefined;
};

export function useDeleteModal<T>(
  errorMessageOverride?: string,
  options?: UseDeleteModalOptions,
) {
  const { t } = useTranslation();
  const errorMessage =
    errorMessageOverride ?? t('common.messages.failedDelete');
  const resolveErrorMessage = options?.resolveErrorMessage;
  const [itemToDelete, setItemToDelete] = useState<T | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string>();

  const openDeleteModal = useCallback((item: T) => {
    setItemToDelete(item);
    setDeleteError(undefined);
  }, []);

  const closeDeleteModal = useCallback(() => {
    setItemToDelete(null);
    setDeleteError(undefined);
  }, []);

  const handleDelete = useCallback(
    async (
      deleteAction: (item: T) => Promise<void>,
      onSuccess?: (item: T) => void,
    ) => {
      if (itemToDelete === null) return;

      let deleteSuccessful = false;

      try {
        setIsDeleting(true);
        setDeleteError(undefined);

        await deleteAction(itemToDelete);
        deleteSuccessful = true;
      } catch (error) {
        console.error('Delete action failed:', error);
        setDeleteError(resolveErrorMessage?.(error) ?? errorMessage);
      } finally {
        setIsDeleting(false);
      }

      if (deleteSuccessful) {
        onSuccess?.(itemToDelete);
        closeDeleteModal();
      }
    },
    [itemToDelete, closeDeleteModal, errorMessage, resolveErrorMessage],
  );

  return {
    itemToDelete,
    isDeleting,
    deleteError,
    openDeleteModal,
    closeDeleteModal,
    handleDelete,
  };
}
