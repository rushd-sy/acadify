import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';

import { Button } from '@/components/ui/button';

type PageHeaderAction = {
  label: string;
  onClick: () => void;
  variant?:
    | 'default'
    | 'secondary'
    | 'destructive'
    | 'outline'
    | 'ghost'
    | 'link';
  icon?: ReactNode;
};

interface PageHeaderProps {
  title: string;
  description?: string;
  backTo?: {
    href: string;
    label: string;
  };
  action?: PageHeaderAction;
  actions?: PageHeaderAction[];
}

export function PageHeader({
  title,
  description,
  backTo,
  action,
  actions,
}: PageHeaderProps) {
  const renderedActions = actions ?? (action ? [action] : []);

  return (
    <div className="flex items-center justify-between gap-4">
      <div className="min-w-0">
        {backTo && (
          <Link
            to={backTo.href}
            className="mb-2 inline-flex items-center gap-1.5 text-sm font-medium text-muted-foreground hover:text-foreground"
          >
            <ArrowLeft className="size-4 rtl:rotate-180" />
            {backTo.label}
          </Link>
        )}

        <h1 className="text-2xl font-bold tracking-tight">{title}</h1>

        {description && <p className="text-muted-foreground">{description}</p>}
      </div>

      {renderedActions.length > 0 && (
        <div className="flex shrink-0 items-center gap-3">
          {renderedActions.map((item) => (
            <Button
              key={item.label}
              variant={item.variant}
              onClick={item.onClick}
              className={item.icon ? 'gap-1.5' : undefined}
            >
              {item.icon}
              {item.label}
            </Button>
          ))}
        </div>
      )}
    </div>
  );
}
