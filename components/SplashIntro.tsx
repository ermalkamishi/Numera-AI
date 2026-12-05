"use client";

import Image from "next/image";
import { useEffect } from "react";

const DURATION_MS = 2600; // keep in sync with the CSS timeline in globals.css
const SKIP_MS = 350;

/** Visible only while <html data-intro> is set by splashBootScript (lib/splash.ts). */
export function SplashIntro() {
  useEffect(() => {
    const html = document.documentElement;
    if (!html.hasAttribute("data-intro")) return;
    const end = () => html.removeAttribute("data-intro");
    const timer = window.setTimeout(end, DURATION_MS);
    return () => window.clearTimeout(timer);
  }, []);

  function skip() {
    const html = document.documentElement;
    if (!html.hasAttribute("data-intro")) return;
    html.setAttribute("data-intro", "skip");
    window.setTimeout(() => html.removeAttribute("data-intro"), SKIP_MS);
  }

  return (
    <div className="splash" aria-hidden onClick={skip}>
      <div className="splash-logo">
        <Image src="/intro-mark.png" alt="" width={402} height={384} priority className="splash-mark" />
        <span className="splash-word-wrap">
          <Image src="/intro-word.png" alt="" width={1422} height={212} priority className="splash-word" />
        </span>
      </div>
      <div className="splash-bar" />
    </div>
  );
}
