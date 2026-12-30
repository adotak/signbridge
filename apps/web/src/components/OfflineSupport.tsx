"use client";

import { useEffect } from "react";

/** Registers the service worker that lets the app be installed and used without internet. */
export function OfflineSupport() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    // Refused in some private windows; the app then simply needs a connection.
    navigator.serviceWorker.register("/sw.js").catch(() => undefined);
  }, []);
  return null;
}
