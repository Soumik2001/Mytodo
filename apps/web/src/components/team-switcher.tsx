"use client";

import { useState } from "react";
import { Check, ChevronsUpDown, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { roleLabels } from "@/lib/data";
import { useStore } from "@/lib/store";

/** Shows the team being looked at, switches between the user's teams, and lets a manager or admin start a new one. */
export function TeamSwitcher() {
  const { me, switchTeam, createTeam } = useStore();
  const [creating, setCreating] = useState(false);

  // Someone in one team who cannot create another has nothing to switch to.
  if (me.teams.length < 2 && !me.canManage) {
    return <span className="truncate font-semibold">{me.teamName}</span>;
  }

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger render={<Button variant="outline" className="h-9 max-w-52 bg-card max-md:h-10" />}>
          <span className="truncate">{me.teamName}</span>
          <ChevronsUpDown className="text-muted-foreground" />
        </DropdownMenuTrigger>
        <DropdownMenuContent className="w-64">
          <DropdownMenuGroup>
            <DropdownMenuLabel>Your teams</DropdownMenuLabel>
            {me.teams.map((team) => (
              <DropdownMenuItem key={team.id} onClick={() => team.id !== me.teamId && switchTeam(team.id)}>
                <span className="min-w-0 flex-1">
                  <span className="block truncate">{team.name}</span>
                  <span className="block text-xs text-muted-foreground">{roleLabels[team.role]}</span>
                </span>
                {team.id === me.teamId && <Check className="ml-auto" />}
              </DropdownMenuItem>
            ))}
          </DropdownMenuGroup>
          {me.canManage && (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem onClick={() => setCreating(true)}>
                <Plus />
                New team
              </DropdownMenuItem>
            </>
          )}
        </DropdownMenuContent>
      </DropdownMenu>

      <Dialog open={creating} onOpenChange={setCreating}>
        <DialogContent className="sm:max-w-sm">
          <form
            className="grid gap-4"
            onSubmit={(e) => {
              e.preventDefault();
              createTeam(String(new FormData(e.currentTarget).get("name")).trim());
              setCreating(false);
            }}
          >
            <DialogHeader>
              <DialogTitle>New team</DialogTitle>
              <DialogDescription>
                A separate team with its own members, board, tasks and chat. You become its admin and can
                invite its manager and members.
              </DialogDescription>
            </DialogHeader>
            <div className="grid gap-1.5">
              <Label htmlFor="new-team-name">Team name</Label>
              <Input id="new-team-name" name="name" required maxLength={120} autoFocus className="h-10" />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setCreating(false)}>
                Cancel
              </Button>
              <Button type="submit">Create team</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
