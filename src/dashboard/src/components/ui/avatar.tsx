import { cn } from '@/lib/utils';

type AvatarProps = {
  firstName?: string | null;
  lastName?: string | null;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
};

const avatarStyles = [
  'bg-[var(--brand-sand)] text-[var(--brand-graphite)]',
  'bg-[var(--brand-terracotta)] text-white',
  'bg-[var(--brand-paper)] text-[var(--brand-deep-stone)] border border-[var(--brand-sand)]',
  'bg-[var(--brand-graphite)] text-white',
  'bg-[var(--brand-deep-stone)] text-white',
  'bg-white text-[var(--brand-terracotta)] border border-[var(--brand-sand)]',
];

const avatarSizes = {
  sm: 'h-8 w-8 text-xs',
  md: 'h-10 w-10 text-sm',
  lg: 'h-12 w-12 text-base',
};

export function Avatar({
  firstName,
  lastName,
  size = 'md',
  className,
}: AvatarProps) {
  const initials =
    `${firstName?.[0] ?? ''}${lastName?.[0] ?? ''}`.toUpperCase();

  const avatarStyle =
    avatarStyles[(firstName?.length ?? 0) % avatarStyles.length];

  return (
    <div
      aria-hidden="true"
      className={cn(
        'relative flex shrink-0 items-center justify-center overflow-hidden rounded-full font-semibold',
        avatarStyle,
        avatarSizes[size],
        className,
      )}
    >
      {initials}
    </div>
  );
}
