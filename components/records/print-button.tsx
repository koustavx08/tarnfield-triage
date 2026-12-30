"use client";
import { useEffect } from "react";
import { Button } from "@/components/ui";

/** Opens every closed section while printing, so nothing is missing on paper. */
export function PrintButton() {
  useEffect(() => {
    let closed: HTMLDetailsElement[] = [];
    const open = () => { closed = [...document.querySelectorAll<HTMLDetailsElement>("main details:not([open])")]; closed.forEach((d) => { d.open = true; }); };
    const restore = () => closed.forEach((d) => { d.open = false; });
    window.addEventListener("beforeprint", open);
    window.addEventListener("afterprint", restore);
    return () => { window.removeEventListener("beforeprint", open); window.removeEventListener("afterprint", restore); };
  }, []);
  return <Button onClick={() => window.print()}>Print</Button>;
}
