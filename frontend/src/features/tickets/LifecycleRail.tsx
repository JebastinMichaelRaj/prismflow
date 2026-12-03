import { Check } from 'lucide-react';
import type { Status } from '../../types';
import { cx, STATUS_LABEL } from '../../utils/format';

const MAIN: Status[] = ['NEW', 'OPEN', 'ASSIGNED', 'IN_PROGRESS', 'CODE_REVIEW', 'QA_PENDING', 'TESTING', 'RESOLVED', 'CLOSED'];
const SIDE: Partial<Record<Status, string>> = { ON_HOLD: 'On hold', REJECTED: 'Rejected', CANCELLED: 'Cancelled', REOPENED: 'Reopened' };

/** The ticket's path through the lifecycle. Each stage is coloured from the prism spectrum. */
export function LifecycleRail({ status, holdPrev }: { status: Status; holdPrev?: Status }) {
  const effective = status === 'ON_HOLD' && holdPrev ? holdPrev : status === 'REOPENED' ? 'IN_PROGRESS' : status;
  const idx = MAIN.indexOf(effective);
  const side = SIDE[status];
  return (
    <div>
      <ol className="scroll-x flex items-start gap-0 pb-1" aria-label="Lifecycle progress">
        {MAIN.map((s, i) => {
          const done = idx > i || (status === 'CLOSED' && i <= idx);
          const current = idx === i && !side;
          const dim = side && status !== 'ON_HOLD' && status !== 'REOPENED';
          return (
            <li key={s} data-st={s} className="relative flex min-w-[78px] flex-1 flex-col items-center text-center" aria-current={current ? 'step' : undefined}>
              {i > 0 && <span className={cx('absolute right-1/2 top-[13px] h-0.5 w-full', done || current ? 'bg-[rgb(var(--s))]' : 'bg-line')} aria-hidden />}
              <span className={cx('relative z-10 flex h-[26px] w-[26px] items-center justify-center rounded-full border-2 text-[10px] font-bold transition-colors',
                done ? 'border-[rgb(var(--s))] bg-[rgb(var(--s))] text-white'
                  : current ? 'border-[rgb(var(--s))] bg-surface text-[rgb(var(--s))] shadow-[0_0_0_4px_rgb(var(--s)/0.18)]'
                  : 'border-line bg-surface text-faint', dim && 'opacity-50')}>
                {done ? <Check className="h-3.5 w-3.5" strokeWidth={3} /> : i + 1}
              </span>
              <span className={cx('mt-1.5 px-1 text-[10.5px] font-medium leading-tight', current ? 'text-ink' : 'text-muted', dim && 'opacity-50')}>{STATUS_LABEL[s]}</span>
            </li>
          );
        })}
      </ol>
      {side && (
        <p className="mt-2 inline-flex items-center gap-2 text-xs text-muted" data-st={status}>
          <span className="badge"><span className="badge-dot" />{side}</span>
          {status === 'ON_HOLD' && holdPrev && <>was {STATUS_LABEL[holdPrev].toLowerCase()}</>}
          {status === 'REOPENED' && <>returned to development</>}
          {(status === 'REJECTED' || status === 'CANCELLED') && <>this ticket will not be worked on</>}
        </p>
      )}
    </div>
  );
}
