import { ReactNode, useId } from 'react';
import { cx } from '../../utils/format';
import { InlineError } from './Feedback';

export function Field({ label, error, hint, children, className, required }: { label: string; error?: string | null; hint?: string; children: (id: string) => ReactNode; className?: string; required?: boolean }) {
  const id = useId();
  return (
    <div className={className}>
      <label htmlFor={id} className="label">{label}{required && <span className="text-bad"> *</span>}</label>
      {children(id)}
      {hint && !error && <p className="mt-1 text-xs text-faint">{hint}</p>}
      <InlineError message={error} />
    </div>
  );
}

export function TextField({ label, error, hint, className, ...props }: { label: string; error?: string | null; hint?: string; className?: string } & React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <Field label={label} error={error} hint={hint} className={className} required={props.required}>
      {(id) => <input id={id} aria-invalid={!!error} aria-describedby={error ? `${id}-err` : undefined} {...props} className={cx('input', error && 'border-bad focus:border-bad focus:ring-bad/20')} />}
    </Field>
  );
}

export function TextArea({ label, error, hint, className, ...props }: { label: string; error?: string | null; hint?: string; className?: string } & React.TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return (
    <Field label={label} error={error} hint={hint} className={className} required={props.required}>
      {(id) => <textarea id={id} rows={props.rows ?? 4} aria-invalid={!!error} {...props} className={cx('input', error && 'border-bad focus:border-bad focus:ring-bad/20')} />}
    </Field>
  );
}

export function SelectField({ label, error, hint, className, children, ...props }: { label: string; error?: string | null; hint?: string; className?: string; children: ReactNode } & React.SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <Field label={label} error={error} hint={hint} className={className} required={props.required}>
      {(id) => <select id={id} aria-invalid={!!error} {...props} className={cx('input', error && 'border-bad')}>{children}</select>}
    </Field>
  );
}
