import * as React from 'react';
import Link from 'next/link';
import { ChevronRight, type LucideIcon } from 'lucide-react';
import { cn } from '@/lib/utils';

export interface Crumb {
  label: string;
  href?: string;
}

/**
 * The page header every screen uses: indigo icon, title (after an optional breadcrumb trail), a one-line
 * description, actions on the right, and a rule underneath. Matches the older pages (Complaints, Flats, Payments…).
 */
export function PageHeader({
  title,
  description,
  icon: Icon,
  crumbs = [],
  actions,
  className,
}: {
  title: React.ReactNode;
  description?: React.ReactNode;
  icon?: LucideIcon;
  crumbs?: Crumb[];
  actions?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn('flex flex-col gap-2.5 border-b border-slate-200 pb-3 dark:border-slate-800 sm:flex-row sm:items-center sm:justify-between', className)}>
      <div className="flex min-w-0 items-center gap-2.5">
        {Icon && <Icon className="h-6 w-6 shrink-0 text-indigo-500 dark:text-indigo-400" aria-hidden />}
        <div className="min-w-0">
          <h1 className="flex flex-wrap items-center gap-1.5 text-xl font-normal text-slate-900 dark:text-slate-100">
            {crumbs.map((c) => (
              <React.Fragment key={c.label}>
                {c.href ? (
                  <Link href={c.href} className="text-brand-600 hover:underline dark:text-brand-400">
                    {c.label}
                  </Link>
                ) : (
                  <span className="text-slate-500">{c.label}</span>
                )}
                <ChevronRight className="h-4 w-4 text-slate-400" />
              </React.Fragment>
            ))}
            <span className="truncate">{title}</span>
          </h1>
          {description && <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{description}</p>}
        </div>
      </div>
      {actions && <div className="flex shrink-0 flex-wrap items-center gap-1.5">{actions}</div>}
    </div>
  );
}
