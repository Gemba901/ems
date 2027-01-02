# Email delivery: Google Workspace SMTP relay

Status: code ready on `feat/email-smtp`. The Google admin, DNS and VPS steps below are still to do.

## Why

The API sent email through Amazon SES. We have left AWS, so nothing has been delivered since the
move to the VPS (2026-11-23). This affects:

- password reset emails
- EMS invitations sent by email, and account-link requests
- signup verification and "workspace ready" emails (company onboarding)
- email notifications

`gembapms.com` mail already runs on Google Workspace (MX `smtp.google.com`), and its DKIM key is
already published (`google._domainkey.gembapms.com`). The API now sends over plain SMTP through
Google's SMTP relay, which accepts mail from the VPS by its IP address. No new account, no extra cost.

Because the code only speaks SMTP, moving to another service later (Brevo, ZeptoMail, Postmark…) is a
settings change: new `SMTP_*` values, no code change.

## What changed in the code

- `apps/api/src/notifications/channels/email.service.ts` uses nodemailer over SMTP instead of the SES
  SDK. `send()` keeps the same signature, so its callers did not change.
- Titles, messages and button labels are now HTML-escaped. They carry names and notices that people
  typed, which were going into the email HTML unescaped.
- Connections time out (10 s to connect, 20 s idle), so a stuck mail server fails an invitation instead of
  hanging the request.
- With `SMTP_HOST` unset, email is off: sends that must be delivered fail, and outside production the
  content is logged to the console, as before.
- `@aws-sdk/client-ses` is removed. `SES_FROM_EMAIL` is replaced by `MAIL_FROM`.

### Settings

| Setting | Production | Staging | Notes |
|---|---|---|---|
| `SMTP_HOST` | `smtp-relay.gmail.com` | `smtp-relay.gmail.com` | Empty = email off |
| `SMTP_PORT` | `587` | `587` | STARTTLS is required on 587 |
| `SMTP_HELO_NAME` | `api.gembapms.tech` | `staging-api.gembapms.tech` | Google asks for a real name, not `localhost` |
| `MAIL_FROM` | `info@gembapms.com` | `info@gembapms.com` | Must be an address in `gembapms.com` |
| `MAIL_FROM_NAME` | `Gemba PMS` | `Gemba PMS (staging)` | Optional |
| `SMTP_USER` / `SMTP_PASS` | not set | not set | Only if we switch to signing in instead of the IP allowlist |

## Steps to run

### 1. Google Admin console (a Workspace super admin)

1. Open **Menu > Apps > Google Workspace > Gmail > Routing**.
2. Next to **SMTP relay service**, click **Configure** (or **Add another rule**). Name it `Gemba VPS`.
3. **Allowed senders:** *Only addresses in my domains*.
4. **Authentication:** tick *Only accept mail from the specified IP addresses* and add the VPS:
   `91.108.122.59`. Also add the VPS IPv6 address if it has one (step 3 shows how to check). If
   the VPS connects over IPv6, Google sees that address instead and refuses the mail.
5. Tick **Require TLS encryption**.
6. Save. Google says changes can take up to 24 hours, usually much less.

Limits: 10,000 recipients a day for each sending address, and 100 recipients per message. That is far
above what we send.

### 2. DNS for gembapms.com: add SPF

`gembapms.com` has **no SPF record** today (DMARC exists with `p=none`, and DKIM is published). Without
SPF, relayed mail is more likely to land in spam. Where the `gembapms.com` DNS is managed, add:

```
Type: TXT   Name: @   Value: v=spf1 include:_spf.google.com ~all
```

Check that only one SPF record exists. In the Admin console, under **Apps > Google Workspace > Gmail >
Authenticate email**, confirm DKIM signing is **on** for `gembapms.com` (the key is published, but
signing can still be off).

Check from any machine:

```bash
dig +short TXT gembapms.com             # should show v=spf1 include:_spf.google.com ~all
```

### 3. VPS: check the relay is reachable

```bash
ssh gemba
ip -6 addr show scope global            # any address here goes into step 1.4
openssl s_client -starttls smtp -connect smtp-relay.gmail.com:587 -quiet </dev/null 2>&1 | head -n 3
```

The second command should print a `250` greeting from Google. If it hangs, outbound port 587 is blocked
and Hostinger support has to open it.

### 4. VPS: settings for each API

In `/home/deploy/.env` (production) and `/home/deploy/.env.staging` (staging): remove `SES_FROM_EMAIL`
and add the values from the table above. Then deploy the API from this branch the usual way
(build the image, recreate the container). The lockfile changed, so the image must be rebuilt, not only
restarted.

### 5. Test

1. On staging, use **Forgot password** with your own address. The mail should arrive within a minute.
   Open it and check the headers (*Show original* in Gmail): SPF, DKIM and DMARC should all say `PASS`.
2. Send one EMS invitation by email to a test employee. It should show as sent, not *Failed*.
3. If anything fails, read the API log: `docker logs gemba-api-staging --since 10m | grep -i email`.
   - `550 … relay denied` / `Invalid credentials for relay`: the IP in step 1.4 is wrong or not active yet.
   - Timeout: port 587 is blocked (step 3).
4. Repeat 1 on production.

## After this

- Company signup was switched off because SES was blocked (`ONBOARDING_ENABLED`). Once email
  works, it can be switched back on.
- The AWS-era write-ups in `infra/company-onboarding/` and `infra/staging/README.md` still describe
  SES. They are historical and were not rewritten.
- We have no bounce or complaint handling. That is fine at current volume. If volume grows, a
  transactional service with delivery events is the next step, and it only needs new `SMTP_*` values.
