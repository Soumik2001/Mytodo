"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  ChartColumn,
  LayoutDashboard,
  ListChecks,
  MessageSquare,
  Paperclip,
  Settings,
  Users,
} from "lucide-react";
import { LogoMark } from "@/components/logo";
import { cn } from "@/lib/utils";
import { useStore } from "@/lib/store";

const nav: { label: string; short?: string; href: string; icon: typeof Settings }[] = [
  { label: "Dashboard", href: "/", icon: LayoutDashboard },
  { label: "Tasks", href: "/tasks", icon: ListChecks },
  { label: "Teams", href: "/teams", icon: Users },
  { label: "Chat", href: "/chat", icon: MessageSquare },
  { label: "Attachments", short: "Files", href: "/attachments", icon: Paperclip },
  { label: "Reports", href: "/reports", icon: ChartColumn },
  { label: "Settings", href: "/settings", icon: Settings },
];

export function Sidebar() {
  const pathname = usePathname();
  const { tasks, totalUnread } = useStore();
  const counts: Record<string, number> = {
    "/": tasks.filter((t) => t.kind === "review").length,
    "/chat": totalUnread,
  };

  return (
    <>
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-60 flex-col border-r bg-card md:flex">
        <Link href="/" className="flex h-14 items-center px-5" aria-label="Webgrity home">
          <LogoMark className="size-8" />
        </Link>
        <nav aria-label="Main" className="flex flex-1 flex-col gap-1 px-3 pt-2">
          {nav.map(({ label, href, icon: Icon }) => {
            const active = pathname === href;
            return (
              <Link
                key={href}
                href={href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex h-9 items-center gap-3 rounded-lg px-3 font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground",
                  active && "bg-primary-soft text-primary hover:bg-primary-soft hover:text-primary"
                )}
              >
                <Icon className="size-4" />
                {label}
                {counts[href] > 0 && (
                  <span className="ml-auto rounded-full bg-primary px-1.5 text-xs font-semibold text-primary-foreground">
                    {counts[href]}
                  </span>
                )}
              </Link>
            );
          })}
        </nav>
      </aside>

      {/* Mobile: six destinations; Settings lives in the account menu. */}
      <nav
        aria-label="Main"
        className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-6 border-t bg-card md:hidden"
      >
        {nav.slice(0, 6).map(({ label, short, href, icon: Icon }) => (
          <Link
            key={href}
            href={href}
            aria-current={pathname === href ? "page" : undefined}
            className={cn(
              "flex h-14 flex-col items-center justify-center gap-1 text-xs text-muted-foreground",
              pathname === href && "font-semibold text-primary"
            )}
          >
            <span className="relative">
              <Icon className="size-5" />
              {counts[href] > 0 && (
                <span className="absolute -top-1.5 -right-2.5 rounded-full bg-primary px-1 text-[10px] font-semibold text-primary-foreground">
                  {counts[href]}
                </span>
              )}
            </span>
            {short ?? label}
          </Link>
        ))}
      </nav>
    </>
  );
}
