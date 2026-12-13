"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { LogoMark } from "@/components/logo";
import { PasswordInput } from "@/components/password-input";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { api } from "@/lib/api";

export function ResetPasswordForm({ token }: { token: string }) {
  const router = useRouter();
  // undefined while checking the link, then the person's name, or null if the link is no good.
  const [name, setName] = useState<string | null | undefined>(undefined);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api<{ name: string }>("/auth/reset-password/check", { method: "POST", body: { token } })
      .then((r) => setName(r.name))
      .catch(() => setName(null));
  }, [token]);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    if (f.get("newPassword") !== f.get("confirm")) {
      toast.error("The two passwords do not match");
      return;
    }
    setBusy(true);
    try {
      await api("/auth/reset-password", { method: "POST", body: { token, newPassword: f.get("newPassword") } });
      toast.success("Password saved. Sign in with your new password.");
      router.replace("/login");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not save the password");
      setBusy(false);
    }
  }

  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-6 p-4">
      <LogoMark className="size-12" />
      <div className="w-full max-w-sm rounded-xl border bg-card p-6 shadow-xs">
        {name === undefined && <p className="text-muted-foreground">Checking the link…</p>}
        {name === null && (
          <div className="grid gap-3">
            <h1 className="text-xl font-semibold tracking-tight">This link no longer works</h1>
            <p className="text-muted-foreground">
              It has expired or was already used. Ask your manager for a new reset link.
            </p>
            <Link href="/login" className="font-medium text-primary underline-offset-4 hover:underline">
              Back to sign in
            </Link>
          </div>
        )}
        {name && (
          <form onSubmit={submit} className="grid gap-4">
            <div>
              <h1 className="text-xl font-semibold tracking-tight">Choose a new password</h1>
              <p className="mt-1 text-muted-foreground">
                For {name}. This signs you out everywhere and turns two-factor off.
              </p>
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="newPassword">New password</Label>
              <PasswordInput id="newPassword" name="newPassword" autoComplete="new-password" minLength={8} required autoFocus />
              <p className="text-xs text-muted-foreground">At least 8 characters.</p>
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="confirm">New password again</Label>
              <PasswordInput id="confirm" name="confirm" autoComplete="new-password" minLength={8} required />
            </div>
            <Button type="submit" className="h-10" disabled={busy}>
              {busy ? "Saving…" : "Save password"}
            </Button>
          </form>
        )}
      </div>
    </div>
  );
}
