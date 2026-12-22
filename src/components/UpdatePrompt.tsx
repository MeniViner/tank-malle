import { useUpdateNoticeHost } from "./updateNoticeHost";
import { createPortal } from "react-dom";
import { useLocation } from "react-router-dom";
import { accountCategory } from "../lib/accountRoutes";
import { useRegisterSW } from "virtual:pwa-register/react";
import { useEffect, useRef, useState } from "react";
import { APP_UPDATE_AVAILABLE, canReloadForUpdate, waitForWorkerActivation, watchAppUpdates } from "../lib/appUpdates";
import { CloseIcon, RefreshIcon } from "./icons";
import "./update-prompt.css";

/**
 * "גרסה חדשה זמינה" prompt shown when the service worker has a new build
 * staged. Refreshing is the user's choice — we never reload underneath them
 * mid-entry.
 */
export function UpdatePrompt() {
  const { pathname } = useLocation();
  const category = accountCategory(pathname);
  const inlineHost = useUpdateNoticeHost();
  const [registration, setRegistration] = useState<ServiceWorkerRegistration | null>(null);
  const [blocked, setBlocked] = useState(false);
  const [activating, setActivating] = useState(false);
  const [updateFailed, setUpdateFailed] = useState(false);
  const reloadPending = useRef(false);
  const {
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker,
  } = useRegisterSW({
    // Without this the hook waits for window's `load` event, which has often
    // already fired by the time React mounts — leaving the SW unregistered.
    immediate: true,
    onRegisteredSW(_url, registered) { if (registered) setRegistration(registered); },
    onNeedReload() {
      reloadPending.current = true;
      if (canReloadForUpdate()) window.location.reload();
      else setBlocked(true);
    },
    onRegisterError(error) {
      console.warn("service worker registration failed", error);
    },
  });
  useEffect(() => registration ? watchAppUpdates(registration) : undefined, [registration]);
  useEffect(() => {
    const available = (event: Event) => {
      // The published build can differ even when a newer worker is already
      // active (or the browser has no worker). In that case reload the page
      // through the same editor/durable-draft guard as worker activation.
      if ((event as CustomEvent<{ reload?: boolean }>).detail?.reload) reloadPending.current = true;
      setNeedRefresh(true);
    };
    window.addEventListener(APP_UPDATE_AVAILABLE, available);
    return () => window.removeEventListener(APP_UPDATE_AVAILABLE, available);
  }, [setNeedRefresh]);

  // Keep the update staged and show it when the user leaves this screen.
  // On a phone a bottom overlay can sit directly on the controls.
  if (category === 'notifications' || (!needRefresh && !blocked)) return null;
  const inline = category === 'about';

  const notice = (
    <div data-update-prompt={inline ? 'inline' : 'floating'} className={inline ? 'mt-2' : 'pointer-events-none fixed inset-x-0 bottom-[114px] z-[80] flex justify-center px-4 pb-safe'}>
      <div className="tm-update-card tm-toast-in pointer-events-auto flex w-full max-w-[390px] items-center gap-3 rounded-lg border border-line bg-surface p-3 shadow-raised">
        {inline && <span aria-hidden="true" className="flex size-9 flex-none items-center justify-center rounded-tile bg-accent-soft text-ink">
          <RefreshIcon size={18} />
        </span>}

        <div className="tm-update-copy flex min-w-0 flex-1 flex-col">
          <span className="tm-update-title text-[14.5px] font-bold text-ink">גרסה חדשה זמינה</span>
          <span role="status" className="tm-update-status text-[14px] text-muted">{blocked ? "סיימו את השמירה או שמרו את הטיוטה לפני הרענון." : updateFailed ? "העדכון לא הושלם. אפשר לנסות שוב." : activating ? "מפעילים את העדכון…" : "רעננו כדי לעבור אליה"}</span>
        </div>

        <button
          type="button"
          disabled={activating}
          onClick={async () => {
            if (!canReloadForUpdate()) { setBlocked(true); return; }
            setBlocked(false); setUpdateFailed(false);
            // A worker staged after a dismissed direct-reload prompt takes
            // priority; reloading before activating it would keep the old app.
            try {
              if (registration?.waiting) {
                if (!navigator.serviceWorker.controller) {
                  setActivating(true);
                  await Promise.all([waitForWorkerActivation(registration.waiting), updateServiceWorker(true)]);
                  reloadPending.current = true;
                  if (canReloadForUpdate()) window.location.reload(); else setBlocked(true);
                } else await updateServiceWorker(true);
              } else if (reloadPending.current) window.location.reload();
              else await updateServiceWorker(true);
            } catch { setUpdateFailed(true); }
            finally { setActivating(false); }
          }}
          className="tm-update-refresh min-h-[40px] flex-none rounded-pill bg-accent px-3.5 text-[13px] font-bold text-accent-contrast transition-[filter,scale] duration-200 active:scale-[0.96]"
        >
          רענון
        </button>
        <button
          type="button"
          aria-label={inline ? undefined : "סגירה"}
          onClick={() => { setNeedRefresh(false); setBlocked(false); }}
          className="tm-update-dismiss min-h-[40px] flex-none px-2 text-[13px] font-semibold text-muted transition-[color,scale] duration-200 active:scale-[0.96]"
        >
          {inline ? "אחר כך" : <CloseIcon size={16} aria-hidden="true" />}
        </button>
      </div>
    </div>
  );
  if (!inline) return notice;
  return inlineHost ? createPortal(notice, inlineHost) : null;
}
