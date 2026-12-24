"use client";

import { useId, useState, type ComponentProps, type ReactNode } from "react";
import Icon, { type IconName } from "./icons";

const CONTROL =
  "h-10 w-full rounded-lg border border-field/60 bg-page px-3 text-sm text-ink transition-colors placeholder:text-muted hover:border-field disabled:opacity-60";

const BUTTONS = {
  primary: "bg-accent font-medium text-on-accent hover:bg-accent-hover",
  secondary: "border border-field/60 bg-page text-ink hover:bg-surface",
  script: "bg-ink font-medium text-page hover:bg-ink/85",
  quiet: "text-muted hover:bg-surface hover:text-ink",
};

export function Button({
  look = "secondary",
  icon,
  className = "",
  children,
  ...props
}: ComponentProps<"button"> & { look?: keyof typeof BUTTONS; icon?: IconName }) {
  return (
    <button
      type="button"
      className={`inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-lg px-4 text-sm whitespace-nowrap transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${BUTTONS[look]} ${className}`}
      {...props}
    >
      {icon && <Icon name={icon} />}
      {children}
    </button>
  );
}

export function IconButton({
  icon,
  label,
  className = "",
  ...props
}: ComponentProps<"button"> & { icon: IconName; label: string }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className={`inline-flex size-9 shrink-0 items-center justify-center rounded-lg text-muted transition-colors hover:bg-surface hover:text-ink disabled:opacity-50 ${className}`}
      {...props}
    >
      <Icon name={icon} />
    </button>
  );
}

/** A text button that sits inside a sentence. */
export function LinkButton({ className = "", ...props }: ComponentProps<"button">) {
  return (
    <button
      type="button"
      className={`font-medium text-accent-text underline underline-offset-2 hover:no-underline ${className}`}
      {...props}
    />
  );
}

/** Labels one control. Pass a function to connect a custom control through its id. */
export function Field({
  label,
  hint,
  className = "",
  children,
}: {
  label: string;
  hint?: ReactNode;
  className?: string;
  children: (id: string) => ReactNode;
}) {
  const id = useId();
  return (
    <div className={`min-w-0 ${className}`}>
      <label htmlFor={id} className="mb-1.5 block text-sm font-medium">
        {label}
      </label>
      {children(id)}
      {hint && <p className="mt-1.5 text-sm text-muted">{hint}</p>}
    </div>
  );
}

export function TextInput({ className = "", ...props }: ComponentProps<"input">) {
  return <input spellCheck={false} className={`${CONTROL} ${className}`} {...props} />;
}

/** Keeps what is typed until it is a valid number, then reports it. */
export function NumberInput({
  value,
  min,
  max,
  onChange,
  ...props
}: Omit<ComponentProps<"input">, "value" | "onChange" | "min" | "max"> & {
  value: number;
  min: number;
  max: number;
  onChange: (value: number) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <TextInput
      type="number"
      inputMode="numeric"
      min={min}
      max={max}
      value={draft ?? value}
      onChange={(event) => {
        setDraft(event.target.value);
        const number = Math.round(Number(event.target.value));
        if (event.target.value && number >= min && number <= max) onChange(number);
      }}
      onBlur={() => setDraft(null)}
      {...props}
    />
  );
}

export function SecretInput(props: ComponentProps<"input">) {
  const [visible, setVisible] = useState(false);
  return (
    <div className="relative">
      <TextInput
        {...props}
        type={visible ? "text" : "password"}
        autoComplete="off"
        className="pr-11 font-mono"
      />
      <IconButton
        icon="eye"
        label={visible ? "Hide" : "Show"}
        aria-pressed={visible}
        className="absolute top-0.5 right-0.5"
        onClick={() => setVisible(!visible)}
      />
    </div>
  );
}

export function Select({
  options,
  logo,
  className = "",
  onChange,
  ...props
}: Omit<ComponentProps<"select">, "onChange"> & {
  logo?: ReactNode;
  options: { value: string; label: string; group?: string; disabled?: boolean }[];
  onChange: (value: string) => void;
}) {
  const groups = [...new Set(options.map(({ group }) => group))];
  const optionsIn = (name: string | undefined) =>
    options
      .filter(({ group }) => group === name)
      .map(({ value, label, disabled }) => (
        <option key={value} value={value} disabled={disabled}>
          {label}
        </option>
      ));
  return (
    <div className={`relative ${className}`}>
      {logo && <span className="pointer-events-none absolute top-3 left-3">{logo}</span>}
      <select
        className={`${CONTROL} appearance-none truncate pr-9 ${logo ? "pl-9" : ""}`}
        onChange={(event) => onChange(event.target.value)}
        {...props}
      >
        {groups.map((name) =>
          name ? (
            <optgroup key={name} label={name}>
              {optionsIn(name)}
            </optgroup>
          ) : (
            optionsIn(name)
          ),
        )}
      </select>
      <Icon
        name="chevron"
        className="pointer-events-none absolute top-3 right-3 size-4 text-muted"
      />
    </div>
  );
}

/** Picks one of a few options that are all worth seeing at once. */
export function Segmented<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: { value: T; label: string; note?: string }[];
  onChange: (value: T) => void;
}) {
  const name = useId();
  return (
    <fieldset className="flex w-fit flex-wrap gap-1 rounded-lg bg-surface p-1">
      <legend className="sr-only">{label}</legend>
      {options.map((option) => (
        <label
          key={option.value}
          className="flex h-8 cursor-pointer items-center rounded-md px-3 text-sm text-muted transition-colors hover:text-ink has-checked:bg-page has-checked:font-medium has-checked:text-ink has-checked:shadow-sm has-focus-visible:outline-2 has-focus-visible:outline-accent-text dark:has-checked:bg-line"
        >
          <input
            type="radio"
            name={name}
            className="sr-only"
            checked={option.value === value}
            onChange={() => onChange(option.value)}
          />
          {option.label}
          {option.note && (
            <span className="ml-2 font-normal text-muted">{option.note}</span>
          )}
        </label>
      ))}
    </fieldset>
  );
}

export function Checkbox({
  label,
  ...props
}: Omit<ComponentProps<"input">, "type"> & { label: ReactNode }) {
  return (
    <label className="flex cursor-pointer items-start gap-2.5 text-sm">
      <input
        type="checkbox"
        className="mt-0.5 size-4 shrink-0 cursor-pointer accent-accent"
        {...props}
      />
      <span className="min-w-0 break-words">{label}</span>
    </label>
  );
}

/** Turns something on or off right away. */
export function Switch({
  label,
  hint,
  checked,
  onChange,
}: {
  label: string;
  hint?: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  const id = useId();
  return (
    <label className="flex cursor-pointer items-start gap-3 text-sm">
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-labelledby={`${id}-label`}
        aria-describedby={hint ? `${id}-hint` : undefined}
        onClick={() => onChange(!checked)}
        className="mt-px flex h-5 w-9 shrink-0 items-center rounded-full bg-field p-0.5 transition-colors aria-checked:bg-accent"
      >
        <span
          className={`size-4 rounded-full bg-white shadow-sm transition-transform ${checked ? "translate-x-4" : ""}`}
        />
      </button>
      <span className="min-w-0">
        <span id={`${id}-label`} className="block font-medium">
          {label}
        </span>
        {hint && (
          <span id={`${id}-hint`} className="block text-muted">
            {hint}
          </span>
        )}
      </span>
    </label>
  );
}

const NOTICES = {
  info: "bg-surface text-ink",
  success: "bg-surface text-success",
  error: "bg-danger/6 text-danger",
};

export function Notice({
  tone = "info",
  children,
  action,
}: {
  tone?: keyof typeof NOTICES;
  children: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div
      role={tone === "error" ? "alert" : "status"}
      className={`flex flex-wrap items-center gap-x-4 gap-y-2 rounded-lg px-3.5 py-2.5 text-sm ${NOTICES[tone]}`}
    >
      <div className="flex min-w-0 flex-1 basis-60 items-start gap-2.5">
        <Icon name={tone === "success" ? "check" : "alert"} className="mt-0.5 size-4" />
        <div className="min-w-0 break-words">{children}</div>
      </div>
      {action}
    </div>
  );
}

export function Progress({ value, label }: { value: number; label: string }) {
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(value * 100)}
      className="h-1.5 overflow-hidden rounded-full bg-line"
    >
      <div
        className="h-full origin-left rounded-full bg-accent transition-transform duration-200"
        style={{ transform: `scaleX(${Math.max(value, 0.02)})` }}
      />
    </div>
  );
}

/** Explains something on hover. It is fixed, so a scrolling list does not cut it off. */
export function Tooltip({
  text,
  className = "",
  children,
}: {
  text: string;
  className?: string;
  children: ReactNode;
}) {
  const [place, setPlace] = useState<{ left: number; top: number } | null>(null);
  return (
    <span
      className={className}
      onPointerEnter={(event) => {
        const { left, width, top } = event.currentTarget.getBoundingClientRect();
        // Half of the widest tooltip, plus a margin.
        const edge = 120;
        const center = left + width / 2;
        const max = document.documentElement.clientWidth - edge;
        setPlace({ left: Math.max(edge, Math.min(center, max)), top: top - 5 });
      }}
      onPointerLeave={() => setPlace(null)}
    >
      {children}
      {place && (
        <span
          role="tooltip"
          style={place}
          className="pointer-events-none fixed z-50 w-max max-w-56 -translate-x-1/2 -translate-y-full rounded-md bg-ink px-2.5 py-1.5 text-xs font-normal whitespace-normal text-page"
        >
          {text}
        </span>
      )}
    </span>
  );
}

/** A bar that opens in place, for things most people can leave alone. */
export function Collapsible({
  title,
  note,
  icon,
  isHighlighted,
  onOpen,
  children,
}: {
  title: string;
  /** What is inside, shown on the bar. */
  note?: string;
  icon?: IconName;
  isHighlighted?: boolean;
  onOpen?: () => void;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <div
      className={`rounded-lg border ${isHighlighted ? "border-accent" : "border-line"}`}
    >
      <button
        type="button"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => {
          if (!open) onOpen?.();
          setOpen(!open);
        }}
        className={`flex h-10 w-full items-center gap-2.5 rounded-[7px] px-3 text-sm transition-colors ${
          isHighlighted
            ? "bg-accent-soft font-semibold text-accent-text hover:bg-accent/25"
            : "hover:bg-surface"
        }`}
      >
        {icon && (
          <Icon name={icon} className={`size-4 ${isHighlighted ? "" : "text-muted"}`} />
        )}
        <span className="shrink-0">{title}</span>
        <span className="min-w-0 flex-1 truncate text-left font-normal">{note}</span>
        <Icon
          name="chevron"
          className={`size-4 ${isHighlighted ? "" : "text-muted"} ${open ? "rotate-180" : ""}`}
        />
      </button>
      <div id={id} hidden={!open} className="border-t border-line p-4">
        {children}
      </div>
    </div>
  );
}
