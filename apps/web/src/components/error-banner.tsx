"use client";

import { useStore } from "@/lib/store";

export function ErrorBanner() {
  const { error } = useStore();
  if (!error) return null;
  return (
    <p role="alert" className="border-b border-destructive/30 bg-destructive/10 px-4 py-2 text-destructive md:px-8">
      {error}
    </p>
  );
}
