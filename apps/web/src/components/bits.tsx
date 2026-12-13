import { cn } from "@/lib/utils";
import {
  initials,
  priorities,
  statuses,
  type Member,
  type Priority,
  type Status,
} from "@/lib/data";

export const selectClass =
  "h-9 rounded-lg border border-input bg-card px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50";

export function MemberAvatar({
  member,
  size = "md",
  showStatus = false,
}: {
  member: Pick<Member, "name" | "tint" | "online" | "avatar">;
  size?: "sm" | "md" | "lg";
  showStatus?: boolean;
}) {
  return (
    <span className="relative inline-flex shrink-0">
      {member.avatar ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={member.avatar}
          alt=""
          className={cn(
            "rounded-full object-cover",
            size === "sm" && "size-6",
            size === "md" && "size-8",
            size === "lg" && "size-10"
          )}
        />
      ) : (
        <span
          aria-hidden
          className={cn(
            "inline-flex items-center justify-center rounded-full font-semibold",
            size === "sm" && "size-6 text-[10px]",
            size === "md" && "size-8 text-xs",
            size === "lg" && "size-10 text-sm",
            member.tint
          )}
        >
          {initials(member.name)}
        </span>
      )}
      {showStatus && (
        <span
          title={member.online ? "Online" : "Offline"}
          className={cn(
            "absolute -right-0.5 -bottom-0.5 size-2.5 rounded-full ring-2 ring-card",
            member.online ? "bg-emerald-500" : "bg-zinc-400"
          )}
        />
      )}
    </span>
  );
}

function Pill({ dot, children }: { dot: string; children: React.ReactNode }) {
  return (
    <span className="inline-flex h-6 items-center gap-1.5 rounded-full border bg-card px-2 text-xs font-medium whitespace-nowrap">
      <span aria-hidden className={cn("size-2 rounded-full", dot)} />
      {children}
    </span>
  );
}

export function PriorityBadge({ priority }: { priority: Priority }) {
  const p = priorities.find((x) => x.key === priority)!;
  return <Pill dot={p.bg}>{p.label}</Pill>;
}

export function StatusBadge({ status }: { status: Status }) {
  const s = statuses.find((x) => x.key === status)!;
  return <Pill dot={s.dot}>{s.label}</Pill>;
}

export function PageHeader({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children?: React.ReactNode;
}) {
  return (
    <div className="mb-6 flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
        {description && <p className="mt-1 text-muted-foreground">{description}</p>}
      </div>
      {children && <div className="flex items-center gap-2">{children}</div>}
    </div>
  );
}

export function Panel({
  title,
  action,
  className,
  children,
}: {
  title?: string;
  action?: React.ReactNode;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <section className={cn("rounded-xl border bg-card shadow-xs", className)}>
      {title && (
        <div className="flex min-h-12 items-center justify-between gap-3 border-b px-4 py-2">
          <h2 className="font-semibold">{title}</h2>
          {action}
        </div>
      )}
      {children}
    </section>
  );
}
