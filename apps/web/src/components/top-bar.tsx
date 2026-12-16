"use client";

import { usePathname, useRouter } from "next/navigation";
import { Bell, LogOut, Search, UserRound } from "lucide-react";
import { MemberAvatar } from "@/components/bits";
import { Button } from "@/components/ui/button";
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
import { TeamSwitcher } from "@/components/team-switcher";
import { ThemeToggle } from "@/components/theme-toggle";
import { cn } from "@/lib/utils";
import { useStore } from "@/lib/store";

export function TopBar() {
  const router = useRouter();
  const pathname = usePathname();
  const { query, setQuery, notices, markNoticesRead, markNoticeRead, openLink, tasks, everyone, me, signOut } = useStore();
  const unread = notices.filter((n) => !n.read).length;

  // Opens what a notification is about. Notifications from before they carried a task or chat
  // are matched by the task title in quotes, or by the sender's name.
  function openNotice(n: (typeof notices)[number]) {
    if (!n.read) markNoticeRead(n.id);
    let href = n.href;
    if (!href.includes("?")) {
      const title = /“([^”]+)”/.exec(n.text)?.[1];
      const task = title ? tasks.find((t) => t.title === title) : undefined;
      const sender = href === "/chat" ? everyone.find((m) => n.text.startsWith(`${m.name} `)) : undefined;
      if (task) href = `/tasks?task=${task.id}`;
      else if (sender) href = `/chat?with=${sender.id}`;
    }
    openLink(href);
  }

  return (
    <header className="sticky top-0 z-30 flex h-14 items-center gap-2 border-b bg-background/85 px-4 backdrop-blur md:px-8">
      <TeamSwitcher />

      {/* Search filters the task board; from any other page, Enter jumps there. */}
      <form
        role="search"
        className="relative ml-2 hidden w-72 md:block"
        onSubmit={(e) => {
          e.preventDefault();
          if (pathname !== "/tasks") router.push("/tasks");
        }}
      >
        <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          aria-label="Search tasks"
          placeholder="Search tasks"
          className="h-9 bg-card pl-9"
        />
      </form>

      <div className="ml-auto flex items-center gap-2">
        <ThemeToggle />

        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <Button
                variant="ghost"
                size="icon"
                className="relative size-9 max-md:size-10"
                aria-label={`Notifications, ${unread} unread`}
              />
            }
          >
            <Bell />
            {unread > 0 && (
              <span className="absolute top-0.5 right-0.5 flex size-4 items-center justify-center rounded-full bg-destructive text-[10px] font-semibold text-white">
                {unread}
              </span>
            )}
          </DropdownMenuTrigger>
          {/* The heading and "Mark all as read" stay put; only the list between them scrolls. */}
          <DropdownMenuContent align="end" className="flex max-h-none w-80 flex-col overflow-hidden p-0">
            <div className="flex items-center justify-between border-b px-3 py-2.5">
              <span className="font-semibold">Notifications</span>
              {unread > 0 && <span className="text-xs text-muted-foreground">{unread} unread</span>}
            </div>
            {/* About six notifications tall; older ones are reached by scrolling. */}
            <DropdownMenuGroup className="max-h-[26rem] overflow-y-auto overscroll-contain p-1">
              {notices.length === 0 && <p className="px-3 py-6 text-center text-muted-foreground">Nothing yet.</p>}
              {notices.map((n) => (
                <DropdownMenuItem key={n.id} onClick={() => openNotice(n)} className="items-start gap-2 py-2">
                  <span aria-hidden className={cn("mt-1.5 size-2 shrink-0 rounded-full", !n.read && "bg-primary")} />
                  <span className="min-w-0">
                    <span className={cn("line-clamp-2 [overflow-wrap:anywhere]", !n.read && "font-medium")}>{n.text}</span>
                    <span className="block text-xs text-muted-foreground">{n.when}</span>
                  </span>
                </DropdownMenuItem>
              ))}
            </DropdownMenuGroup>
            <div className="border-t p-1">
              <DropdownMenuItem disabled={unread === 0} onClick={markNoticesRead} className="justify-center font-medium">
                Mark all as read
              </DropdownMenuItem>
            </div>
          </DropdownMenuContent>
        </DropdownMenu>

        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <Button
                variant="ghost"
                size="icon"
                className="size-9 rounded-full max-md:size-10"
                aria-label="Profile menu"
              />
            }
          >
            <MemberAvatar member={{ name: me.name, avatar: me.avatar, tint: "bg-primary-soft text-primary", online: true }} />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-56">
            <DropdownMenuGroup>
              <DropdownMenuLabel>
                <span className="block truncate text-sm font-medium text-foreground">{me.name}</span>
                <span className="block truncate">{me.email}</span>
              </DropdownMenuLabel>
            </DropdownMenuGroup>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={() => router.push("/settings")}>
              <UserRound />
              Profile settings
            </DropdownMenuItem>
            <DropdownMenuItem onClick={signOut}>
              <LogOut />
              Sign out
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </header>
  );
}
