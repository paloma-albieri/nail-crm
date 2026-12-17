"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

/**
 * Refreshes server data while the tab is visible (inbox freshness without Realtime in the local stack).
 * Supabase Realtime can replace this later behind the same component.
 */
export function AutoRefresh({ seconds = 10 }: { seconds?: number }) {
  const router = useRouter();
  useEffect(() => {
    const id = window.setInterval(() => {
      if (document.visibilityState === "visible") router.refresh();
    }, seconds * 1000);
    return () => window.clearInterval(id);
  }, [router, seconds]);
  return null;
}
