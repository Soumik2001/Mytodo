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
  const { query, setQuery, notices, markNoticesRead, me, signOut } = useStore();
  const unread = notices.filter((n) => !n.read).length;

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
          <DropdownMenuContent align="end" className="w-80">
            <DropdownMenuGroup>
              <DropdownMenuLabel>Notifications</DropdownMenuLabel>
              {notices.map((n) => (
                <DropdownMenuItem
                  key={n.id}
                  onClick={() => router.push(n.href)}
                  className="items-start gap-2 py-2"
                >
                  <span
                    aria-hidden
                    className={cn("mt-1.5 size-2 shrink-0 rounded-full", !n.read && "bg-primary")}
                  />
                  <span>
                    <span className={cn("block", !n.read && "font-medium")}>{n.text}</span>
                    <span className="block text-xs text-muted-foreground">{n.when}</span>
                  </span>
                </DropdownMenuItem>
              ))}
            </DropdownMenuGroup>
            <DropdownMenuSeparator />
            <DropdownMenuItem disabled={unread === 0} onClick={markNoticesRead}>
              Mark all as read
            </DropdownMenuItem>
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
