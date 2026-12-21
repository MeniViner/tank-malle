import { useState } from "react";
import { initials } from "../lib/format";
import { UserIcon } from "./icons";

/** Google photo with a token-coloured initials fallback. `surface` is the v3 Home header look (initial on --surface). */
export function Avatar({
  name,
  photoURL,
  size = 38,
  surface = false,
}: {
  name?: string | null;
  photoURL?: string | null;
  size?: number;
  surface?: boolean;
}) {
  const [failedPhoto, setFailedPhoto] = useState<string | null>(null);
  // Home uses the first two letters, not the first letters of two words.
  const letters = surface ? (name?.match(/\p{L}\p{M}*/gu) ?? []).slice(0, 2).join("") : initials(name);

  if (photoURL && failedPhoto !== photoURL) {
    return (
      <img
        src={photoURL}
        alt=""
        width={size}
        height={size}
        referrerPolicy="no-referrer"
        onError={() => setFailedPhoto(photoURL)}
        className="rounded-full object-cover"
        style={{ width: size, height: size }}
      />
    );
  }

  return (
    <span
      aria-hidden="true"
      className={surface ? "tm-avatar-initial flex items-center justify-center rounded-full bg-surface text-ink" : "flex items-center justify-center rounded-full bg-accent-soft font-bold text-ink"}
      style={{ width: size, height: size, fontSize: Math.round(size * (surface ? 0.47 : 0.4)) }}
    >
      {letters || <UserIcon size={Math.round(size * 0.5)} />}
    </span>
  );
}
