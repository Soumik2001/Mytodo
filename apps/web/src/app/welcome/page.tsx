"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { LogoMark } from "@/components/logo";
import { PasswordInput } from "@/components/password-input";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { api, ApiError } from "@/lib/api";

/**
 * First sign-in for someone a manager added: they arrived with the default password and must
 * choose their own before the app opens. The API refuses everything else until they do.
 */
export default function WelcomePage() {
  const router = useRouter();
  const [name, setName] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api<{ name: string; mustChangePassword: boolean }>("/auth/me")
      .then((me) => (me.mustChangePassword ? setName(me.name) : router.replace("/")))
      .catch((e) => router.replace(e instanceof ApiError && e.status === 401 ? "/login" : "/"));
  }, [router]);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    if (f.get("newPassword") !== f.get("confirm")) {
      toast.error("The two passwords do not match");
      return;
    }
    setBusy(true);
    try {
      await api("/auth/me/first-password", { method: "POST", body: { newPassword: f.get("newPassword") } });
      toast.success("Password saved. Welcome to Mytodo.");
      router.replace("/");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not save the password");
      setBusy(false);
    }
  }

  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-6 p-4">
      <LogoMark className="size-12" />
      <div className="w-full max-w-sm rounded-xl border bg-card p-6 shadow-xs">
        {name === null ? (
          <p className="text-muted-foreground">Loading…</p>
        ) : (
          <form onSubmit={submit} className="grid gap-4">
            <div>
              <h1 className="text-xl font-semibold tracking-tight">Welcome, {name.split(" ")[0]}</h1>
              <p className="mt-1 text-muted-foreground">
                You signed in with the starting password your manager gave you. Choose your own to continue.
              </p>
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="newPassword">New password</Label>
              <PasswordInput id="newPassword" name="newPassword" autoComplete="new-password" minLength={8} required autoFocus />
              <p className="text-xs text-muted-foreground">At least 8 characters, and not the starting one.</p>
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="confirm">New password again</Label>
              <PasswordInput id="confirm" name="confirm" autoComplete="new-password" minLength={8} required />
            </div>
            <Button type="submit" className="h-10" disabled={busy}>
              {busy ? "Saving…" : "Save and continue"}
            </Button>
          </form>
        )}
      </div>
    </div>
  );
}
