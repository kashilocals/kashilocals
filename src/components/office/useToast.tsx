"use client";
import { useCallback, useRef, useState } from "react";

// A short message at the bottom of the screen after each action.
export function useToast() {
  const [toast, setToast] = useState<{ text: string; bad?: boolean } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const show = useCallback((text: string, bad = false) => {
    setToast({ text, bad });
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setToast(null), 3200);
  }, []);
  const node = toast ? (
    <div className={`o-toast${toast.bad ? " bad" : ""}`} role="status">
      {toast.text}
    </div>
  ) : null;
  return { show, node };
}
