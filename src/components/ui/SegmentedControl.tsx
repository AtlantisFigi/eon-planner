import type { LucideIcon } from 'lucide-react';

export interface SegmentedOption<T extends string> {
  value: T;
  label: string;
  icon?: LucideIcon;
  badge?: string | number;
}

interface SegmentedControlProps<T extends string> {
  value: T;
  options: readonly SegmentedOption<T>[];
  onChange: (nextValue: T) => void;
  ariaLabel: string;
  role?: 'tablist' | 'radiogroup' | 'group';
  size?: 'sm' | 'md';
  fullWidth?: boolean;
  fullWidthOnMobile?: boolean;
  className?: string;
}

export function SegmentedControl<T extends string>({
  value,
  options,
  onChange,
  ariaLabel,
  role = 'group',
  size = 'md',
  fullWidth = false,
  fullWidthOnMobile = false,
  className = '',
}: SegmentedControlProps<T>) {
  const itemRole =
    role === 'tablist' ? 'tab' : role === 'radiogroup' ? 'radio' : undefined;

  const containerLayout = fullWidth
    ? `grid w-full ${
        options.length === 2
          ? 'grid-cols-2'
          : options.length === 3
            ? 'grid-cols-3'
            : 'grid-flow-col auto-cols-fr'
      }`
    : fullWidthOnMobile
      ? `grid sm:inline-grid ${
          options.length === 2
            ? 'grid-cols-2 sm:min-w-[220px]'
            : options.length === 3
              ? 'grid-cols-3 sm:min-w-[280px]'
              : 'grid-flow-col auto-cols-fr'
        }`
      : 'inline-flex items-center';

  const sizeClasses =
    size === 'sm'
      ? 'px-2.5 py-1.5 sm:py-1 text-xs gap-1.5 min-h-[34px] sm:min-h-[28px]'
      : 'px-3.5 py-2 sm:py-1.5 text-sm gap-1.5 min-h-[38px] sm:min-h-[32px]';

  return (
    <div
      role={role}
      aria-label={ariaLabel}
      className={`${containerLayout} rounded-xl border border-hairline bg-track p-1 gap-0.5 ${className}`}
    >
      {options.map((option) => {
        const Icon = option.icon;
        const isActive = option.value === value;
        const ariaProps =
          role === 'tablist'
            ? { 'aria-selected': isActive }
            : role === 'radiogroup'
              ? { 'aria-checked': isActive }
              : { 'aria-pressed': isActive };

        return (
          <button
            key={option.value}
            type="button"
            role={itemRole}
            {...ariaProps}
            onClick={() => onChange(option.value)}
            className={`inline-flex items-center justify-center rounded-lg font-medium cursor-pointer whitespace-nowrap ${sizeClasses} ${
              isActive
                ? 'bg-surface-raised text-ink shadow-xs border border-hairline'
                : 'border border-transparent text-ink-secondary hover:text-ink'
            }`}
          >
            {Icon && (
              <Icon
                className={`h-3.5 w-3.5 shrink-0 ${isActive ? 'text-accent' : ''}`}
                strokeWidth={1.85}
              />
            )}
            <span>{option.label}</span>
            {option.badge !== undefined && option.badge !== 0 && option.badge !== '' && (
              <span className="text-[11px] tabular-nums text-ink-muted">{option.badge}</span>
            )}
          </button>
        );
      })}
    </div>
  );
}
