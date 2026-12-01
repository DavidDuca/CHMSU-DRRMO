import { forwardRef, InputHTMLAttributes, ReactNode, SelectHTMLAttributes, TextareaHTMLAttributes, useId } from 'react';
import { cn } from '../utils/cn';

interface FieldProps { label: string; error?: string; hint?: string; required?: boolean; children: (p: { id: string; describedBy?: string; invalid: boolean }) => ReactNode; className?: string }

/** Accessible label + control + error/hint wiring. */
export function Field({ label, error, hint, required, children, className }: FieldProps) {
  const id = useId();
  const describedBy = error ? `${id}-err` : hint ? `${id}-hint` : undefined;
  return (
    <div className={className}>
      <label htmlFor={id} className="label">
        {label}
        {required && <span className="ml-0.5 text-red-600" aria-hidden> *</span>}
      </label>
      {children({ id, describedBy, invalid: !!error })}
      {error ? <p id={`${id}-err`} role="alert" className="mt-1.5 text-xs font-medium text-red-600">{error}</p> : hint ? <p id={`${id}-hint`} className="mt-1.5 text-xs text-ink-muted">{hint}</p> : null}
    </div>
  );
}

type Common = { label: string; error?: string; hint?: string; wrapperClassName?: string };

export const TextInput = forwardRef<HTMLInputElement, Common & InputHTMLAttributes<HTMLInputElement>>(function TextInput({ label, error, hint, wrapperClassName, className, required, ...rest }, ref) {
  return (
    <Field label={label} error={error} hint={hint} required={required} className={wrapperClassName}>
      {({ id, describedBy, invalid }) => <input ref={ref} id={id} aria-invalid={invalid} aria-describedby={describedBy} required={required} className={cn('field', invalid && 'field-error', className)} {...rest} />}
    </Field>
  );
});

export const TextArea = forwardRef<HTMLTextAreaElement, Common & TextareaHTMLAttributes<HTMLTextAreaElement>>(function TextArea({ label, error, hint, wrapperClassName, className, required, ...rest }, ref) {
  return (
    <Field label={label} error={error} hint={hint} required={required} className={wrapperClassName}>
      {({ id, describedBy, invalid }) => <textarea ref={ref} id={id} rows={4} aria-invalid={invalid} aria-describedby={describedBy} required={required} className={cn('field resize-y', invalid && 'field-error', className)} {...rest} />}
    </Field>
  );
});

export interface Option { value: string; label: string }
export const SelectInput = forwardRef<HTMLSelectElement, Common & SelectHTMLAttributes<HTMLSelectElement> & { options: Option[]; placeholder?: string }>(function SelectInput(
  { label, error, hint, wrapperClassName, className, required, options, placeholder, ...rest }, ref) {
  return (
    <Field label={label} error={error} hint={hint} required={required} className={wrapperClassName}>
      {({ id, describedBy, invalid }) => (
        <select ref={ref} id={id} aria-invalid={invalid} aria-describedby={describedBy} required={required} className={cn('field appearance-none bg-[length:1rem] bg-[right_0.9rem_center] bg-no-repeat pr-9', invalid && 'field-error', className)}
          style={{ backgroundImage: "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' fill='none' viewBox='0 0 24 24' stroke='%2352625a' stroke-width='2'%3E%3Cpath stroke-linecap='round' stroke-linejoin='round' d='m6 9 6 6 6-6'/%3E%3C/svg%3E\")" }} {...rest}>
          {placeholder !== undefined && <option value="">{placeholder}</option>}
          {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
      )}
    </Field>
  );
});
