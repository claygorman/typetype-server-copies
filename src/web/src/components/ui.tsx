import type { ReactNode } from "react";

export const Card = ({
  children,
  className = "",
}: {
  children: ReactNode;
  className?: string;
}) => (
  <section
    className={`border-line bg-card flex flex-col gap-4 rounded-xl border px-6 py-5 ${className}`}
  >
    {children}
  </section>
);

export const CardTitle = ({
  title,
  hint,
  action,
}: {
  title: string;
  hint?: ReactNode;
  action?: ReactNode;
}) => (
  <div className="flex items-start justify-between gap-4">
    <div>
      <h2 className="m-0 text-[15px] font-semibold">{title}</h2>

      {hint && (
        <p className="text-muted mt-1.5 mb-0 max-w-[620px] text-[13px] leading-normal">
          {hint}
        </p>
      )}
    </div>

    {action}
  </div>
);

export const Switch = ({
  on,
  onChange,
  label,
  disabled = false,
}: {
  on: boolean;
  onChange: (on: boolean) => void;
  label: string;
  disabled?: boolean;
}) => (
  <button
    type="button"
    role="switch"
    aria-checked={on}
    aria-label={label}
    disabled={disabled}
    onClick={() => onChange(!on)}
    className={`flex h-[26px] w-11 shrink-0 cursor-pointer items-center rounded-full border-0 p-[3px] transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
      on ? "bg-accent justify-end" : "justify-start bg-[#3a3a40]"
    }`}
  >
    <span className="block h-5 w-5 rounded-full bg-white" />
  </button>
);

/** Small yellow "!" (or a count) that says something here needs the admin. */
export const WarnBadge = ({
  count,
  title,
}: {
  count?: number;
  title: string;
}) => (
  <span
    title={title}
    aria-label={title}
    className="bg-warn/15 text-warn border-warn/40 ml-2 inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-full border px-1.5 text-[11px] leading-none font-semibold"
  >
    {count ?? "!"}
  </span>
);

export const Segmented = <T extends string>({
  value,
  options,
  onChange,
  label,
}: {
  value: T;
  options: { value: T; label: string; badge?: number; badgeTitle?: string }[];
  onChange: (v: T) => void;
  label: string;
}) => (
  <div
    role="radiogroup"
    aria-label={label}
    className="border-line bg-field flex w-fit flex-wrap gap-1 rounded-[10px] border p-1"
  >
    {options.map((o) => (
      <button
        key={o.value}
        type="button"
        role="radio"
        aria-checked={value === o.value}
        onClick={() => onChange(o.value)}
        className={`cursor-pointer rounded-[7px] border-0 px-3.5 py-2 text-[13px] ${
          value === o.value
            ? "text-fg bg-[#26262c]"
            : "text-muted hover:text-fg bg-transparent"
        }`}
      >
        {o.label}
        {o.badge ? (
          <WarnBadge
            count={o.badge}
            title={o.badgeTitle ?? `${o.badge} need attention`}
          />
        ) : null}
      </button>
    ))}
  </div>
);

export const Field = ({
  label,
  hint,
  children,
  htmlFor,
}: {
  label: string;
  hint?: string;
  children: ReactNode;
  htmlFor?: string;
}) => (
  <div className="flex flex-col gap-1.5">
    <label htmlFor={htmlFor} className="text-muted text-xs">
      {label}
    </label>

    {children}

    {hint && <span className="text-soft text-xs">{hint}</span>}
  </div>
);

export const inputClass =
  "rounded-lg border border-line bg-field px-2.5 py-2 text-sm text-fg outline-none focus:border-accent";

export const Button = ({
  children,
  onClick,
  kind = "plain",
  disabled = false,
  type = "button",
}: {
  children: ReactNode;
  onClick?: () => void;
  kind?: "plain" | "primary" | "danger";
  disabled?: boolean;
  type?: "button" | "submit";
}) => {
  const look = {
    plain: "border-line bg-field text-fg hover:bg-[#1d1d23]",
    primary: "border-accent bg-accent text-white hover:brightness-110",
    danger: "border-line bg-transparent text-bad hover:bg-bad/10",
  }[kind];

  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled}
      className={`cursor-pointer rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${look}`}
    >
      {children}
    </button>
  );
};

const clamp = (n: number) => Math.max(0, Math.min(100, n));

/** Tone for a usage bar with a limit: amber within 5 points of it, red past it. */
export const limitTone = (
  percent: number,
  limit: number | null | undefined,
): "accent" | "warn" | "bad" =>
  limit == null
    ? percent > 85
      ? "warn"
      : "accent"
    : percent >= limit
      ? "bad"
      : percent >= limit - 5
        ? "warn"
        : "accent";

export const Bar = ({
  percent,
  tone = "accent",
  marker,
  markerTitle,
}: {
  percent: number;
  tone?: "accent" | "warn" | "bad";
  /** Optional limit, drawn as a thin vertical line across the bar. */
  marker?: number | null;
  markerTitle?: string;
}) => (
  <div className="relative py-1">
    <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#26262c]">
      <div
        className={`h-full rounded-full ${tone === "bad" ? "bg-bad" : tone === "warn" ? "bg-warn" : "bg-accent"}`}
        style={{ width: `${clamp(percent)}%` }}
      />
    </div>

    {marker != null && (
      <div
        title={markerTitle}
        aria-label={markerTitle}
        className="bg-warn absolute top-0 bottom-0 w-0.5 -translate-x-1/2 rounded-full"
        style={{ left: `${clamp(marker)}%` }}
      />
    )}
  </div>
);

export const Badge = ({
  children,
  tone = "plain",
}: {
  children: ReactNode;
  tone?: "plain" | "good" | "warn" | "bad";
}) => {
  const look = {
    plain: "bg-[#1d1d23] text-muted",
    good: "bg-good/10 text-good",
    warn: "bg-warn/10 text-warn",
    bad: "bg-bad/10 text-bad",
  }[tone];

  return (
    <span
      className={`rounded-md px-2 py-0.5 text-[11px] font-medium whitespace-nowrap ${look}`}
    >
      {children}
    </span>
  );
};

export const Pager = ({
  page,
  pageSize,
  total,
  onPage,
  noun,
}: {
  page: number;
  pageSize: number;
  total: number;
  onPage: (p: number) => void;
  noun: string;
}) => {
  if (total === 0) return null;

  const first = (page - 1) * pageSize + 1;
  const last = Math.min(total, page * pageSize);
  const pages = Math.max(1, Math.ceil(total / pageSize));

  return (
    <div className="text-soft flex items-center justify-between gap-3 text-xs">
      <span>
        {first}–{last} of {total.toLocaleString()} {noun}
      </span>

      {pages > 1 && (
        <div className="flex gap-1.5">
          <Button onClick={() => onPage(page - 1)} disabled={page <= 1}>
            Previous
          </Button>

          <Button onClick={() => onPage(page + 1)} disabled={page >= pages}>
            Next
          </Button>
        </div>
      )}
    </div>
  );
};

export const Th = ({
  children,
  className = "",
}: {
  children?: ReactNode;
  className?: string;
}) => (
  <th
    className={`border-line text-soft border-b px-3 py-2 text-left text-xs font-medium ${className}`}
  >
    {children}
  </th>
);

export const Td = ({
  children,
  className = "",
}: {
  children?: ReactNode;
  className?: string;
}) => (
  <td
    className={`border-line border-b px-3 py-2.5 align-middle text-[13px] ${className}`}
  >
    {children}
  </td>
);

export const Empty = ({ children }: { children: ReactNode }) => (
  <p className="text-soft m-0 py-6 text-center text-[13px]">{children}</p>
);
