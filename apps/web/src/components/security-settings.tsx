"use client";

import { useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import { toast } from "sonner";
import { Panel } from "@/components/bits";
import { PasswordInput } from "@/components/password-input";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { api } from "@/lib/api";
import { useStore } from "@/lib/store";

type Open = "email" | "password" | "2fa-on" | "2fa-off" | null;

/** Email, password and two-factor sign-in for the signed-in user. */
export function SecuritySettings() {
  const { me, reload } = useStore();
  const [open, setOpen] = useState<Open>(null);
  const [busy, setBusy] = useState(false);
  const [setup, setSetup] = useState<{
    secret: string;
    otpauthUrl: string;
  } | null>(null);
  const [recoveryCodes, setRecoveryCodes] = useState<string[] | null>(null);

  const close = () => {
    setOpen(null);
    setSetup(null);
    setRecoveryCodes(null);
  };

  // Runs one request from a dialog form: toast the result, reload on success.
  async function run(
    work: () => Promise<unknown>,
    done: string,
    thenClose = true,
  ) {
    setBusy(true);
    try {
      await work();
      toast.success(done);
      await reload();
      if (thenClose) close();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "That did not work");
    }
    setBusy(false);
  }

  async function startTwoFactor() {
    setOpen("2fa-on");
    try {
      setSetup(await api("/auth/2fa/setup", { method: "POST" }));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not start the setup");
      close();
    }
  }

  const fields = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    return new FormData(e.currentTarget);
  };

  return (
    <Panel title="Sign-in and security">
      <ul className="divide-y">
        <li className="flex flex-wrap items-center justify-between gap-3 p-4">
          <div className="min-w-0">
            <p className="font-medium">Email</p>
            <p className="truncate text-muted-foreground">{me.email}</p>
          </div>
          <Button
            variant="outline"
            className="h-9 max-md:h-10"
            onClick={() => setOpen("email")}
          >
            Change email
          </Button>
        </li>
        <li className="flex flex-wrap items-center justify-between gap-3 p-4">
          <div>
            <p className="font-medium">Password</p>
            <p className="text-muted-foreground">
              Changing it signs you out on your other devices.
            </p>
          </div>
          <Button
            variant="outline"
            className="h-9 max-md:h-10"
            onClick={() => setOpen("password")}
          >
            Change password
          </Button>
        </li>
        <li className="flex flex-wrap items-center justify-between gap-3 p-4">
          <div className="min-w-0 flex-1 basis-64">
            <p className="font-medium">
              Two-factor sign-in: {me.twoFactor ? "on" : "off"}
            </p>
            <p className="text-muted-foreground">
              {me.twoFactor
                ? "Signing in needs your password and a code from your authenticator app."
                : "Add a second step: a 6-digit code from an authenticator app on your phone."}
            </p>
          </div>
          {me.twoFactor ? (
            <Button
              variant="outline"
              className="h-9 max-md:h-10"
              onClick={() => setOpen("2fa-off")}
            >
              Turn off
            </Button>
          ) : (
            <Button className="h-9 max-md:h-10" onClick={startTwoFactor}>
              Turn on
            </Button>
          )}
        </li>
      </ul>

      <Dialog open={open === "email"} onOpenChange={(o) => !o && close()}>
        <DialogContent className="sm:max-w-sm">
          <form
            className="grid gap-4"
            onSubmit={(e) => {
              const f = fields(e);
              run(
                () =>
                  api("/auth/me/email", {
                    method: "POST",
                    body: {
                      email: f.get("email"),
                      password: f.get("password"),
                    },
                  }),
                "Email changed. Use the new one to sign in.",
              );
            }}
          >
            <DialogHeader>
              <DialogTitle>Change email</DialogTitle>
              <DialogDescription>
                This is the email you sign in with.
              </DialogDescription>
            </DialogHeader>
            <div className="grid gap-1.5">
              <Label htmlFor="new-email">New email</Label>
              <Input
                id="new-email"
                name="email"
                type="email"
                required
                autoFocus
                className="h-10"
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="email-password">Current password</Label>
              <PasswordInput
                id="email-password"
                name="password"
                autoComplete="current-password"
                required
              />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={close}>
                Cancel
              </Button>
              <Button type="submit" disabled={busy}>
                Save email
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={open === "password"} onOpenChange={(o) => !o && close()}>
        <DialogContent className="sm:max-w-sm">
          <form
            className="grid gap-4"
            onSubmit={(e) => {
              const f = fields(e);
              if (f.get("newPassword") !== f.get("confirm")) {
                toast.error("The two new passwords do not match");
                return;
              }
              run(
                () =>
                  api("/auth/me/password", {
                    method: "POST",
                    body: {
                      currentPassword: f.get("currentPassword"),
                      newPassword: f.get("newPassword"),
                    },
                  }),
                "Password changed",
              );
            }}
          >
            <DialogHeader>
              <DialogTitle>Change password</DialogTitle>
              <DialogDescription>At least 8 characters.</DialogDescription>
            </DialogHeader>
            <div className="grid gap-1.5">
              <Label htmlFor="current-password">Current password</Label>
              <PasswordInput
                id="current-password"
                name="currentPassword"
                autoComplete="current-password"
                required
                autoFocus
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="new-password">New password</Label>
              <PasswordInput
                id="new-password"
                name="newPassword"
                autoComplete="new-password"
                minLength={8}
                required
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="confirm-password">New password again</Label>
              <PasswordInput
                id="confirm-password"
                name="confirm"
                autoComplete="new-password"
                minLength={8}
                required
              />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={close}>
                Cancel
              </Button>
              <Button type="submit" disabled={busy}>
                Save password
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={open === "2fa-on"} onOpenChange={(o) => !o && close()}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-sm">
          {recoveryCodes ? (
            <div className="grid gap-4">
              <DialogHeader>
                <DialogTitle>Save your recovery codes</DialogTitle>
                <DialogDescription>
                  Two-factor sign-in is on. If you lose your phone, each of
                  these codes signs you in once. They are shown only now, so
                  keep them somewhere safe.
                </DialogDescription>
              </DialogHeader>
              <ul className="grid grid-cols-2 gap-2 rounded-lg bg-muted p-3 font-mono">
                {recoveryCodes.map((code) => (
                  <li key={code}>{code}</li>
                ))}
              </ul>
              <DialogFooter>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() =>
                    navigator.clipboard
                      .writeText(recoveryCodes.join("\n"))
                      .then(
                        () => toast.success("Recovery codes copied"),
                        () =>
                          toast.error(
                            "Could not copy. Select the codes and copy them by hand.",
                          ),
                      )
                  }
                >
                  Copy codes
                </Button>
                <Button type="button" onClick={close}>
                  I saved them
                </Button>
              </DialogFooter>
            </div>
          ) : (
            <form
              className="grid gap-4"
              onSubmit={(e) => {
                const f = fields(e);
                run(
                  async () => {
                    const r = await api<{ recoveryCodes: string[] }>(
                      "/auth/2fa/enable",
                      {
                        method: "POST",
                        body: { code: f.get("code") },
                      },
                    );
                    setRecoveryCodes(r.recoveryCodes);
                  },
                  "Two-factor sign-in is on",
                  false,
                );
              }}
            >
              <DialogHeader>
                <DialogTitle>Turn on two-factor sign-in</DialogTitle>
                <DialogDescription>
                  Scan this with an authenticator app (Google Authenticator,
                  Microsoft Authenticator, Authy), then enter the 6-digit code
                  it shows.
                </DialogDescription>
              </DialogHeader>
              {setup ? (
                <>
                  <div className="mx-auto rounded-lg bg-white p-3">
                    <QRCodeSVG
                      value={setup.otpauthUrl}
                      size={176}
                      title="QR code for your authenticator app"
                    />
                  </div>
                  <p className="text-muted-foreground">
                    Cannot scan? Enter this key in the app by hand:
                    <span className="mt-1 block font-mono break-all text-foreground select-all">
                      {setup.secret}
                    </span>
                  </p>
                  <div className="grid gap-1.5">
                    <Label htmlFor="setup-code">Code from the app</Label>
                    <Input
                      id="setup-code"
                      name="code"
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      pattern="[0-9 ]{6,7}"
                      required
                      autoFocus
                      className="h-10"
                    />
                  </div>
                </>
              ) : (
                <p className="text-muted-foreground">Preparing…</p>
              )}
              <DialogFooter>
                <Button type="button" variant="outline" onClick={close}>
                  Cancel
                </Button>
                <Button type="submit" disabled={busy || !setup}>
                  Verify and turn on
                </Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={open === "2fa-off"} onOpenChange={(o) => !o && close()}>
        <DialogContent className="sm:max-w-sm">
          <form
            className="grid gap-4"
            onSubmit={(e) => {
              const f = fields(e);
              run(
                () =>
                  api("/auth/2fa/disable", {
                    method: "POST",
                    body: { password: f.get("password") },
                  }),
                "Two-factor sign-in is off",
              );
            }}
          >
            <DialogHeader>
              <DialogTitle>Turn off two-factor sign-in</DialogTitle>
              <DialogDescription>
                Signing in will need only your password again.
              </DialogDescription>
            </DialogHeader>
            <div className="grid gap-1.5">
              <Label htmlFor="off-password">Current password</Label>
              <PasswordInput
                id="off-password"
                name="password"
                autoComplete="current-password"
                required
                autoFocus
              />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={close}>
                Cancel
              </Button>
              <Button type="submit" disabled={busy}>
                Turn off
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </Panel>
  );
}
