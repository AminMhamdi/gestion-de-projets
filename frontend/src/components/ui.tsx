/** Composants d'interface de base du design system. */
import { forwardRef, useId, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react';
import { AlertCircle } from 'lucide-react';
import type { Tone } from '../lib/format';

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'secondary' | 'danger' | 'ghost';
  size?: 'md' | 'sm';
  icon?: boolean;
  block?: boolean;
  loading?: boolean;
};

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = 'secondary', size = 'md', icon, block, loading, className = '', children, disabled, type = 'button', ...rest },
  ref,
) {
  const cls = ['btn', variant !== 'secondary' && `btn--${variant}`, size === 'sm' && 'btn--sm', icon && 'btn--icon', block && 'btn--block', className]
    .filter(Boolean)
    .join(' ');
  return (
    <button ref={ref} type={type} className={cls} disabled={disabled || loading} aria-busy={loading || undefined} {...rest}>
      {loading ? <span className="spinner" aria-hidden /> : null}
      {children}
    </button>
  );
});

export function Badge({ tone, children, dot }: { tone: Tone; children: ReactNode; dot?: boolean }) {
  return (
    <span className={`badge tone-${tone}`}>
      {dot ? <span className="badge__dot" aria-hidden /> : null}
      {children}
    </span>
  );
}

export function Progress({ value, label, grad }: { value: number; label: string; grad?: string }) {
  const v = Math.max(0, Math.min(100, value));
  return (
    <div className="progress" role="progressbar" aria-valuenow={v} aria-valuemin={0} aria-valuemax={100} aria-label={label}>
      <div className={`progress__bar ${grad ?? ''}`} style={{ width: `${v}%` }} />
    </div>
  );
}

interface FieldShellProps {
  label: string;
  required?: boolean;
  hint?: string;
  error?: string;
  counter?: { value: number; max: number };
  children: (ids: { id: string; describedBy?: string }) => ReactNode;
}

/** Libellé + champ + aide + erreur, reliés pour les lecteurs d'écran. */
export function FieldShell({ label, required, hint, error, counter, children }: FieldShellProps) {
  const id = useId();
  const hintId = hint ? `${id}-hint` : undefined;
  const errId = error ? `${id}-err` : undefined;
  const describedBy = [errId, hintId].filter(Boolean).join(' ') || undefined;
  return (
    <div className="field">
      <div className="row" style={{ gap: 6 }}>
        <label className="field__label" htmlFor={id}>
          {label}
          {required ? (
            <span className="field__req" aria-hidden>
              *
            </span>
          ) : null}
        </label>
        {counter ? (
          <span className="field__counter" style={counter.value > counter.max ? { color: 'var(--danger)' } : undefined}>
            {counter.value}/{counter.max}
          </span>
        ) : null}
      </div>
      {children({ id, describedBy })}
      {error ? (
        <span className="field__error" id={errId} role="alert">
          <AlertCircle size={14} aria-hidden style={{ flex: 'none', marginTop: 1 }} />
          {error}
        </span>
      ) : hint ? (
        <span className="field__hint" id={hintId}>
          {hint}
        </span>
      ) : null}
    </div>
  );
}

type Common = { label: string; required?: boolean; hint?: string; error?: string; counter?: { value: number; max: number } };

export const TextField = forwardRef<HTMLInputElement, Common & InputHTMLAttributes<HTMLInputElement>>(function TextField(
  { label, required, hint, error, counter, ...rest },
  ref,
) {
  return (
    <FieldShell label={label} required={required} hint={hint} error={error} counter={counter}>
      {({ id, describedBy }) => (
        <input ref={ref} id={id} className="input" aria-invalid={!!error} aria-required={required} aria-describedby={describedBy} {...rest} />
      )}
    </FieldShell>
  );
});

export const SelectField = forwardRef<HTMLSelectElement, Common & SelectHTMLAttributes<HTMLSelectElement>>(function SelectField(
  { label, required, hint, error, children, ...rest },
  ref,
) {
  return (
    <FieldShell label={label} required={required} hint={hint} error={error}>
      {({ id, describedBy }) => (
        <select ref={ref} id={id} className="select" aria-invalid={!!error} aria-required={required} aria-describedby={describedBy} {...rest}>
          {children}
        </select>
      )}
    </FieldShell>
  );
});

export const TextAreaField = forwardRef<HTMLTextAreaElement, Common & TextareaHTMLAttributes<HTMLTextAreaElement>>(function TextAreaField(
  { label, required, hint, error, counter, ...rest },
  ref,
) {
  return (
    <FieldShell label={label} required={required} hint={hint} error={error} counter={counter}>
      {({ id, describedBy }) => (
        <textarea ref={ref} id={id} className="textarea" aria-invalid={!!error} aria-describedby={describedBy} {...rest} />
      )}
    </FieldShell>
  );
});

export function PageHeader({ title, subtitle, actions, back }: { title: string; subtitle?: ReactNode; actions?: ReactNode; back?: ReactNode }) {
  return (
    <header className="page-header">
      <div style={{ minWidth: 0 }}>
        {back}
        <h1 className="page-title">{title}</h1>
        {subtitle ? <p className="page-subtitle">{subtitle}</p> : null}
      </div>
      {actions ? <div className="row">{actions}</div> : null}
    </header>
  );
}

export function Card({ title, children, className = '', actions }: { title?: string; children: ReactNode; className?: string; actions?: ReactNode }) {
  return (
    <section className={`glass card ${className}`}>
      {title || actions ? (
        <div className="row" style={{ justifyContent: 'space-between', marginBottom: 16 }}>
          {title ? (
            <h2 className="card__title" style={{ margin: 0 }}>
              {title}
            </h2>
          ) : (
            <span />
          )}
          {actions}
        </div>
      ) : null}
      {children}
    </section>
  );
}
