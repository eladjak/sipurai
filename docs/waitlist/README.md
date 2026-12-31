# רשימת המתנה לבטא של סיפוראי (`/waitlist`)

דף סטטי ב־`public/waitlist/` עם תהליך אישור כפול (double opt-in) ומחיקה מלאה בעת הסרה, מוגש דרך Vercel בפרויקט `ey.ai-kids-playground` (שמגיש את `www.sipurai.ai` ו־`sipurai.ai` מענף `main`).

## ארכיון קבצים

- `public/waitlist/index.html`, `style.css`, `form.js` — דף הרשמה מעוצב (RTL מלא, נגיש, רספונסיבי 375px–1440px, מכבד `prefers-reduced-motion`) עם מצבים מעוצבים: טופס, שליחה, "בדקו את תיבת המייל", "אושרתם", "הוסרתם", קישור שפג תוקף (עם שליחה מחדש), ושגיאה.
- `api/_lib/waitlist.js` — לוגיקת שרת: תקינות ונרמול מייל, טוקנים אקראיים (32 בתים) שנשמרים כ־SHA-256 בלבד, תוקף 48 שעות, הגבלת קצב לפי hash של IP עם מלח (בלי לשמור IP גולמי), honeypot, בניית ושליחת מייל אישור דרך Resend HTTP API, וממשק אחסון ל־Supabase (service role בלבד).
- `api/waitlist/index.js` — `POST /api/waitlist`
- `api/waitlist/confirm.js` — `GET /api/waitlist/confirm?token=...`
- `api/waitlist/unsubscribe.js` — `GET` / `POST /api/waitlist/unsubscribe?token=...` (מחיקה מלאה של הרשומה)
- `migrations/20261231_waitlist_signups.sql` ו־`migrations/rollbacks/20261231_waitlist_signups.rollback.sql` — מיגרציה ו־rollback לטבלת `public.waitlist_signups`.
- `vercel.json` — שני rewrites מפורשים ל־`/waitlist` ו־`/waitlist/` לפני ה־rewrite הכללי `/(.*) -> /index.html`.
- `tests/waitlist.test.js` — בדיקות יחידה (vitest, mocks בלבד, כתובות `@example.com` בלבד).

## משתני סביבה נדרשים בפרויקט Vercel (`ey.ai-kids-playground`)

שמות בלבד — אין לשמור או להדפיס ערכים בריפו:

| משתנה | חובה | תפקיד |
|---|---|---|
| `SUPABASE_URL` (או `VITE_SUPABASE_URL`) | חובה | כתובת פרויקט ה־Supabase הקיים של סיפוראי |
| `SUPABASE_SERVICE_ROLE_KEY` | חובה | מפתח service role בצד השרת בלבד (נכשל סגור 503 אם חסר) |
| `RESEND_API_KEY` | חובה | מפתח שליחה ב־Resend (נכשל סגור 503 אם חסר; לא נשמרת הצלחה מדומה) |
| `WAITLIST_RATE_LIMIT_SALT` | מומלץ | מלח אקראי ל־HMAC-SHA256 של כתובת ה־IP בהגבלת הקצב |
| `WAITLIST_BASE_URL` | אופציונלי | כתובת בסיס לקישורים במייל (ברירת מחדל: `https://www.sipurai.ai`) |
| `WAITLIST_FROM_EMAIL` | אופציונלי | שולח (ברירת מחדל: `סיפוראי <hello@sipurai.ai>`) |
| `WAITLIST_REPLY_TO` | אופציונלי | כתובת תגובה (ברירת מחדל: `hello@sipurai.ai`) |

## תהליך האישור הכפול והפרטיות

1. **הרשמה (`POST /api/waitlist`)**:
   - בודק הגבלת קצב (5 בקשות ב־15 דקות לכל hash של IP) ו־honeypot (`website`).
   - מנרמל מייל לאותיות קטנות ומאמת תקינות.
   - כתובת חדשה: נשמרת כ־`pending` עם `confirm_token_hash` (תוקף 48 שעות) ו־`unsubscribe_token_hash`, ונשלח מייל אישור RTL מ־`סיפוראי <hello@sipurai.ai>` עם `Reply-To: hello@sipurai.ai` וכותרות `List-Unsubscribe` + `List-Unsubscribe-Post`. אם שליחת המייל נכשלת, הרשומה נמחקת מיד ומוחזר `503`.
   - כתובת `pending` קיימת: שולחת מייל אישור חדש רק אם עברו לפחות 10 דקות מהשליחה הקודמת או שהטוקן פג תוקף (עם סיבוב טוקנים).
   - כתובת `confirmed` קיימת: לא נשלח מייל נוסף.
   - **תשובה אחידה**: בכל המקרים התקינים (חדש, pending, confirmed, honeypot) מוחזר `200` עם אותה הודעה בדיוק, כדי לא לחשוף אם כתובת קיימת.
2. **אישור (`GET /api/waitlist/confirm?token=...`)**:
   - מחשב SHA-256 של הטוקן. אם תקף ולא פג, מעביר ל־`confirmed`, מנקה את טוקן האישור ומפנה ל־`/waitlist/?state=confirmed`.
   - אם פג תוקף: מפנה ל־`/waitlist/?state=expired` עם טופס מובנה לשליחת קישור חדש.
   - אם לא תקף: מפנה ל־`/waitlist/?state=error`.
3. **הסרה (`GET` / `POST /api/waitlist/unsubscribe?token=...`)**:
   - **מחיקה מלאה**: מוחק את הרשומה מהטבלה לגמרי (`DELETE`), לא מסמן `unsubscribed`.
   - מפנה ל־`/waitlist/?state=unsubscribed` (או מחזיר `200 { ok: true }` ל־`POST` one-click).
   - לאחר מחיקה, הרשמה חוזרת של אותה כתובת מתחילה מחדש כ־`pending` עם אישור כפול.
4. **ניקוי תקופתי של `pending` מעל 30 יום**:
   ```sql
   DELETE FROM public.waitlist_signups
   WHERE status = 'pending' AND created_at < now() - interval '30 days';
   ```

## מיגרציה ו־Rollback (לא הורצו אוטומטית)

לפני פריסה לפרודקשן:
1. לבצע גיבוי מאומת של מסד Supabase של סיפוראי.
2. להריץ ידנית את `migrations/20261231_waitlist_signups.sql` (טבלת `public.waitlist_signups`, RLS מופעל בלי שום policy ציבורית, הרשאות ל־`service_role` בלבד).
3. לביטול במקרה צורך: לייצא נרשמים מאושרים במידת הצורך ולהריץ `migrations/rollbacks/20261231_waitlist_signups.rollback.sql`.

## אימות דומיין ב־Resend (חסם לפני שליחה אמיתית)

- יש להוסיף ולאמת את `sipurai.ai` ב־Resend ולהוסיף את רשומות ה־DNS ב־Cloudflare (`resend._domainkey.sipurai.ai` ו־`send.sipurai.ai` MX/TXT), בלי לגעת ב־MX וב־SPF של השורש כדי לשמור על `hello@sipurai.ai`.

## בדיקות

```bash
node scripts/check-api-modules.mjs
npx vitest run tests/waitlist.test.js
npm test
npm run build
npm run typecheck:gate
```
