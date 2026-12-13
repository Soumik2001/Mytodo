"use client";

import { Panel } from "@/components/bits";
import type { NotifyKind } from "@/lib/data";
import { useStore } from "@/lib/store";

const options: { kind: NotifyKind; label: string; managerOnly?: boolean }[] = [
  { kind: "review", label: "A task is submitted for my review", managerOnly: true },
  { kind: "tasks", label: "A task is assigned to me, or my task is moved" },
  { kind: "direct", label: "Someone sends me a direct message" },
  { kind: "team", label: "Someone posts in the team chat" },
];

/** Which events notify this user. A switch applies to the bell list, toasts and push alike. */
export function NotifySettings() {
  const { me, saveNotifyPrefs } = useStore();
  return (
    <Panel title="Notify me when">
      <ul className="divide-y">
        {options
          .filter((o) => !o.managerOnly || me.canManage)
          .map(({ kind, label }) => (
            <li key={kind}>
              <label className="flex min-h-11 cursor-pointer items-center justify-between gap-4 px-4 py-2">
                {label}
                <input
                  type="checkbox"
                  checked={me.notifyPrefs[kind]}
                  onChange={(e) => saveNotifyPrefs({ ...me.notifyPrefs, [kind]: e.target.checked })}
                  className="size-4 accent-primary"
                />
              </label>
            </li>
          ))}
      </ul>
    </Panel>
  );
}
