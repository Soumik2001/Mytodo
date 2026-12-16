import { cn } from "@/lib/utils";
import {
  initials,
  priorities,
  type Member,
  type Priority,
} from "@/lib/data";

export const selectClass =
  "h-9 rounded-lg border border-input bg-card px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50";

/**
 * A person's photo or initials. A small dot at the corner shows whether they are online (green)
 * or offline (grey) wherever a person appears; pass showStatus={false} to leave it out.
 */
export function MemberAvatar({
  member,
  size = "md",
  showStatus = true,
}: {
  member: Pick<Member, "name" | "tint" | "online" | "avatar">;
  size?: "sm" | "md" | "lg";
  showStatus?: boolean;
}) {
  return (
    // The wrapper has the photo's exact size. Without it, a row that stretches its children made
    // the wrapper taller than the photo, and the status dot slid down below it.
    <span
      className={cn(
        "relative inline-flex shrink-0",
        size === "sm" && "size-6",
        size === "md" && "size-8",
        size === "lg" && "size-10"
      )}
    >
      {member.avatar ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={member.avatar} alt="" className="size-full rounded-full object-cover" />
      ) : (
        <span
          aria-hidden
          className={cn(
            "inline-flex size-full items-center justify-center rounded-full font-semibold",
            size === "sm" && "text-[10px]",
            size === "md" && "text-xs",
            size === "lg" && "text-sm",
            member.tint
          )}
        >
          {initials(member.name)}
        </span>
      )}
      {showStatus && (
        <span
          role="img"
          aria-label={member.online ? "Online" : "Offline"}
          title={member.online ? "Online" : "Offline"}
          className={cn(
            "absolute rounded-full ring-card",
            // The dot is sized to the photo, so it stays readable but does not cover a small one.
            size === "sm" && "-right-px -bottom-px size-2 ring-[1.5px]",
            size === "md" && "-right-0.5 -bottom-0.5 size-2.5 ring-2",
            size === "lg" && "-right-0.5 -bottom-0.5 size-3 ring-2",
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
