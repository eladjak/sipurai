# רשימת המתנה לבטא של סיפוראי (`/waitlist`)

דף סטטי ב־`public/waitlist/` עם תהליך אישור כפול (double opt-in) ומחיקה מלאה בעת הסרה, מוגש דרך Vercel בפרויקט `ey.ai-kids-playground` (שמגיש את `www.sipurai.ai` ו־`sipurai.ai` מענף `main`).

## ארכיון קבצים

- `public/waitlist/index.html`, `style.css`, `form.js` — דף הרשמה מעוצב (RTL מלא, נגיש, רספונסיבי 375px–1440px, מכבד `prefers-reduced-motion`) עם מצבים מעוצבים: טופס, שליחה, "בדקו את תיבת המייל", "אושרתם", "הוסרתם", "לא מצאנו רשומה להסרה" (`unsub-error`), קישור שפג תוקף (עם שליחה מחדש), ושגיאה.
- `api/_lib/waitlist.js` — לוגיקת שרת: תקינות ונרמול מייל, טוקן אישור אקראי (32 בתים) וטוקן הסרה יציב (HMAC-SHA256 של מזהה הרשומה עם `WAITLIST_TOKEN_SECRET`) שנשמרים כ־SHA-256 בלבד, תוקף 48 שעות, הגבלת קצב לפי hash של IP + תקרה יומית כוללת להגנה על מכסת Resend, honeypot, בניית ושליחת מייל אישור דרך Resend HTTP API, דפי אישור/הסרה ב־GET המוגנים מסורקי קישורים, וממשק אחסון ל־Supabase (service role בלבד).
- `api/waitlist/index.js` — `POST /api/waitlist`
- `api/waitlist/confirm.js` — `GET` מציג דף אישור עם כפתור (בלי לשנות מצב); `POST` מאשר ומפנה ל־`/waitlist/?state=confirmed|expired|error`
- `api/waitlist/unsubscribe.js` — `GET` מציג דף אישור הסרה עם כפתור (בלי למחוק); `POST` מוחק לצמיתות (תומך בטופס דפדפן וב־`List-Unsubscribe-Post: List-Unsubscribe=One-Click`)
- `api/cron/waitlist-cleanup.js` — cron יומי מוגן ב־`Authorization: Bearer <CRON_SECRET>` המוחק רשומות `pending` מעל 30 יום
- `migrations/20261231_waitlist_signups.sql` ו־`migrations/rollbacks/20261231_waitlist_signups.rollback.sql` — מיגרציה ו־rollback לטבלת `public.waitlist_signups`
- `vercel.json` — שני rewrites מפורשים ל־`/waitlist` ו־`/waitlist/` לפני ה־rewrite הכללי `/(.*) -> /index.html`, ו־cron יומי ל־`/api/cron/waitlist-cleanup`
- `tests/waitlist.test.js` — בדיקות יחידה (vitest, mocks בלבד, כתובות `@example.com` בלבד)

## משתני סביבה נדרשים בפרויקט Vercel (`ey.ai-kids-playground`)

שמות בלבד — אין לשמור או להדפיס ערכים בריפו:

| משתנה | חובה | תפקיד |
|---|---|---|
| `SUPABASE_URL` (או `VITE_SUPABASE_URL`) | חובה | כתובת פרויקט ה־Supabase הקיים של סיפוראי |
| `SUPABASE_SERVICE_ROLE_KEY` | חובה | מפתח service role בצד השרת בלבד (נכשל סגור 503 אם חסר) |
| `RESEND_API_KEY` | חובה | מפתח שליחה ב־Resend (נכשל סגור 503 אם חסר) |
| `WAITLIST_TOKEN_SECRET` | חובה | סוד שרת לגזירת טוקן הסרה יציב ב־HMAC-SHA256 לכל רשומה (נכשל סגור 503 אם חסר) |
| `CRON_SECRET` | חובה ל־cron | סוד Bearer להפעלת `api/cron/waitlist-cleanup` (נכשל סגור 401 אם חסר) |
| `WAITLIST_DAILY_EMAIL_CAP` | אופציונלי | תקרה יומית כוללת למיילי אישור (ברירת מחדל: `80`, שומר מרווח מתחת למכסת 100 ביום ב־Resend) |
| `WAITLIST_RATE_LIMIT_SALT` | מומלץ | מלח אקראי ל־HMAC-SHA256 של כתובת ה־IP בהגבלת הקצב |
| `WAITLIST_BASE_URL` | אופציונלי | כתובת בסיס לקישורים במייל (ברירת מחדל: `https://www.sipurai.ai`) |
| `WAITLIST_FROM_EMAIL` | אופציונלי | שולח (ברירת מחדל: `סיפוראי <hello@sipurai.ai>`) |
| `WAITLIST_REPLY_TO` | אופציונלי | כתובת תגובה (ברירת מחדל: `hello@sipurai.ai`) |

## תהליך האישור הכפול והפרטיות

1. **הרשמה (`POST /api/waitlist`)**:
   - בודק הגבלת קצב (5 בקשות ב־15 דקות לכל hash של IP), honeypot (`website`), תקינות מייל, קיום סודות (`WAITLIST_TOKEN_SECRET`, `RESEND_API_KEY`), ותקרה יומית כוללת (`last_email_sent_at` ב־24 השעות האחרונות) — לפני בדיקת קיום הכתובת.
   - כתובת חדשה: נשמרת כ־`pending` עם `confirm_token_hash` (תוקף 48 שעות) ו־`unsubscribe_token_hash` יציב (HMAC של מזהה הרשומה). `last_email_sent_at` מתעדכן רק אחרי שליחה מוצלחת. אם שליחת המייל נכשלת, הרשומה נמחקת מיד ומוחזרת אותה תשובת `200` אחידה כדי לא לחשוף קיום כתובת.
   - כתובת `pending` קיימת: שולחת מייל אישור חדש רק אם עברו לפחות 10 דקות מהשליחה המוצלחת הקודמת או שהטוקן פג תוקף. טוקן ההסרה נשאר יציב, ו־`last_email_sent_at` מתעדכן רק אחרי שליחה מוצלחת.
   - כתובת `confirmed` קיימת: לא נשלח מייל נוסף.
   - **תשובה אחידה**: בכל המקרים התקינים (חדש, pending, confirmed, honeypot, וכשל שליחה זמני) מוחזר `200` עם אותה הודעה בדיוק.
2. **אישור (`GET` + `POST /api/waitlist/confirm`)**:
   - `GET /api/waitlist/confirm?token=...` רק מציג דף אישור מעוצב (RTL) עם כפתור `POST` — בטוח מפני סורקי קישורים במייל.
   - `POST /api/waitlist/confirm` מאמת את הטוקן. אם תקף ולא פג, מעביר ל־`confirmed` (ושומר את ה־hash של הטוקן כך שלחיצה שנייה על הקישור מציגה "אושרתם" ולא שגיאה) ומפנה ל־`/waitlist/?state=confirmed`.
3. **הסרה (`GET` + `POST /api/waitlist/unsubscribe`)**:
   - `GET /api/waitlist/unsubscribe?token=...` רק מציג דף אישור הסרה מעוצב (RTL) עם כפתור `POST` — בטוח מפני סורקי קישורים.
   - `POST /api/waitlist/unsubscribe` מוחק את הרשומה לצמיתות (`DELETE`), ותומך גם ב־RFC 8058 (`List-Unsubscribe-Post: List-Unsubscribe=One-Click`).
   - אם הטוקן לא זוהה או לא נמחקה אף רשומה, לא מוצגת הצלחה — מוחזרת הפניה ל־`/waitlist/?state=unsub-error` (או `404 { ok: false }` ב־one-click).
4. **ניקוי תקופתי של `pending` מעל 30 יום**:
   - רץ אוטומטית דרך `api/cron/waitlist-cleanup` (`0 3 * * *` ב־`vercel.json`), מוגן ב־`CRON_SECRET`.

## מיגרציה ו־Rollback (לא הורצו אוטומטית)

לפני פריסה לפרודקשן:
1. לבצע גיבוי מאומת של מסד Supabase של סיפוראי.
2. להריץ ידנית את `migrations/20261231_waitlist_signups.sql`.
3. לביטול במקרה צורך: לייצא נרשמים מאושרים במידת הצורך ולהריץ `migrations/rollbacks/20261231_waitlist_signups.rollback.sql`.

## בדיקות

```bash
node scripts/check-api-modules.mjs
npx vitest run tests/waitlist.test.js
npx vitest run
npm run build
npm run typecheck:gate
```
