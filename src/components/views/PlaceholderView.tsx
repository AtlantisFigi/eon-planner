import type { NavTab } from '../../types/planner';
import { formatHeaderDate, NAV_ITEMS } from '../layout/navigation';

interface PlaceholderCopy {
  subtitle: string;
  heading: string;
  description: string;
  highlights: string[];
  stepLabel: string;
}

const PLACEHOLDER_COPY: Record<Exclude<NavTab, 'settings'>, PlaceholderCopy> = {
  today: {
    subtitle: formatHeaderDate(),
    heading: 'A calm space for today',
    description:
      'Your daily to-do list, timeblocked schedule, unfinished task rollover, Inbox, and Daily Note will live here.',
    highlights: [
      'Prioritize today’s tasks with soft pastel category labels',
      'Timeblock tasks onto an hourly day timeline',
      'Capture undated thoughts in Inbox / Someday',
    ],
    stepLabel: 'Coming in Step 2',
  },
  week: {
    subtitle: 'Seven-day overview',
    heading: 'Plan your week gently',
    description:
      'See tasks, timed events, and recurring items across all seven days with effortless rescheduling.',
    highlights: [
      '7-day layout aligned to your preferred week start day',
      'Recurring tasks with independent per-day completion',
      'Move tasks smoothly between days',
    ],
    stepLabel: 'Coming in Step 3',
  },
  month: {
    subtitle: new Date().toLocaleDateString('en-US', { month: 'long', year: 'numeric' }),
    heading: 'Monthly rhythm at a glance',
    description:
      'A clean calendar grid with subtle pastel category indicators. Click any day to open it directly in Today view.',
    highlights: [
      'Uncluttered grid with pastel category dots & previews',
      'Quick month navigation',
      'Direct jump into any day’s plan',
    ],
    stepLabel: 'Coming in Step 3',
  },
  year: {
    subtitle: `Intentions & focus · ${new Date().getFullYear()}`,
    heading: 'Annual themes without checkboxes',
    description:
      'Yearly plans are guiding intentions and focus points to keep in mind — intentionally designed without checklists.',
    highlights: [
      'Switch between years (e.g., 2026, 2027)',
      'Calm intention cards with title, notes, and pastel color',
      'Synced gently to the collapsible Year Focus sidebar card',
    ],
    stepLabel: 'Coming in Step 4',
  },
  notes: {
    subtitle: 'Standalone notes & checklists',
    heading: 'Collect ideas in a quiet space',
    description:
      'A Google Keep-inspired masonry grid for freeform notes and quick checklists in soft paper tones.',
    highlights: [
      'Freeform text notes and checklist notes',
      'Subtle pastel card tints & pin-to-top support',
      'Instant search and filtering',
    ],
    stepLabel: 'Coming in Step 5',
  },
};

interface PlaceholderViewProps {
  tab: Exclude<NavTab, 'settings'>;
}

export function PlaceholderView({ tab }: PlaceholderViewProps) {
  const navItem = NAV_ITEMS.find((item) => item.id === tab);
  const copy = PLACEHOLDER_COPY[tab];
  const Icon = navItem?.icon;

  return (
    <div className="space-y-8">
      <header className="space-y-1.5 pb-6 border-b border-hairline">
        <p className="text-xs font-medium uppercase tracking-wider text-ink-muted">
          {copy.subtitle}
        </p>
        <h1 className="font-serif text-3xl sm:text-4xl font-normal tracking-tight text-ink">
          {navItem?.label}
        </h1>
      </header>

      <section className="rounded-2xl border border-hairline bg-surface p-6 sm:p-8 shadow-xs">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-3">
            {Icon && (
              <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-accent-soft text-accent border border-hairline">
                <Icon className="h-5 w-5" strokeWidth={1.8} />
              </span>
            )}
            <div>
              <h2 className="text-lg font-medium text-ink">{copy.heading}</h2>
              <span className="inline-block mt-0.5 text-xs font-medium text-accent">
                {copy.stepLabel}
              </span>
            </div>
          </div>
        </div>

        <p className="mt-4 text-sm leading-relaxed text-ink-secondary max-w-2xl">
          {copy.description}
        </p>

        <ul className="mt-6 space-y-2.5 border-t border-hairline pt-5">
          {copy.highlights.map((point) => (
            <li key={point} className="flex items-center gap-2.5 text-sm text-ink-secondary">
              <span className="h-1.5 w-1.5 rounded-full bg-accent shrink-0" />
              <span>{point}</span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
