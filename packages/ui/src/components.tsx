import {
  forwardRef,
  useId,
  useState,
  type ButtonHTMLAttributes,
  type InputHTMLAttributes,
  type ReactNode,
  type TextareaHTMLAttributes,
} from "react";
import { shorten } from "./format.js";
import { GrainMoon, MoonMark } from "./moon.js";

/**
 * The frame of every screen: the name, which network it is on, one large heading.
 * `network` always says that this is a test network and that the custodian is simulated.
 * `moon` adds the large moon beside the heading: public and investor pages only.
 */
export function Page({
  area,
  network,
  title,
  moon = false,
  children,
}: {
  area?: string;
  network: string;
  title: string;
  moon?: boolean;
  children: ReactNode;
}) {
  return (
    <div className="q-page">
      <header className="q-masthead">
        <p className="q-name">
          <MoonMark />
          Moonlight{area && <span className="q-area"> {area}</span>}
        </p>
        <p className="q-network">{network}</p>
      </header>
      <main>
        {moon && <GrainMoon />}
        <h1>{title}</h1>
        {children}
      </main>
    </div>
  );
}

/** `main` is the one silver button of a page; everything else is `second`. */
export const Button = forwardRef<
  HTMLButtonElement,
  ButtonHTMLAttributes<HTMLButtonElement> & { kind?: "main" | "second" | "text" }
>(function Button({ kind = "second", className = "", ...rest }, ref) {
  return (
    <button
      type="button"
      {...rest}
      ref={ref}
      className={`q-button q-button-${kind} ${className}`}
    />
  );
});

/** A labelled input. The label is its accessible name; `hint` is read after it. */
export function Field({
  label,
  hint,
  ...rest
}: InputHTMLAttributes<HTMLInputElement> & { label: string; hint?: string }) {
  const id = useId();
  return (
    <div className="q-field">
      <label htmlFor={id}>{label}</label>
      <input id={id} aria-describedby={hint ? `${id}-hint` : undefined} {...rest} />
      {hint && (
        <p className="q-hint" id={`${id}-hint`}>
          {hint}
        </p>
      )}
    </div>
  );
}

export function TextArea({
  label,
  hint,
  ...rest
}: TextareaHTMLAttributes<HTMLTextAreaElement> & { label: string; hint?: string }) {
  const id = useId();
  return (
    <div className="q-field">
      <label htmlFor={id}>{label}</label>
      <textarea id={id} aria-describedby={hint ? `${id}-hint` : undefined} {...rest} />
      {hint && (
        <p className="q-hint" id={`${id}-hint`}>
          {hint}
        </p>
      )}
    </div>
  );
}

export function Tick({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <label className="q-tick">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span>{label}</span>
    </label>
  );
}

/** Numbered steps. Only the current one is moon white. */
export function StepList({ steps, current }: { steps: readonly string[]; current: number }) {
  return (
    <ol className="q-steps" aria-label="Steps">
      {steps.map((s, i) => (
        <li
          key={s}
          className={i === current ? "is-current" : i < current ? "is-done" : ""}
          aria-current={i === current ? "step" : undefined}
        >
          <span className="q-step-number">{i + 1}</span>
          <span>
            {s}
            {i < current && <span className="q-step-done"> Done</span>}
          </span>
        </li>
      ))}
    </ol>
  );
}

export type LotState = "UNREGISTERED" | "PENDING" | "LIVE" | "FROZEN";

/** The state in words, with its colour. `stale` adds a second word; it never replaces the first. */
export function StateLabel({ state, stale = false }: { state: LotState; stale?: boolean }) {
  return (
    <span className="q-states">
      <span className={`q-state q-state-${state.toLowerCase()}`}>{state}</span>
      {stale && <span className="q-state q-state-stale">SLIP OUT OF DATE</span>}
    </span>
  );
}

/** Names on the left, values on the right, a thin line between rows. */
export function DataList({ children, label }: { children: ReactNode; label?: string }) {
  return (
    <dl className="q-data" aria-label={label}>
      {children}
    </dl>
  );
}

export function DataRow({
  name,
  children,
  note,
}: {
  name: string;
  children: ReactNode;
  note?: ReactNode;
}) {
  return (
    <div className="q-row">
      <dt>{name}</dt>
      <dd>
        {children}
        {note && <span className="q-note">{note}</span>}
      </dd>
    </div>
  );
}

/** An address or hash: shortened, with copy, and an explorer link where the network has one. */
export function HexValue({
  value,
  what,
  href,
}: {
  value: string;
  what: string;
  href?: string | undefined;
}) {
  const [said, setSaid] = useState("");
  return (
    <span className="q-hex">
      <span title={value}>{shorten(value)}</span>
      <Button
        kind="text"
        aria-label={`Copy ${what}`}
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(value);
            setSaid("Copied");
          } catch {
            setSaid(value); // no clipboard here: show it in full so it can be selected
          }
        }}
      >
        Copy
      </Button>
      {href && (
        <a href={href} target="_blank" rel="noreferrer" aria-label={`Open ${what} in the explorer`}>
          Explorer
        </a>
      )}
      <span role="status" className="q-said">
        {said}
      </span>
    </span>
  );
}

const NOTICE_WORD = { info: "Note", warning: "Attention", error: "Problem" } as const;

/** Something the reader must know. The word carries the meaning; the colour repeats it. */
export function Notice({
  kind = "info",
  children,
  ...rest
}: {
  kind?: keyof typeof NOTICE_WORD;
  children: ReactNode;
  role?: "alert" | "status";
}) {
  return (
    <div className={`q-notice q-notice-${kind}`} {...rest}>
      <span className="q-notice-word">{NOTICE_WORD[kind]}</span>
      <div>{children}</div>
    </div>
  );
}

/** One line of a checklist, as a list item: "Passed" or "Failed", then what was checked. */
export function Check({ ok, children }: { ok: boolean; children: ReactNode }) {
  return (
    <li className={`q-check ${ok ? "is-ok" : "is-bad"}`}>
      <span className="q-check-word">{ok ? "Passed" : "Failed"}</span>
      <span>{children}</span>
    </li>
  );
}
