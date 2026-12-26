# LostLink Student Onboarding Guide (IILM University, Greater Noida)

LostLink helps students at IILM University, Greater Noida report lost belongings, list found items, verify ownership privately, message the other person safely, and arrange a supervised handover at an approved campus desk.

LostLink is free for students. It runs as a responsive web application (Progressive Web App) at `https://lostlink.cv` on Android Chrome, iPhone and iPad Safari, and desktop browsers (Chrome, Safari, Firefox, and Microsoft Edge).

## Supported devices and installing as an app

You do not need to download anything from an app store.

- **Android (Chrome):** Open `https://lostlink.cv`, tap the browser menu, and choose **Install app** (or **Add to Home screen**).
- **iPhone and iPad (Safari):** Open `https://lostlink.cv` in Safari, tap the **Share** button, and choose **Add to Home Screen**. If you want browser push alerts on iOS, open LostLink from the Home Screen icon before enabling notifications under `/settings`.
- **Desktop (Chrome, Edge, Safari):** Open `https://lostlink.cv` in your normal browser, or click the install icon in the address bar where supported.

## Step 1: Create your account

Open `/register` (or click **Register** on the homepage). Because LostLink is launching first for IILM University, Greater Noida, your campus is selected automatically.

Choose the registration path that matches your email address:

### Path A: University email (available once IILM IT approves official student domains)

1. Enter your full name, your university-issued email address, and a password (at least 10 characters with uppercase, lowercase, and a number).
2. Complete the security check if displayed and accept the Privacy Policy and Terms.
3. Click **Continue** to receive a 6-digit verification code by email.
4. Enter the 6-digit code within 5 minutes. If you do not see the email, check your spam folder and wait for the cooldown timer before clicking **Resend code**.
5. Complete your student profile (optional course or department and academic year). Because your email matches an approved university domain, your campus membership activates immediately.

### Path B: Personal email and enrollment number (`No University Email`)

Use this option if you do not have an institutional email address or while official university domains are still awaiting confirmation.

1. Switch to the **No University Email** tab on `/register`.
2. Enter your full name, personal email address, student enrollment number, and a strong password.
3. Verify your personal email address using the 6-digit code sent to your inbox.
4. Complete your student profile.
5. Wait for an IILM University Administrator to review and approve your enrollment request. Your account status stays **Pending approval** until a coordinator verifies your student membership. During pending review, campus reports and messaging stay locked to protect student privacy.

### Optional Google sign-in

If **Continue with Google** is enabled, signing in with a personal Gmail account does not automatically grant campus access. Personal Gmail accounts are routed through administrator-reviewed membership verification.

## Step 2: Report a lost or found item

Sign in and open `/report/lost` (**I lost something**) or `/report/found` (**I found something**). The guided form has 5 steps and saves a local draft in your browser if your connection drops.

1. **Item information:** Choose one of the 15 item categories, enter a clear title, and add brand and colors if known.
2. **Campus location and date:** Select the campus building or area from the approved list and enter when the item was lost or found. For found items, indicate whether the item is still with you or has been deposited at a campus security desk or lost-and-found office.
3. **Description and photos:** Add helpful public details and up to 3 photos from your camera or gallery (images are compressed automatically to stay under 5 MB). Never include full Aadhaar numbers, bank card numbers, home addresses, or hostel room numbers in public descriptions or photos.
4. **Private ownership details:**
   - For lost items, add private identifying details (such as a serial number, sticker under a laptop cover, or wallpaper description) that stay encrypted and hidden from public listings.
   - For found items, optionally add verification questions that a claimant must answer to prove ownership.
5. **Review and submit:** Confirm the summary and submit your report. You can edit details, update custody status, mark an item resolved, or archive it later from `/items/[id]`.

If you find a hazardous, suspicious, or official government identity item, take it directly to Campus Security or the main reception desk immediately.

## Step 3: Search listings and check potential matches

- Open `/discover` to search campus reports by keyword, category, type (`Lost` or `Found`), status, campus location, date range, or custody desk.
- Open `/matches` to review potential matches generated by LostLink's deterministic matching engine (comparing category, item name, description, campus location, timing, brand, and color).
- Each match explains why two reports were paired. Dismiss unrelated suggestions (you can restore them later) or open the matching report to submit a claim.

## Step 4: Claim an item with private proof

1. Open the found item page (`/items/[id]`) and click **Claim this item**.
2. Answer any verification questions set by the finder and provide private ownership details (plus optional proof photos such as a purchase receipt).
3. LostLink encrypts your ownership proof and stores private attachments in a restricted bucket. Other students cannot view your evidence.
4. Track your claim on `/claims` and `/claims/[id]`. The finder or an IILM University Administrator may request additional proof before approving the claim.

## Step 5: Message safely and complete a desk handover

1. Once a claim or verified item conversation starts, use `/messages` to coordinate handover timing without sharing your phone number or private address.
2. If anyone sends inappropriate messages or requests an unsafe meetup, click **Report message** or **Block user** inside the conversation header.
3. Always meet at an official staffed campus security desk or lost-and-found office listed under `/college-admin` approved locations. Never arrange handovers inside private hostel rooms or off-campus residences.
4. When your claim is approved:
   - Open `/claims/[id]` to view or generate the single-use 6-digit handover confirmation code (codes expire automatically and lock after failed attempts).
   - At the desk, the custodian (finder or Campus Security staff) enters the 6-digit code to record the handover.
   - The claim moves to **Returned** and the linked lost report closes automatically.

## Managing your profile, notifications, and data

- **Profile (`/profile`):** Update your display name, department, or academic year, change your password, and optionally enable Two-Factor Authentication (TOTP).
- **Notifications (`/notifications` and `/settings`):** Control email and browser alerts for matches, messages, claims, evidence requests, handovers, and membership updates. Notification alerts hide private chat text, ownership evidence, and handover codes so sensitive details never appear on lock screens.
- **Data export and account deletion (`/settings`):** Download a JSON export of your account data or permanently delete your account after re-entering your password (accounts with an active handover in progress must complete or cancel the handover first).

## Need help?

If you cannot verify your email, have a disputed claim, or need assistance with campus handover locations, use `/contact` or email `support@lostlink.cv`.
