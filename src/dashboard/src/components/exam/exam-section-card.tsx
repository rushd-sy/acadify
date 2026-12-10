import { Link } from 'react-router-dom';
import { ClipboardList, ExternalLink } from 'lucide-react';
import type { ExamSectionDto } from 'dtos';
import { Button } from '@/components/ui/button';
import { RowActionsMenu } from '@/components/ui/dropdown-menu';
import { getSectionStatus } from '@/utils/exam-status.util';
import { useTranslation } from 'react-i18next';

type ExamSectionCardProps = {
  section: ExamSectionDto;
  onAddMarks: (section: ExamSectionDto) => void;
  onUpdate?: (section: ExamSectionDto) => void;
  onDelete: (section: ExamSectionDto) => void;
};

export function ExamSectionCard({
  section,
  onAddMarks,
  onDelete,
}: ExamSectionCardProps) {
  const { t, i18n } = useTranslation();
  const status = getSectionStatus(section.startAt, section.duration);
  const startDate = new Date(section.startAt);
  const sectionTitle =
    section.sectionName ??
    t('common.formats.sectionId', { id: section.sectionId });
  const statusLabel = t(
    `pages.exams.status.${
      status.label === 'In Progress' ? 'inProgress' : status.label.toLowerCase()
    }`,
  );

  const menuItems = [
    {
      label: t('common.actions.delete'),
      variant: 'destructive' as const,
      onSelect: () => onDelete(section),
    },
  ];

  return (
    <div className="flex flex-col justify-between rounded-xl border border-gray-200 bg-white p-4 transition-all hover:border-gray-300 hover:shadow-xs sm:p-5">
      <div>
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <Link
              to={`/sections/${section.sectionId}`}
              className="block truncate text-base font-bold text-gray-900 transition-colors hover:text-primary"
            >
              {sectionTitle}
            </Link>
            <p className="mt-1 text-xs text-gray-500">
              {t('common.fields.academicYear')}: {section.academicYear ?? '—'}
            </p>
          </div>

          <RowActionsMenu
            label={t('common.messages.actionsFor', { name: sectionTitle })}
            triggerClassName="shrink-0 rounded-lg border border-gray-200 bg-white text-gray-600 hover:bg-gray-50"
            items={menuItems}
          />
        </div>

        <div className="mt-4 space-y-2.5 border-t border-gray-100 pt-3 text-xs text-gray-600">
          <div className="flex items-center justify-between">
            <span className="text-gray-400">{t('common.fields.grade')}:</span>
            {section.gradeId ? (
              <span className="inline-flex items-center rounded-full bg-sky-50 px-2.5 py-0.5 text-xs font-medium text-gray-800">
                {t('common.formats.gradeId', { id: section.gradeId })}
              </span>
            ) : (
              <span className="font-semibold text-gray-900">—</span>
            )}
          </div>

          <div className="flex items-center justify-between">
            <span className="text-gray-400">{t('common.fields.startAt')}:</span>
            <span className="font-semibold text-gray-900">
              {startDate.toLocaleDateString(i18n.resolvedLanguage, {
                month: 'short',
                day: 'numeric',
              })}{' '}
              •{' '}
              {startDate.toLocaleTimeString(i18n.resolvedLanguage, {
                hour: '2-digit',
                minute: '2-digit',
              })}
            </span>
          </div>

          <div className="flex items-center justify-between">
            <span className="text-gray-400">
              {t('common.fields.duration')}:
            </span>
            <span className="font-semibold text-gray-900">
              {section.duration} {t('common.units.minutes')}
            </span>
          </div>

          <div className="flex items-center justify-between">
            <span className="text-gray-400">{t('common.fields.status')}:</span>
            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-medium ${status.className}`}
            >
              <span
                className={`size-1.5 rounded-full ${status.dotClassName}`}
              />
              {statusLabel}
            </span>
          </div>
        </div>
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-gray-100 pt-3">
        <Button
          type="button"
          variant="default"
          onClick={() => onAddMarks(section)}
        >
          <ClipboardList className="size-3.5" />
          {t('common.actions.addMarks')}
        </Button>

        <Link
          to={`/sections/${section.sectionId}`}
          className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline"
        >
          {t('common.actions.details')}
          <ExternalLink className="size-3" />
        </Link>
      </div>
    </div>
  );
}
