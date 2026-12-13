"use client";

import { useEffect, useState } from "react";
import { BellOff, BellRing } from "lucide-react";
import { toast } from "sonner";
import { Panel } from "@/components/bits";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api";
import { disablePush, enablePush, pushState, type PushState } from "@/lib/push";

const explain: Record<PushState, string> = {
  on: "This browser gets a notification for new messages, assigned tasks and reviews, even when Mytodo is not open.",
  off: "Turn this on to be notified on this device when Mytodo is not open.",
  blocked:
    "Notifications are blocked for this site in your browser. Allow them in the site settings (the icon left of the address), then reload.",
  unsupported:
    "This browser cannot receive push notifications here. They need a recent browser and an https or localhost address.",
};

export function PushSettings() {
  const [state, setState] = useState<PushState | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    pushState().then(setState);
  }, []);

  async function run(work: () => Promise<PushState>, done: (next: PushState) => string) {
    setBusy(true);
    try {
      const next = await work();
      setState(next);
      toast[next === "blocked" ? "error" : "success"](done(next));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "That did not work");
    }
    setBusy(false);
  }

  return (
    <Panel title="Push notifications">
      <div className="flex flex-wrap items-center justify-between gap-4 p-4">
        <div className="min-w-0 flex-1 basis-64">
          <p className="font-medium">
            {state === null ? "Checking…" : state === "on" ? "On for this browser" : "Off for this browser"}
          </p>
          <p className="text-muted-foreground">{state ? explain[state] : ""}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {state === "off" && (
            <Button
              className="h-9 max-md:h-10"
              disabled={busy}
              onClick={() =>
                run(enablePush, (s) =>
                  s === "on"
                    ? "Push notifications are on for this browser"
                    : s === "blocked"
                      ? "Notifications were blocked in the browser"
                      : "Notifications were not allowed, so nothing changed"
                )
              }
            >
              <BellRing />
              Turn on
            </Button>
          )}
          {state === "on" && (
            <>
              <Button
                variant="outline"
                className="h-9 max-md:h-10"
                disabled={busy}
                onClick={async () => {
                  const { sent } = await api<{ sent: number }>("/push/test", { method: "POST" });
                  if (sent > 0) toast.success("Test notification sent. It should appear in a moment.");
                  else toast.error("The push service did not accept the test notification");
                }}
              >
                Send a test
              </Button>
              <Button
                variant="ghost"
                className="h-9 max-md:h-10"
                disabled={busy}
                onClick={() =>
                  run(
                    async () => {
                      await disablePush();
                      return "off";
                    },
                    () => "Push notifications are off for this browser"
                  )
                }
              >
                <BellOff />
                Turn off
              </Button>
            </>
          )}
        </div>
      </div>
    </Panel>
  );
}
