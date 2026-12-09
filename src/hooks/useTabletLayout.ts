import { useSyncExternalStore } from "react";
import { nativeBuild } from "../lib/native/platform";

// Compact split windows keep the phone layout. A receiver's system bars can
// take a meaningful part of its 480px height even when the app is maximized.
const size = "(min-width: 600px) and (min-height: 440px), (min-width: 440px) and (min-height: 600px)";
const surface = "(display-mode: standalone), (display-mode: fullscreen), (pointer: coarse)";

function tabletWindow() {
  if (!nativeBuild && !window.matchMedia(surface).matches) return false;
  if (window.matchMedia(size).matches) return true;
  const display = window.screen;
  return window.innerWidth >= 600 && window.innerWidth >= display.width * 0.95
    && Math.min(display.width, display.height) >= 440;
}

function subscribe(changed: () => void) {
  const mode = window.matchMedia(surface);
  window.addEventListener("resize", changed);
  mode.addEventListener("change", changed);
  return () => {
    window.removeEventListener("resize", changed);
    mode.removeEventListener("change", changed);
  };
}

export function useTabletLayout() {
  return useSyncExternalStore(subscribe, tabletWindow, () => false);
}
