# פתיחה ישירה של טנק מלא מקישור

עודכן: 20 בדצמבר 2026

שחזור הווב כולל את דף הפתיחה ואת קובץ השיוך בלבד. מסנני Android המתוארים להלן נמצאים בענף גרסת האנדרואיד; הם לא נוספו על ידי שחזור זה. פתיחת האפליקציה מקישור דורשת גרסה מותקנת שתומכת בהם.

## מה נבדק

- חבילת האפליקציה: `com.meniviner.tankmalle` (`android/app/build.gradle`,‏ `capacitor.config.ts`, וגם המניפסט שחולץ מ-`Tank-Malle-1.10.1-build4.apk`).
- ה-APK הקיים (1.10.1, וגם קוד המניפסט ב-`origin/main`) מכיל רק `MAIN`/`LAUNCHER`. אין `android.intent.category.BROWSABLE`, אין `android:scheme` מותאם ואין `android:host` לדומיין. לכן **גרסה מותקנת לא יכולה להיפתח מקישור דפדפן** — זו הגבלת אבטחה של אנדרואיד, לא באג באתר.
- עמוד האפליקציה ב-Google Play עבור החבילה הזו החזיר `404` בבדיקה ציבורית. אם האפליקציה נמצאת במסלול בדיקה סגור, העמוד יעבוד רק למשתמשים מחוברים שהם בודקים. יש לוודא את מצב הפרסום ב-Play Console.

## מה נבנה באתר

- הנתיב היציב: `https://tank-malle.web.app/app` (קובץ `public/app.html`, rewrite ב-`firebase.json`).
- `/open` **לא** שימש לעמוד הזה: הוא כבר משמש להפניית התראות Push (`/open?vehicle=…&to=…`, ‏`src/screens/OpenNotification.tsx`). שימוש בו היה שובר קישורי התראות קיימים.
- העמוד מציג כפתור ניסיון פתיחה באמצעות `intent://app#Intent;scheme=tankmalle;package=com.meniviner.tankmalle;…`, כפתור ל-Google Play, והסבר למשתמשים שהתקינו APK ישירות.
- `firebase.json` מגיש את `/app` ואת `/.well-known/assetlinks.json` ישירות, עם `Cache-Control: no-cache`, ולא נותן ל-rewrite של ה-SPA לבלוע אותם.‏ `appAssociation` הוגדר ל-`NONE` כדי ש-Firebase לא יחזיר `[]` אוטומטי במקום הקובץ שלנו.
- ה-Service Worker לא מציג את מעטפת ה-SPA בנתיבים `/app` ו-`/.well-known/*` (`navigateFallbackDenylist` ב-`vite.config.ts`). שימו לב: משתמש עם Service Worker ישן שכבר שולט באתר עשוי לקבל את `index.html` הישן עד שהדפדפן יטען את ה-SW החדש.

## מה הוכן לגרסת האנדרואיד הבאה

ב-`android/app/src/main/AndroidManifest.xml` נוספו שני מסננים ל-`MainActivity`:

1. App Link מאומת: `https://tank-malle.web.app/app` עם `autoVerify="true"`.
2. Scheme גיבוי: `tankmalle://app`.

כדי ש-Android יאמת את הדומיין, `public/.well-known/assetlinks.json` כולל את החבילה ואת שתי טביעות ה-SHA-256 הרלוונטיות:

```
# מפתח ההעלאה (החתימה על קובץ ה-AAB ועל APK להתקנה ישירה)
DD:54:DF:95:B1:4F:9B:4B:A0:05:90:65:76:DD:51:12:6B:0C:01:3F:85:D9:83:A1:D7:29:72:0C:C4:BC:93:57

# תעודת חתימת ההפצה של Google Play (Play App Signing)
0C:C8:67:18:F7:A1:1A:FE:26:51:6C:EC:4D:EB:39:3C:13:9F:50:88:45:19:F7:AF:E9:4D:B8:D9:3C:11:73:5A
```

הטביעה של Play אומתה מול `generatedApks` של גרסה 31 דרך Android Publisher API. היא שייכת לתעודת החתימה של Google, ולא למפתח ההעלאה. **שתי הטביעות נדרשות**: זו של Play עבור מתקינים דרך החנות, וזו של מפתח ההעלאה עבור APK שמופץ ישירות. אם בעתיד מסובבים את מפתח חתימת ההפצה ב-Play, יש לעדכן את `assetlinks.json` לפני פרסום הגרסה.

בדיקה אחרי התקנת גרסה חדשה:

```bash
adb shell am start -a android.intent.action.VIEW \
  -d "https://tank-malle.web.app/app"

adb shell am start -a android.intent.action.VIEW \
  -d "tankmalle://app"
```

אם ההרשאה לא אומתה, אנדרואיד 12 ומעלה יעדיף את הדפדפן; במקרה כזה הכפתור בעמוד משתמש ב-scheme הגיבוי.

## פריסה

```bash
npm run build
npx firebase deploy --only hosting --project tank-malle
```

לאחר הפריסה:

```bash
curl -s https://tank-malle.web.app/app | head
curl -s https://tank-malle.web.app/.well-known/assetlinks.json
```
