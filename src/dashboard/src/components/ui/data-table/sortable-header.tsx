import type {
  DataTableColumn,
  DataTableSorting,
  DataTableSortDirection,
} from './types';
import { useTranslation } from 'react-i18next';

type SortableHeaderProps<T> = {
  column: DataTableColumn<T>;
  sorting?: DataTableSorting;
  onPageReset?: () => void;
};

export function SortableHeader<T>({
  column,
  sorting,
  onPageReset,
}: SortableHeaderProps<T>) {
  const { t } = useTranslation();
  if (!column.sortable || !sorting) {
    return <>{column.header}</>;
  }

  const isActive = sorting.columnId === column.id;

  const nextDirection: DataTableSortDirection | undefined = !isActive
    ? 'asc'
    : sorting.direction === 'asc'
      ? 'desc'
      : sorting.direction === 'desc'
        ? undefined
        : 'asc';

  const handleSort = () => {
    sorting.onChange(column.id, nextDirection);
    onPageReset?.();
  };

  const directionLabel = t(
    !isActive || !sorting.direction
      ? 'common.messages.notSorted'
      : sorting.direction === 'asc'
        ? 'common.messages.sortedAscending'
        : 'common.messages.sortedDescending',
  );

  return (
    <button
      type="button"
      className="inline-flex items-center gap-1 font-semibold hover:text-gray-900"
      onClick={handleSort}
      aria-label={t('common.messages.sortBy', {
        column: typeof column.header === 'string' ? column.header : column.id,
        direction: directionLabel,
      })}
    >
      {column.header}

      <span aria-hidden="true" className="text-xs text-gray-500">
        {!isActive || !sorting.direction
          ? '↕'
          : sorting.direction === 'asc'
            ? '↑'
            : '↓'}
      </span>
    </button>
  );
}
