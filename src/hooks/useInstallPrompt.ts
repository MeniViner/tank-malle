import { useSyncExternalStore } from 'react';
import { nativeBuild } from '../lib/native/platform';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<unknown>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

export type InstallState = 'installed' | 'available' | 'manual';

let deferred: BeforeInstallPromptEvent | null = null;
let installedInThisDocument = false;
let listening = false;
const listeners = new Set<() => void>();
const notify = () => listeners.forEach(listener => listener());

function isStandalone(): boolean {
  return nativeBuild || window.matchMedia('(display-mode: standalone)').matches ||
    (window.navigator as { standalone?: boolean }).standalone === true;
}

/** Keep the browser's offer even if it fires on Home or before sign-in. */
export function initializeInstallPrompt(): void {
  if (nativeBuild || listening) return;
  listening = true;
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    if (installedInThisDocument || isStandalone()) return;
    deferred = event as BeforeInstallPromptEvent;
    notify();
  });
  window.addEventListener('appinstalled', markInstalled);
}

function markInstalled(): void {
  installedInThisDocument = true;
  deferred = null;
  notify();
}

function getInstallState(): InstallState {
  return installedInThisDocument || isStandalone() ? 'installed' : deferred ? 'available' : 'manual';
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

async function install(): Promise<boolean> {
  const prompt = deferred;
  if (!prompt) return false;
  // Each offer is single-use even if the browser's prompt throws. Preserve
  // any new offer the browser sends while we are waiting for a choice.
  deferred = null;
  try {
    await prompt.prompt();
    const { outcome } = await prompt.userChoice;
    if (outcome === 'accepted') markInstalled();
    return outcome === 'accepted';
  } finally {
    notify();
  }
}

export function useInstallPrompt() {
  return { state: useSyncExternalStore(subscribe, getInstallState), install };
}
