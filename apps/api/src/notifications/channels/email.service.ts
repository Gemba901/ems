import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createTransport, type Transporter } from 'nodemailer';

export interface EmailPayload {
  to: string;
  subject: string;
  title: string;
  message: string;
  actionUrl?: string;
  actionLabel?: string;
}

/** Escapes text for HTML. Titles and messages carry names and notices that people typed. */
export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** The HTML and plain-text bodies of one email. */
export function renderEmail({
  title,
  message,
  actionUrl,
  actionLabel,
}: EmailPayload): { html: string; text: string } {
  const label = actionLabel ?? 'View Details';
  const ctaBlock = actionUrl
    ? `<div style="margin:32px 0;text-align:center;">
                 <a href="${escapeHtml(actionUrl)}"
                    style="display:inline-block;background:#2563eb;color:#fff;text-decoration:none;
                           padding:12px 28px;border-radius:6px;font-size:14px;font-weight:600;">
                   ${escapeHtml(label)}
                 </a>
               </div>`
    : '';

  const html = `<!DOCTYPE html>
<html lang="en">
<head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1.0"></head>
<body style="margin:0;padding:0;background:#f1f5f9;font-family:'Segoe UI',Arial,sans-serif;">
  <table width="100%" cellpadding="0" cellspacing="0" style="background:#f1f5f9;padding:40px 0;">
    <tr><td align="center">
      <table width="600" cellpadding="0" cellspacing="0" style="max-width:600px;width:100%;">

        <!-- Header -->
        <tr>
          <td style="background:#1e40af;padding:24px 32px;border-radius:8px 8px 0 0;">
            <p style="margin:0;color:#fff;font-size:20px;font-weight:700;letter-spacing:0.5px;">
              Gemba PMS
            </p>
          </td>
        </tr>

        <!-- Body -->
        <tr>
          <td style="background:#fff;padding:32px;border-left:1px solid #e2e8f0;border-right:1px solid #e2e8f0;">
            <h2 style="margin:0 0 12px;font-size:20px;color:#0f172a;">${escapeHtml(title)}</h2>
            <p style="margin:0;font-size:15px;color:#475569;line-height:1.6;">${escapeHtml(message)}</p>
            ${ctaBlock}
          </td>
        </tr>

        <!-- Footer -->
        <tr>
          <td style="background:#f8fafc;padding:16px 32px;border:1px solid #e2e8f0;border-top:none;border-radius:0 0 8px 8px;">
            <p style="margin:0;font-size:12px;color:#94a3b8;text-align:center;">
              This is an automated notification from Gemba PMS. Please do not reply to this email.
            </p>
          </td>
        </tr>

      </table>
    </td></tr>
  </table>
</body>
</html>`;

  const text = `${title}\n\n${message}${actionUrl ? `\n\n${label}: ${actionUrl}` : ''}`;
  return { html, text };
}

/**
 * Sends email over SMTP. Production uses the Google Workspace SMTP relay (see docs/email-delivery.md),
 * but any SMTP service works: only the SMTP_* settings change.
 * With SMTP_HOST unset, email is off: sends fail, and outside production the content is logged instead.
 */
@Injectable()
export class EmailService {
  private readonly logger = new Logger(EmailService.name);
  private readonly transport: Transporter | null;
  private readonly from: string;

  constructor(private config: ConfigService) {
    const host = this.config.get<string>('SMTP_HOST')?.trim();
    const port = Number(this.config.get<string>('SMTP_PORT') ?? 587);
    // Port 465 starts encrypted. Others (587) must upgrade with STARTTLS, so mail never goes unencrypted.
    const secure =
      (this.config.get<string>('SMTP_SECURE') ?? String(port === 465)) ===
      'true';
    const user = this.config.get<string>('SMTP_USER')?.trim();
    const pass = this.config.get<string>('SMTP_PASS');
    const address = this.config.get<string>('MAIL_FROM', 'info@gembapms.com');
    const name = this.config.get<string>('MAIL_FROM_NAME', 'Gemba PMS');
    this.from = `${name} <${address}>`;

    this.transport = host
      ? createTransport({
          host,
          port,
          secure,
          requireTLS: !secure,
          // No user: the relay accepts the server by its IP address instead.
          ...(user ? { auth: { user, pass } } : {}),
          // The name the server introduces itself with. Google's relay expects a real domain, not "localhost".
          ...(this.config.get<string>('SMTP_HELO_NAME')
            ? { name: this.config.get<string>('SMTP_HELO_NAME') }
            : {}),
          // An invitation batch sends one by one: a stuck connection must fail, not hang the request.
          connectionTimeout: 10_000,
          greetingTimeout: 10_000,
          socketTimeout: 20_000,
        })
      : null;
    if (!this.transport)
      this.logger.warn('SMTP_HOST is not set: email is off.');
  }

  async send(
    payload: EmailPayload,
    options: { requireDelivery?: boolean } = {},
  ): Promise<void> {
    const { to, subject } = payload;
    const { html, text } = renderEmail(payload);

    try {
      if (!this.transport) throw new Error('SMTP_HOST is not set');
      await this.transport.sendMail({
        from: this.from,
        to,
        subject,
        html,
        text,
      });
      this.logger.log(`Email sent to ${to}: "${subject}"`);
    } catch (err) {
      // Verification links must never be logged or reported as delivered on failure.
      if (options.requireDelivery) {
        this.logger.error(
          `Failed to send email to ${to}: ${(err as Error).message}`,
        );
        throw new Error('Email delivery failed');
      }
      this.logger.error(
        `Failed to send email to ${to}: ${(err as Error).message}`,
      );

      // Outside production, surface the content (and any action link) directly in the
      // console so local/staging testing isn't blocked on email set-up.
      if (process.env.NODE_ENV !== 'production') {
        this.logger.warn(
          `[DEV FALLBACK] Email to ${to} not delivered — content below:\n` +
            `Subject: ${subject}\n${text}`,
        );
      }
    }
  }
}
