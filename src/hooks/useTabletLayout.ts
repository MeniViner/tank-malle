import { useSyncExternalStore } from "react";

// Use the available surface, including a mouse-driven browser, installed PWA,
// split window or Capacitor activity. Rotation shouldn't turn a phone into a tablet.
function tabletWindow() {
  const { innerWidth: width, innerHeight: height, screen } = window;
  if (Math.min(width, height) >= 440 && Math.max(width, height) >= 600) return true;
  // A short landscape window can still fit the rail and two working panes.
  // Keep rotation on phones whose physical short edge is below 440 CSS px.
  return width >= 600 && height >= 320 && width > height &&
    Math.min(screen.width, screen.height) >= 440;
}

function subscribe(changed: () => void) {
  window.addEventListener("resize", changed);
  return () => window.removeEventListener("resize", changed);
}

export function useTabletLayout(minWidth = 0) {
  return useSyncExternalStore(subscribe, () => tabletWindow() && window.innerWidth >= minWidth, () => false);
}
