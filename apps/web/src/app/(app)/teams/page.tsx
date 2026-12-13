"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Columns3, KeyRound, MessageSquare, Pencil, UserMinus, UserPlus } from "lucide-react";
import { toast } from "sonner";
import { MemberAvatar, PageHeader, Panel, selectClass } from "@/components/bits";
import { StageEditor } from "@/components/stage-editor";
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
import { cn } from "@/lib/utils";
import { isOpen, roleLabels, type Role } from "@/lib/data";
import { useStore } from "@/lib/store";

const roles: Role[] = ["admin", "manager", "member"];
const roleHelp: Record<Role, string> = {
  admin: "Everything a manager can do, plus choosing who is an admin.",
  manager: "Sees every task, creates and assigns work, reviews it, and manages members.",
  member: "Sees and works on only the tasks assigned to them.",
};

export default function TeamsPage() {
  const router = useRouter();
  const { everyone, tasks, me, inviteMember, setRole, renameTeam, removeMember, setActiveChat } = useStore();
  const people = everyone.filter((m) => !m.removed);
  const [removing, setRemoving] = useState<{ id: number; name: string; invited?: boolean } | null>(null);
  const [dialog, setDialog] = useState<"invite" | "rename" | "stages" | null>(null);
  const [link, setLink] = useState<{ name: string; url: string } | null>(null);
  // Only an admin may give or take away the admin role; a manager handles manager and member.
  const mayGrant = (role: Role) => me.role === "admin" || (me.role === "manager" && role !== "admin");

  async function createLink(memberId: number) {
    try {
      const r = await api<{ name: string; path: string }>(`/members/${memberId}/reset-link`, { method: "POST" });
      setLink({ name: r.name, url: location.origin + r.path });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not create the link");
    }
  }

  function invite(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    inviteMember(
      String(f.get("name")).trim(),
      String(f.get("email")).trim(),
      String(f.get("jobTitle")).trim(),
      f.get("role") as Role
    );
    setDialog(null);
  }

  function rename(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    renameTeam(String(new FormData(e.currentTarget).get("name")).trim());
    setDialog(null);
  }

  return (
    <>
      <PageHeader
        title={me.teamName}
        description={`${people.length} people, ${people.filter((m) => m.online).length} online now.`}
      >
        {me.canManage && (
          <>
            <Button variant="outline" className="h-9 max-md:h-10" onClick={() => setDialog("stages")}>
              <Columns3 />
              Board stages
            </Button>
            <Button variant="outline" className="h-9 max-md:h-10" onClick={() => setDialog("rename")}>
              <Pencil />
              Rename team
            </Button>
            <Button className="h-9 max-md:h-10" onClick={() => setDialog("invite")}>
              <UserPlus />
              Invite member
            </Button>
          </>
        )}
      </PageHeader>

      <Panel>
        <ul className="divide-y">
          {people.map((m) => {
            const openTasks = tasks.filter((t) => t.assignee === m.id && isOpen(t.kind)).length;
            const isMe = m.id === me.id;
            // Nobody changes their own role, and only an admin can change an admin's.
            const canChangeRole = me.canManage && !isMe && mayGrant(m.accessRole);
            return (
              <li
                key={m.id}
                className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-2 px-4 py-3 md:grid-cols-[minmax(0,2.2fr)_minmax(0,1fr)_8.5rem_minmax(0,1.4fr)_auto]"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <MemberAvatar member={m} size="lg" showStatus />
                  <div className="min-w-0">
                    <p className="truncate font-medium">
                      {m.name}
                      {isMe && <span className="font-normal text-muted-foreground"> (you)</span>}
                    </p>
                    <p className="truncate text-xs text-muted-foreground">{m.email}</p>
                  </div>
                </div>
                <p className="truncate max-md:hidden">{m.role}</p>
                <div className="max-md:order-last max-md:col-span-2">
                  {canChangeRole ? (
                    <select
                      aria-label={`Role of ${m.name}`}
                      value={m.accessRole}
                      onChange={(e) => setRole(m.id, e.target.value as Role)}
                      className={cn(selectClass, "w-full max-md:h-10 md:w-32")}
                    >
                      {roles.map((role) => (
                        <option key={role} value={role} disabled={!mayGrant(role)}>
                          {roleLabels[role]}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <span className="inline-flex h-6 items-center rounded-full border bg-card px-2 text-xs font-medium">
                      {roleLabels[m.accessRole]}
                    </span>
                  )}
                </div>
                <p className="truncate text-muted-foreground max-md:hidden">
                  {m.seen}
                  {/* A member only receives their own tasks, so other people's counts would read as zero. */}
                  {me.canManage && m.accessRole === "member" && `, ${openTasks} open`}
                </p>
                <div className="flex gap-2">
                  {/* Same rule as roles: only an admin can remove an admin. */}
                  {canChangeRole && (
                    <Button
                      variant="ghost"
                      size="icon"
                      className="size-9 max-md:size-10"
                      title={m.invited ? "Cancel this invite" : "Remove from the team"}
                      aria-label={`${m.invited ? "Cancel the invite for" : "Remove"} ${m.name}${m.invited ? "" : " from the team"}`}
                      onClick={() => setRemoving({ id: m.id, name: m.name, invited: m.invited })}
                    >
                      <UserMinus />
                    </Button>
                  )}
                  {me.canManage && !isMe && (
                    <Button
                      variant="ghost"
                      size="icon"
                      className="size-9 max-md:size-10"
                      title={m.invited ? "Create a first sign-in link" : "Create a password reset link"}
                      aria-label={`${m.invited ? "Create a first sign-in link" : "Create a password reset link"} for ${m.name}`}
                      onClick={() => createLink(m.id)}
                    >
                      <KeyRound />
                    </Button>
                  )}
                  <Button
                    variant="outline"
                    className="h-9 max-md:h-10"
                    disabled={m.invited || isMe}
                    onClick={() => {
                      setActiveChat(m.id);
                      router.push("/chat");
                    }}
                  >
                    <MessageSquare />
                    <span className="max-xl:sr-only">Message</span>
                  </Button>
                </div>
                <p className="col-span-2 text-xs text-muted-foreground md:hidden">
                  {m.role}, {m.seen.toLowerCase()}
                </p>
              </li>
            );
          })}
        </ul>
      </Panel>

      {dialog === "stages" && <StageEditor onClose={() => setDialog(null)} />}

      <Dialog open={!!removing} onOpenChange={(o) => !o && setRemoving(null)}>
        {removing && (
          <DialogContent className="sm:max-w-sm">
            <DialogHeader>
              <DialogTitle>{removing.invited ? `Cancel the invite for ${removing.name}?` : `Remove ${removing.name} from the team?`}</DialogTitle>
              <DialogDescription>
                {removing.invited
                  ? "They will not be able to join with the link you sent."
                  : "They lose access to this team straight away. Their tasks, comments and messages stay, and you can reassign their open tasks on the board. You can add them back later by inviting the same email."}
              </DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <Button variant="outline" onClick={() => setRemoving(null)}>
                Keep them
              </Button>
              <Button
                variant="destructive"
                onClick={() => {
                  removeMember(removing.id);
                  setRemoving(null);
                }}
              >
                {removing.invited ? "Cancel invite" : "Remove"}
              </Button>
            </DialogFooter>
          </DialogContent>
        )}
      </Dialog>

      <Dialog open={dialog === "rename"} onOpenChange={(o) => !o && setDialog(null)}>
        <DialogContent className="sm:max-w-sm">
          <form onSubmit={rename} className="grid gap-4">
            <DialogHeader>
              <DialogTitle>Rename team</DialogTitle>
              <DialogDescription>Everyone in the team sees the new name straight away.</DialogDescription>
            </DialogHeader>
            <div className="grid gap-1.5">
              <Label htmlFor="team-name">Team name</Label>
              <Input id="team-name" name="name" defaultValue={me.teamName} maxLength={120} required autoFocus className="h-10" />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setDialog(null)}>
                Cancel
              </Button>
              <Button type="submit">Save name</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={dialog === "invite"} onOpenChange={(o) => !o && setDialog(null)}>
        <DialogContent className="sm:max-w-md">
          <form onSubmit={invite} className="grid gap-4">
            <DialogHeader>
              <DialogTitle>Invite a member</DialogTitle>
              <DialogDescription>
                After adding them, use the key icon on their row to get a first sign-in link to send them.
                Someone who already has an account in another team is added straight away and keeps their own sign-in.
              </DialogDescription>
            </DialogHeader>
            <div className="grid gap-1.5">
              <Label htmlFor="invite-name">Name</Label>
              <Input id="invite-name" name="name" required autoFocus className="h-9" />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="invite-email">Email</Label>
              <Input id="invite-email" name="email" type="email" required className="h-9" />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="grid gap-1.5">
                <Label htmlFor="invite-title">Job title</Label>
                <Input id="invite-title" name="jobTitle" required className="h-9" />
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="invite-role">Role</Label>
                <select id="invite-role" name="role" defaultValue="member" className={selectClass}>
                  {roles.map((role) => (
                    <option key={role} value={role} disabled={!mayGrant(role)}>
                      {roleLabels[role]}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <ul className="grid gap-1 text-xs text-muted-foreground">
              {roles.map((role) => (
                <li key={role}>
                  <span className="font-medium text-foreground">{roleLabels[role]}:</span> {roleHelp[role]}
                </li>
              ))}
            </ul>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setDialog(null)}>
                Cancel
              </Button>
              <Button type="submit">Add to team</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={!!link} onOpenChange={(o) => !o && setLink(null)}>
        {link && (
          <DialogContent className="sm:max-w-md">
            <DialogHeader>
              <DialogTitle>Link for {link.name}</DialogTitle>
              <DialogDescription>
                Send this link to {link.name}. It lets them choose a new password, works once, and expires in 24
                hours. Using it also turns their two-factor sign-in off.
              </DialogDescription>
            </DialogHeader>
            <Input
              readOnly
              value={link.url}
              aria-label="Reset link"
              className="h-10 font-mono"
              onFocus={(e) => e.target.select()}
            />
            <DialogFooter>
              <Button variant="outline" onClick={() => setLink(null)}>
                Close
              </Button>
              <Button
                onClick={() =>
                  navigator.clipboard.writeText(link.url).then(
                    () => toast.success("Link copied"),
                    () => toast.error("Could not copy. Select the link and copy it by hand.")
                  )
                }
              >
                Copy link
              </Button>
            </DialogFooter>
          </DialogContent>
        )}
      </Dialog>
    </>
  );
}
