import { ConfigService } from '@nestjs/config';
import { createTransport } from 'nodemailer';
import { EmailService, renderEmail } from './email.service';

jest.mock('nodemailer', () => ({ createTransport: jest.fn() }));

const sendMail = jest.fn();
const mockedCreateTransport = createTransport as jest.Mock;

function service(env: Record<string, string>) {
  const config = {
    get: (key: string, fallback?: string) => env[key] ?? fallback,
  } as unknown as ConfigService;
  return new EmailService(config);
}

const payload = {
  to: 'amina@example.com',
  subject: 'Your BEES account',
  title: 'Welcome',
  message: 'Create your password.',
  actionUrl: 'https://bees.example/invite#token=abc',
  actionLabel: 'Create password',
};

beforeEach(() => {
  sendMail.mockReset().mockResolvedValue({ messageId: '1' });
  mockedCreateTransport.mockReset().mockReturnValue({ sendMail });
});

describe('EmailService', () => {
  it('sends over the configured SMTP relay from the Gemba address', async () => {
    const email = service({
      SMTP_HOST: 'smtp-relay.gmail.com',
      SMTP_HELO_NAME: 'api.gembapms.tech',
      MAIL_FROM: 'info@gembapms.com',
    });
    await email.send(payload, { requireDelivery: true });

    expect(mockedCreateTransport).toHaveBeenCalledWith(
      expect.objectContaining({
        host: 'smtp-relay.gmail.com',
        port: 587,
        secure: false,
        requireTLS: true,
        name: 'api.gembapms.tech',
      }),
    );
    const [options] = mockedCreateTransport.mock.calls[0] as [
      Record<string, unknown>,
    ];
    expect(options).not.toHaveProperty('auth');
    expect(sendMail).toHaveBeenCalledWith(
      expect.objectContaining({
        from: 'Gemba PMS <info@gembapms.com>',
        to: 'amina@example.com',
        subject: 'Your BEES account',
      }),
    );
  });

  it('logs in when a user is set, and port 465 starts encrypted', () => {
    service({
      SMTP_HOST: 'smtp.example.com',
      SMTP_PORT: '465',
      SMTP_USER: 'u',
      SMTP_PASS: 'p',
    });
    expect(mockedCreateTransport).toHaveBeenCalledWith(
      expect.objectContaining({
        port: 465,
        secure: true,
        requireTLS: false,
        auth: { user: 'u', pass: 'p' },
      }),
    );
  });

  it('reports a failed delivery when the caller needs it delivered', async () => {
    sendMail.mockRejectedValue(new Error('550 relay denied'));
    const email = service({ SMTP_HOST: 'smtp-relay.gmail.com' });
    await expect(
      email.send(payload, { requireDelivery: true }),
    ).rejects.toThrow('Email delivery failed');
  });

  it('does not throw for ordinary notifications when delivery fails', async () => {
    sendMail.mockRejectedValue(new Error('timeout'));
    const email = service({ SMTP_HOST: 'smtp-relay.gmail.com' });
    await expect(email.send(payload)).resolves.toBeUndefined();
  });

  it('treats email as off when SMTP_HOST is not set', async () => {
    const email = service({});
    expect(mockedCreateTransport).not.toHaveBeenCalled();
    await expect(
      email.send(payload, { requireDelivery: true }),
    ).rejects.toThrow('Email delivery failed');
    await expect(email.send(payload)).resolves.toBeUndefined();
  });
});

describe('renderEmail', () => {
  it('escapes text that people typed', () => {
    const { html } = renderEmail({
      ...payload,
      title: 'Hi <b>Ann</b>',
      message: 'Tom & "Jerry" <script>x</script>',
    });
    expect(html).toContain('Hi &lt;b&gt;Ann&lt;/b&gt;');
    expect(html).toContain(
      'Tom &amp; &quot;Jerry&quot; &lt;script&gt;x&lt;/script&gt;',
    );
    expect(html).not.toContain('<script>');
  });

  it('keeps the link usable and puts it in the plain-text body', () => {
    const { html, text } = renderEmail({
      ...payload,
      actionUrl: 'https://bees.example/x?a=1&b=2',
    });
    expect(html).toContain('href="https://bees.example/x?a=1&amp;b=2"');
    expect(text).toBe(
      'Welcome\n\nCreate your password.\n\nCreate password: https://bees.example/x?a=1&b=2',
    );
  });
});
