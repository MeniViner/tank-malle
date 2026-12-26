declare const __TANK_MALLE_NATIVE__: boolean;
export const nativeBuild = typeof __TANK_MALLE_NATIVE__ !== 'undefined' && __TANK_MALLE_NATIVE__;

declare const __TANK_MALLE_ANDROID__: boolean;
export const androidBuild = typeof __TANK_MALLE_ANDROID__ !== 'undefined' && __TANK_MALLE_ANDROID__;

// Web (including installed PWAs) and Android share the same scroll layout.
export const pinnedHeaders = !nativeBuild || androidBuild;
