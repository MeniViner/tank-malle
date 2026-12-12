# פתיחה ישירה של טנק מלא מקישור

עודכן: 12 בדצמבר 2026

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

כדי ש-Android יאמת את הדומיין, `public/.well-known/assetlinks.json` כולל את החבילה ואת טביעת ה-SHA-256 של תעודת החתימה שממנה נבנה ה-APK הישיר:

```
DD:54:DF:95:B1:4F:9B:4B:A0:05:90:65:76:DD:51:12:6B:0C:01:3F:85:D9:83:A1:D7:29:72:0C:C4:BC:93:57
```

**חשוב:** אם האפליקציה מופצת ב-Google Play עם Play App Signing, אנדרואיד בודק את תעודת **חתימת ההפצה של Google**, לא את מפתח ההעלאה. במקרה כזה יש להוסיף למערך `sha256_cert_fingerprints` גם את טביעת התעודה מ-Play Console (App integrity → App signing key certificate). אפשר להשאיר את שתי הטביעות יחד.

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
