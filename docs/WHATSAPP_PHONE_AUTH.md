# BARHAMTOSH phone/password and WhatsApp verification

## Account policy
- Sign in using mobile number + secret password.
- During new registration, full name, age, and gender (male/female) are required.
- Phone ownership is verified once by a six-digit WhatsApp code before the account is activated.
- Existing OTP-era accounts must use the "تحديث حساب قديم" flow to set a password and complete age/gender.
- Passwords use the existing Scrypt helper. OTP values are hashed, expire after five minutes, and allow at most five attempts.
- The old OTP-only endpoints are blocked in production. Test-only preview OTP requires the explicit `BARHAMTOSH_ALLOW_PREVIEW_OTP=true` flag and is not allowed when `NODE_ENV=production`.

## API
- `POST /api/auth/register`: `{ phone, password, name, age, gender, username?, email? }`; sends WhatsApp OTP and returns 202.
- `POST /api/auth/verify-registration`: `{ phone, code }`; activates the account and returns a session.
- `POST /api/auth/login`: `{ phone, password }`; returns a session for active, verified accounts.
- `POST /api/auth/upgrade/request`: `{ phone }`; sends a WhatsApp OTP to an existing legacy account.
- `POST /api/auth/upgrade/verify`: `{ phone, code, password, age, gender }`; completes the legacy account upgrade.

## WhatsApp sender
The intended sender is `01551081494`. Meta Cloud API delivery requires the WhatsApp Business Phone Number ID, access token, Graph API version, and an approved utility template whose body contains one text placeholder for the OTP. Configure these as server environment variables; never place tokens in frontend code or commit them to GitHub.

## Staging gate
Set all WhatsApp variables on the hosting service, verify that the Phone Number ID belongs to the approved sender, and test real delivery in staging. Then run `npm test`, `npm run lint`, and `npm run build`. The previous domain routes and role permissions remain in place; do not remove the legacy domain backend as part of this auth change.
