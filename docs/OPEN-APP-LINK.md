# פתיחה ישירה של טנק מלא מקישור

עודכן: 24 בדצמבר 2026

גרסה זו משלבת את מסנני Android ואת השחזור בווב. תוצאות אימות ההתקנה של הגרסה המאוחדת יתועדו בנפרד.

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

הטביעה של Play אומתה מול `generatedApks` של גרסה 32 דרך Android Publisher API. היא שייכת לתעודת החתימה של Google, ולא למפתח ההעלאה. **שתי הטביעות נדרשות**: זו של Play עבור מתקינים דרך החנות, וזו של מפתח ההעלאה עבור APK שמופץ ישירות. אם בעתיד מסובבים את מפתח חתימת ההפצה ב-Play, יש לעדכן את `assetlinks.json` לפני פרסום הגרסה.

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

## גרסה 1.11.20 (build 32)

- הבנייה: `2730eac` על הענף `release/1.11.20-app-link`, עם `TANK_MALLE_BUILD_NUMBER=32`.
- הועלתה ל-Google Play במסלולים `internal` ו-`alpha`, בסטטוס `completed`.
- הקבצים נשמרו בתיקיית `tank-malle-app-link-1.11.20-artifacts`:
  - `tank-malle-1.11.20-build32.aab` — `16DF5E7AE4877F34666E58F90C644A91A54183395783D8914DD2844D669675A4`
  - `tank-malle-1.11.20-build32-upload-key.apk` — `1CCE31AE0AE054DD9871DFA5405B51AE501222CB74B241DADA296BE600FE6C36`
  - `tank-malle-1.11.20-build32-play-signed.apk` — `9320CCCE4726784200F85FF572307F3F7157927BFFF248B84B6F16B04F55B887` (APK אוניברסאלי שהורד מ-Play לאחר החתימה מחדש)
- אימות במכשיר Android API 36:
  - התקנת ה-APK החתום על ידי Play: `pm get-app-links com.meniviner.tankmalle` מחזיר `verified` עבור `tank-malle.web.app`.
  - `am start -a android.intent.action.VIEW -c android.intent.category.DEFAULT -c android.intent.category.BROWSABLE -d "https://tank-malle.web.app/app"` נפתח ב-`MainActivity`.
  - `am start -a android.intent.action.VIEW -d "tankmalle://app"` נפתח ב-`MainActivity`.
- אם האימות לא מסומן מיד после התקנה, ייתכן ש-Google עדיין מגישה גרסה קודמת של `assetlinks.json` מהמטמון (עד כשעה). אפשר לזרז בדיקה חוזרת:
  `adb shell pm verify-app-links --re-verify com.meniviner.tankmalle`
- עמוד החנות הציבורי עדיין מחזיר `404` כל עוד הגרסה נמצאת בבדיקות סגורות; קישור `/app` עובד למי שכבר התקין את הגרסה החדשה.
