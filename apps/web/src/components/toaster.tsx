"use client";

import { Toaster as Sonner } from "sonner";
import { useIsDark } from "@/components/theme-toggle";

/** Toast messages for the whole app, matching the light or dark theme. */
export function Toaster() {
  // Bottom right keeps toasts off the top bar; on phones they sit above the bottom navigation.
  return (
    <Sonner
      theme={useIsDark() ? "dark" : "light"}
      position="bottom-right"
      mobileOffset={{ bottom: "4.5rem" }}
      richColors
      closeButton
    />
  );
}
