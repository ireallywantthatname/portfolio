"use client";

import dynamic from "next/dynamic";
import { useEffect, useState } from "react";

const Dither = dynamic(() => import("@/components/dither"), { ssr: false });

export function DitherBackground() {
  const [reduceMotion, setReduceMotion] = useState(false);
  const [showDither, setShowDither] = useState(false);

  useEffect(() => {
    const motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
    const portraitQuery = window.matchMedia("(orientation: portrait)");

    setReduceMotion(motionQuery.matches);
    setShowDither(!portraitQuery.matches);

    const onMotionChange = (e: MediaQueryListEvent) =>
      setReduceMotion(e.matches);
    const onPortraitChange = (e: MediaQueryListEvent) =>
      setShowDither(!e.matches);

    motionQuery.addEventListener("change", onMotionChange);
    portraitQuery.addEventListener("change", onPortraitChange);
    return () => {
      motionQuery.removeEventListener("change", onMotionChange);
      portraitQuery.removeEventListener("change", onPortraitChange);
    };
  }, []);

  if (!showDither) {
    return null;
  }

  return (
    <div className="pointer-events-none fixed inset-0 -z-10" aria-hidden="true">
      <div className="h-full w-full">
        <Dither
          disableAnimation={reduceMotion}
          enableMouseInteraction={false}
        />
      </div>
    </div>
  );
}
