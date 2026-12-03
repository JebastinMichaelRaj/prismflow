import { Check, ChevronDown } from 'lucide-react';
import { useRef, useState } from 'react';
import { useClickOutside } from '../../hooks/useClickOutside';
import { cx } from '../../utils/format';

export function MultiSelect({ label, options, value, onChange }: { label: string; options: Array<{ value: string; label: string }>; value: string[]; onChange: (v: string[]) => void }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useClickOutside(ref, () => setOpen(false), open);
  const toggle = (v: string) => onChange(value.includes(v) ? value.filter((x) => x !== v) : [...value, v]);
  return (
    <div className="relative" ref={ref}>
      <button type="button" className={cx('input flex items-center justify-between gap-2 text-left', value.length > 0 && 'border-brand/60')} onClick={() => setOpen((o) => !o)} aria-haspopup="listbox" aria-expanded={open} aria-label={label}>
        <span className="truncate">{value.length ? `${label}: ${value.length === 1 ? options.find((o) => o.value === value[0])?.label : `${value.length} selected`}` : label}</span>
        <ChevronDown className="h-3.5 w-3.5 shrink-0 text-faint" />
      </button>
      {open && (
        <ul role="listbox" aria-multiselectable className="absolute z-30 mt-1 max-h-72 w-56 animate-fade-in overflow-y-auto rounded-xl border border-line bg-surface p-1 shadow-pop">
          {options.map((o) => (
            <li key={o.value} role="option" aria-selected={value.includes(o.value)}>
              <button type="button" className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[13px] hover:bg-surface-2" onClick={() => toggle(o.value)}>
                <span className={cx('flex h-4 w-4 items-center justify-center rounded border', value.includes(o.value) ? 'border-brand bg-brand text-white' : 'border-line')}>{value.includes(o.value) && <Check className="h-3 w-3" strokeWidth={3} />}</span>
                {o.label}
              </button>
            </li>
          ))}
          {value.length > 0 && <li><button type="button" className="mt-1 w-full rounded-lg px-2.5 py-1.5 text-left text-xs text-brand hover:bg-surface-2" onClick={() => onChange([])}>Clear selection</button></li>}
        </ul>
      )}
    </div>
  );
}
