import { setUpdateNoticeHost } from "../updateNoticeHost";
import { useLayoutEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../../context/AuthContext";
import { useToast } from "../../context/ToastContext";
import { useInstallPrompt } from "../../hooks/useInstallPrompt";
import { APP_SHARE_URL, browserShareDeps, buildSharePayload, shareApp } from "../../lib/share";
import { APP_VERSION, BUILD_COMMIT, BUILD_DIRTY } from "../../lib/version";
import { nativeBuild } from "../../lib/native/platform";
import { GroupRow } from "../DesignPrimitives";
import { NumRun } from "../Fmt";
import { Sheet } from "../Sheet";
import { PlayStoreActions } from "./PlayStoreActions";
import { UpdateCheckButton } from "../UpdateCheckButton";
import { CheckIcon, CopyIcon, DownloadIcon, HeartIcon, InfoIcon, MessageIcon, PhoneIcon, ShareIcon } from "../icons";

const GOOGLE_PLAY_URL = "https://play.google.com/store/apps/details?id=com.meniviner.tankmalle";

/** Product sharing never includes the current route, vehicle or account data. */
export function AccountMore() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { showToast } = useToast();
  const { state: installState, install } = useInstallPrompt();
  const [manualOpen, setManualOpen] = useState(false);
  const [manualNote, setManualNote] = useState("");
  const [sharing, setSharing] = useState(false);
  const [installing, setInstalling] = useState(false);
  const [installNote, setInstallNote] = useState("");
  const shareBusy = useRef(false);
  const installBusy = useRef(false);
  const linkInput = useRef<HTMLInputElement>(null);
  const scope = useRef<{ active: boolean } | null>(null);

  // Each account lifetime has its own token, including A → B → A. Late native
  // prompt/clipboard results cannot announce success in a different account.
  useLayoutEffect(() => {
    const token = { active: true };
    scope.current = token;
    return () => { token.active = false; };
  }, [user?.uid]);

  async function share() {
    if (shareBusy.current) return;
    const token = scope.current;
    shareBusy.current = true;
    setSharing(true);
    try {
      const deps = browserShareDeps();
      if (nativeBuild) {
        const { Share } = await import("@capacitor/share");
        if (!token?.active || scope.current !== token) return;
        deps.share = async payload => { await Share.share({ ...payload }); };
      }
      const outcome = await shareApp(deps);
      if (!token?.active || scope.current !== token) return;
      if (outcome === "copied") showToast({ tone: "success", title: "הקישור הועתק" });
      else if (outcome === "manual") { setManualNote(""); setManualOpen(true); }
      // A completed or dismissed native sheet needs no additional message.
    } catch {
      if (token?.active && scope.current === token) { setManualNote(""); setManualOpen(true); }
    } finally {
      shareBusy.current = false;
      if (token?.active && scope.current === token) setSharing(false);
    }
  }

  async function copyLink() {
    const token = scope.current;
    try {
      if (!navigator.clipboard?.writeText) throw new Error("clipboard-unavailable");
      await navigator.clipboard.writeText(APP_SHARE_URL);
      if (token?.active && scope.current === token) {
        setManualNote("");
        showToast({ tone: "success", title: "הקישור הועתק" });
      }
    } catch {
      if (!token?.active || scope.current !== token) return;
      linkInput.current?.focus();
      linkInput.current?.select();
      setManualNote("הקישור מסומן. אפשר להעתיק אותו ידנית.");
    }
  }

  async function installApp() {
    if (installBusy.current || installState === "installed") return;
    if (installState !== "available") {
      setInstallNote("התקנה למסך הבית לא זמינה כאן כרגע.");
      return;
    }
    const token = scope.current;
    installBusy.current = true;
    setInstallNote("");
    setInstalling(true);
    try {
      await install();
    } catch {
      if (token?.active && scope.current === token) {
        setInstallNote("לא ניתן לפתוח את ההתקנה כרגע. אפשר לנסות שוב.");
      }
    } finally {
      installBusy.current = false;
      if (token?.active && scope.current === token) setInstalling(false);
    }
  }

  return <>
    <section className="account-section" aria-labelledby="account-more-title">
    <h2 id="account-more-title" className="account-section-title">עזרה</h2>
    <div className="tm-group">
      <GroupRow icon={<MessageIcon />} title="שליחת משוב" onClick={() => navigate("/feedback")} />
      <GroupRow icon={<ShareIcon />} title="שיתוף האפליקציה" testId="account-share"
        onClick={() => void share()} disabled={sharing} chevron={false} />
    </div></section>
    {nativeBuild ? <PlayStoreActions /> : <section className="account-section"><h2 className="account-section-title">האפליקציה</h2><div className="tm-group">
      <GroupRow icon={<PhoneIcon />} testId="account-install"
        title="התקנה למסך הבית"
        value={installing ? "ממתינים…" : installState === "installed" ? "מותקנת" : undefined}
        onClick={installState === "installed" ? undefined : () => void installApp()}
        disabled={installing}>
        {installState === "installed" ? <CheckIcon size={20} aria-hidden="true" /> : null}
      </GroupRow>
      <GroupRow icon={<DownloadIcon />} testId="account-play-store" href={GOOGLE_PLAY_URL}
        title="התקנה מחנות האפליקציות" value={<bdi>Google Play</bdi>} />
      <GroupRow icon={<HeartIcon />} testId="account-play-rate" href={GOOGLE_PLAY_URL}
        title="דירוג האפליקציה בחנות" value={<bdi>Google Play</bdi>} />
    </div>
    {installNote && installState !== "installed" && <p className="account-note" role="status">{installNote}</p>}
    </section>}
    <section className="account-section" aria-labelledby="settings-version-heading">
      <h2 id="settings-version-heading" className="account-section-title">{nativeBuild ? 'גרסה' : 'גרסה ועדכונים'}</h2>
      <div className="tm-group settings-version-panel" data-testid="account-version">
        <div className="settings-build-identity"><span className="settings-tile" aria-hidden="true"><InfoIcon size={18}/></span>
          <div><strong>גרסה <NumRun>{APP_VERSION}</NumRun></strong><small><NumericVersion /></small></div>
        </div>
        {nativeBuild ? null : <UpdateCheckButton compact />}
      </div>
      {!nativeBuild && <div ref={setUpdateNoticeHost} className="empty:hidden" />}
    </section>

    <Sheet open={manualOpen} onClose={() => setManualOpen(false)} title="שיתוף האפליקציה">
      <div className="flex flex-col gap-4">
        <p className="text-[15px] text-ink">{buildSharePayload().text}</p>
        <div className="flex items-center gap-2 rounded-md border border-line bg-surface p-2">
          <input ref={linkInput} readOnly dir="ltr" value={APP_SHARE_URL} aria-label="קישור לשיתוף"
            onFocus={event => event.currentTarget.select()}
            className="min-h-11 min-w-0 flex-1 bg-transparent px-2 text-left text-[14px] text-ink" />
          <button type="button" aria-label="העתקת הקישור" onClick={() => void copyLink()}
            className="tm-icon-button flex-none"><CopyIcon size={20} /></button>
        </div>
        {manualNote ? <p role="status" className="text-[13px] text-ink-2">{manualNote}</p> : null}
        <p className="text-[13px] text-ink-2">הקישור לעמוד הראשי ואינו כולל נתונים מהחשבון שלך.</p>
      </div>
    </Sheet>
  </>;
}

function NumericVersion() { return <>בילד <NumRun>{BUILD_COMMIT.slice(0,10)}</NumRun>{BUILD_DIRTY ? " · שינויים מקומיים" : null}</>; }
