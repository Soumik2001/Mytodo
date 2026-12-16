"use client";

import { MemberAvatar, PageHeader, Panel } from "@/components/bits";
import { cn } from "@/lib/utils";
import { isOpen, priorities } from "@/lib/data";
import { useStore } from "@/lib/store";

function Bar({ value, max, className }: { value: number; max: number; className?: string }) {
  return (
    <div className="h-2 overflow-hidden rounded-full bg-muted">
      <div
        className={cn("h-full rounded-full bg-primary", className)}
        style={{ width: `${max ? (value / max) * 100 : 0}%` }}
      />
    </div>
  );
}

export default function ReportsPage() {
  const { tasks, members, clients, me } = useStore();
  const open = tasks.filter((t) => isOpen(t.kind));
  const finished = tasks.filter((t) => !isOpen(t.kind));
  const overdue = open.filter((t) => t.due < 0 && t.kind !== "hold");

  // A member only receives their own tasks, so the per-member lists show just them.
  const perMember = members
    .filter((m) => !m.invited && (me.canManage || m.id === me.id))
    .map((m) => ({
      member: m,
      open: open.filter((t) => t.assignee === m.id).length,
      finished: finished.filter((t) => t.assignee === m.id).length,
    }));
  const maxOpen = Math.max(1, ...perMember.map((r) => r.open));
  const maxFinished = Math.max(1, ...perMember.map((r) => r.finished));

  return (
    <>
      <PageHeader
        title="Reports"
        description={`${finished.length} tasks finished, ${open.length} open, ${overdue.length} overdue. Figures follow the task board live.`}
      />

      <div className="grid gap-6 lg:grid-cols-2">
        <Panel title="Open tasks per member">
          <ul className="grid gap-3 p-4">
            {perMember.map(({ member, open }) => (
              <li key={member.id} className="grid grid-cols-[10rem_minmax(0,1fr)_1.5rem] items-center gap-3">
                <span className="flex min-w-0 items-center gap-2">
                  <MemberAvatar member={member} size="sm" />
                  <span className="truncate">{member.name}</span>
                </span>
                <Bar value={open} max={maxOpen} />
                <span className="text-right font-semibold">{open}</span>
              </li>
            ))}
          </ul>
        </Panel>

        <Panel title="Finished tasks per member">
          <ul className="grid gap-3 p-4">
            {perMember.map(({ member, finished }) => (
              <li key={member.id} className="grid grid-cols-[10rem_minmax(0,1fr)_1.5rem] items-center gap-3">
                <span className="flex min-w-0 items-center gap-2">
                  <MemberAvatar member={member} size="sm" />
                  <span className="truncate">{member.name}</span>
                </span>
                <Bar value={finished} max={maxFinished} className="bg-teal-500" />
                <span className="text-right font-semibold">{finished}</span>
              </li>
            ))}
          </ul>
        </Panel>

        <Panel title="Open tasks by priority">
          <ul className="grid gap-3 p-4">
            {priorities.map((p) => {
              const count = open.filter((t) => t.priority === p.key).length;
              return (
                <li key={p.key} className="grid grid-cols-[10rem_minmax(0,1fr)_1.5rem] items-center gap-3">
                  <span>{p.label}</span>
                  <Bar value={count} max={open.length} className={p.bg} />
                  <span className="text-right font-semibold">{count}</span>
                </li>
              );
            })}
          </ul>
        </Panel>

        <Panel title="By client">
          <table className="w-full">
            <thead>
              <tr className="border-b text-left text-muted-foreground">
                <th className="px-4 py-2 font-medium">Client</th>
                <th className="px-4 py-2 text-right font-medium">Open</th>
                <th className="px-4 py-2 text-right font-medium">Finished</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {[...new Set([...clients, ...tasks.map((t) => t.client).filter(Boolean)])].map((c) => (
                <tr key={c}>
                  <td className="px-4 py-2.5 font-medium">{c}</td>
                  <td className="px-4 py-2.5 text-right">
                    {open.filter((t) => t.client === c).length}
                  </td>
                  <td className="px-4 py-2.5 text-right">
                    {finished.filter((t) => t.client === c).length}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Panel>
      </div>
    </>
  );
}
