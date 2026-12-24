export const formatDateForInput = (value?: Date | string) => {
  if (!value) return '';

  const date = new Date(value);

  return Number.isFinite(date.getTime())
    ? date.toISOString().split('T')[0]
    : '';
};

export const formatDate = (d: string | Date, lang?: string): string => {
  const date = new Date(d);

  if (!Number.isFinite(date.getTime())) {
    return '—';
  }

  return new Intl.DateTimeFormat(lang, { dateStyle: 'medium' }).format(date);
};

export const formatDateTime = (d: string | Date, lang?: string): string => {
  const date = new Date(d);

  if (!Number.isFinite(date.getTime())) {
    return '—';
  }

  return new Intl.DateTimeFormat(lang, {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(date);
};
