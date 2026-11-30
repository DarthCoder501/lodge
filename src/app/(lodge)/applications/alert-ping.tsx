"use client";

import { useEffect } from "react";

export function AlertPing({
  pings,
}: {
  pings: { id: string; title: string }[];
}) {
  useEffect(() => {
    if (pings.length === 0) return;
    if (
      typeof Notification === "undefined" ||
      Notification.permission !== "granted"
    ) {
      return;
    }
    for (const ping of pings) {
      const key = `lodge-ping:${ping.id}`;
      if (sessionStorage.getItem(key)) continue;
      sessionStorage.setItem(key, "1");
      new Notification(ping.title);
    }
  }, [pings]);
  return null;
}
