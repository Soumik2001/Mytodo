"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { LogoMark } from "@/components/logo";
import { PasswordInput } from "@/components/password-input";
import { ThemeToggle } from "@/components/theme-toggle";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { api } from "@/lib/api";

export default function LoginPage() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  // Set once the password is accepted for an account with two-factor on: the form then asks for a code.
  const [needsCode, setNeedsCode] = useState(false);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setBusy(true);
    try {
      const result = await api<{ twoFactor?: boolean }>("/auth/login", {
        method: "POST",
        body: { email: f.get("email"), password: f.get("password"), code: f.get("code") ?? undefined },
      });
      if (result.twoFactor) {
        setNeedsCode(true);
        setBusy(false);
        return;
      }
      toast.success("Signed in. Welcome back.");
      router.replace("/");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not sign in");
      setBusy(false);
    }
  }

  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-6 p-4">
      <div className="absolute top-4 right-4">
        <ThemeToggle />
      </div>
      <LogoMark className="size-12" />
      <form onSubmit={submit} className="grid w-full max-w-sm gap-4 rounded-xl border bg-card p-6 shadow-xs">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">Sign in</h1>
          <p className="mt-1 text-muted-foreground">Use the email your manager invited you with.</p>
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="email">Email</Label>
          <Input id="email" name="email" type="email" autoComplete="username" required autoFocus className="h-10" />
        </div>
        <div className="grid gap-1.5">
          <div className="flex items-center justify-between">
            <Label htmlFor="password">Password</Label>
            <Dialog>
              <DialogTrigger className="text-sm font-medium text-primary underline-offset-4 hover:underline">
                Forgot password?
              </DialogTrigger>
              <DialogContent className="sm:max-w-sm">
                <DialogHeader>
                  <DialogTitle>Forgot your password?</DialogTitle>
                  <DialogDescription>
                    Ask your team manager for a reset link. They create it from the Teams page and send it
                    to you. The link lets you choose a new password and works once, for 24 hours.
                  </DialogDescription>
                </DialogHeader>
                <p className="text-muted-foreground">
                  If you are the manager, run <code className="font-mono text-foreground">npm run reset-link</code>{" "}
                  with your email on the computer that hosts Mytodo.
                </p>
              </DialogContent>
            </Dialog>
          </div>
          <PasswordInput id="password" name="password" autoComplete="current-password" required />
        </div>
        {needsCode && (
          <div className="grid gap-1.5">
            <Label htmlFor="code">Two-factor code</Label>
            <Input
              id="code"
              name="code"
              inputMode="numeric"
              autoComplete="one-time-code"
              required
              autoFocus
              className="h-10"
            />
            <p className="text-xs text-muted-foreground">
              The 6-digit code from your authenticator app, or one of your recovery codes.
            </p>
          </div>
        )}
        <Button type="submit" className="h-10" disabled={busy}>
          {busy ? "Signing in…" : needsCode ? "Verify and sign in" : "Sign in"}
        </Button>
      </form>
    </div>
  );
}
