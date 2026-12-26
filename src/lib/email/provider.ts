import { Resend } from 'resend';
import nodemailer from 'nodemailer';
import { logger } from '@/lib/logger';

export type EmailProviderType = 'resend' | 'smtp' | 'test';

export interface SendEmailInput {
  to: string;
  subject: string;
  html: string;
  text: string;
}

export interface SendEmailResult {
  delivered: boolean;
  provider: EmailProviderType;
  messageId?: string;
}

export class EmailDeliveryError extends Error {
  public readonly statusCode: number;
  public readonly code: string;

  constructor(message: string, code = 'EMAIL_DELIVERY_FAILED', statusCode = 503) {
    super(message);
    this.name = 'EmailDeliveryError';
    this.code = code;
    this.statusCode = statusCode;
  }
}

interface CapturedTestEmail extends SendEmailInput {
  sentAt: string;
}

const testEmailOutbox: CapturedTestEmail[] = [];

export function getTestEmailOutbox(): readonly CapturedTestEmail[] {
  return testEmailOutbox;
}

export function clearTestEmailOutbox(): void {
  testEmailOutbox.length = 0;
}

export function getEmailProvider(): EmailProviderType {
  const raw = (process.env.EMAIL_PROVIDER || '').trim().toLowerCase();
  if (raw === 'resend' || raw === 'smtp' || raw === 'test') {
    return raw;
  }
  return process.env.NODE_ENV === 'production' ? 'resend' : 'test';
}

export function getEmailProviderStatus(): {
  provider: EmailProviderType;
  configured: boolean;
  fromAddress: string;
} {
  const provider = getEmailProvider();
  const fromAddress = process.env.EMAIL_FROM || 'LostLink <noreply@mail.lostlink.cv>';

  if (provider === 'resend') {
    return {
      provider,
      configured: Boolean(process.env.RESEND_API_KEY && process.env.EMAIL_FROM),
      fromAddress,
    };
  }

  if (provider === 'smtp') {
    return {
      provider,
      configured: Boolean(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASSWORD),
      fromAddress,
    };
  }

  return {
    provider: 'test',
    configured: process.env.NODE_ENV !== 'production',
    fromAddress,
  };
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function wrapEmailLayout(title: string, bodyHtml: string): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>${escapeHtml(title)}</title>
</head>
<body style="margin:0;padding:24px;background-color:#F8FAFC;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#0F172A;">
  <div style="max-width:560px;margin:0 auto;background:#FFFFFF;border:1px solid #E2E8F0;border-radius:12px;overflow:hidden;">
    <div style="background:#163D30;padding:20px 28px;color:#FFFFFF;">
      <div style="font-size:18px;font-weight:700;letter-spacing:-0.01em;">lostlink.</div>
      <div style="font-size:12px;opacity:0.9;margin-top:2px;">Campus Lost &amp; Found Custody Network</div>
    </div>
    <div style="padding:28px;">
      ${bodyHtml}
    </div>
    <div style="padding:16px 28px;background:#F8FAFC;border-top:1px solid #E2E8F0;font-size:12px;color:#64748B;">
      If you did not request this email, you can safely ignore it. Never share verification codes with anyone.
    </div>
  </div>
</body>
</html>`;
}

/**
 * Dispatches transactional email through the configured provider.
 * In production, never silently succeeds if delivery fails or provider is "test".
 */
export async function sendTransactionalEmail(input: SendEmailInput): Promise<SendEmailResult> {
  const provider = getEmailProvider();
  const from = process.env.EMAIL_FROM || 'LostLink <noreply@mail.lostlink.cv>';

  if (process.env.NODE_ENV === 'production' && provider === 'test') {
    throw new EmailDeliveryError(
      'Email delivery service is not configured for production. Please contact the platform administrator.',
      'EMAIL_PROVIDER_NOT_CONFIGURED',
      503
    );
  }

  if (provider === 'test') {
    testEmailOutbox.push({
      ...input,
      sentAt: new Date().toISOString(),
    });
    if (testEmailOutbox.length > 50) {
      testEmailOutbox.shift();
    }
    if (process.env.NODE_ENV === 'development') {
      logger.info(`[EMAIL_TEST_PROVIDER] Email captured for ${input.to}: "${input.subject}"`);
    }
    return {
      delivered: true,
      provider: 'test',
      messageId: `test_${Date.now()}`,
    };
  }

  if (provider === 'resend') {
    const apiKey = process.env.RESEND_API_KEY;
    if (!apiKey) {
      throw new EmailDeliveryError(
        'Email delivery is currently unavailable. Please try again later or contact campus support.',
        'RESEND_API_KEY_MISSING',
        503
      );
    }

    try {
      const resend = new Resend(apiKey);
      const { data, error } = await resend.emails.send({
        from,
        to: [input.to],
        subject: input.subject,
        html: input.html,
        text: input.text,
      });

      if (error) {
        logger.error('[EmailProvider:Resend] Delivery failed', {
          name: error.name,
          statusCode: (error as { statusCode?: number }).statusCode,
        });

        const msg = (error.message || '').toLowerCase();
        if (msg.includes('quota') || msg.includes('rate limit') || msg.includes('daily')) {
          throw new EmailDeliveryError(
            'Daily email delivery quota reached. Please try again later or sign in with your password.',
            'EMAIL_QUOTA_EXCEEDED',
            429
          );
        }

        throw new EmailDeliveryError(
          'Unable to send verification email at this moment. Please verify your email address and try again shortly.',
          'RESEND_DELIVERY_ERROR',
          503
        );
      }

      return {
        delivered: true,
        provider: 'resend',
        messageId: data?.id,
      };
    } catch (err) {
      if (err instanceof EmailDeliveryError) throw err;
      logger.error('[EmailProvider:Resend] Unexpected error', err);
      throw new EmailDeliveryError(
        'Email service is temporarily unreachable. Please try again shortly.',
        'RESEND_NETWORK_ERROR',
        503
      );
    }
  }

  // Optional Institutional SMTP Provider
  if (provider === 'smtp') {
    const host = process.env.SMTP_HOST;
    const port = Number(process.env.SMTP_PORT || 587);
    const user = process.env.SMTP_USER;
    const pass = process.env.SMTP_PASSWORD;
    const secure = process.env.SMTP_SECURE === 'true' || port === 465;

    if (!host || !user || !pass) {
      throw new EmailDeliveryError(
        'Institutional SMTP delivery is not fully configured.',
        'SMTP_NOT_CONFIGURED',
        503
      );
    }

    try {
      const transporter = nodemailer.createTransport({
        host,
        port,
        secure,
        auth: { user, pass },
        connectionTimeout: 8000,
        greetingTimeout: 8000,
        socketTimeout: 10000,
      });

      const info = await transporter.sendMail({
        from,
        to: input.to,
        subject: input.subject,
        html: input.html,
        text: input.text,
      });

      return {
        delivered: true,
        provider: 'smtp',
        messageId: info.messageId,
      };
    } catch (err) {
      logger.error('[EmailProvider:SMTP] Delivery failed', err);
      throw new EmailDeliveryError(
        'Unable to deliver email via the institutional mail server. Please try again later.',
        'SMTP_DELIVERY_ERROR',
        503
      );
    }
  }

  throw new EmailDeliveryError('Unsupported email provider configured.', 'UNSUPPORTED_EMAIL_PROVIDER', 503);
}

export async function sendVerificationOtpEmail(params: {
  to: string;
  otp: string;
  purpose: string;
  collegeName?: string;
  expiryMinutes: number;
}): Promise<SendEmailResult> {
  const purposeLabel =
    params.purpose === 'REGISTRATION'
      ? 'student registration'
      : params.purpose === 'LOGIN_OTP'
      ? 'sign-in verification'
      : 'campus email verification';

  const collegeText = params.collegeName ? ` for ${params.collegeName}` : '';
  const subject = `Your LostLink verification code: ${params.otp}`;

  const bodyHtml = `
    <h1 style="margin:0 0 12px;font-size:20px;font-weight:700;color:#0F172A;">Verify your campus email</h1>
    <p style="margin:0 0 20px;font-size:14px;line-height:1.6;color:#334155;">
      Use the single-use verification code below to complete your ${escapeHtml(purposeLabel)}${escapeHtml(collegeText)}.
    </p>
    <div style="background:#E8EDE5;border:1px solid #C6D5C4;border-radius:10px;padding:18px;text-align:center;margin:0 0 20px;">
      <div style="font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:32px;font-weight:700;letter-spacing:0.25em;color:#163D30;">
        ${escapeHtml(params.otp)}
      </div>
    </div>
    <p style="margin:0;font-size:13px;color:#475569;">
      This code expires in <strong>${params.expiryMinutes} minutes</strong> and can only be used once.
    </p>
  `;

  const text = [
    `LostLink Verification Code`,
    ``,
    `Use this single-use code to complete your ${purposeLabel}${collegeText}: ${params.otp}`,
    ``,
    `This code expires in ${params.expiryMinutes} minutes and can only be used once.`,
    `If you did not request this code, you can ignore this email.`,
  ].join('\n');

  return sendTransactionalEmail({
    to: params.to,
    subject,
    html: wrapEmailLayout(subject, bodyHtml),
    text,
  });
}

export async function sendPasswordResetEmail(params: {
  to: string;
  resetUrl: string;
  expiryMinutes?: number;
}): Promise<SendEmailResult> {
  const expiry = params.expiryMinutes ?? 60;
  const subject = 'Reset your LostLink password';
  const bodyHtml = `
    <h1 style="margin:0 0 12px;font-size:20px;font-weight:700;color:#0F172A;">Reset your password</h1>
    <p style="margin:0 0 20px;font-size:14px;line-height:1.6;color:#334155;">
      We received a request to reset the password for your LostLink account. Select the button below to choose a new password.
    </p>
    <div style="margin:24px 0;">
      <a href="${escapeHtml(params.resetUrl)}" style="display:inline-block;background:#163D30;color:#FFFFFF;text-decoration:none;font-weight:600;font-size:14px;padding:12px 24px;border-radius:8px;">
        Reset Password
      </a>
    </div>
    <p style="margin:0 0 12px;font-size:13px;color:#475569;">
      This link expires in <strong>${expiry} minutes</strong> and revokes all existing sessions once used.
    </p>
    <p style="margin:0;font-size:12px;color:#64748B;word-break:break-all;">
      Or copy this link into your browser: ${escapeHtml(params.resetUrl)}
    </p>
  `;

  const text = [
    `Reset your LostLink password`,
    ``,
    `Open the link below to choose a new password (expires in ${expiry} minutes):`,
    params.resetUrl,
    ``,
    `If you did not request a password reset, no changes have been made to your account.`,
  ].join('\n');

  return sendTransactionalEmail({
    to: params.to,
    subject,
    html: wrapEmailLayout(subject, bodyHtml),
    text,
  });
}

export async function sendAdminInvitationEmail(params: {
  to: string;
  collegeName: string;
  role: string;
  inviteUrl: string;
  invitedBy: string;
  expiresInDays?: number;
}): Promise<SendEmailResult> {
  const days = params.expiresInDays ?? 14;
  const roleLabel = params.role === 'COLLEGE_MODERATOR' ? 'Campus Moderator' : 'College Administrator';
  const subject = `You are invited to administer ${params.collegeName} on LostLink`;

  const bodyHtml = `
    <h1 style="margin:0 0 12px;font-size:20px;font-weight:700;color:#0F172A;">Institutional Administrator Invitation</h1>
    <p style="margin:0 0 16px;font-size:14px;line-height:1.6;color:#334155;">
      You have been invited as a <strong>${escapeHtml(roleLabel)}</strong> for <strong>${escapeHtml(params.collegeName)}</strong> on LostLink.
    </p>
    <div style="margin:24px 0;">
      <a href="${escapeHtml(params.inviteUrl)}" style="display:inline-block;background:#163D30;color:#FFFFFF;text-decoration:none;font-weight:600;font-size:14px;padding:12px 24px;border-radius:8px;">
        Accept Administrator Invitation
      </a>
    </div>
    <p style="margin:0 0 12px;font-size:13px;color:#475569;">
      This invitation expires in <strong>${days} days</strong>.
    </p>
    <p style="margin:0;font-size:12px;color:#64748B;word-break:break-all;">
      Direct invitation link: ${escapeHtml(params.inviteUrl)}
    </p>
  `;

  const text = [
    `LostLink Administrator Invitation`,
    ``,
    `You have been invited as a ${roleLabel} for ${params.collegeName}.`,
    `Accept your invitation within ${days} days:`,
    params.inviteUrl,
  ].join('\n');

  return sendTransactionalEmail({
    to: params.to,
    subject,
    html: wrapEmailLayout(subject, bodyHtml),
    text,
  });
}

export async function sendCollegeApplicationStatusEmail(params: {
  to: string;
  collegeName: string;
  status: 'APPROVED' | 'REJECTED';
  reviewNotes?: string;
  actionUrl: string;
}): Promise<SendEmailResult> {
  const approved = params.status === 'APPROVED';
  const subject = approved
    ? `${params.collegeName} has been approved on LostLink`
    : `Update regarding your LostLink application for ${params.collegeName}`;

  const bodyHtml = `
    <h1 style="margin:0 0 12px;font-size:20px;font-weight:700;color:#0F172A;">
      ${approved ? 'Institution Approved' : 'Application Update'}
    </h1>
    <p style="margin:0 0 16px;font-size:14px;line-height:1.6;color:#334155;">
      ${
        approved
          ? `Your institutional onboarding request for <strong>${escapeHtml(params.collegeName)}</strong> has been approved.`
          : `Your institutional onboarding request for <strong>${escapeHtml(params.collegeName)}</strong> could not be approved at this time.`
      }
    </p>
    ${
      params.reviewNotes
        ? `<div style="background:#F8FAFC;border:1px solid #E2E8F0;border-radius:8px;padding:12px 16px;margin:0 0 20px;font-size:13px;color:#334155;">${escapeHtml(params.reviewNotes)}</div>`
        : ''
    }
    <div style="margin:20px 0;">
      <a href="${escapeHtml(params.actionUrl)}" style="display:inline-block;background:#0F766E;color:#FFFFFF;text-decoration:none;font-weight:600;font-size:14px;padding:12px 24px;border-radius:8px;">
        ${approved ? 'Open College Admin Portal' : 'Visit LostLink'}
      </a>
    </div>
  `;

  const text = [
    subject,
    '',
    params.reviewNotes ? `Notes: ${params.reviewNotes}` : '',
    `Link: ${params.actionUrl}`,
  ]
    .filter(Boolean)
    .join('\n');

  return sendTransactionalEmail({
    to: params.to,
    subject,
    html: wrapEmailLayout(subject, bodyHtml),
    text,
  });
}

export async function sendNotificationAlertEmail(params: {
  to: string;
  subject: string;
  heading: string;
  summary: string;
  ctaLabel: string;
  ctaPath: string;
  footerNote?: string;
}): Promise<SendEmailResult> {
  const baseUrl = (
    process.env.APP_URL ||
    process.env.NEXT_PUBLIC_APP_URL ||
    'https://lostlink.cv'
  ).replace(/\/$/, '');
  const safePath =
    params.ctaPath.startsWith('/') && !params.ctaPath.startsWith('//')
      ? params.ctaPath
      : '/notifications';
  const actionUrl = `${baseUrl}${safePath}`;
  const safeSubject = params.subject.replace(/[\r\n]+/g, ' ').trim().slice(0, 140);

  const bodyHtml = `
    <h1 style="margin:0 0 12px;font-size:20px;font-weight:700;color:#171C19;">
      ${escapeHtml(params.heading)}
    </h1>
    <p style="margin:0 0 20px;font-size:14px;line-height:1.65;color:#334155;">
      ${escapeHtml(params.summary)}
    </p>
    <div style="margin:24px 0;">
      <a href="${escapeHtml(actionUrl)}" style="display:inline-block;background:#163D30;color:#FFFFFF;text-decoration:none;font-weight:600;font-size:14px;padding:12px 24px;border-radius:10px;">
        ${escapeHtml(params.ctaLabel)}
      </a>
    </div>
    ${
      params.footerNote
        ? `<p style="margin:0 0 12px;font-size:12.5px;color:#52645A;">${escapeHtml(params.footerNote)}</p>`
        : ''
    }
    <p style="margin:0;font-size:12px;color:#64748B;word-break:break-all;">
      Open securely in LostLink: ${escapeHtml(actionUrl)}
    </p>
  `;

  const text = [
    params.heading,
    '',
    params.summary,
    '',
    `${params.ctaLabel}: ${actionUrl}`,
    params.footerNote ? `\n${params.footerNote}` : '',
  ]
    .filter(Boolean)
    .join('\n');

  return sendTransactionalEmail({
    to: params.to,
    subject: safeSubject,
    html: wrapEmailLayout(safeSubject, bodyHtml),
    text,
  });
}
