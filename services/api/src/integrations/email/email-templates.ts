export interface EmailTemplateContext {
  platformName: string;
  brandPrimaryColor: string;
  language: string;
  verificationUrl?: string;
  expiryMinutes?: number;
  resetUrl?: string;
  supportEmail?: string;
  deviceInfo?: string;
  occurredAt?: string;
}

export function renderWelcomeEmail(ctx: EmailTemplateContext) {
  const subject = `Welcome to ${ctx.platformName}`;
  const htmlBody = `
<!DOCTYPE html>
<html lang="${ctx.language}">
<body style="font-family: Arial, sans-serif; background: #f6f8fb; padding: 24px; color: #1f2937;">
  <div style="max-width: 560px; margin: 0 auto; background: #ffffff; border-radius: 8px; padding: 32px;">
    <h1 style="color: ${ctx.brandPrimaryColor}; margin-top: 0;">Welcome to ${ctx.platformName}</h1>
    <p>Your account has been created. One unified account connects you to courses, live classes, and personalized learning.</p>
    ${ctx.verificationUrl ? `<p><a href="${ctx.verificationUrl}" style="display:inline-block;padding:12px 20px;background:${ctx.brandPrimaryColor};color:#fff;text-decoration:none;border-radius:6px;">Verify Your Email</a></p>` : ''}
  </div>
</body>
</html>`.trim();
  const textBody = `Welcome to ${ctx.platformName}. ${ctx.verificationUrl ? `Verify your email: ${ctx.verificationUrl}` : ''}`;
  return { subject, htmlBody, textBody };
}

export function renderVerifyEmail(ctx: EmailTemplateContext) {
  const expiry = ctx.expiryMinutes ?? 1440;
  const subject = `Verify your email address — ${ctx.platformName}`;
  const htmlBody = `
<!DOCTYPE html>
<html lang="${ctx.language}">
<body style="font-family: Arial, sans-serif; background: #f6f8fb; padding: 24px; color: #1f2937;">
  <div style="max-width: 560px; margin: 0 auto; background: #ffffff; border-radius: 8px; padding: 32px;">
    <h2 style="color: ${ctx.brandPrimaryColor}; margin-top: 0;">Verify your email address</h2>
    <p>Click the button below to confirm your email address for ${ctx.platformName}. This link expires in ${expiry} minutes.</p>
    <p><a href="${ctx.verificationUrl}" style="display:inline-block;padding:12px 20px;background:${ctx.brandPrimaryColor};color:#fff;text-decoration:none;border-radius:6px;">Verify Email Address</a></p>
    <p style="font-size: 12px; color: #6b7280;">If you did not request this, you can safely ignore this email.</p>
  </div>
</body>
</html>`.trim();
  const textBody = `Verify your email for ${ctx.platformName}: ${ctx.verificationUrl} (expires in ${expiry} minutes).`;
  return { subject, htmlBody, textBody };
}

export function renderVerificationReminderEmail(ctx: EmailTemplateContext) {
  const subject = `Reminder: Verify your email — ${ctx.platformName}`;
  const htmlBody = `
<!DOCTYPE html>
<html lang="${ctx.language}">
<body style="font-family: Arial, sans-serif; background: #f6f8fb; padding: 24px; color: #1f2937;">
  <div style="max-width: 560px; margin: 0 auto; background: #ffffff; border-radius: 8px; padding: 32px;">
    <h2 style="color: ${ctx.brandPrimaryColor}; margin-top: 0;">Complete your verification</h2>
    <p>Your ${ctx.platformName} email verification is still pending. Please verify to unlock all learning features.</p>
    <p><a href="${ctx.verificationUrl}" style="display:inline-block;padding:12px 20px;background:${ctx.brandPrimaryColor};color:#fff;text-decoration:none;border-radius:6px;">Verify Email Now</a></p>
  </div>
</body>
</html>`.trim();
  const textBody = `Reminder: Complete your email verification for ${ctx.platformName}: ${ctx.verificationUrl}`;
  return { subject, htmlBody, textBody };
}

export function renderPasswordResetRequestEmail(ctx: EmailTemplateContext) {
  const expiry = ctx.expiryMinutes ?? 15;
  const brand = ctx.platformName === 'Global Education Platform' ? 'Global Online Education' : ctx.platformName;
  const subject = `Reset Your ${brand} Password`;
  const htmlBody = `
<!DOCTYPE html>
<html lang="${ctx.language}">
<body style="font-family: Arial, sans-serif; background: #f6f8fb; padding: 24px; color: #1f2937;">
  <div style="max-width: 560px; margin: 0 auto; background: #ffffff; border-radius: 8px; padding: 32px;">
    <p style="margin: 0 0 8px; font-size: 12px; font-weight: bold; letter-spacing: 0.04em; text-transform: uppercase; color: ${ctx.brandPrimaryColor};">${brand}</p>
    <h2 style="color: ${ctx.brandPrimaryColor}; margin-top: 0;">Reset Your Password</h2>
    <p>We received a request to reset your ${brand} account password${ctx.deviceInfo ? ` (${ctx.deviceInfo})` : ''}.</p>
    <p>Click the button below to securely choose a new password.</p>
    <p><a href="${ctx.resetUrl}" style="display:inline-block;padding:12px 20px;background:${ctx.brandPrimaryColor};color:#fff;text-decoration:none;border-radius:6px;font-weight:bold;">Reset My Password</a></p>
    <p style="font-size: 13px; color: #374151;">This link works once and expires in ${expiry} minutes.</p>
    <p style="font-size: 12px; color: #6b7280;">If you did not request this change, you can safely ignore this email. Your existing password will remain unchanged.</p>
  </div>
</body>
</html>`.trim();
  const textBody = [
    `${brand} — Reset Your Password`,
    '',
    `We received a request to reset your ${brand} account password.`,
    `Reset My Password: ${ctx.resetUrl}`,
    `This link works once and expires in ${expiry} minutes.`,
    'If you did not request this change, you can safely ignore this email.',
  ].join('\n');
  return { subject, htmlBody, textBody };
}

export function renderAccountInvitationEmail(ctx: EmailTemplateContext) {
  const hours = Math.round((ctx.expiryMinutes ?? 4320) / 60);
  const subject = `Set up your account — ${ctx.platformName}`;
  const htmlBody = `
<!DOCTYPE html>
<html lang="${ctx.language}">
<body style="font-family: Arial, sans-serif; background: #f6f8fb; padding: 24px; color: #1f2937;">
  <div style="max-width: 560px; margin: 0 auto; background: #ffffff; border-radius: 8px; padding: 32px;">
    <h2 style="color: ${ctx.brandPrimaryColor}; margin-top: 0;">Your account is ready to set up</h2>
    <p>An administrator created a ${ctx.platformName} account for this address. Choose your password to activate it. This link works once and expires in ${hours} hours.</p>
    <p><a href="${ctx.resetUrl}" style="display:inline-block;padding:12px 20px;background:${ctx.brandPrimaryColor};color:#fff;text-decoration:none;border-radius:6px;">Choose a password</a></p>
    <p style="font-size: 12px; color: #6b7280;">If you were not expecting this, ignore it or contact ${ctx.supportEmail ?? 'support'}.</p>
  </div>
</body>
</html>`.trim();
  const textBody = `Set up your ${ctx.platformName} account: ${ctx.resetUrl} (works once, expires in ${hours} hours).`;
  return { subject, htmlBody, textBody };
}

export function renderPasswordChangedNotificationEmail(ctx: EmailTemplateContext) {
  const subject = `Your password was changed — ${ctx.platformName}`;
  const htmlBody = `
<!DOCTYPE html>
<html lang="${ctx.language}">
<body style="font-family: Arial, sans-serif; background: #f6f8fb; padding: 24px; color: #1f2937;">
  <div style="max-width: 560px; margin: 0 auto; background: #ffffff; border-radius: 8px; padding: 32px;">
    <h2 style="color: ${ctx.brandPrimaryColor}; margin-top: 0;">Password successfully changed</h2>
    <p>Your ${ctx.platformName} password was updated${ctx.occurredAt ? ` at ${ctx.occurredAt}` : ''}${ctx.deviceInfo ? ` (${ctx.deviceInfo})` : ''}. All previous sessions have been signed out.</p>
    <p style="font-size: 12px; color: #6b7280;">If this wasn't you, contact ${ctx.supportEmail ?? 'support'} immediately.</p>
  </div>
</body>
</html>`.trim();
  const textBody = `Your ${ctx.platformName} password was changed and all active sessions were signed out. If this wasn't you, contact ${ctx.supportEmail ?? 'support'}.`;
  return { subject, htmlBody, textBody };
}

export function renderSuspiciousRecoveryActivityEmail(ctx: EmailTemplateContext) {
  const subject = `Security alert: Unusual recovery activity — ${ctx.platformName}`;
  const htmlBody = `
<!DOCTYPE html>
<html lang="${ctx.language}">
<body style="font-family: Arial, sans-serif; background: #f6f8fb; padding: 24px; color: #1f2937;">
  <div style="max-width: 560px; margin: 0 auto; background: #ffffff; border-radius: 8px; padding: 32px;">
    <h2 style="color: #b91c1c; margin-top: 0;">Unusual account recovery activity</h2>
    <p>Multiple failed recovery attempts were detected on your ${ctx.platformName} account${ctx.deviceInfo ? ` (${ctx.deviceInfo})` : ''}.</p>
    <p style="font-size: 12px; color: #6b7280;">Contact ${ctx.supportEmail ?? 'support'} if you need assistance securing your account.</p>
  </div>
</body>
</html>`.trim();
  const textBody = `Security alert: Multiple failed recovery attempts detected on your ${ctx.platformName} account. Contact ${ctx.supportEmail ?? 'support'}.`;
  return { subject, htmlBody, textBody };
}
