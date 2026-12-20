import { useSyncExternalStore } from 'react';

let host: HTMLElement | null = null;
const listeners = new Set<() => void>();
function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
export function setUpdateNoticeHost(next: HTMLElement | null) {
  if (host === next) return;
  host = next;
  listeners.forEach(listener => listener());
}
export function useUpdateNoticeHost() {
  return useSyncExternalStore(subscribe, () => host, () => null);
}
