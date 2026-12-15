import { ConfigService } from '@nestjs/config';
import * as net from 'net';
import { categorizeSmtpError, SmtpEmailAdapter } from '../adapters/smtp-email.adapter';
import { UnconfiguredEmailAdapter } from '../adapters/unconfigured-email.adapter';
import { renderPasswordResetRequestEmail } from '../email-templates';
import { PasswordRecoveryPolicy } from '../../../modules/identity/password-recovery/password-recovery.policy';

function createConfig(overrides: Record<string, string | number> = {}): ConfigService {
  const map: Record<string, string | number> = {
    SMTP_HOST: '127.0.0.1',
    SMTP_PORT: 0,
    SMTP_SECURE: 'false',
    SMTP_EHLO_DOMAIN: 'localhost',
    SMTP_TIMEOUT_MS: 3000,
    ...overrides,
  };
  return {
    get: <T>(key: string, fallback?: T) => (key in map ? (map[key] as T) : (fallback as T)),
  } as unknown as ConfigService;
}

describe('SmtpEmailAdapter & UnconfiguredEmailAdapter', () => {
  it('delivers a valid MIME password reset email to a local SMTP server', async () => {
    const received: { from: string; to: string; data: string } = { from: '', to: '', data: '' };

    const server = net.createServer((socket) => {
      socket.write('220 localhost ESMTP test\r\n');
      let state: 'CMD' | 'DATA' = 'CMD';
      let buf = '';
      socket.on('data', (chunk) => {
        buf += chunk.toString('utf8');
        if (state === 'DATA') {
          const endIdx = buf.indexOf('\r\n.\r\n');
          if (endIdx !== -1) {
            received.data = buf.slice(0, endIdx);
            buf = buf.slice(endIdx + 5);
            state = 'CMD';
            socket.write('250 2.0.0 OK queued\r\n');
          }
          return;
        }
        let nl: number;
        while ((nl = buf.indexOf('\n')) !== -1) {
          const line = buf.slice(0, nl).replace(/\r$/, '');
          buf = buf.slice(nl + 1);
          if (line.startsWith('EHLO')) {
            socket.write('250-localhost\r\n250 OK\r\n');
          } else if (line.startsWith('MAIL FROM:')) {
            received.from = line;
            socket.write('250 OK\r\n');
          } else if (line.startsWith('RCPT TO:')) {
            received.to = line;
            socket.write('250 OK\r\n');
          } else if (line === 'DATA') {
            state = 'DATA';
            socket.write('354 End data with <CR><LF>.<CR><LF>\r\n');
            break;
          } else if (line === 'QUIT') {
            socket.write('221 Bye\r\n');
            socket.end();
          } else {
            socket.write('250 OK\r\n');
          }
        }
      });
    });

    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const port = (server.address() as net.AddressInfo).port;

    try {
      const adapter = new SmtpEmailAdapter(createConfig({ SMTP_PORT: port }));
      const rendered = renderPasswordResetRequestEmail({
        platformName: 'Global Education Platform',
        brandPrimaryColor: '#1d4ed8',
        language: 'en',
        resetUrl: 'http://localhost:3001/reset-password?token=test-token-123',
        expiryMinutes: 15,
      });

      expect(rendered.subject).toBe('Reset Your Global Online Education Password');
      expect(rendered.htmlBody).toContain('Reset Your Password');
      expect(rendered.htmlBody).toContain('Reset My Password');
      expect(rendered.htmlBody).not.toContain('support@globaledu.example.com');

      const res = await adapter.sendEmail({
        to: 'student@example.com',
        from: 'no-reply@globaledu.example.com',
        ...rendered,
      });

      expect(res.status).toBe('SENT');
      expect(res.provider).toBe('smtp');
      expect(received.from).toContain('no-reply@globaledu.example.com');
      expect(received.to).toContain('student@example.com');
      expect(received.data).toContain('MIME-Version: 1.0');
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  it('returns FAILED without throwing when SMTP server rejects RCPT TO', async () => {
    const server = net.createServer((socket) => {
      socket.write('220 localhost ESMTP\r\n');
      socket.on('data', (chunk) => {
        const text = chunk.toString('utf8');
        if (text.includes('EHLO')) socket.write('250 OK\r\n');
        else if (text.includes('MAIL FROM:')) socket.write('250 OK\r\n');
        else if (text.includes('RCPT TO:')) socket.write('550 5.1.1 User unknown\r\n');
      });
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const port = (server.address() as net.AddressInfo).port;

    try {
      const adapter = new SmtpEmailAdapter(createConfig({ SMTP_PORT: port }));
      const res = await adapter.sendEmail({
        to: 'bad@example.com',
        from: 'no-reply@globaledu.example.com',
        subject: 'Reset Your Global Online Education Password',
        htmlBody: '<p>test</p>',
        textBody: 'test',
      });
      expect(res.status).toBe('FAILED');
      expect(res.errorMessage).toContain('550');
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  it('UnconfiguredEmailAdapter always returns FAILED', async () => {
    const adapter = new UnconfiguredEmailAdapter();
    const res = await adapter.sendEmail({
      to: 'a@example.com',
      from: 'no-reply@example.com',
      subject: 'Test',
      htmlBody: '<p>Test</p>',
      textBody: 'Test',
    });
    expect(res.status).toBe('FAILED');
    expect(res.provider).toBe('unconfigured-email');
  });

  it('PasswordRecoveryPolicy rejects unapproved redirect origins', () => {
    const policy = new PasswordRecoveryPolicy(
      createConfig({
        PASSWORD_RESET_BASE_URL: 'https://evil.example.net/reset-password',
        CORS_ORIGINS: 'https://app.globalonlineeducation.org',
        PUBLIC_WEB_URL: 'https://app.globalonlineeducation.org',
      }),
    );
    expect(policy.resetBaseUrl).toBe('https://app.globalonlineeducation.org/reset-password');
  });

  it('verifies SMTP connection & AUTH PLAIN against local SMTP server and categorizes errors', async () => {
    const server = net.createServer((socket) => {
      socket.write('220 localhost ESMTP\r\n');
      socket.on('data', (chunk) => {
        const text = chunk.toString('utf8');
        if (text.startsWith('EHLO')) socket.write('250-localhost\r\n250 AUTH PLAIN\r\n');
        else if (text.startsWith('AUTH PLAIN')) socket.write('235 Authentication successful\r\n');
        else if (text.startsWith('QUIT')) {
          socket.write('221 Bye\r\n');
          socket.end();
        }
      });
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const port = (server.address() as net.AddressInfo).port;

    try {
      const adapter = new SmtpEmailAdapter(
        createConfig({ SMTP_PORT: port, SMTP_USER: 'smtp-user', SMTP_PASS: 'smtp-secret' }),
      );
      const check = await adapter.verifyConnection();
      expect(check.ok).toBe(true);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }

    expect(categorizeSmtpError(new Error('535 5.7.8 Authentication failed')).category).toBe('AUTH_FAILED');
    expect(categorizeSmtpError(new Error('SMTP timeout after 3000ms')).category).toBe('TIMEOUT');
    expect(categorizeSmtpError(new Error('ERR_TLS_CERT_ALTNAME_INVALID')).category).toBe('TLS_ERROR');
    expect(categorizeSmtpError(new Error('421 4.7.0 Too many requests')).category).toBe('RATE_LIMITED');
    expect(categorizeSmtpError(new Error('550 MAIL FROM rejected')).category).toBe('SENDER_REJECTED');
    expect(categorizeSmtpError(new Error('550 5.1.1 User unknown')).category).toBe('RECIPIENT_REJECTED');
  });
});
