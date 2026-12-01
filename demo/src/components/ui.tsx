import { cloneElement, isValidElement, useEffect, useRef, useState, type ReactElement, type ReactNode } from 'react';
import { useLocation } from 'react-router-dom';
import { copyText } from '../lib/clipboard';
import type { Phase } from './useAsyncAction';

export const DEMO_LABEL = 'DEMO \u2013 data contoh';

type Accent = 'white' | 'paper' | 'yellow' | 'pink' | 'cyan' | 'green' | 'orange' | 'lilac';
type Tilt = 'a' | 'b' | 'c' | 'd' | 'e';

export function Peg({
  tilt = 'a',
  accent = 'white',
  className,
  children,
}: {
  tilt?: Tilt;
  accent?: Accent;
  className?: string;
  children: ReactNode;
}) {
  const cls = className ? `peg ${className}` : 'peg';
  return (
    <section className={cls} data-tilt={tilt} data-accent={accent}>
      {children}
    </section>
  );
}

type ControlProps = {
  id?: string;
  'aria-invalid'?: boolean | 'true' | 'false';
  'aria-describedby'?: string;
};

export function Field({
  id,
  label,
  hint,
  error,
  children,
}: {
  id: string;
  label: string;
  hint?: string;
  error?: string;
  children: ReactElement<ControlProps>;
}) {
  const hintId = hint ? `${id}-hint` : undefined;
  const errorId = error ? `${id}-err` : undefined;
  const described = [hintId, errorId].filter((item): item is string => Boolean(item)).join(' ');
  const control = isValidElement(children)
    ? cloneElement(children, {
        id,
        'aria-invalid': error ? true : undefined,
        'aria-describedby': described || undefined,
      })
    : children;
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      {control}
      {hint ? (
        <p className="hint" id={hintId}>
          {hint}
        </p>
      ) : null}
      {error ? (
        <p className="field-error" id={errorId}>
          {error}
        </p>
      ) : null}
    </div>
  );
}

export function StatusBanner({
  phase,
  message,
  onRetry,
}: {
  phase: Phase;
  message: string;
  onRetry?: () => void;
}) {
  if (phase === 'idle') return null;
  if (phase === 'submitting') {
    return (
      <p className="banner" role="status">
        Sedang diproses.
      </p>
    );
  }
  if (phase === 'success') {
    return (
      <p className="banner banner-ok" role="status">
        {message}
      </p>
    );
  }
  return (
    <div className="banner banner-bad" role="alert">
      <p>{message}</p>
      {onRetry ? (
        <button type="button" className="btn btn-white" onClick={onRetry}>
          Coba lagi
        </button>
      ) : null}
    </div>
  );
}

export function Tag({
  kind,
  children,
}: {
  kind: 'auto' | 'manual' | 'conditional' | 'ok' | 'bad' | 'info';
  children: ReactNode;
}) {
  return (
    <span className="tag" data-kind={kind}>
      {children}
    </span>
  );
}

export function CopyButton({ text, label }: { text: string; label: string }) {
  const [phase, setPhase] = useState<'idle' | 'ok' | 'bad'>('idle');

  async function go() {
    const ok = await copyText(text);
    setPhase(ok ? 'ok' : 'bad');
  }

  return (
    <span className="copy">
      <button type="button" className="btn btn-white" onClick={() => void go()}>
        {label}
      </button>
      {phase === 'ok' ? <span role="status">Tersalin.</span> : null}
      {phase === 'bad' ? (
        <span className="inline-alert" role="alert">
          Salin gagal. Pilih teks di kotak, lalu salin manual.
          <button type="button" className="btn btn-white" onClick={() => void go()}>
            Coba lagi
          </button>
        </span>
      ) : null}
    </span>
  );
}

export function Page({
  title,
  intro,
  children,
}: {
  title: string;
  intro: string;
  children: ReactNode;
}) {
  const ref = useRef<HTMLHeadingElement>(null);
  const location = useLocation();
  useEffect(() => {
    document.title = `${title} — AfiliasiKu demo`;
    ref.current?.focus();
  }, [title, location.pathname]);
  return (
    <div className="page-body">
      <h1 ref={ref} tabIndex={-1}>
        {title}
      </h1>
      <p className="intro">{intro}</p>
      {children}
    </div>
  );
}

export function focusInvalid(form: HTMLFormElement | null) {
  form?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
}
