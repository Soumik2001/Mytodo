"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  Columns3,
  KeyRound,
  MessageSquare,
  Pencil,
  Plus,
  Trash2,
  UserMinus,
  UserPlus,
  X,
} from "lucide-react";
import { toast } from "sonner";
import {
  MemberAvatar,
  PageHeader,
  Panel,
  selectClass,
} from "@/components/bits";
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
import { DEFAULT_CLIENT, isOpen, roleLabels, type Role } from "@/lib/data";
import { useStore } from "@/lib/store";

const roles: Role[] = ["admin", "manager", "member"];
const roleHelp: Record<Role, string> = {
  admin: "Everything a manager can do, plus choosing who is an admin.",
  manager:
    "Sees every task, creates and assigns work, reviews it, and manages members.",
  member: "Sees and works on only the tasks assigned to them.",
};

export default function TeamsPage() {
  const router = useRouter();
  const {
    everyone,
    tasks,
    me,
    inviteMember,
    setRole,
    renameTeam,
    removeMember,
    setActiveChat,
    clientList,
    addClient,
    deleteClient,
    deleteTeam,
  } = useStore();
  // Deleting the team: how many people are in no other team, and what has been typed to confirm.
  const [onlyHere, setOnlyHere] = useState(0);
  const [typedName, setTypedName] = useState("");
  const people = everyone.filter((m) => !m.removed);
  const [removing, setRemoving] = useState<{
    id: number;
    name: string;
    invited?: boolean;
  } | null>(null);
  const [dialog, setDialog] = useState<
    "invite" | "rename" | "stages" | "delete" | null
  >(null);
  const [link, setLink] = useState<{ name: string; url: string } | null>(null);
  // Shown once, right after adding someone: what they need to sign in.
  const [welcome, setWelcome] = useState<{
    name: string;
    email: string;
    password: string;
  } | null>(null);
  // Only an admin may give or take away the admin role; a manager handles manager and member.
  const mayGrant = (role: Role) =>
    me.role === "admin" || (me.role === "manager" && role !== "admin");

  async function createLink(memberId: number) {
    try {
      const r = await api<{ name: string; path: string }>(
        `/members/${memberId}/reset-link`,
        { method: "POST" },
      );
      setLink({ name: r.name, url: location.origin + r.path });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not create the link");
    }
  }

  async function invite(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const name = String(f.get("name")).trim();
    const email = String(f.get("email")).trim().toLowerCase();
    setDialog(null);
    const added = await inviteMember(
      name,
      email,
      String(f.get("jobTitle")).trim(),
      f.get("role") as Role,
    );
    // The app sends no email, so the manager passes the sign-in details on.
    if (added?.defaultPassword)
      setWelcome({ name, email, password: added.defaultPassword });
  }

  async function askDelete() {
    setTypedName("");
    setOnlyHere(0);
    setDialog("delete");
    const check = await api<{ onlyHere: number }>("/team/delete-check").catch(
      () => null,
    );
    if (check) setOnlyHere(check.onlyHere);
  }

  function newClient(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const input = e.currentTarget.elements.namedItem(
      "client",
    ) as HTMLInputElement;
    if (input.value.trim()) addClient(input.value.trim());
    input.value = "";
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
            <Button
              variant="outline"
              className="h-9 max-md:h-10"
              onClick={() => setDialog("stages")}
            >
              <Columns3 />
              Board stages
            </Button>
            <Button
              variant="outline"
              className="h-9 max-md:h-10"
              onClick={() => setDialog("rename")}
            >
              <Pencil />
              Rename team
            </Button>
            <Button
              className="h-9 max-md:h-10"
              onClick={() => setDialog("invite")}
            >
              <UserPlus />
              Invite member
            </Button>
          </>
        )}
      </PageHeader>

      <Panel>
        <ul className="divide-y">
          {people.map((m) => {
            const openTasks = tasks.filter(
              (t) => t.assignee === m.id && isOpen(t.kind),
            ).length;
            const isMe = m.id === me.id;
            // Nobody changes their own role, and only an admin can change an admin's.
            const canChangeRole =
              me.canManage && !isMe && mayGrant(m.accessRole);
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
                      {isMe && (
                        <span className="font-normal text-muted-foreground">
                          {" "}
                          (you)
                        </span>
                      )}
                    </p>
                    <p className="truncate text-xs text-muted-foreground">
                      {m.email}
                    </p>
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
                        <option
                          key={role}
                          value={role}
                          disabled={!mayGrant(role)}
                        >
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
                  {me.canManage &&
                    m.accessRole === "member" &&
                    `, ${openTasks} open`}
                </p>
                <div className="flex gap-2">
                  {/* Same rule as roles: only an admin can remove an admin. */}
                  {canChangeRole && (
                    <Button
                      variant="ghost"
                      size="icon"
                      className="size-9 max-md:size-10"
                      title={
                        m.invited
                          ? "Cancel this invite"
                          : "Remove from the team"
                      }
                      aria-label={`${m.invited ? "Cancel the invite for" : "Remove"} ${m.name}${m.invited ? "" : " from the team"}`}
                      onClick={() =>
                        setRemoving({
                          id: m.id,
                          name: m.name,
                          invited: m.invited,
                        })
                      }
                    >
                      <UserMinus />
                    </Button>
                  )}
                  {me.canManage && !isMe && (
                    <Button
                      variant="ghost"
                      size="icon"
                      className="size-9 max-md:size-10"
                      title="Create a password reset link"
                      aria-label={`Create a password reset link for ${m.name}`}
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
              <DialogTitle>
                {removing.invited
                  ? `Cancel the invite for ${removing.name}?`
                  : `Remove ${removing.name} from the team?`}
              </DialogTitle>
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

      {me.canManage && (
        <Panel title="Clients" className="mt-6">
          <div className="grid gap-3 p-4">
            <p className="text-muted-foreground">
              The clients offered when a task is created. Removing one takes it
              off that list; tasks already filed under it keep the name.
            </p>
            {clientList.length === 0 ? (
              <p>No clients yet. Add the first one below.</p>
            ) : (
              <ul className="flex flex-wrap gap-2">
                {clientList.map((c) => {
                  const count = tasks.filter((t) => t.client === c.name).length;
                  return (
                    <li
                      key={c.id}
                      className="flex items-center gap-1 rounded-full border bg-muted/50 py-1 pr-1 pl-3"
                    >
                      <span className="font-medium">{c.name}</span>
                      <span className="text-xs text-muted-foreground">
                        {count} {count === 1 ? "task" : "tasks"}
                      </span>
                      {c.name === DEFAULT_CLIENT ? (
                        <span className="pr-2 text-xs text-muted-foreground">
                          default
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => deleteClient(c.id, c.name)}
                          aria-label={`Remove ${c.name} from the client list`}
                          title="Remove from the list"
                          className="flex size-7 items-center justify-center rounded-full text-muted-foreground hover:bg-destructive/10 hover:text-destructive max-md:size-9"
                        >
                          <X className="size-4" />
                        </button>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
            <form onSubmit={newClient} className="flex max-w-md gap-2">
              <Input
                name="client"
                aria-label="New client name"
                placeholder="New client name"
                maxLength={120}
                required
                className="h-9 max-md:h-10"
              />
              <Button
                type="submit"
                variant="outline"
                className="h-9 max-md:h-10"
              >
                <Plus />
                Add client
              </Button>
            </form>
          </div>
        </Panel>
      )}

      {me.canManage && (
        <Panel title="Delete this team" className="mt-6">
          <div className="flex flex-wrap items-center justify-between gap-3 p-4">
            <p className="max-w-xl text-muted-foreground">
              Removes {me.teamName} with all of its tasks, chat, files, stages
              and clients, for everyone. This cannot be undone.
            </p>
            <Button
              variant="destructive"
              className="h-9 max-md:h-10"
              onClick={askDelete}
            >
              <Trash2 />
              Delete team
            </Button>
          </div>
        </Panel>
      )}

      <Dialog
        open={dialog === "delete"}
        onOpenChange={(o) => !o && setDialog(null)}
      >
        <DialogContent className="sm:max-w-md">
          <form
            className="grid gap-4"
            onSubmit={(e) => {
              e.preventDefault();
              setDialog(null);
              deleteTeam(me.teamName);
            }}
          >
            <DialogHeader>
              <DialogTitle>Delete {me.teamName}?</DialogTitle>
              <DialogDescription>
                Its {tasks.length} {tasks.length === 1 ? "task" : "tasks"}, the
                whole chat, every uploaded file, the board stages and the client
                list are deleted for all {people.length} people. This cannot be
                undone.
              </DialogDescription>
            </DialogHeader>
            {onlyHere > 0 && (
              <p className="rounded-lg border border-destructive/40 bg-destructive/10 p-3 font-medium">
                {onlyHere} {onlyHere === 1 ? "person is" : "people are"} in no
                other team and will not be able to sign in until you add them to
                one.
              </p>
            )}
            {me.teams.length < 2 ? (
              <p className="font-medium">
                This is your only team. Create another team first, then come
                back to delete this one.
              </p>
            ) : (
              <div className="grid gap-1.5">
                <Label htmlFor="delete-team-name">
                  Type the team’s name to confirm
                </Label>
                <Input
                  id="delete-team-name"
                  value={typedName}
                  onChange={(e) => setTypedName(e.target.value)}
                  placeholder={me.teamName}
                  autoComplete="off"
                  className="h-10"
                />
              </div>
            )}
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setDialog(null)}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                variant="destructive"
                disabled={
                  me.teams.length < 2 || typedName.trim() !== me.teamName
                }
              >
                Delete team
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog
        open={dialog === "rename"}
        onOpenChange={(o) => !o && setDialog(null)}
      >
        <DialogContent className="sm:max-w-sm">
          <form onSubmit={rename} className="grid gap-4">
            <DialogHeader>
              <DialogTitle>Rename team</DialogTitle>
              <DialogDescription>
                Everyone in the team sees the new name straight away.
              </DialogDescription>
            </DialogHeader>
            <div className="grid gap-1.5">
              <Label htmlFor="team-name">Team name</Label>
              <Input
                id="team-name"
                name="name"
                defaultValue={me.teamName}
                maxLength={120}
                required
                autoFocus
                className="h-10"
              />
            </div>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setDialog(null)}
              >
                Cancel
              </Button>
              <Button type="submit">Save name</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog
        open={dialog === "invite"}
        onOpenChange={(o) => !o && setDialog(null)}
      >
        <DialogContent className="sm:max-w-md">
          <form onSubmit={invite} className="grid gap-4">
            <DialogHeader>
              <DialogTitle>Invite a member</DialogTitle>
              <DialogDescription>
                They can sign in straight away with this email and a starting
                password: their first name and the year, like Arif2026. They
                choose their own password the first time they sign in. Someone
                who already has an account in another team keeps their own
                sign-in.
              </DialogDescription>
            </DialogHeader>
            <div className="grid gap-1.5">
              <Label htmlFor="invite-name">Name</Label>
              <Input
                id="invite-name"
                name="name"
                required
                autoFocus
                className="h-9"
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="invite-email">Email</Label>
              <Input
                id="invite-email"
                name="email"
                type="email"
                required
                className="h-9"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="grid gap-1.5">
                <Label htmlFor="invite-title">Job title</Label>
                <Input
                  id="invite-title"
                  name="jobTitle"
                  required
                  className="h-9"
                />
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="invite-role">Role</Label>
                <select
                  id="invite-role"
                  name="role"
                  defaultValue="member"
                  className={selectClass}
                >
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
                  <span className="font-medium text-foreground">
                    {roleLabels[role]}:
                  </span>{" "}
                  {roleHelp[role]}
                </li>
              ))}
            </ul>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setDialog(null)}
              >
                Cancel
              </Button>
              <Button type="submit">Add to team</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={!!welcome} onOpenChange={(o) => !o && setWelcome(null)}>
        {welcome && (
          <DialogContent className="sm:max-w-md">
            <DialogHeader>
              <DialogTitle>{welcome.name} can sign in now</DialogTitle>
              <DialogDescription>
                Mytodo does not send email, so pass these on yourself. They will
                be asked to choose their own password the first time they sign
                in.
              </DialogDescription>
            </DialogHeader>
            <dl className="grid grid-cols-[7rem_1fr] gap-y-2 rounded-lg bg-muted p-3">
              <dt className="text-muted-foreground">Sign-in page</dt>
              <dd className="font-mono break-all select-all">
                {location.origin}/login
              </dd>
              <dt className="text-muted-foreground">Email</dt>
              <dd className="font-mono break-all select-all">
                {welcome.email}
              </dd>
              <dt className="text-muted-foreground">Password</dt>
              <dd className="font-mono select-all">{welcome.password}</dd>
            </dl>
            <DialogFooter>
              <Button variant="outline" onClick={() => setWelcome(null)}>
                Close
              </Button>
              <Button
                onClick={() =>
                  navigator.clipboard
                    .writeText(
                      `Sign in to Mytodo: ${location.origin}/login\nEmail: ${welcome.email}\nPassword: ${welcome.password}\nYou will be asked to choose your own password.`,
                    )
                    .then(
                      () => toast.success("Sign-in details copied"),
                      () =>
                        toast.error(
                          "Could not copy. Select the details and copy them by hand.",
                        ),
                    )
                }
              >
                Copy details
              </Button>
            </DialogFooter>
          </DialogContent>
        )}
      </Dialog>

      <Dialog open={!!link} onOpenChange={(o) => !o && setLink(null)}>
        {link && (
          <DialogContent className="sm:max-w-md">
            <DialogHeader>
              <DialogTitle>Link for {link.name}</DialogTitle>
              <DialogDescription>
                Mytodo does not send email, so copy this link and send it to{" "}
                {link.name} yourself. It lets them choose a password and sign
                in. It works once and expires in 24 hours; the key icon on their
                row makes a new one. Using it also turns their two-factor
                sign-in off.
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
                    () =>
                      toast.error(
                        "Could not copy. Select the link and copy it by hand.",
                      ),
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
