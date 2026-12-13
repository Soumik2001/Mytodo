"use client";

import { useState } from "react";
import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import { selectClass } from "@/components/bits";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { kindLabels, stageColors, type StageKind } from "@/lib/data";
import { useStore, type StageInput } from "@/lib/store";

type Row = StageInput & { key: number };

/** Lets a manager or admin define the team's board: add, rename, recolour, reorder and remove stages. */
export function StageEditor({ onClose }: { onClose: () => void }) {
  const { stages, tasks, saveStages } = useStore();
  const [rows, setRows] = useState<Row[]>(() => stages.map((s) => ({ key: s.id, id: s.id, name: s.name, color: s.color, kind: s.kind })));
  const [saving, setSaving] = useState(false);

  const change = (key: number, patch: Partial<Row>) => setRows(rows.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  const move = (index: number, by: number) => {
    const next = [...rows];
    [next[index], next[index + by]] = [next[index + by], next[index]];
    setRows(next);
  };
  const tasksIn = (row: Row) => (row.id ? tasks.filter((t) => t.stageId === row.id).length : 0);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    const ok = await saveStages(rows.map(({ id, name, color, kind }) => ({ id, name: name.trim(), color, kind })));
    setSaving(false);
    if (ok) onClose();
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-2xl">
        <form onSubmit={save} className="grid gap-4">
          <DialogHeader>
            <DialogTitle>Board stages</DialogTitle>
            <DialogDescription>
              These are the columns of your task board, left to right. Name them to match how your team works.
              The type tells the app what a stage means: new tasks start in the first “{kindLabels.todo}” stage,
              “{kindLabels.review}” stages appear in your review list, and “{kindLabels.done}” stages no longer count as open.
            </DialogDescription>
          </DialogHeader>

          <ol className="grid gap-2">
            {rows.map((row, i) => {
              const count = tasksIn(row);
              return (
                <li key={row.key} className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2 rounded-lg border p-2 sm:grid-cols-[auto_minmax(0,1.3fr)_minmax(0,1fr)_auto]">
                  <label className="relative flex size-9 shrink-0 items-center justify-center rounded-md border" title="Colour">
                    <span aria-hidden className={cn("size-4 rounded-full", stageColors[row.color])} />
                    <select
                      aria-label={`Colour of ${row.name || "new stage"}`}
                      value={row.color}
                      onChange={(e) => change(row.key, { color: e.target.value })}
                      className="absolute inset-0 cursor-pointer opacity-0"
                    >
                      {Object.keys(stageColors).map((c) => (
                        <option key={c} value={c}>
                          {c[0].toUpperCase() + c.slice(1)}
                        </option>
                      ))}
                    </select>
                  </label>
                  <Input
                    aria-label={`Name of stage ${i + 1}`}
                    value={row.name}
                    onChange={(e) => change(row.key, { name: e.target.value })}
                    placeholder="Stage name"
                    required
                    maxLength={60}
                    className="h-9"
                  />
                  <select
                    aria-label={`Type of ${row.name || "new stage"}`}
                    value={row.kind}
                    onChange={(e) => change(row.key, { kind: e.target.value as StageKind })}
                    className={cn(selectClass, "max-sm:order-last max-sm:col-span-3")}
                  >
                    {(Object.keys(kindLabels) as StageKind[]).map((k) => (
                      <option key={k} value={k}>
                        {kindLabels[k]}
                      </option>
                    ))}
                  </select>
                  <div className="flex">
                    <Button type="button" variant="ghost" size="icon" className="size-9" aria-label={`Move ${row.name} left on the board`} disabled={i === 0} onClick={() => move(i, -1)}>
                      <ArrowUp />
                    </Button>
                    <Button type="button" variant="ghost" size="icon" className="size-9" aria-label={`Move ${row.name} right on the board`} disabled={i === rows.length - 1} onClick={() => move(i, 1)}>
                      <ArrowDown />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="size-9"
                      aria-label={`Remove ${row.name}`}
                      // A stage with tasks in it cannot be removed; the API refuses too.
                      disabled={count > 0 || rows.length === 1}
                      title={count > 0 ? `${count} ${count === 1 ? "task is" : "tasks are"} in this stage. Move them first.` : "Remove this stage"}
                      onClick={() => setRows(rows.filter((r) => r.key !== row.key))}
                    >
                      <Trash2 />
                    </Button>
                  </div>
                </li>
              );
            })}
          </ol>

          <div>
            <Button
              type="button"
              variant="outline"
              disabled={rows.length >= 12}
              // Negative keys mark rows that are not saved yet.
              onClick={() => setRows([...rows, { key: -Date.now(), name: "", color: "sky", kind: "active" }])}
            >
              <Plus />
              Add stage
            </Button>
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? "Saving…" : "Save stages"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
