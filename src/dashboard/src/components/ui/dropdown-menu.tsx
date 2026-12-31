import { DropdownMenu as DropdownMenuPrimitive } from 'radix-ui';
import { Eye, MoreHorizontal, Pencil, Trash2 } from 'lucide-react';

import { cn } from '@/lib/utils';
import { useTranslation } from 'react-i18next';

type ActionItem = {
  label: string;
  onSelect: () => void;
  icon?: React.ReactNode;
  variant?: 'default' | 'destructive';
  disabled?: boolean;
};

type RowActionsMenuProps = {
  items: ActionItem[];
  label?: string;
  triggerClassName?: string;
};

export function RowActionsMenu({
  items,
  label,
  triggerClassName,
}: RowActionsMenuProps) {
  const { t, i18n } = useTranslation();
  const dir = (i18n.resolvedLanguage ?? i18n.language) === 'ar' ? 'rtl' : 'ltr';

  const defaultIcons = new Map([
    [t('common.actions.viewDetails'), Eye],
    [t('common.actions.viewProfile'), Eye],
    [t('common.actions.view'), Eye],
    [t('common.actions.edit'), Pencil],
    [t('common.actions.delete'), Trash2],
  ]);

  const resolveItemIcon = (item: ActionItem) => {
    if (item.icon !== undefined) {
      return item.icon;
    }
    const Icon = defaultIcons.get(item.label);
    return Icon ? (
      <Icon className="size-4 shrink-0" aria-hidden="true" />
    ) : null;
  };

  return (
    <DropdownMenuPrimitive.Root dir={dir}>
      <DropdownMenuPrimitive.Trigger asChild>
        <button
          type="button"
          aria-label={label ?? t('common.messages.openActions')}
          className={cn(
            'inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
            triggerClassName,
          )}
        >
          <MoreHorizontal className="h-5 w-5" />
        </button>
      </DropdownMenuPrimitive.Trigger>

      <DropdownMenuPrimitive.Portal>
        <DropdownMenuPrimitive.Content
          align="end"
          sideOffset={4}
          onClick={(event) => event.stopPropagation()}
          className="z-50 min-w-36 rounded-md border bg-popover p-1 text-popover-foreground shadow-md"
        >
          {items.map((item, index) => (
            <DropdownMenuPrimitive.Item
              key={`${item.label}-${index}`}
              disabled={item.disabled}
              onSelect={item.onSelect}
              className={cn(
                'flex cursor-pointer items-center gap-2 rounded-sm px-3 py-2 text-sm outline-none transition-colors focus:bg-accent focus:text-accent-foreground data-[disabled]:pointer-events-none data-[disabled]:opacity-50',
                item.variant === 'destructive' &&
                  'text-destructive focus:bg-destructive/10 focus:text-destructive',
              )}
            >
              {resolveItemIcon(item)}
              {item.label}
            </DropdownMenuPrimitive.Item>
          ))}
        </DropdownMenuPrimitive.Content>
      </DropdownMenuPrimitive.Portal>
    </DropdownMenuPrimitive.Root>
  );
}
