"use client";

import { useRef, useState } from "react";
import { LogOut, Trash2, Upload } from "lucide-react";
import { AvatarCropper } from "@/components/avatar-cropper";
import { MemberAvatar, PageHeader, Panel } from "@/components/bits";
import { NotifySettings } from "@/components/notify-settings";
import { PushSettings } from "@/components/push-settings";
import { SecuritySettings } from "@/components/security-settings";
import { ThemeToggle } from "@/components/theme-toggle";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { roleLabels } from "@/lib/data";
import { useStore } from "@/lib/store";

export default function SettingsPage() {
  const { me, saveProfile, signOut, setAvatar, removeAvatar } = useStore();
  const photoInput = useRef<HTMLInputElement>(null);
  const [photoToCrop, setPhotoToCrop] = useState<string | null>(null); // object URL of the chosen picture
  const closeCropper = () => {
    if (photoToCrop) URL.revokeObjectURL(photoToCrop);
    setPhotoToCrop(null);
  };
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setBusy(true);
    await saveProfile({
      name: String(f.get("name")),
      jobTitle: String(f.get("jobTitle")),
      phone: String(f.get("phone")),
      bio: String(f.get("bio")),
    });
    setBusy(false);
  }

  return (
    <>
      {photoToCrop && (
        <AvatarCropper
          src={photoToCrop}
          onCancel={closeCropper}
          onSave={(cropped) => {
            closeCropper();
            setAvatar(cropped);
          }}
        />
      )}
      <PageHeader title="Settings" description="Your profile, sign-in, notifications and appearance." />

      <div className="grid max-w-3xl gap-6">
        <Panel title="Profile">
          <form className="grid gap-4 p-4" onSubmit={submit}>
            <div className="flex items-center gap-4">
              {me.avatar ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={me.avatar} alt="Your profile photo" className="size-16 rounded-full object-cover" />
              ) : (
                <span className="scale-[1.6] p-3">
                  <MemberAvatar member={{ name: me.name, tint: "bg-primary-soft text-primary", online: true }} size="lg" />
                </span>
              )}
              <div className="min-w-0">
                <p className="truncate font-medium">{me.email}</p>
                <p className="text-muted-foreground">
                  {roleLabels[me.role]} of {me.teamName}
                </p>
                <div className="mt-2 flex flex-wrap gap-2">
                  <input
                    ref={photoInput}
                    type="file"
                    accept="image/png,image/jpeg,image/gif,image/webp,image/avif"
                    className="hidden"
                    onChange={(e) => {
                      const photo = e.target.files?.[0];
                      if (photo) setPhotoToCrop(URL.createObjectURL(photo));
                      e.target.value = "";
                    }}
                  />
                  <Button type="button" variant="outline" className="max-md:h-10" onClick={() => photoInput.current?.click()}>
                    <Upload />
                    {me.avatar ? "Change photo" : "Add photo"}
                  </Button>
                  {me.avatar && (
                    <Button type="button" variant="ghost" className="max-md:h-10" onClick={removeAvatar}>
                      <Trash2 />
                      Remove photo
                    </Button>
                  )}
                </div>
              </div>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="grid gap-1.5">
                <Label htmlFor="name">Name</Label>
                <Input id="name" name="name" defaultValue={me.name} required maxLength={120} className="h-9" />
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="jobTitle">Job title</Label>
                <Input id="jobTitle" name="jobTitle" defaultValue={me.jobTitle} maxLength={120} className="h-9" />
              </div>
              <div className="grid gap-1.5 sm:col-span-2">
                <Label htmlFor="phone">Phone</Label>
                <Input id="phone" name="phone" type="tel" defaultValue={me.phone} maxLength={40} className="h-9" />
              </div>
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="bio">Bio</Label>
              <Textarea id="bio" name="bio" defaultValue={me.bio} maxLength={2000} />
            </div>
            <div>
              <Button type="submit" className="h-9 max-md:h-10" disabled={busy}>
                {busy ? "Saving…" : "Save changes"}
              </Button>
            </div>
          </form>
        </Panel>

        <SecuritySettings />

        <NotifySettings />

        <PushSettings />

        <Panel title="Appearance">
          <div className="flex items-center justify-between gap-4 p-4">
            <div>
              <p className="font-medium">Dark mode</p>
              <p className="text-muted-foreground">Follows your system until you switch it here.</p>
            </div>
            <ThemeToggle />
          </div>
        </Panel>

        <Panel title="Account">
          <div className="flex items-center justify-between gap-4 p-4">
            <p className="text-muted-foreground">Sign out of Mytodo on this device.</p>
            <Button variant="outline" className="h-9 max-md:h-10" onClick={signOut}>
              <LogOut />
              Sign out
            </Button>
          </div>
        </Panel>
      </div>
    </>
  );
}
