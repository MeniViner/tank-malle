import { useSyncExternalStore } from "react";

// Use the available surface, including a mouse-driven browser, installed PWA,
// split window or Capacitor activity. Rotation shouldn't turn a phone into a tablet.
function tabletWindow() {
  const { innerWidth: width, innerHeight: height, screen } = window;
  if (Math.min(width, height) >= 440 && Math.max(width, height) >= 600) return true;
  // System bars on an 800 × 480 receiver may leave only 408px usable.
  return width >= 600 && height >= 380 && width >= screen.width * .95
    && height >= screen.height * .80 && Math.min(screen.width, screen.height) >= 440;
}

function subscribe(changed: () => void) {
  window.addEventListener("resize", changed);
  return () => window.removeEventListener("resize", changed);
}

export function useTabletLayout(minWidth = 0) {
  return useSyncExternalStore(subscribe, () => tabletWindow() && window.innerWidth >= minWidth, () => false);
}
