import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomUUID } from 'crypto';
import * as net from 'net';
import * as tls from 'tls';
import {
  EmailProviderInterface,
  EmailSendPayload,
  EmailSendResult,
} from '../email-provider.interface';

interface SmtpResponse {
  code: number;
  lines: string[];
}

export type SmtpErrorCategory =
  | 'AUTH_FAILED'
  | 'TIMEOUT'
  | 'TLS_ERROR'
  | 'SENDER_REJECTED'
  | 'RATE_LIMITED'
  | 'RECIPIENT_REJECTED'
  | 'CONFIGURATION_ERROR'
  | 'CONNECTION_ERROR';

export interface SmtpVerificationResult {
  ok: boolean;
  category?: SmtpErrorCategory;
  message: string;
}

class SmtpStageError extends Error {
  constructor(
    public readonly category: SmtpErrorCategory,
    message: string,
  ) {
    super(message);
  }
}

export function categorizeSmtpError(err: unknown): { category: SmtpErrorCategory; message: string } {
  if (err instanceof SmtpStageError) {
    return { category: err.category, message: err.message };
  }
  const msg = err instanceof Error ? err.message : String(err);
  if (/timeout|ETIMEDOUT/i.test(msg)) return { category: 'TIMEOUT', message: msg };
  if (/TLS|certificate|SSL|EPROTO|ERR_TLS/i.test(msg)) return { category: 'TLS_ERROR', message: msg };
  if (/535|534|530|AUTH/i.test(msg)) return { category: 'AUTH_FAILED', message: msg };
  if (/421|450|451|452|rate|throttl|too many/i.test(msg)) return { category: 'RATE_LIMITED', message: msg };
  if (/MAIL FROM/i.test(msg)) return { category: 'SENDER_REJECTED', message: msg };
  if (/RCPT TO|550|551|553/i.test(msg)) return { category: 'RECIPIENT_REJECTED', message: msg };
  return { category: 'CONNECTION_ERROR', message: msg };
}

/**
 * Standards-compliant SMTP email adapter (RFC 5321/5322) using Node's net/tls modules.
 * Supports plain SMTP (e.g. local Mailpit/MailHog on 1025), STARTTLS (587), and implicit TLS (465).
 * Never logs credentials, tokens, or message bodies.
 */
@Injectable()
export class SmtpEmailAdapter implements EmailProviderInterface {
  readonly providerName = 'smtp';
  private readonly logger = new Logger(SmtpEmailAdapter.name);

  constructor(private readonly configService: ConfigService) {}

  private getConfig() {
    const host = this.configService.get<string>('SMTP_HOST', '').trim();
    const port = Number(this.configService.get<number>('SMTP_PORT', 587));
    const secure =
      this.configService.get<string>('SMTP_SECURE', String(port === 465)) === 'true';
    const user = this.configService.get<string>('SMTP_USER', '').trim();
    const pass = this.configService.get<string>('SMTP_PASS', '');
    const ehloDomain = this.configService.get<string>('SMTP_EHLO_DOMAIN', 'localhost').trim();
    const rejectUnauthorized =
      this.configService.get<string>('SMTP_TLS_REJECT_UNAUTHORIZED', 'true') !== 'false';
    const timeoutMs = Number(this.configService.get<number>('SMTP_TIMEOUT_MS', 10000));
    return { host, port, secure, user, pass, ehloDomain, rejectUnauthorized, timeoutMs };
  }

  async verifyConnection(): Promise<SmtpVerificationResult> {
    const cfg = this.getConfig();
    if (!cfg.host) {
      return { ok: false, category: 'CONFIGURATION_ERROR', message: 'SMTP_HOST is not configured' };
    }
    try {
      await this.runSmtpSession(cfg, async () => 'Handshake & auth verified');
      return { ok: true, message: `SMTP connection verified for ${cfg.host}:${cfg.port}` };
    } catch (err) {
      const { category, message } = categorizeSmtpError(err);
      this.logger.error(`SMTP verification failed [${category}]: ${message}`);
      return { ok: false, category, message };
    }
  }

  async sendEmail(payload: EmailSendPayload): Promise<EmailSendResult> {
    const cfg = this.getConfig();
    if (!cfg.host) {
      return {
        provider: this.providerName,
        status: 'FAILED',
        providerReference: null,
        errorMessage: '[CONFIGURATION_ERROR] SMTP_HOST is not configured',
      };
    }

    try {
      const messageId = `<${randomUUID()}@${cfg.ehloDomain}>`;
      const rawMessage = this.buildMimeMessage(payload, messageId);
      const result = await this.deliverOverSmtp(cfg, payload.from, payload.to, rawMessage);
      this.logger.log(`SMTP accepted message "${payload.subject}" (${result})`);
      return {
        provider: this.providerName,
        status: 'SENT',
        providerReference: messageId,
      };
    } catch (err) {
      const { category, message } = categorizeSmtpError(err);
      this.logger.error(`SMTP delivery failed [${category}] for "${payload.subject}": ${message}`);
      return {
        provider: this.providerName,
        status: 'FAILED',
        providerReference: null,
        errorMessage: `[${category}] ${message}`,
      };
    }
  }

  private buildMimeMessage(payload: EmailSendPayload, messageId: string): string {
    const boundary = `----=_Part_${randomUUID().replace(/-/g, '')}`;
    const safeSubject = payload.subject.replace(/[\r\n]+/g, ' ');
    const safeFrom = payload.from.replace(/[\r\n]+/g, '');
    const safeTo = payload.to.replace(/[\r\n]+/g, '');
    const dotStuff = (s: string) => s.replace(/\r?\n/g, '\r\n').replace(/^\./gm, '..');

    return [
      `From: ${safeFrom}`,
      `To: ${safeTo}`,
      `Subject: =?UTF-8?B?${Buffer.from(safeSubject, 'utf8').toString('base64')}?=`,
      `Message-ID: ${messageId}`,
      `Date: ${new Date().toUTCString()}`,
      'MIME-Version: 1.0',
      `Content-Type: multipart/alternative; boundary="${boundary}"`,
      '',
      `--${boundary}`,
      'Content-Type: text/plain; charset=UTF-8',
      'Content-Transfer-Encoding: base64',
      '',
      Buffer.from(payload.textBody, 'utf8').toString('base64'),
      '',
      `--${boundary}`,
      'Content-Type: text/html; charset=UTF-8',
      'Content-Transfer-Encoding: base64',
      '',
      Buffer.from(payload.htmlBody, 'utf8').toString('base64'),
      '',
      `--${boundary}--`,
      '',
    ]
      .map(dotStuff)
      .join('\r\n');
  }

  private deliverOverSmtp(
    cfg: ReturnType<SmtpEmailAdapter['getConfig']>,
    from: string,
    to: string,
    rawMessage: string,
  ): Promise<string> {
    return this.runSmtpSession(cfg, async ({ sendCommand, readResponse, writeRaw }) => {
      await sendCommand(`MAIL FROM:<${from}>`, [250], 'SENDER_REJECTED');
      await sendCommand(`RCPT TO:<${to}>`, [250, 251], 'RECIPIENT_REJECTED');
      await sendCommand('DATA', [354]);

      const dataPromise = readResponse();
      writeRaw(`${rawMessage}\r\n.\r\n`);
      const dataRes = await dataPromise;
      if (dataRes.code !== 250) {
        const cat: SmtpErrorCategory =
          dataRes.code === 421 || dataRes.code === 450 || dataRes.code === 451 || dataRes.code === 452
            ? 'RATE_LIMITED'
            : 'CONNECTION_ERROR';
        throw new SmtpStageError(cat, `SMTP DATA rejected (${dataRes.code}): ${dataRes.lines.join(' | ')}`);
      }
      return dataRes.lines[dataRes.lines.length - 1] ?? '250 OK';
    });
  }

  private runSmtpSession(
    cfg: ReturnType<SmtpEmailAdapter['getConfig']>,
    onAuthenticated: (helpers: {
      sendCommand: (cmd: string, expectedCodes: number[], failureCategory?: SmtpErrorCategory) => Promise<SmtpResponse>;
      readResponse: () => Promise<SmtpResponse>;
      writeRaw: (data: string) => void;
    }) => Promise<string>,
  ): Promise<string> {
    return new Promise((resolve, reject) => {
      let socket: net.Socket | tls.TLSSocket = cfg.secure
        ? tls.connect({
            host: cfg.host,
            port: cfg.port,
            rejectUnauthorized: cfg.rejectUnauthorized,
          })
        : net.connect({ host: cfg.host, port: cfg.port });

      socket.setTimeout(cfg.timeoutMs);

      let buffer = '';
      let waitingResolve: ((res: SmtpResponse) => void) | null = null;
      let waitingReject: ((err: Error) => void) | null = null;
      const lines: string[] = [];

      const onData = (chunk: Buffer) => {
        buffer += chunk.toString('utf8');
        let idx: number;
        while ((idx = buffer.indexOf('\n')) !== -1) {
          const line = buffer.slice(0, idx).replace(/\r$/, '');
          buffer = buffer.slice(idx + 1);
          lines.push(line);
          if (/^\d{3} /.test(line)) {
            const code = Number(line.slice(0, 3));
            const res: SmtpResponse = { code, lines: lines.splice(0, lines.length) };
            const r = waitingResolve;
            waitingResolve = null;
            waitingReject = null;
            r?.(res);
          }
        }
      };

      const onError = (err: Error) => {
        const rej = waitingReject;
        waitingResolve = null;
        waitingReject = null;
        rej?.(err);
      };

      const onTimeout = () => {
        socket.destroy(new SmtpStageError('TIMEOUT', `SMTP timeout after ${cfg.timeoutMs}ms`));
      };

      const attachListeners = (s: net.Socket | tls.TLSSocket) => {
        s.on('data', onData);
        s.on('error', onError);
        s.on('timeout', onTimeout);
      };

      attachListeners(socket);

      const readResponse = (): Promise<SmtpResponse> =>
        new Promise((res, rej) => {
          waitingResolve = res;
          waitingReject = rej;
        });

      const sendCommand = async (
        cmd: string,
        expectedCodes: number[],
        failureCategory?: SmtpErrorCategory,
      ): Promise<SmtpResponse> => {
        const p = readResponse();
        socket.write(`${cmd}\r\n`);
        const res = await p;
        if (!expectedCodes.includes(res.code)) {
          const rateLimited = res.code === 421 || res.code === 450 || res.code === 451 || res.code === 452;
          const cat: SmtpErrorCategory = rateLimited ? 'RATE_LIMITED' : (failureCategory ?? 'CONNECTION_ERROR');
          throw new SmtpStageError(cat, `SMTP error ${res.code}: ${res.lines.join(' | ')}`);
        }
        return res;
      };

      (async () => {
        const greeting = await readResponse();
        if (greeting.code !== 220) {
          throw new SmtpStageError('CONNECTION_ERROR', `Unexpected SMTP greeting ${greeting.code}`);
        }

        let ehlo = await sendCommand(`EHLO ${cfg.ehloDomain}`, [250]);

        const supportsStartTls = ehlo.lines.some((l) => /STARTTLS/i.test(l));
        if (!cfg.secure && supportsStartTls) {
          await sendCommand('STARTTLS', [220], 'TLS_ERROR');
          socket.off('data', onData);
          socket.off('error', onError);
          socket.off('timeout', onTimeout);
          socket = await new Promise<tls.TLSSocket>((res, rej) => {
            const upgraded = tls.connect(
              {
                socket,
                host: cfg.host,
                rejectUnauthorized: cfg.rejectUnauthorized,
              },
              () => res(upgraded),
            );
            upgraded.once('error', (e) => rej(new SmtpStageError('TLS_ERROR', e.message)));
          });
          socket.setTimeout(cfg.timeoutMs);
          attachListeners(socket);
          ehlo = await sendCommand(`EHLO ${cfg.ehloDomain}`, [250]);
        }

        if (cfg.user && cfg.pass) {
          const authLine = ehlo.lines.find((l) => /AUTH/i.test(l)) ?? '';
          if (/PLAIN/i.test(authLine)) {
            const token = Buffer.from(`\0${cfg.user}\0${cfg.pass}`, 'utf8').toString('base64');
            await sendCommand(`AUTH PLAIN ${token}`, [235], 'AUTH_FAILED');
          } else {
            await sendCommand('AUTH LOGIN', [334], 'AUTH_FAILED');
            await sendCommand(Buffer.from(cfg.user, 'utf8').toString('base64'), [334], 'AUTH_FAILED');
            await sendCommand(Buffer.from(cfg.pass, 'utf8').toString('base64'), [235], 'AUTH_FAILED');
          }
        }

        const out = await onAuthenticated({
          sendCommand,
          readResponse,
          writeRaw: (data: string) => socket.write(data),
        });

        await sendCommand('QUIT', [221]).catch(() => undefined);
        socket.end();
        resolve(out);
      })().catch((err) => {
        socket.destroy();
        reject(err instanceof Error ? err : new Error(String(err)));
      });
    });
  }
}
