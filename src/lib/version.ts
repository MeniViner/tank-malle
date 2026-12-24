import { nativeBuild } from './native/platform';

/** Hosting and native distribution can release independently. */
export const NATIVE_APP_VERSION = "1.12.0";
export const WEB_APP_VERSION = "1.11.21";
export const APP_VERSION = nativeBuild ? NATIVE_APP_VERSION : WEB_APP_VERSION;

export const BUILD_COMMIT = __BUILD_COMMIT__;
export const BUILD_DIRTY = __BUILD_DIRTY__;
