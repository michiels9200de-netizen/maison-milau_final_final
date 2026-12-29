import 'dotenv/config';
import nodemailer, { Transporter, SendMailOptions } from 'nodemailer';
import { activityStore } from './activityStore';

export interface EmailLogEntry {
  id: string;
  type: string;
  recipient: string;
  cc?: string;
  sender: string;
  subject: string;
  preview: string;
  body: string;
  html?: string;
  status: 'sent' | 'failed' | 'queued';
  messageId?: string;
  provider: string;
  previewUrl?: string;
  error?: string;
  attempts: number;
  sentAt: string;
}

export const DEFAULT_ADMIN_EMAIL = 'maisonmilau@gmail.com';
export const DEFAULT_ADMIN_CC = 'michiels.laurent@yahoo.com';
export const WEBOWNER_EMAIL = (process.env.ADMIN_EMAIL || DEFAULT_ADMIN_EMAIL).replace(/^["']|["']$/g, '').split(',')[0].trim() || DEFAULT_ADMIN_EMAIL;
export const SENDER_EMAIL = (process.env.SENDER_EMAIL || process.env.SUPPORT_EMAIL || DEFAULT_ADMIN_EMAIL).replace(/^["']|["']$/g, '').trim();
const rawSenderName = (process.env.SENDER_NAME || '').replace(/^["']|["']$/g, '').trim();
export const SENDER_NAME = (rawSenderName && rawSenderName !== 'Maison Milai' ? rawSenderName : 'Maison Milau').trim();

// In-memory log of all dispatched and attempted emails
export const emailNotificationLogs: EmailLogEntry[] = [
  {
    id: 'eml-init-1',
    type: 'admin_registration',
    recipient: WEBOWNER_EMAIL,
    sender: `"${SENDER_NAME}" <${SENDER_EMAIL}>`,
    subject: '[Maison Milau] Nieuwe klantregistratie: Laurent Michiels',
    preview: 'Nieuwe particulier account aangemaakt: klant@voorbeeld.be',
    body: 'Beste Laurent,\n\nEr is zojuist een nieuwe klant geregistreerd op Maison Milau:\n\nNaam: Laurent Michiels\nE-mail: klant@voorbeeld.be\nType: Particulier\nTelefoon: +32 467 77 37 66\nDatum: 2026-09-02 10:14',
    status: 'sent',
    messageId: '<init-reg-1@maisonmilau.be>',
    provider: 'system_bootstrap',
    attempts: 1,
    sentAt: '2026-09-02T10:14:05.000Z',
  },
  {
    id: 'eml-init-2',
    type: 'customer_welcome',
    recipient: 'klant@voorbeeld.be',
    sender: `"${SENDER_NAME}" <${SENDER_EMAIL}>`,
    subject: 'Welkom bij Maison Milau · Uw account is gereed',
    preview: 'Bedankt voor uw registratie bij Maison Milau ambachtelijke branderij.',
    body: 'Beste Laurent,\n\nHartelijk dank voor uw registratie bij Maison Milau! U kunt nu eenvoudig vers gebrande specialty koffies bestellen, uw leveringen volgen en reviews plaatsen.\n\nWarme groeten,\nLaurent Michiels · Maison Milau',
    status: 'sent',
    messageId: '<init-reg-2@maisonmilau.be>',
    provider: 'system_bootstrap',
    attempts: 1,
    sentAt: '2026-09-02T10:14:06.000Z',
  },
];

let transporterPromise: Promise<Transporter> | null = null;
let activeProvider = 'uninitialized';

export function resetTransporterCache() {
  transporterPromise = null;
  console.log('[SMTP CACHE] Transporter cache cleared. Next request will read latest environment variables.');
}

/**
 * Initializes and caches the nodemailer transporter.
 * Supports:
 * 1. Live SMTP credentials (Google Workspace / Gmail or custom host)
 * 2. Ethereal SMTP sandbox when credentials are not yet set, enabling real network transmission & preview URLs
 */
export function hasResendConfig(): boolean {
  return Boolean((process.env.RESEND_API_KEY || '').trim());
}

function stripEnvQuotes(val: string): string {
  const trimmed = String(val || '').trim();
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    return trimmed.slice(1, -1).trim();
  }
  return trimmed;
}

export function getSmtpCredentials() {
  const smtpHost = stripEnvQuotes(process.env.SMTP_HOST || process.env.SMTP_SERVER || 'smtp.gmail.com');
  const smtpPort = Number(process.env.SMTP_PORT) || 465;
  const smtpSecure =
    process.env.SMTP_SECURE !== undefined
      ? stripEnvQuotes(process.env.SMTP_SECURE) === 'true'
      : smtpPort === 465;
  const rawUser = stripEnvQuotes(process.env.SMTP_USER || process.env.EMAIL_USER || process.env.GMAIL_USER || '');
  const smtpUser = stripEnvQuotes(rawUser.replace(/^SMTP_USER\s*[:=]?\s*/i, ''));
  const rawPass = stripEnvQuotes(
    process.env.SMTP_PASS ||
    process.env.EMAIL_PASS ||
    process.env.GMAIL_APP_PASSWORD ||
    process.env.GMAIL_PASS ||
    ''
  );
  const cleanedPass = stripEnvQuotes(rawPass.replace(/^(SMTP_PASS|EMAIL_PASS|GMAIL_APP_PASSWORD|GMAIL_PASS)\s*[:=]\s*/i, ''));
  // Google displays 16-character App Passwords with spaces (e.g. "abcd efgh ijkl mnop"); strip whitespace for Gmail SMTP.
  const smtpPass = smtpHost.toLowerCase().includes('gmail')
    ? cleanedPass.replace(/\s+/g, '')
    : cleanedPass;
  return { smtpHost, smtpPort, smtpSecure, smtpUser, smtpPass };
}

export function getPrimaryAdminEmail(): string {
  const raw = stripEnvQuotes(process.env.ADMIN_EMAIL || DEFAULT_ADMIN_EMAIL);
  const parsed = raw
    .split(',')
    .map((e) => stripEnvQuotes(e))
    .filter((e) => e.includes('@'));
  return parsed[0] || DEFAULT_ADMIN_EMAIL;
}

export function getAdminCcRecipients(excludeRecipient?: string): string[] {
  const primaryLower = (excludeRecipient || getPrimaryAdminEmail()).toLowerCase();
  const envAdminExtras = stripEnvQuotes(process.env.ADMIN_EMAIL || '')
    .split(',')
    .map((e) => stripEnvQuotes(e))
    .filter((e) => e.includes('@'));
  const envCcExtras = stripEnvQuotes(process.env.ADMIN_CC_EMAIL || process.env.ADMIN_CC || '')
    .split(',')
    .map((e) => stripEnvQuotes(e))
    .filter((e) => e.includes('@'));

  const seen = new Set<string>([primaryLower]);
  const result: string[] = [];

  for (const candidate of [DEFAULT_ADMIN_CC, ...envCcExtras, ...envAdminExtras]) {
    const clean = stripEnvQuotes(candidate);
    const key = clean.toLowerCase();
    if (clean.includes('@') && !seen.has(key)) {
      seen.add(key);
      result.push(clean);
    }
  }
  return result;
}

export function getAdminRecipients(): string[] {
  const primary = getPrimaryAdminEmail();
  return [primary, ...getAdminCcRecipients(primary)];
}

const PUBLIC_WEBMAIL_DOMAINS = new Set([
  'gmail.com',
  'googlemail.com',
  'yahoo.com',
  'yahoo.be',
  'yahoo.nl',
  'yahoo.fr',
  'hotmail.com',
  'hotmail.be',
  'hotmail.nl',
  'outlook.com',
  'outlook.be',
  'outlook.nl',
  'live.com',
  'live.be',
  'icloud.com',
  'me.com',
  'msn.com',
  'telenet.be',
  'skynet.be',
  'proximus.be',
  'pandora.be',
]);

function extractEmailDomain(address: string): string {
  const bracketMatch = String(address || '').match(/<([^>]+)>/);
  const emailOnly = (bracketMatch ? bracketMatch[1] : String(address || '')).trim().toLowerCase();
  const atIndex = emailOnly.lastIndexOf('@');
  return atIndex >= 0 ? emailOnly.slice(atIndex + 1).trim() : '';
}

function isSmtpAuthError(err: any): boolean {
  const msg = String(err?.message || err?.response || '');
  return (
    err?.code === 'EAUTH' ||
    err?.responseCode === 535 ||
    /535[- ]5\.7\.8|Username and Password not accepted|BadCredentials/i.test(msg)
  );
}

function formatSingleLineError(err: any): string {
  return String(err?.message || err || 'Onbekende fout').replace(/\s+/g, ' ').trim();
}

export function getResendFromConfig(fallbackSenderEmail: string) {
  const explicitFrom = stripEnvQuotes(process.env.RESEND_FROM || '');
  const effectiveFrom = explicitFrom || `${SENDER_NAME} <${fallbackSenderEmail}>`;
  const domain = extractEmailDomain(effectiveFrom);
  const domainBlocked = !explicitFrom && Boolean(domain) && PUBLIC_WEBMAIL_DOMAINS.has(domain);
  return {
    explicitFrom,
    effectiveFrom,
    domain,
    domainBlocked,
    warning: domainBlocked
      ? `Resend staat geen verzending toe vanaf "${domain}" zonder geverifieerd domein. Stel een eigen domein in via RESEND_FROM (bijv. "Maison Milau <noreply@maison-milau.be>") of gebruik Gmail SMTP met een geldig 16-tekens app-wachtwoord.`
      : null,
  };
}

export function getEmailConfigStatus() {
  const resendConfigured = hasResendConfig();
  const smtp = getSmtpCredentials();
  const smtpConfigured = Boolean(smtp.smtpUser && smtp.smtpPass);
  const primaryAdmin = getPrimaryAdminEmail();
  const adminCc = getAdminCcRecipients(primaryAdmin);
  const senderEmail = stripEnvQuotes(process.env.SENDER_EMAIL || smtp.smtpUser || SENDER_EMAIL || DEFAULT_ADMIN_EMAIL);
  const resendFrom = getResendFromConfig(senderEmail);
  const isGmailSmtp = smtp.smtpHost.toLowerCase().includes('gmail');
  const smtpPassWarning =
    smtpConfigured && isGmailSmtp && smtp.smtpPass.length !== 16
      ? `SMTP_PASS bevat ${smtp.smtpPass.length} tekens i.p.v. de vereiste 16 tekens voor een Google app-wachtwoord (4 groepjes van 4 letters).`
      : null;
  const maskedSmtpUser = smtp.smtpUser
    ? smtp.smtpUser.replace(/^(.{2})(.*)(@.*)$/, (_, a, b, c) => `${a}${'*'.repeat(Math.min(b.length, 6))}${c}`)
    : null;

  return {
    configured: resendConfigured || smtpConfigured,
    provider: resendConfigured
      ? smtpConfigured
        ? resendFrom.domainBlocked
          ? `SMTP (${smtp.smtpHost}:${smtp.smtpPort})`
          : 'Resend API + SMTP fallback'
        : 'Resend API'
      : smtpConfigured
      ? `SMTP (${smtp.smtpHost}:${smtp.smtpPort})`
      : 'Geen provider geconfigureerd',
    resendConfigured,
    resendFromConfigured: Boolean(resendFrom.explicitFrom),
    resendFromDomainBlocked: resendConfigured && resendFrom.domainBlocked,
    resendFromWarning: resendConfigured ? resendFrom.warning : null,
    smtpConfigured,
    smtpHost: smtp.smtpHost,
    smtpPort: smtp.smtpPort,
    smtpSecure: smtp.smtpSecure,
    smtpUserMasked: maskedSmtpUser,
    smtpPassLength: smtp.smtpPass.length,
    smtpPassWarning,
    adminEmail: primaryAdmin,
    adminCc,
    senderEmail,
    missingMessage:
      !resendConfigured && !smtpConfigured
        ? 'Geen e-mailprovider ingesteld. Voeg SMTP_USER + SMTP_PASS (Gmail app-wachtwoord van 16 tekens) of RESEND_API_KEY + RESEND_FROM toe in Settings → Secrets.'
        : null,
  };
}

export function escapeHtml(input: unknown): string {
  return String(input ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export async function getTransporter(): Promise<Transporter> {
  if (transporterPromise) return transporterPromise;

  const { smtpHost, smtpPort, smtpSecure, smtpUser, smtpPass } = getSmtpCredentials();
  if (!smtpUser || !smtpPass) {
    throw new Error(
      'E-mailverzending is niet geconfigureerd: stel SMTP_USER en SMTP_PASS (of RESEND_API_KEY) in bij de server-omgevingsvariabelen.'
    );
  }

  transporterPromise = (async () => {
    activeProvider = `SMTP (${smtpHost}:${smtpPort})`;
    const transporter = nodemailer.createTransport({
      host: smtpHost,
      port: smtpPort,
      secure: smtpSecure,
      auth: {
        user: smtpUser,
        pass: smtpPass,
      },
      tls: {
        rejectUnauthorized: true,
      },
    });

    try {
      await transporter.verify();
      console.log(`[SMTP] Authenticated successfully with ${smtpHost}:${smtpPort} (${smtpUser})`);
      return transporter;
    } catch (verifyErr: any) {
      transporterPromise = null;
      const cleanErr = formatSingleLineError(verifyErr);
      console.error(`[SMTP ERROR] Verification failed on ${smtpHost}:${smtpPort}:`, cleanErr);
      throw verifyErr;
    }
  })();

  return transporterPromise;
}

/**
 * Perform a real-time SMTP connection, authentication, and transmission test to a specific address
 */
export async function performSmtpDiagnosticTest(targetEmail = getPrimaryAdminEmail()) {
  resetTransporterCache();

  const { smtpHost, smtpPort, smtpSecure, smtpUser, smtpPass } = getSmtpCredentials();
  const resendConfigured = hasResendConfig();
  const adminCc = getAdminCcRecipients(targetEmail);

  console.log('\n[SMTP DIAGNOSTICS TEST START] =======================================');
  console.log(`[SMTP DIAGNOSTICS] Resend configured: ${resendConfigured}`);
  console.log(`[SMTP DIAGNOSTICS] Loaded host: ${smtpHost}:${smtpPort} (secure=${smtpSecure})`);
  console.log(`[SMTP DIAGNOSTICS] SMTP user configured: ${Boolean(smtpUser)}, pass length: ${smtpPass.length}`);
  console.log(`[SMTP DIAGNOSTICS] Target recipient: ${targetEmail} (CC: ${adminCc.join(', ') || 'geen'})`);

  if (!smtpUser || !smtpPass) {
    if (resendConfigured) {
      const resendTest = await sendEmail({
        type: 'admin_diagnostic_test',
        recipient: targetEmail,
        cc: adminCc,
        subject: `[E-mail Live Test] Maison Milau · ${new Date().toLocaleTimeString('nl-BE')}`,
        preview: 'Live verificatie van e-mailverzending via Resend API',
        text: `Beste Laurent,\n\nDit is een live verificatie-e-mail verzonden via Resend API.\n\nOntvanger: ${targetEmail}\nCC: ${adminCc.join(', ') || 'geen'}\nDatum: ${new Date().toLocaleString('nl-BE')}`,
      });
      return {
        provider: 'Resend API',
        smtpHost,
        smtpPort,
        smtpSecure,
        smtpUser: '(via Resend API)',
        passConfigured: false,
        resendConfigured: true,
        adminEmail: getPrimaryAdminEmail(),
        adminCc: getAdminCcRecipients(),
        authResult: resendTest.status === 'sent' ? ('success' as const) : ('failed' as const),
        exactSmtpResponse: resendTest.status === 'sent' ? `Resend accepted (${resendTest.messageId})` : resendTest.error || 'Resend rejected',
        messageId: resendTest.messageId || null,
        deliveryStatus: resendTest.status === 'sent' ? ('accepted' as const) : ('failed' as const),
        error: resendTest.error,
      };
    }

    return {
      smtpHost,
      smtpPort,
      smtpSecure,
      smtpUser: smtpUser || '(niet geconfigureerd)',
      passConfigured: Boolean(smtpPass),
      resendConfigured: false,
      adminEmail: getPrimaryAdminEmail(),
      adminCc: getAdminCcRecipients(),
      authResult: 'failed' as const,
      exactSmtpResponse: 'Geen SMTP_USER/SMTP_PASS of RESEND_API_KEY gevonden in omgevingsvariabelen.',
      messageId: null,
      deliveryStatus: 'failed' as const,
      error: 'Ontbrekende e-mailprovider in omgevingsvariabelen. Stel SMTP_USER + SMTP_PASS (Gmail app-wachtwoord) of RESEND_API_KEY in bij Settings → Secrets.',
    };
  }

  const transporter = nodemailer.createTransport({
    host: smtpHost,
    port: smtpPort,
    secure: smtpSecure,
    auth: {
      user: smtpUser,
      pass: smtpPass,
    },
    tls: {
      rejectUnauthorized: true,
    },
  });

  let authSuccess = false;
  let exactSmtpResponse = '';
  let authError: any = null;

  try {
    console.log('[SMTP DIAGNOSTICS] Verifying connection & authenticating with SMTP...');
    await transporter.verify();
    authSuccess = true;
    exactSmtpResponse = '235 2.7.0 Accepted: Authentication succeeded';
    console.log('[SMTP DIAGNOSTICS] ✅ SMTP Authentication succeeded!');
  } catch (err: any) {
    authSuccess = false;
    authError = err;
    exactSmtpResponse = err.response || err.message;
    console.error('[SMTP DIAGNOSTICS] ❌ SMTP Authentication failed:', exactSmtpResponse);
  }

  if (!authSuccess) {
    return {
      smtpHost,
      smtpPort,
      smtpSecure,
      smtpUser,
      adminEmail: getPrimaryAdminEmail(),
      adminCc: getAdminCcRecipients(),
      authResult: 'failed' as const,
      exactSmtpResponse,
      messageId: null,
      deliveryStatus: 'failed' as const,
      error: authError?.message || 'SMTP Authentication Failed',
      errorCode: authError?.code,
      responseCode: authError?.responseCode,
    };
  }

  // Attempt to send real message
  try {
    console.log(`[SMTP DIAGNOSTICS] Sending real test email to ${targetEmail} (CC: ${adminCc.join(', ')})...`);
    const info = await transporter.sendMail({
      from: `"${SENDER_NAME}" <${smtpUser}>`,
      to: targetEmail,
      ...(adminCc.length > 0 ? { cc: adminCc } : {}),
      subject: `[SMTP Live Test] Maison Milau Delivery Verification · ${new Date().toLocaleTimeString('nl-BE')}`,
      text: `Beste Laurent,\n\nDit is een live verificatie-e-mail verzonden via SMTP (${smtpHost}:${smtpPort}).\n\nVerzonden naar: ${targetEmail}\nCC: ${adminCc.join(', ') || 'geen'}\nDatum: ${new Date().toLocaleString('nl-BE')}\n\nAls u dit bericht ontvangt in uw inbox, functioneert de e-mailtransmissie vlekkeloos.\n\nWarme groeten,\nMaison Milau Systeembeheer`,
      html: buildHtmlWrapper(
        'Live SMTP Afleveringstest',
        `Verzonden naar ${escapeHtml(targetEmail)} via ${escapeHtml(smtpHost)}`,
        `<p>Beste Laurent,</p>
        <p>Dit is een <strong>live verificatie-e-mail</strong> verstuurd via het geauthenticeerde SMTP-kanaal.</p>
        <div class="box">
          <p style="margin:0 0 6px 0;font-weight:600;">Verzenddetails:</p>
          <p style="margin:0;font-size:14px;">
            Host: <code>${escapeHtml(smtpHost)}:${smtpPort}</code><br>
            Afzender: <code>${escapeHtml(smtpUser)}</code><br>
            Ontvanger: <code>${escapeHtml(targetEmail)}</code><br>
            CC: <code>${escapeHtml(adminCc.join(', ') || 'geen')}</code><br>
            Tijdstip: <strong>${escapeHtml(new Date().toLocaleString('nl-BE'))}</strong>
          </p>
        </div>
        <p>Als u dit bericht leest in uw inbox, heeft de mailserver de authenticatie geaccepteerd en het bericht direct afgeleverd.</p>`
      ),
    });

    console.log(`[SMTP DIAGNOSTICS] ✅ Gmail accepted message! Message-ID: ${info.messageId}`);
    console.log(`[SMTP DIAGNOSTICS] Response from Gmail: ${info.response}`);

    return {
      smtpHost,
      smtpPort,
      smtpSecure,
      smtpUser,
      authResult: 'success' as const,
      exactSmtpResponse: info.response || 'Message accepted by Gmail',
      messageId: info.messageId,
      deliveryStatus: 'accepted' as const,
      accepted: info.accepted,
      rejected: info.rejected,
    };
  } catch (sendErr: any) {
    console.error('[SMTP DIAGNOSTICS] ❌ Sending email failed:', sendErr);
    return {
      smtpHost,
      smtpPort,
      smtpSecure,
      smtpUser,
      authResult: 'success' as const,
      exactSmtpResponse: sendErr.response || sendErr.message,
      messageId: null,
      deliveryStatus: 'failed' as const,
      error: sendErr.message,
    };
  }
}

/**
 * Diagnostic check for SMTP connectivity and configuration
 */
export async function auditEmailConfiguration() {
  return performSmtpDiagnosticTest(getPrimaryAdminEmail());
}

/**
 * Common HTML email wrapper with high-contrast Maison Milau design
 */
function buildHtmlWrapper(title: string, preheader: string, contentHtml: string): string {
  return `<!DOCTYPE html>
<html lang="nl">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${title}</title>
  <style>
    body { margin: 0; padding: 0; background-color: #f7f5f2; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; color: #1c1917; -webkit-font-smoothing: antialiased; }
    .container { max-width: 600px; margin: 24px auto; background: #ffffff; border-radius: 16px; border: 1px solid #e7e5e4; overflow: hidden; box-shadow: 0 4px 12px rgba(0, 0, 0, 0.04); }
    .header { background: #1c1917; color: #fef3c7; padding: 32px 28px; text-align: center; }
    .header h1 { margin: 0; font-size: 24px; font-weight: 700; letter-spacing: -0.5px; }
    .header p { margin: 6px 0 0; font-size: 13px; color: #d6d3d1; text-transform: uppercase; letter-spacing: 1.5px; }
    .body { padding: 32px 28px; font-size: 15px; line-height: 1.65; color: #292524; }
    .box { background: #fafaf9; border: 1px solid #e7e5e4; border-radius: 12px; padding: 20px; margin: 20px 0; }
    .btn { display: inline-block; background: #78350f; color: #ffffff !important; text-decoration: none; font-weight: 600; font-size: 14px; padding: 12px 24px; border-radius: 8px; margin: 16px 0; text-align: center; }
    .footer { background: #f5f5f4; border-top: 1px solid #e7e5e4; padding: 24px 28px; font-size: 12px; color: #78716c; text-align: center; line-height: 1.5; }
    .badge { display: inline-block; font-size: 11px; font-weight: 700; text-transform: uppercase; padding: 4px 10px; border-radius: 9999px; background: #fef3c7; color: #92400e; margin-bottom: 12px; }
    table { width: 100%; border-collapse: collapse; margin: 12px 0; }
    th { text-align: left; font-size: 12px; color: #78716c; text-transform: uppercase; padding: 8px 4px; border-bottom: 1px solid #e7e5e4; }
    td { padding: 10px 4px; font-size: 14px; border-bottom: 1px solid #f5f5f4; }
  </style>
</head>
<body>
  <div style="display:none;font-size:1px;color:#f7f5f2;line-height:1px;max-height:0px;max-width:0px;opacity:0;overflow:hidden;">${preheader}</div>
  <div class="container">
    <div class="header">
      <div class="badge">Maison Milau · Ambachtelijke Branderij</div>
      <h1>${title}</h1>
      <p>Artisanale Specialty Coffee · Oudegem / Dendermonde</p>
    </div>
    <div class="body">
      ${contentHtml}
    </div>
    <div class="footer">
      <p style="margin: 0 0 8px 0; font-weight: 600; color: #44403c;">Maison Milau Koffiebranderij</p>
      <p style="margin: 0 0 8px 0;">Jef Scheirsstraat 29, 9200 Oudegem · BTW BE 1041.542.844</p>
      <p style="margin: 0 0 8px 0;">Klantenservice: <a href="mailto:${WEBOWNER_EMAIL}" style="color: #78350f; text-decoration: none;">${WEBOWNER_EMAIL}</a> · Tel: +32 467 77 37 66</p>
      <p style="margin: 12px 0 0 0; font-size: 11px; color: #a8a29e;">U ontvangt deze servicemail als bevestiging van uw interactie op maison-milau.be.</p>
    </div>
  </div>
</body>
</html>`;
}

/**
 * Core send routine with retries, status logging, and delivery tracking
 */
export async function sendEmail(options: {
  type: string;
  recipient: string;
  cc?: string | string[];
  subject: string;
  preview: string;
  text: string;
  html?: string;
  replyTo?: string;
  attachments?: any[];
}): Promise<EmailLogEntry> {
  const { type, recipient, cc, subject, preview, text, html, replyTo, attachments } = options;
  const logId = `eml-${Date.now()}-${Math.floor(Math.random() * 10000)}`;

  const recipientLower = String(recipient || '').trim().toLowerCase();
  const ccList = Array.from(
    new Set(
      (Array.isArray(cc) ? cc : cc ? [cc] : [])
        .flatMap((entry) => String(entry || '').split(','))
        .map((e) => e.trim())
        .filter((e) => e.includes('@') && e.toLowerCase() !== recipientLower)
    )
  );

  console.log(`[AUTH] EMAIL_ATTEMPT: Type=${type}, Recipient=${recipient}${ccList.length ? `, CC=${ccList.join(', ')}` : ''}`);

  const smtpCreds = getSmtpCredentials();
  const effectiveSenderEmail = stripEnvQuotes(
    process.env.SENDER_EMAIL ||
    smtpCreds.smtpUser ||
    SENDER_EMAIL ||
    DEFAULT_ADMIN_EMAIL
  );
  const htmlBody =
    html ||
    buildHtmlWrapper(
      escapeHtml(subject),
      escapeHtml(preview),
      `<pre style="font-family:inherit;white-space:pre-wrap;">${escapeHtml(text)}</pre>`
    );

  const resendApiKey = stripEnvQuotes(process.env.RESEND_API_KEY || '');
  const resendFrom = getResendFromConfig(effectiveSenderEmail);
  const smtpReady = Boolean(smtpCreds.smtpUser && smtpCreds.smtpPass);
  const initialProvider =
    resendApiKey && !resendFrom.domainBlocked
      ? 'Resend API'
      : smtpReady
      ? `SMTP (${smtpCreds.smtpHost}:${smtpCreds.smtpPort})`
      : activeProvider;

  const logEntry: EmailLogEntry = {
    id: logId,
    type,
    recipient,
    ...(ccList.length > 0 ? { cc: ccList.join(', ') } : {}),
    sender: `"${SENDER_NAME}" <${effectiveSenderEmail}>`,
    subject,
    preview,
    body: text,
    html: htmlBody,
    status: 'queued',
    provider: initialProvider,
    attempts: 0,
    sentAt: new Date().toISOString(),
  };

  emailNotificationLogs.unshift(logEntry);

  const providerErrors: string[] = [];

  // 1. Try Resend HTTPS API first when RESEND_API_KEY is configured (works reliably over port 443)
  if (resendApiKey) {
    if (resendFrom.domainBlocked) {
      console.warn(`[EMAIL WARN] Resend skipped for ${recipient}: ${resendFrom.warning}`);
      providerErrors.push(`Resend: ${resendFrom.warning}`);
    } else {
      logEntry.attempts += 1;
      try {
        const payload: Record<string, any> = {
          from: resendFrom.effectiveFrom,
          to: [recipient],
          ...(ccList.length > 0 ? { cc: ccList } : {}),
          reply_to: replyTo || effectiveSenderEmail,
          subject,
          text,
          html: htmlBody,
        };
        if (attachments && attachments.length > 0) {
          payload.attachments = attachments
            .filter((a) => a && a.content)
            .map((a) => ({
              filename: a.filename || 'bijlage.pdf',
              content: Buffer.isBuffer(a.content)
                ? a.content.toString('base64')
                : Buffer.from(String(a.content)).toString('base64'),
            }));
        }

        const resendRes = await fetch('https://api.resend.com/emails', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${resendApiKey}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(payload),
        });

        const resendJson: any = await resendRes.json().catch(() => ({}));
        if (resendRes.ok && resendJson?.id) {
          logEntry.status = 'sent';
          logEntry.messageId = resendJson.id;
          logEntry.sender = resendFrom.effectiveFrom;
          logEntry.provider = 'Resend API';
          console.log(`[EMAIL SUCCESS] Sent via Resend API to ${recipient}${ccList.length ? ` (CC: ${ccList.join(', ')})` : ''} (id: ${resendJson.id})`);
          activityStore.logActivity({
            type: 'email_sent',
            title: 'E-mail Verzonden',
            detail: `${type} · ${recipient}${ccList.length ? ` (CC: ${ccList.join(', ')})` : ''}`,
            status: 'success',
            metadata: { type, recipient, cc: ccList, subject, messageId: resendJson.id, provider: 'Resend API' },
          }).catch(() => {});
          return logEntry;
        }

        const resendDetail = resendJson?.message || `Resend HTTP ${resendRes.status}`;
        let resendMsg =
          resendRes.status === 403
            ? `${resendDetail} (Controleer of het afzenderdomein geverifieerd is in Resend, of stel RESEND_FROM in.)`
            : resendDetail;
        if (resendRes.status === 403) {
          try {
            const domainsRes = await fetch('https://api.resend.com/domains', {
              headers: { Authorization: `Bearer ${resendApiKey}` },
            });
            if (domainsRes.ok) {
              const domainsJson: any = await domainsRes.json().catch(() => ({}));
              const list: Array<{ name?: string; status?: string }> = Array.isArray(domainsJson?.data)
                ? domainsJson.data
                : [];
              if (list.length === 0) {
                resendMsg += ' [Resend-account heeft 0 domeinen — controleer of RESEND_API_KEY bij het juiste account hoort.]';
              } else {
                const summary = list
                  .map((d) => `${d.name || 'onbekend'} (${d.status || 'onbekend'})`)
                  .join(', ');
                resendMsg += ` [Domeinen in dit Resend-account: ${summary}]`;
              }
            } else {
              resendMsg += ` [RESEND_FROM gebruikt domein "${resendFrom.domain || 'onbekend'}"; domeinenlijst niet leesbaar (HTTP ${domainsRes.status}).]`;
            }
          } catch {
            // Keep primary Resend error intact if diagnostic lookup fails
          }
        }
        providerErrors.push(`Resend: ${resendMsg}`);
        console.error(`[EMAIL ERROR] Resend API rejected email to ${recipient}:`, resendMsg);
      } catch (resendErr: any) {
        const resendMsg = formatSingleLineError(resendErr);
        providerErrors.push(`Resend: ${resendMsg}`);
        console.error(`[EMAIL ERROR] Resend API error for ${recipient}:`, resendMsg);
      }
    }
  }

  // 2. Try configured SMTP server (Gmail / Google Workspace / custom SMTP)
  if (smtpCreds.smtpUser && smtpCreds.smtpPass) {
    const isGmailHost = smtpCreds.smtpHost.toLowerCase().includes('gmail');
    const smtpFromAddress = isGmailHost ? smtpCreds.smtpUser : effectiveSenderEmail;
    const maxAttempts = 2;
    let lastSmtpMsg = '';
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      logEntry.attempts += 1;
      try {
        const transporter = await getTransporter();
        const mailOptions: SendMailOptions = {
          from: `"${SENDER_NAME}" <${smtpFromAddress}>`,
          to: recipient,
          ...(ccList.length > 0 ? { cc: ccList } : {}),
          replyTo: replyTo || effectiveSenderEmail,
          subject,
          text,
          html: htmlBody,
          attachments,
        };

        const info = await transporter.sendMail(mailOptions);
        logEntry.status = 'sent';
        logEntry.messageId = info.messageId;
        logEntry.sender = `"${SENDER_NAME}" <${smtpFromAddress}>`;
        logEntry.provider = activeProvider;
        console.log(`[EMAIL SUCCESS] Sent via ${activeProvider} to ${recipient}${ccList.length ? ` (CC: ${ccList.join(', ')})` : ''} (msgId: ${info.messageId})`);

        activityStore.logActivity({
          type: 'email_sent',
          title: 'E-mail Verzonden',
          detail: `${type} · ${recipient}${ccList.length ? ` (CC: ${ccList.join(', ')})` : ''}`,
          status: 'success',
          metadata: { type, recipient, cc: ccList, subject, messageId: info.messageId, provider: activeProvider },
        }).catch(() => {});

        return logEntry;
      } catch (err: any) {
        const rawErrMsg = formatSingleLineError(err);
        if (isSmtpAuthError(err)) {
          lastSmtpMsg = `${rawErrMsg} (Controleer of SMTP_USER overeenkomt met het Google-account waarvan het 16-tekens App-wachtwoord in SMTP_PASS is aangemaakt, en of 2-stapsverificatie aanstaat.)`;
          console.error(`[EMAIL ERROR] SMTP authentication failed for ${recipient} (no retry):`, rawErrMsg);
          break;
        }
        lastSmtpMsg = rawErrMsg;
        console.error(`[EMAIL ERROR] SMTP attempt ${attempt}/${maxAttempts} failed for ${recipient}:`, rawErrMsg);
        if (attempt < maxAttempts) {
          await new Promise((r) => setTimeout(r, 500 * attempt));
        }
      }
    }
    if (lastSmtpMsg) {
      providerErrors.push(`SMTP (${smtpCreds.smtpHost}:${smtpCreds.smtpPort}): ${lastSmtpMsg}`);
    }
  } else if (!resendApiKey) {
    providerErrors.push(
      'Geen live e-mailprovider geconfigureerd (ontbrekende SMTP_USER/SMTP_PASS of RESEND_API_KEY in omgevingsvariabelen).'
    );
  }

  logEntry.status = 'failed';
  logEntry.error = providerErrors.join(' | ') || 'Onbekende fout tijdens e-mailverzending';
  console.error(`[EMAIL FAILURE] Type=${type}, Recipient=${recipient}, Error=${logEntry.error}`);

  activityStore.logActivity({
    type: 'email_failed',
    title: 'E-mail Verzending Mislukt',
    detail: `${type} naar ${recipient}: ${logEntry.error}`,
    status: 'error',
    metadata: { type, recipient, subject, error: logEntry.error },
  }).catch(() => {});

  return logEntry;
}

/* ==============================================================================
   WORKFLOW IMPLEMENTATIONS
   ============================================================================== */

/**
 * 1. Contact Form Submission (Support Tickets & Direct Inquiries)
 */
export async function sendContactFormEmails(data: {
  customerName: string;
  customerEmail: string;
  phone?: string;
  category?: string;
  orderNumber?: string;
  subject: string;
  message: string;
  ticketNumber?: string;
}) {
  const ticketRef = data.ticketNumber || `ML-${Math.floor(1000 + Math.random() * 9000)}`;

  console.log(`\n[CONTACT WORKFLOW AUDIT] ---------------------------------------------`);
  console.log(`[CONTACT WORKFLOW AUDIT] Step 2: emailService.sendContactFormEmails invoked`);
  console.log(`[CONTACT WORKFLOW AUDIT] Ticket Reference: #${ticketRef}`);
  console.log(`[CONTACT WORKFLOW AUDIT] Administrator Recipient: "${WEBOWNER_EMAIL}"`);
  console.log(`[CONTACT WORKFLOW AUDIT] Customer Recipient: "${data.customerEmail}"`);
  console.log(`[CONTACT WORKFLOW AUDIT] ---------------------------------------------`);

  // 1. Email to Administrator (maisonmilau@gmail.com)
  const adminSubject = `[Nieuw Contactbericht #${ticketRef}] ${data.subject} · ${data.customerName}`;
  const adminText = `Beste Laurent,

Er is een nieuw contactbericht binnengekomen via het contactformulier op de website:

Referentie: #${ticketRef}
Van: ${data.customerName}
E-mail: ${data.customerEmail}
Telefoon: ${data.phone || 'Niet opgegeven'}
Categorie: ${data.category || 'Algemeen'}
Order#: ${data.orderNumber || 'Geen gekoppelde bestelling'}
Onderwerp: ${data.subject}

Bericht:
${data.message}

Datum: ${new Date().toLocaleString('nl-BE')}
U kunt rechtstreeks op deze e-mail antwoorden om contact op te nemen met de klant.`;

  const adminHtml = buildHtmlWrapper(
    'Nieuw Contactbericht',
    `Nieuw bericht van ${escapeHtml(data.customerName)} (#${escapeHtml(ticketRef)})`,
    `<p>Er is zojuist een nieuw bericht binnengekomen via het contactformulier:</p>
    <div class="box">
      <table>
        <tr><th>Ticket#:</th><td><strong>#${escapeHtml(ticketRef)}</strong></td></tr>
        <tr><th>Naam:</th><td>${escapeHtml(data.customerName)}</td></tr>
        <tr><th>E-mail:</th><td><a href="mailto:${escapeHtml(data.customerEmail)}">${escapeHtml(data.customerEmail)}</a></td></tr>
        <tr><th>Telefoon:</th><td>${escapeHtml(data.phone || 'Niet opgegeven')}</td></tr>
        <tr><th>Categorie:</th><td>${escapeHtml(data.category || 'Algemeen')}</td></tr>
        <tr><th>Ordernummer:</th><td>${escapeHtml(data.orderNumber || 'Geen')}</td></tr>
        <tr><th>Onderwerp:</th><td><strong>${escapeHtml(data.subject)}</strong></td></tr>
      </table>
      <p style="margin-top:16px;font-weight:600;">Bericht van klant:</p>
      <div style="background:#fff;padding:16px;border-radius:8px;border:1px solid #e7e5e4;white-space:pre-wrap;color:#1c1917;">${escapeHtml(data.message)}</div>
    </div>
    <a href="mailto:${escapeHtml(data.customerEmail)}?subject=Re: [${encodeURIComponent(ticketRef)}] ${encodeURIComponent(data.subject)}" class="btn">Beantwoord ${escapeHtml(data.customerName)}</a>`
  );

  const primaryAdmin = getPrimaryAdminEmail();
  const adminCc = getAdminCcRecipients(primaryAdmin);
  console.log(`[CONTACT WORKFLOW AUDIT] Step 3: Dispatching Administrator notification email to ${primaryAdmin} (CC: ${adminCc.join(', ')})...`);
  const adminResult = await sendEmail({
    type: 'contact_form_admin',
    recipient: primaryAdmin,
    cc: adminCc,
    replyTo: data.customerEmail,
    subject: adminSubject,
    preview: `Bericht van ${data.customerName}: ${data.subject}`,
    text: adminText,
    html: adminHtml,
  });
  console.log(`[CONTACT WORKFLOW AUDIT] Administrator notification result: status="${adminResult.status}", msgId="${adminResult.messageId || 'none'}"`);

  // 2. Auto-reply to Customer
  const customerSubject = `Ontvangstbevestiging vraag [#${ticketRef}]: ${data.subject}`;
  const customerText = `Beste ${data.customerName},

Hartelijk dank voor uw bericht aan Maison Milau. Wij hebben uw vraag in goede orde ontvangen onder referentienummer #${ticketRef}.

Ons team in de branderij te Oudegem bekijkt uw vraag zorgvuldig en beantwoordt deze doorgaans binnen 1 werkdag.

Overzicht van uw ingezonden bericht:
• Categorie: ${data.category || 'Algemene vraag'}
• Onderwerp: ${data.subject}
• Bericht:
${data.message}

Met vriendelijke groet,
Laurent Michiels & het Maison Milau Team
Ambachtelijke Koffiebranderij · Jef Scheirsstraat 29, 9200 Oudegem
Tel: +32 467 77 37 66 · E-mail: ${WEBOWNER_EMAIL}`;

  const customerHtml = buildHtmlWrapper(
    'Ontvangstbevestiging Contactbericht',
    `Wij hebben uw vraag goed ontvangen (#${ticketRef})`,
    `<p>Beste ${data.customerName},</p>
    <p>Hartelijk dank voor uw bericht aan Maison Milau. Wij hebben uw vraag in goede orde ontvangen onder referentienummer <strong>#${ticketRef}</strong>.</p>
    <div class="box">
      <p style="margin-top:0;font-weight:600;color:#78350f;">Wat gebeurt er nu?</p>
      <p style="margin-bottom:0;">Onze meesterbrander bekijkt uw vraag persoonlijk. Wij nemen doorgaans <strong>binnen 1 werkdag</strong> contact met u op via e-mail of telefoon.</p>
    </div>
    <div class="box">
      <p style="margin-top:0;font-size:13px;color:#78716c;text-transform:uppercase;font-weight:bold;">Kopie van uw bericht:</p>
      <p><strong>Onderwerp:</strong> ${data.subject}</p>
      <div style="background:#fff;padding:12px;border-radius:8px;border:1px solid #e7e5e4;white-space:pre-wrap;">${data.message}</div>
    </div>
    <p>Heeft u intussen een dringende vraag? U kunt ons altijd bereiken via <a href="mailto:${WEBOWNER_EMAIL}">${WEBOWNER_EMAIL}</a> of bellen naar +32 467 77 37 66.</p>
    <p>Met vriendelijke groet,<br><strong>Laurent Michiels</strong><br>Maison Milau Ambachtelijke Branderij</p>`
  );

  console.log(`[CONTACT WORKFLOW AUDIT] Step 4: Dispatching Customer confirmation email...`);
  const customerResult = await sendEmail({
    type: 'contact_form_customer',
    recipient: data.customerEmail,
    subject: customerSubject,
    preview: `Wij hebben uw vraag #${ticketRef} ontvangen`,
    text: customerText,
    html: customerHtml,
  });
  console.log(`[CONTACT WORKFLOW AUDIT] Customer confirmation result: status="${customerResult.status}", msgId="${customerResult.messageId || 'none'}"`);

  return { adminResult, customerResult };
}

/**
 * 2. Customer Registration & Confirmation
 */

/**
 * Sends notification alert to admin/roaster Laurent Michiels when a new customer registers
 */
export async function sendAdminRegistrationAlert(user: {
  name: string;
  email: string;
  phone?: string;
  accountType?: string;
  companyName?: string;
  vatNumber?: string;
}) {
  const adminSubject = `[Nieuwe Klant] Registratie: ${user.name} (${user.accountType || 'particulier'})`;
  const adminText = `Beste Laurent,

Er heeft zich zojuist een nieuwe klant geregistreerd op maison-milau.be:

Naam: ${user.name}
E-mail: ${user.email}
Telefoon: ${user.phone || 'Niet opgegeven'}
Type: ${user.accountType || 'particulier'}
${user.companyName ? `Bedrijf: ${user.companyName}\nBTW: ${user.vatNumber || 'Niet opgegeven'}` : ''}
Datum: ${new Date().toLocaleString('nl-BE')}`;

  console.log(`[EMAIL] Sending admin registration alert for: ${user.email}`);
  const primaryAdmin = getPrimaryAdminEmail();
  return sendEmail({
    type: 'admin_registration',
    recipient: primaryAdmin,
    cc: getAdminCcRecipients(primaryAdmin),
    subject: adminSubject,
    preview: `Nieuwe klant geregistreerd: ${user.name}`,
    text: adminText,
  });
}

/**
 * Sends customer welcome email ONLY after email verification has succeeded
 */
export async function sendAccountReadyWelcomeEmail(user: {
  name: string;
  email: string;
  phone?: string;
  accountType?: string;
  companyName?: string;
  vatNumber?: string;
}) {
  const loginUrl = 'https://www.maison-milau.be/account';

  // Customer Welcome Email
  const customerSubject = 'Welkom bij Maison Milau · Uw account is geactiveerd';
  const customerText = `Beste ${user.name},

Welkom bij Maison Milau! Uw account is succesvol geactiveerd en gereed voor gebruik.

Vanaf nu kunt u genieten van al onze voordelen:
• Vers gebrande specialty koffies bestellen met directe herkomsttracering
• Eenvoudig herhaalbestellingen plaatsen en uw bestelgeschiedenis inzien
• Punten sparen in ons loyaliteitsprogramma bij elke bestelling
• Uw koffie-abonnement beheren, pauzeren of aanpassen met 1 klik

Accountgegevens:
• Naam: ${user.name}
• E-mailadres: ${user.email}
• Accounttype: ${user.accountType === 'professioneel' ? `Zakelijk (${user.companyName || ''} - ${user.vatNumber || ''})` : 'Particulier'}

Log direct in via: ${loginUrl}

Warme koffiegroeten,
Laurent Michiels · Maison Milau Ambachtelijke Branderij`;

  const customerHtml = buildHtmlWrapper(
    'Welkom bij Maison Milau',
    'Uw account is gereed voor gebruik',
    `<p>Beste ${user.name},</p>
    <p>Van harte welkom bij de Maison Milau familie! Uw e-mailadres is geverifieerd en uw account is succesvol geactiveerd.</p>
    <div class="box">
      <p style="margin-top:0;font-weight:600;">Uw Accountoverzicht:</p>
      <table>
        <tr><th>Naam:</th><td>${user.name}</td></tr>
        <tr><th>E-mail:</th><td>${user.email}</td></tr>
        <tr><th>Type:</th><td>${user.accountType === 'professioneel' ? `Zakelijk (${user.companyName || ''})` : 'Particulier'}</td></tr>
        <tr><th>Startbonus:</th><td><strong style="color:#78350f;">+50 Loyalty Punten</strong></td></tr>
      </table>
    </div>
    <div style="text-align:center;">
      <a href="${loginUrl}" class="btn">Naar Mijn Account & Webshop</a>
    </div>
    <p>Heeft u vragen over onze brandprofielen of zetmethodes? Ons atelier staat voor u klaar via <a href="mailto:${WEBOWNER_EMAIL}">${WEBOWNER_EMAIL}</a>.</p>`
  );

  console.log(`[EMAIL] Sending customer welcome/account-ready email to: ${user.email}`);
  return sendEmail({
    type: 'customer_welcome',
    recipient: user.email,
    subject: customerSubject,
    preview: 'Uw account is succesvol geactiveerd',
    text: customerText,
    html: customerHtml,
  });
}

/**
 * Backward compatibility alias for welcome email
 */
export async function sendRegistrationEmails(user: {
  name: string;
  email: string;
  phone?: string;
  accountType?: string;
  companyName?: string;
  vatNumber?: string;
}) {
  return sendAccountReadyWelcomeEmail(user);
}

/**
 * Helper to determine application base URL dynamically
 */
export function getAppBaseUrl(req?: any): string {
  if (req) {
    const origin = typeof req.get === 'function' ? req.get('origin') : (req.headers && req.headers.origin);
    if (origin && typeof origin === 'string' && origin.trim()) {
      return origin.trim().replace(/\/+$/, '');
    }
    const host = typeof req.get === 'function' ? req.get('host') : (req.headers && req.headers.host);
    if (host && typeof host === 'string' && host.trim()) {
      const forwardedProto = typeof req.get === 'function' ? req.get('x-forwarded-proto') : (req.headers && req.headers['x-forwarded-proto']);
      const isLocal = host.startsWith('localhost') || host.startsWith('127.0.0.1');
      const proto = forwardedProto || (isLocal ? 'http' : 'https');
      return `${proto}://${host.trim()}`.replace(/\/+$/, '');
    }
  }
  return (process.env.APP_URL || process.env.SITE_URL || 'https://www.maison-milau.be').replace(/\/+$/, '');
}

/**
 * 3. Email Verification
 */
export async function sendEmailVerificationEmail(email: string, token: string, name: string, baseUrl?: string) {
  const base = baseUrl || process.env.APP_URL || 'https://www.maison-milau.be';
  const cleanBase = base.replace(/\/+$/, '');
  const verifyUrl = `${cleanBase}/account?verifyToken=${encodeURIComponent(token)}&email=${encodeURIComponent(email)}`;
  const subject = 'Verifieer uw e-mailadres voor Maison Milau';
  const text = `Beste ${name},

Gelieve uw e-mailadres te bevestigen om toegang te krijgen tot alle functies van uw Maison Milau account.

Klik op onderstaande link om uw e-mailadres te verifiëren:
${verifyUrl}

Deze verificatielink blijft 24 uur geldig.

Met vriendelijke groet,
Maison Milau Klantenservice`;

  const html = buildHtmlWrapper(
    'E-mailadres Verifiëren',
    'Bevestig uw e-mailadres voor Maison Milau',
    `<p>Beste ${name},</p>
    <p>Bedankt voor uw registratie bij Maison Milau. Klik op onderstaande knop om uw e-mailadres te bevestigen en uw registratie direct te voltooien:</p>
    <div style="text-align:center;margin:28px 0;">
      <a href="${verifyUrl}" class="btn" style="background:#78350f;color:#ffffff;padding:14px 28px;text-decoration:none;border-radius:8px;font-weight:bold;display:inline-block;">E-mailadres Verifiëren</a>
    </div>
    <div class="box">
      <p style="margin:0;font-size:13px;color:#78716c;">
        Werkt de knop niet? Kopieer en plak dan deze link in uw browser:<br>
        <a href="${verifyUrl}" style="color:#78350f;word-break:break-all;">${verifyUrl}</a>
      </p>
    </div>`
  );

  console.log(`[EMAIL] Sending verification email to: ${email} (URL: ${verifyUrl})`);
  const result = await sendEmail({
    type: 'email_verification',
    recipient: email,
    subject,
    preview: 'Bevestig uw e-mailadres voor Maison Milau',
    text,
    html,
  });
  if (result.status === 'sent') {
    console.log(`[AUTH] VERIFY_EMAIL_SENT: Recipient=${email}, Token=${token.substring(0, 8)}...`);
  }
  return result;
}

/**
 * 4. Password Reset
 */
export async function sendPasswordResetEmail(email: string, resetToken: string, name: string, baseUrl?: string) {
  const base = baseUrl || process.env.APP_URL || 'https://www.maison-milau.be';
  const cleanBase = base.replace(/\/+$/, '');
  const resetUrl = `${cleanBase}/account?resetToken=${encodeURIComponent(resetToken)}&email=${encodeURIComponent(email)}`;
  const subject = 'Wachtwoord opnieuw instellen · Maison Milau';
  const text = `Beste ${name},

Wij hebben een aanvraag ontvangen om het wachtwoord van uw Maison Milau account opnieuw in te stellen.

Gebruik de onderstaande link om een nieuw wachtwoord te kiezen:
${resetUrl}

Deze link is om veiligheidsredenen 60 minuten geldig.
Heeft u dit verzoek niet zelf ingediend? Dan kunt u deze e-mail veilig negeren; uw wachtwoord blijft ongewijzigd.

Met vriendelijke groet,
Maison Milau Beveiligingsteam`;

  const html = buildHtmlWrapper(
    'Wachtwoord Herstellen',
    'Instructies om uw wachtwoord opnieuw in te stellen',
    `<p>Beste ${name},</p>
    <p>U ontvangt deze e-mail omdat er een aanvraag is gedaan om uw wachtwoord opnieuw in te stellen.</p>
    <div style="text-align:center;margin:24px 0;">
      <a href="${resetUrl}" class="btn">Nieuw Wachtwoord Instellen</a>
    </div>
    <div class="box">
      <p style="margin:0;font-size:13px;color:#78716c;">
        <strong>Let op:</strong> Deze link vervalt na 60 minuten. Indien u geen wachtwoordreset heeft aangevraagd, hoeft u niets te doen.
      </p>
    </div>`
  );

  const result = await sendEmail({
    type: 'password_reset',
    recipient: email,
    subject,
    preview: 'Instructies om uw wachtwoord opnieuw in te stellen',
    text,
    html,
  });
  if (result.status === 'sent') {
    console.log(`[AUTH] PASSWORD_RESET_EMAIL_SENT: Recipient=${email}`);
  }
  return result;
}

/**
 * 4b. Password Successfully Changed Confirmation
 */
export async function sendPasswordChangedEmail(email: string, name: string) {
  const subject = 'Uw wachtwoord is gewijzigd · Maison Milau';
  const accountUrl = 'https://www.maison-milau.be/account';
  const text = `Beste ${name},

Het wachtwoord van uw Maison Milau account is zojuist succesvol gewijzigd.

Heeft u deze wijziging zelf uitgevoerd? Dan hoeft u niets te doen.
Heeft u deze wijziging niet uitgevoerd? Neem dan onmiddellijk contact op met onze klantenservice via ${WEBOWNER_EMAIL}.

Met vriendelijke groet,
Maison Milau Beveiliging`;

  const html = buildHtmlWrapper(
    'Wachtwoord Gewijzigd',
    'Beveiligingsbevestiging Maison Milau account',
    `<p>Beste ${name},</p>
    <p>Het wachtwoord van uw Maison Milau account is zojuist succesvol gewijzigd.</p>
    <div class="box">
      <p style="margin:0;font-size:13px;color:#15803d;font-weight:600;">
        ✓ Uw nieuwe wachtwoord is per direct actief en beveiligd.
      </p>
      <p style="margin:8px 0 0 0;font-size:12px;color:#78716c;">
        Indien u dit niet zelf heeft gedaan, contacteer ons dan meteen via <a href="mailto:${WEBOWNER_EMAIL}" style="color:#78350f;">${WEBOWNER_EMAIL}</a>.
      </p>
    </div>
    <div style="text-align:center;margin:20px 0;">
      <a href="${accountUrl}" class="btn">Naar Mijn Account</a>
    </div>`
  );

  return sendEmail({
    type: 'password_changed',
    recipient: email,
    subject,
    preview: 'Uw accountwachtwoord is succesvol gewijzigd',
    text,
    html,
  });
}

/**
 * 4c. Admin Alert for Password Reset
 */
export async function sendAdminPasswordResetAlert(user: { email: string; name?: string; id?: string }, action: 'requested' | 'completed' = 'requested') {
  const isReq = action === 'requested';
  const subject = isReq
    ? `[Maison Milau Beheer] Wachtwoordreset aangevraagd: ${user.name || user.email}`
    : `[Maison Milau Beheer] Wachtwoord succesvol gewijzigd: ${user.name || user.email}`;
  const text = `Beste Laurent (Maison Milau Beheer),

Er is zojuist een ${isReq ? 'wachtwoordreset aangevraagd' : 'wachtwoord succesvol gewijzigd'} voor het volgende account:

Naam: ${user.name || 'N/A'}
E-mail: ${user.email}
Gebruiker-ID: ${user.id || 'N/A'}
Tijdstip: ${new Date().toLocaleString('nl-BE')}

Dit is een automatische beheerdersnotificatie.`;

  const html = buildHtmlWrapper(
    isReq ? 'Beheerdersnotificatie: Wachtwoordreset Aangevraagd' : 'Beheerdersnotificatie: Wachtwoord Gewijzigd',
    `Wachtwoordupdate voor ${escapeHtml(user.email)}`,
    `<p>Beste Laurent,</p>
    <p>Er is zojuist een <strong>${isReq ? 'wachtwoordreset aangevraagd' : 'wachtwoord succesvol gewijzigd'}</strong> op Maison Milau:</p>
    <div class="box">
      <p style="margin: 0 0 6px 0;"><strong>E-mail:</strong> ${escapeHtml(user.email)}</p>
      <p style="margin: 0 0 6px 0;"><strong>Naam:</strong> ${escapeHtml(user.name || 'N/A')}</p>
      <p style="margin: 0 0 6px 0;"><strong>Gebruiker-ID:</strong> ${escapeHtml(user.id || 'N/A')}</p>
      <p style="margin: 0;"><strong>Tijdstip:</strong> ${escapeHtml(new Date().toLocaleString('nl-BE'))}</p>
    </div>`
  );

  const primaryAdmin = getPrimaryAdminEmail();
  return sendEmail({
    type: isReq ? 'admin_password_reset_request_alert' : 'admin_password_reset_success_alert',
    recipient: primaryAdmin,
    cc: getAdminCcRecipients(primaryAdmin),
    subject,
    preview: `Beheerdersnotificatie voor account ${user.email}`,
    text,
    html,
  });
}

/**
 * Helper to standardize grind setting in confirmation emails
 */
function formatEmailGrindSetting(grindOption?: string | null): string {
  if (!grindOption) return 'Hele bonen';
  const norm = grindOption.toLowerCase().trim();
  if (norm.includes('filter')) return 'Filter maling';
  if (norm.includes('espresso')) return 'Espresso maling';
  if (norm.includes('capsule')) return 'Nespresso® Capsule';
  if (norm.includes('boon') || norm.includes('bonen')) return 'Hele bonen';
  return grindOption;
}

/**
 * 5. New Order Confirmation (Customer & Admin)
 */
export async function sendOrderEmails(
  order: any,
  pdfBuffer?: Buffer
): Promise<{
  customerSent: boolean;
  adminSent: boolean;
  provider?: string;
  error?: string;
}> {
  const itemsListText = (order.items || []).map((it: any) => {
    const weight = it.variantWeight || 'N.v.t.';
    const grind = it.selectedColor
      ? `Kleur: ${it.selectedColor}${it.selectedSize ? `, Maat: ${it.selectedSize}` : ''}`
      : formatEmailGrindSetting(it.grindOption);
    const beanSelection = it.selectedBeans && it.selectedBeans.length > 0 ? `\n  - Selectie: ${it.selectedBeans.join(', ')}` : '';
    const lineTotal = ((it.unitPrice || 0) * (it.quantity || 1)).toFixed(2);
    return `• ${it.productName}\n  - Geselecteerd gewicht: ${weight}\n  - Geselecteerde maling: ${grind}\n  - Aantal besteld: ${it.quantity}x\n  - Totaalprijs: €${lineTotal}${beanSelection}`;
  }).join('\n\n');

  const itemsTableHtml = `
    <table style="width:100%;border-collapse:collapse;margin:12px 0;">
      <thead>
        <tr style="border-bottom:2px solid #e7e5e4;text-align:left;font-size:12px;color:#78716c;">
          <th style="padding:8px 6px;">Artikel</th>
          <th style="padding:8px 6px;">Specificaties</th>
          <th style="padding:8px 6px;text-align:center;">Aantal</th>
          <th style="padding:8px 6px;text-align:right;">Prijs</th>
        </tr>
      </thead>
      <tbody>
        ${(order.items || []).map((it: any) => {
          const grindText = it.selectedColor
            ? `Kleur: ${escapeHtml(it.selectedColor)}${it.selectedSize ? ` · Maat: ${escapeHtml(it.selectedSize)}` : ''}`
            : escapeHtml(formatEmailGrindSetting(it.grindOption));
          return `
          <tr style="border-bottom:1px solid #f5f5f4;">
            <td style="padding:10px 6px;vertical-align:top;">
              <div style="font-weight:700;font-size:14px;color:#1c1917;">${escapeHtml(it.productName)}</div>
            </td>
            <td style="padding:10px 6px;font-size:12px;color:#44403c;vertical-align:top;">
              ${it.variantWeight ? `<div><strong>Gewicht:</strong> ${escapeHtml(it.variantWeight)}</div>` : ''}
              <div><strong>Maling:</strong> <span style="color:#78350f;font-weight:600;">${grindText}</span></div>
              ${it.selectedBeans?.length ? `<div style="color:#92400e;font-size:11px;margin-top:2px;">Selectie: ${escapeHtml(it.selectedBeans.join(', '))}</div>` : ''}
            </td>
            <td style="padding:10px 6px;text-align:center;font-weight:700;font-size:13px;color:#1c1917;vertical-align:top;">
              ${Number(it.quantity) || 1}x
            </td>
            <td style="padding:10px 6px;text-align:right;font-weight:700;font-size:13px;color:#1c1917;vertical-align:top;">
              €${((Number(it.unitPrice) || 0) * (Number(it.quantity) || 1)).toFixed(2)}
            </td>
          </tr>
        `;
        }).join('')}
      </tbody>
    </table>
  `;

  const baseAppUrl = (process.env.APP_URL || process.env.SITE_URL || 'https://www.maison-milau.be').replace(/\/$/, '');
  const safeInvoiceId = encodeURIComponent(String(order.invoiceNumber || order.orderNumber || ''));
  const invoiceUrl = `${baseAppUrl}/api/invoices/${safeInvoiceId}/pdf`;

  const shippingLabel =
    Number(order.shippingCost || 0) === 0
      ? 'Gratis'
      : `€${Number(order.shippingCost || 0).toFixed(2)}`;
  const paymentStatusLabel =
    order.status === 'payment_successful'
      ? 'Betaald via Mollie'
      : 'In behandeling';

  // Customer Confirmation
  const customerSubject = `Bestelbevestiging ${order.orderNumber} · Maison Milau`;
  const customerText = `Beste ${order.customerName},

Hartelijk dank voor uw bestelling bij Maison Milau! Uw betaling is goed ontvangen en wij hebben uw order ${order.orderNumber} in goede orde geregistreerd. Onze branderij maakt uw bestelling met veel zorg klaar.

BESTELOVERZICHT:
Ordernummer: ${order.orderNumber}
Factuurnummer: ${order.invoiceNumber || 'Gegenereerd'}
Datum: ${new Date(order.createdAt || Date.now()).toLocaleDateString('nl-BE')}
Status: ${paymentStatusLabel}

ARTIKELEN:
${itemsListText}

FINANCIEEL OVERZICHT:
Subtotaal: €${(Number(order.subtotal) || 0).toFixed(2)}
${Number(order.discountAmount || 0) > 0 ? `Korting: -€${Number(order.discountAmount).toFixed(2)}\n` : ''}Verzendkosten: ${shippingLabel}
Inclusief BTW: €${(Number(order.vatAmount) || 0).toFixed(2)}
TOTAAL: €${(Number(order.total) || 0).toFixed(2)}

LEVERING:
Methode: ${order.deliveryMethod || 'bpost Thuislevering'}
Adres: ${order.shippingAddress?.street || ''}, ${order.shippingAddress?.postalCode || ''} ${order.shippingAddress?.city || ''}
Tracking code: ${order.trackingCode || 'Wordt toegekend bij verzending'}

Download uw factuur via: ${invoiceUrl}

Met vriendelijke groet,
Laurent Michiels · Maison Milau Ambachtelijke Koffiebranderij`;

  const customerHtml = buildHtmlWrapper(
    `Bestelbevestiging #${escapeHtml(order.orderNumber)}`,
    `Bedankt voor uw bestelling van €${(Number(order.total) || 0).toFixed(2)}`,
    `<p>Beste ${escapeHtml(order.customerName)},</p>
    <p>Uw betaling is gelukt en wij hebben uw bestelling goed ontvangen. Wij gaan onmiddellijk aan de slag in onze branderij te Oudegem om uw specialty koffiebonen met de hoogste zorg klaar te maken.</p>
    
    <div class="box">
      <div style="margin-bottom:12px;">
        <span style="margin-right:16px;"><strong>Order:</strong> #${escapeHtml(order.orderNumber)}</span>
        <span><strong>Factuur:</strong> ${escapeHtml(order.invoiceNumber || 'Volgt')}</span>
      </div>
      ${itemsTableHtml}
      <div style="border-top:2px solid #e7e5e4;margin-top:12px;padding-top:12px;text-align:right;">
        <p style="margin:2px 0;">Subtotaal: €${(Number(order.subtotal) || 0).toFixed(2)}</p>
        ${Number(order.discountAmount || 0) > 0 ? `<p style="margin:2px 0;color:#065f46;">Korting: -€${Number(order.discountAmount).toFixed(2)}</p>` : ''}
        <p style="margin:2px 0;">Verzending: ${escapeHtml(shippingLabel)}</p>
        <p style="margin:2px 0;font-size:12px;color:#78716c;">Inbegrepen BTW: €${(Number(order.vatAmount) || 0).toFixed(2)}</p>
        <p style="margin:6px 0 0 0;font-size:18px;font-weight:700;color:#78350f;">Totaalbedrag: €${(Number(order.total) || 0).toFixed(2)}</p>
      </div>
    </div>

    <div class="box">
      <p style="margin-top:0;font-weight:600;">Leveringsinformatie:</p>
      <p style="margin:4px 0;"><strong>Methode:</strong> ${escapeHtml(order.deliveryMethod || 'bpost Thuislevering')}</p>
      ${order.shippingAddress?.street ? `<p style="margin:4px 0;"><strong>Adres:</strong> ${escapeHtml(order.shippingAddress.street)}, ${escapeHtml(order.shippingAddress.postalCode)} ${escapeHtml(order.shippingAddress.city)}</p>` : ''}
      <p style="margin:4px 0;"><strong>Status:</strong> ${escapeHtml(paymentStatusLabel)}</p>
    </div>

    <div style="text-align:center;margin:24px 0;">
      <a href="${invoiceUrl}" class="btn">Factuur Downloaden (PDF)</a>
    </div>`
  );

  const invoiceAttachment = pdfBuffer
    ? [
        {
          filename: `Maison-Milau-Factuur-${order.invoiceNumber || order.orderNumber}.pdf`,
          content: pdfBuffer,
          contentType: 'application/pdf',
        },
      ]
    : undefined;

  const customerLog = await sendEmail({
    type: 'order_confirmation_customer',
    recipient: order.customerEmail,
    subject: customerSubject,
    preview: `Bevestiging van bestelling #${order.orderNumber}`,
    text: customerText,
    html: customerHtml,
    attachments: invoiceAttachment,
  });

  // Admin Notification(s)
  const adminSubject = `[Nieuwe Bestelling #${order.orderNumber}] €${(Number(order.total) || 0).toFixed(2)} door ${order.customerName}`;
  const adminText = `Beste Laurent,

Er is zojuist een nieuwe betaalde bestelling geplaatst bij Maison Milau:

Ordernummer: ${order.orderNumber}
Klant: ${order.customerName} (${order.customerEmail})
Telefoon: ${order.customerPhone || 'Niet opgegeven'}
Totaalbedrag: €${(Number(order.total) || 0).toFixed(2)}
Betaalstatus: ${paymentStatusLabel}
Leveringsmethode: ${order.deliveryMethod}

Bestelde artikelen:
${itemsListText}

Leveradres:
${order.shippingAddress?.street || 'N/A'}
${order.shippingAddress?.postalCode || ''} ${order.shippingAddress?.city || ''}
${order.shippingAddress?.country || 'België'}

Controleer de bestelling in het admin panel: ${baseAppUrl}/admin`;

  const adminHtml = buildHtmlWrapper(
    `Nieuwe Bestelling #${escapeHtml(order.orderNumber)}`,
    `€${(Number(order.total) || 0).toFixed(2)} door ${escapeHtml(order.customerName)}`,
    `<p>Beste Laurent,</p>
    <p>Er is zojuist een nieuwe bestelling binnengekomen en <strong>${escapeHtml(paymentStatusLabel)}</strong>:</p>
    <div class="box">
      <p style="margin:3px 0;"><strong>Ordernummer:</strong> #${escapeHtml(order.orderNumber)}</p>
      <p style="margin:3px 0;"><strong>Klant:</strong> ${escapeHtml(order.customerName)} (${escapeHtml(order.customerEmail)})</p>
      <p style="margin:3px 0;"><strong>Telefoon:</strong> ${escapeHtml(order.customerPhone || 'Niet opgegeven')}</p>
      <p style="margin:3px 0;"><strong>Levermethode:</strong> ${escapeHtml(order.deliveryMethod || 'bpost Thuislevering')}</p>
      <p style="margin:3px 0;"><strong>Adres:</strong> ${escapeHtml(order.shippingAddress?.street || '')}, ${escapeHtml(order.shippingAddress?.postalCode || '')} ${escapeHtml(order.shippingAddress?.city || '')}</p>
      ${itemsTableHtml}
      <p style="margin:8px 0 0 0;font-size:16px;font-weight:700;color:#78350f;text-align:right;">Totaal: €${(Number(order.total) || 0).toFixed(2)}</p>
    </div>
    <div style="text-align:center;margin:20px 0;">
      <a href="${baseAppUrl}/admin" class="btn">Open Admin Overzicht</a>
    </div>`
  );

  const primaryAdmin = getPrimaryAdminEmail();
  const adminCc = getAdminCcRecipients(primaryAdmin);
  const adminLog = await sendEmail({
    type: 'order_notification_admin',
    recipient: primaryAdmin,
    cc: adminCc,
    subject: adminSubject,
    preview: `Nieuwe bestelling #${order.orderNumber} (€${(Number(order.total) || 0).toFixed(2)})`,
    text: adminText,
    html: adminHtml,
    attachments: invoiceAttachment,
  });

  const adminSent = adminLog.status === 'sent';
  return {
    customerSent: customerLog.status === 'sent',
    adminSent,
    provider: customerLog.status === 'sent' ? customerLog.provider : adminLog.provider,
    error: customerLog.error || adminLog.error,
  };
}

/**
 * 6. Subscription Emails (Creation, Modification, Pause, Resume, Cancellation)
 * Strictly fulfills all required fields:
 * - Selected coffee
 * - Grind option
 * - Size
 * - Delivery frequency
 * - Subscription discount
 * - Shipping cost
 * - Recurring amount
 * - Next billing date
 * - Next delivery date
 * - Subscription management link
 * - Cancellation instructions
 */
export async function sendSubscriptionEmail(
  action: 'created' | 'modified' | 'paused' | 'resumed' | 'cancelled' | 'frequency_changed' | 'coffee_changed' | 'address_changed' | 'skipped',
  sub: {
    id: string;
    customerName?: string;
    customerEmail: string;
    productName: string;
    collection?: string;
    grindOption: string;
    weight: string;
    frequency: string;
    discountPercent?: number;
    shippingCost?: number;
    pricePerDelivery: number;
    totalRecurring?: number;
    nextBillingDate?: string;
    nextDeliveryDate?: string;
    effectiveDate?: string;
    shippingAddress?: any;
    billingAddress?: any;
    previous?: {
      productName?: string;
      collection?: string;
      grindOption?: string;
      weight?: string;
      frequency?: string;
      pricePerDelivery?: number;
      shippingCost?: number;
      totalRecurring?: number;
      shippingAddress?: any;
    };
  }
) {
  const managementLink = 'https://www.maison-milau.be/account?tab=subscriptions';
  const discountText = `${sub.discountPercent || 10}% abonnementskorting inbegrepen`;
  const shippingText = (sub.shippingCost || 0) === 0 ? 'Gratis verzending' : `€${(sub.shippingCost || 0).toFixed(2)}`;
  const totalAmount = sub.totalRecurring ?? (sub.pricePerDelivery + (sub.shippingCost || 0));
  const effectiveDate = sub.effectiveDate || new Date().toLocaleDateString('nl-BE');
  const cancellationInstructions = 'Maandelijks opzegbaar zonder opzegkosten of langdurige verplichtingen. U heeft volledige controle om uw levering op elk moment te pauzeren, over te slaan of kosteloos te annuleren via uw Maison Milau klantenportaal.';

  let subject = '';
  let title = '';
  let statusBadge = '';

  switch (action) {
    case 'created':
      subject = `Bevestiging Koffie-Abonnement · ${sub.productName} (${sub.weight})`;
      title = 'Uw Koffie-Abonnement is Actief!';
      statusBadge = 'Actief';
      break;
    case 'modified':
      subject = `Bevestiging Wijziging Koffie-Abonnement · ${sub.productName}`;
      title = 'Uw Abonnement is Succesvol Bijgewerkt';
      statusBadge = 'Gewijzigd';
      break;
    case 'frequency_changed':
      subject = `Leverfrequentie Gewijzigd · ${sub.frequency} · ${sub.productName}`;
      title = 'Nieuwe Leverfrequentie Ingesteld';
      statusBadge = 'Frequentie Aangepast';
      break;
    case 'coffee_changed':
      subject = `Koffiekeuze Gewijzigd · ${sub.productName}`;
      title = 'Uw Nieuwe Koffieselectie is Bevestigd';
      statusBadge = 'Koffie Aangepast';
      break;
    case 'address_changed':
      subject = `Bezorgadres Abonnement Bijgewerkt · ${sub.productName}`;
      title = 'Nieuw Leveradres Geregistreerd';
      statusBadge = 'Adres Bijgewerkt';
      break;
    case 'paused':
      subject = `Abonnement Gepauzeerd · ${sub.productName}`;
      title = 'Uw Abonnement is Tijdelijk Gepauzeerd';
      statusBadge = 'Gepauzeerd';
      break;
    case 'resumed':
      subject = `Abonnement Hervat · ${sub.productName}`;
      title = 'Welkom terug! Uw Abonnement is Hervat';
      statusBadge = 'Actief';
      break;
    case 'skipped':
      subject = `Volgende Levering Overgeslagen · ${sub.productName}`;
      title = 'Levering Eenmalig Overgeslagen';
      statusBadge = 'Levering Overgeslagen';
      break;
    case 'cancelled':
      subject = `Bevestiging Kosteloze Opzegging Koffie-Abonnement · ${sub.productName}`;
      title = 'Uw Abonnement is Beëindigd';
      statusBadge = 'Geannuleerd';
      break;
  }

  const prev = sub.previous;
  const addressFormatted = sub.shippingAddress
    ? `${sub.shippingAddress.street}, ${sub.shippingAddress.postalCode} ${sub.shippingAddress.city}`
    : 'Standaard accountadres';
  const prevAddressFormatted = prev?.shippingAddress
    ? `${prev.shippingAddress.street}, ${prev.shippingAddress.postalCode} ${prev.shippingAddress.city}`
    : null;

  const comparisonText = prev
    ? `
VERGELIJKING MET VORIGE CONFIGURATIE:
• Koffie: ${prev.productName || 'Onbekend'} → ${sub.productName}
• Inhoud & Maalgraad: ${prev.weight || '1kg'} (${prev.grindOption || 'Volle bonen'}) → ${sub.weight} (${sub.grindOption})
• Leverfrequentie: ${prev.frequency || '-'} → ${sub.frequency}
• Vorig periodiek bedrag: €${((prev.totalRecurring ?? (prev.pricePerDelivery || sub.pricePerDelivery))).toFixed(2)}
• Nieuw periodiek bedrag: €${totalAmount.toFixed(2)} (incl. verzending: ${shippingText})
• Ingangsdatum wijziging: ${effectiveDate}
`
    : '';

  const text = `Beste ${sub.customerName || 'Koffieliefhebber'},

${title}

Hieronder vindt u de actuele specificaties van uw periodieke koffielevering:${comparisonText}

ACTUELE ABONNEMENTSDETAILS:
• Geselecteerde koffie: ${sub.productName} ${sub.collection ? `(${sub.collection} Collectie)` : ''}
• Maalgraad optie: ${sub.grindOption || 'Volle bonen (vers van de brander)'}
• Formaat / Inhoud: ${sub.weight || '1kg'}
• Leverfrequentie: ${sub.frequency || 'Elke 4 weken'}
• Abonnementskorting: ${discountText}
• Verzendkosten: ${shippingText}
• Nieuw periodiek bedrag: €${totalAmount.toFixed(2)} per levering
• Ingangsdatum wijziging: ${effectiveDate}
• Volgende facturatiedatum: ${sub.nextBillingDate || 'Vóór volgende levering'}
• Volgende leverdatum: ${sub.nextDeliveryDate || 'Binnenkort gepland'}
• Leveradres: ${addressFormatted}

VOORWAARDEN & FLEXIBILITEIT:
• Maandelijks opzegbaar zonder opzegkosten
• Geen minimale contractduur
• Zelfstandig te beheren, pauzeren of aanpassen via uw account

BEHEER & OPZEGGEN:
Beheer uw abonnement direct via: ${managementLink}

${cancellationInstructions}

Heeft u vragen of wensen? Beantwoord gerust deze e-mail of contacteer ons via ${WEBOWNER_EMAIL}.

Met aromatische groet,
Laurent Michiels · Maison Milau Ambachtelijke Koffiebranderij`;

  const comparisonHtml = prev
    ? `<div class="box" style="background:#fefce8;border-color:#fef08a;margin-bottom:16px;">
        <p style="margin:0 0 8px 0;font-weight:700;color:#854d0e;">Wijzigingsoverzicht (Voorheen vs. Nieuw):</p>
        <table style="width:100%;font-size:12px;">
          <tr><th style="color:#713f12;">Onderdeel</th><th style="color:#713f12;">Vorige Configuratie</th><th style="color:#713f12;">Nieuwe Configuratie</th></tr>
          <tr><td>Koffie:</td><td style="color:#78716c;text-decoration:line-through;">${prev.productName || '-'}</td><td><strong>${sub.productName}</strong></td></tr>
          <tr><td>Inhoud:</td><td style="color:#78716c;">${prev.weight || '-'}</td><td><strong>${sub.weight}</strong></td></tr>
          <tr><td>Maalgraad:</td><td style="color:#78716c;">${prev.grindOption || '-'}</td><td><strong>${sub.grindOption}</strong></td></tr>
          <tr><td>Frequentie:</td><td style="color:#78716c;">${prev.frequency || '-'}</td><td><strong>${sub.frequency}</strong></td></tr>
          ${prevAddressFormatted ? `<tr><td>Leveradres:</td><td style="color:#78716c;">${prevAddressFormatted}</td><td><strong>${addressFormatted}</strong></td></tr>` : ''}
          <tr><td>Periodiek bedrag:</td><td style="color:#78716c;">€${(prev.totalRecurring ?? (prev.pricePerDelivery || 0)).toFixed(2)}</td><td><strong style="color:#15803d;font-size:14px;">€${totalAmount.toFixed(2)}</strong></td></tr>
          <tr><td>Ingangsdatum:</td><td colspan="2"><strong>${effectiveDate}</strong></td></tr>
        </table>
      </div>`
    : '';

  const html = buildHtmlWrapper(
    title,
    `Status update abonnement: ${sub.productName}`,
    `<p>Beste ${sub.customerName || 'Koffieliefhebber'},</p>
    <p>${action === 'cancelled' 
      ? 'Wij bevestigen dat uw periodieke koffielevering kosteloos is stopgezet. Er zullen geen verdere inhoudingen meer plaatsvinden. U kunt uw abonnement op elk gewenst moment opnieuw activeren.' 
      : action === 'paused'
      ? 'Uw koffie-abonnement is tijdelijk gepauzeerd. U ontvangt geen leveringen en er vinden geen inhoudingen plaats totdat u hervat.'
      : action === 'skipped'
      ? 'Uw eerstvolgende levering is overgeslagen. De volgende leverdatum is automatisch opgeschoven.'
      : 'Uw abonnement is conform uw wensen geconfigureerd met vers gebrande specialty koffiebonen direct uit ons atelier in Oudegem.'}</p>

    ${comparisonHtml}

    <div class="box">
      <div style="display:flex;justify-content:space-between;margin-bottom:12px;">
        <strong style="color:#78350f;">Actuele Abonnementsspecificaties</strong>
        <span style="background:#fef3c7;color:#92400e;padding:2px 8px;border-radius:9999px;font-size:11px;font-weight:700;">${statusBadge}</span>
      </div>
      <table>
        <tr><th>Geselecteerde koffie:</th><td><strong>${sub.productName}</strong> ${sub.collection ? `<span style="color:#78716c;">(${sub.collection})</span>` : ''}</td></tr>
        <tr><th>Maalgraad:</th><td>${sub.grindOption || 'Volle bonen'}</td></tr>
        <tr><th>Inhoud per levering:</th><td>${sub.weight || '1kg'}</td></tr>
        <tr><th>Leverfrequentie:</th><td>${sub.frequency || 'Elke 4 weken'}</td></tr>
        <tr><th>Abonnementskorting:</th><td><span style="color:#15803d;font-weight:600;">${discountText}</span></td></tr>
        <tr><th>Verzendkosten:</th><td>${shippingText}</td></tr>
        <tr><th>Nieuw periodiek bedrag:</th><td><strong style="font-size:17px;color:#78350f;">€${totalAmount.toFixed(2)}</strong> <span style="font-size:11px;color:#78716c;">/ levering</span></td></tr>
        <tr><th>Ingangsdatum:</th><td><strong>${effectiveDate}</strong></td></tr>
        <tr><th>Volgende facturatiedatum:</th><td>${sub.nextBillingDate || 'Berekend bij brandcyclus'}</td></tr>
        <tr><th>Volgende leverdatum:</th><td><strong>${sub.nextDeliveryDate || 'Zie account'}</strong></td></tr>
        <tr><th>Leveradres:</th><td>${addressFormatted}</td></tr>
      </table>
    </div>

    <div class="box" style="background:#f0fdf4;border-color:#bbf7d0;">
      <p style="margin:0 0 4px 0;font-weight:700;color:#166534;">✓ Maximale Flexibiliteit & Zekerheid:</p>
      <ul style="margin:0;padding-left:18px;font-size:12px;color:#14532d;line-height:1.6;">
        <li><strong>Maandelijks opzegbaar</strong> zonder opzegtermijn of verborgen kosten</li>
        <li><strong>Geen minimale contractduur</strong></li>
        <li><strong>Volledig zelfstandig beheerbaar</strong> via uw online klantenportaal</li>
      </ul>
    </div>

    <div style="text-align:center;margin:24px 0;">
      <a href="${managementLink}" class="btn">Beheer Abonnement in Account</a>
    </div>`
  );

  return sendEmail({
    type: `subscription_${action}`,
    recipient: sub.customerEmail,
    subject,
    preview: `Abonnement update: ${sub.productName} (€${totalAmount.toFixed(2)})`,
    text,
    html,
  });
}

/**
 * 7. Appointment Booking (Atelier & Cupping Consultations)
 */
export async function sendAppointmentEmails(apt: {
  customerName: string;
  email: string;
  phone?: string;
  type: string;
  date: string;
  timeSlot: string;
  participants?: number;
  notes?: string;
}) {
  const typeMap: Record<string, string> = {
    atelier_bezoek: 'Atelierbezoek & Kennismaking',
    cupping_sessie: 'Artisanale Cupping & Proeverij',
    white_label_overleg: 'White Label & Huisblend Bespreking',
    barista_training: 'Barista & Extractie Workshop',
    apparatuur_advies: 'Espressomachine & Molen Consultatie',
  };
  const typeLabel = typeMap[apt.type] || apt.type || 'Atelierbezoek';
  const participantsCount = Number(apt.participants) > 0 ? Number(apt.participants) : 1;
  const primaryAdmin = getPrimaryAdminEmail();
  const adminCc = getAdminCcRecipients(primaryAdmin);

  // Customer Confirmation
  const customerSubject = `Afspraakbevestiging: ${typeLabel} op ${apt.date}`;
  const customerText = `Beste ${apt.customerName},

Uw aanvraag voor een bezoek aan Maison Milau is goed ontvangen!

AFSPRAAKGEGEVENS:
Type: ${typeLabel}
Datum: ${apt.date}
Tijdslot: ${apt.timeSlot}
Aantal personen: ${participantsCount}
Locatie: Maison Milau Koffiebranderij, Jef Scheirsstraat 29, 9200 Oudegem
Opmerkingen: ${apt.notes || 'Geen'}

Wij kijken ernaar uit u te verwelkomen in ons atelier. Mocht u verhinderd zijn, gelieve ons minstens 24u op voorhand te verwittigen via ${primaryAdmin} of +32 467 77 37 66.

Met vriendelijke groet,
Laurent Michiels · Maison Milau`;

  const customerHtml = buildHtmlWrapper(
    'Afspraak Bevestigd',
    `Uw aanvraag voor ${escapeHtml(typeLabel)} op ${escapeHtml(apt.date)}`,
    `<p>Beste ${escapeHtml(apt.customerName)},</p>
    <p>Uw afspraak in onze micro-branderij te Oudegem is succesvol geregistreerd.</p>
    <div class="box">
      <table>
        <tr><th>Activiteit:</th><td><strong>${escapeHtml(typeLabel)}</strong></td></tr>
        <tr><th>Datum:</th><td>${escapeHtml(apt.date)}</td></tr>
        <tr><th>Tijd:</th><td>${escapeHtml(apt.timeSlot)}</td></tr>
        <tr><th>Personen:</th><td>${participantsCount}</td></tr>
        <tr><th>Locatie:</th><td>Maison Milau Atelier<br>Jef Scheirsstraat 29, 9200 Oudegem</td></tr>
        ${apt.notes ? `<tr><th>Opmerkingen:</th><td>${escapeHtml(apt.notes)}</td></tr>` : ''}
      </table>
    </div>
    <p style="font-size:13px;color:#78716c;">Gratis parkeergelegenheid aan de branderij. Koffie staat vers gebrand klaar!</p>`
  );

  const customerResult = await sendEmail({
    type: 'appointment_confirmation_customer',
    recipient: apt.email,
    subject: customerSubject,
    preview: `Afspraakbevestiging voor ${apt.date} om ${apt.timeSlot}`,
    text: customerText,
    html: customerHtml,
  });

  // Admin Notification (maisonmilau@gmail.com + CC michiels.laurent@yahoo.com)
  const adminSubject = `[Nieuwe Afspraak] ${typeLabel} met ${apt.customerName} (${apt.date})`;
  const adminText = `Beste Laurent,

Er is een nieuw atelierbezoek / afspraak aangevraagd:

Klant: ${apt.customerName}
E-mail: ${apt.email}
Telefoon: ${apt.phone || 'Niet opgegeven'}
Type: ${typeLabel}
Datum: ${apt.date}
Tijdslot: ${apt.timeSlot}
Aantal personen: ${participantsCount}
Notities: ${apt.notes || 'Geen'}`;

  const adminHtml = buildHtmlWrapper(
    'Nieuwe Afspraak Aangevraagd',
    `${escapeHtml(typeLabel)} · ${escapeHtml(apt.customerName)} (${escapeHtml(apt.date)})`,
    `<p>Beste Laurent,</p>
    <p>Er is een nieuw atelierbezoek aangevraagd via de website:</p>
    <div class="box">
      <table>
        <tr><th>Klant:</th><td><strong>${escapeHtml(apt.customerName)}</strong></td></tr>
        <tr><th>E-mail:</th><td><a href="mailto:${escapeHtml(apt.email)}">${escapeHtml(apt.email)}</a></td></tr>
        <tr><th>Telefoon:</th><td>${escapeHtml(apt.phone || 'Niet opgegeven')}</td></tr>
        <tr><th>Type:</th><td>${escapeHtml(typeLabel)}</td></tr>
        <tr><th>Datum:</th><td>${escapeHtml(apt.date)}</td></tr>
        <tr><th>Tijdslot:</th><td>${escapeHtml(apt.timeSlot)}</td></tr>
        <tr><th>Aantal personen:</th><td>${participantsCount}</td></tr>
        <tr><th>Notities:</th><td>${escapeHtml(apt.notes || 'Geen')}</td></tr>
      </table>
    </div>`
  );

  const adminResult = await sendEmail({
    type: 'appointment_notification_admin',
    recipient: primaryAdmin,
    cc: adminCc,
    replyTo: apt.email,
    subject: adminSubject,
    preview: `Afspraak geboekt: ${apt.customerName} op ${apt.date}`,
    text: adminText,
    html: adminHtml,
  });

  return { customerResult, adminResult };
}

/**
 * 8. Newsletter Subscription (Welcome & Admin Alert)
 */
export async function sendNewsletterEmails(email: string) {
  const discountCode = 'WELKOM10';
  const unsubscribeUrl = `https://www.maison-milau.be/account?unsubscribe=${encodeURIComponent(email)}`;

  const customerSubject = 'Welkom bij de Maison Milau Koffiefamilie · 10% Kortingscode';
  const customerText = `Beste koffieliefhebber,

Bedankt voor uw inschrijving op de Maison Milau nieuwsbrief!

Als dank ontvangt u 10% korting op uw eerstvolgende bestelling met de code:
KORTINGSCODE: ${discountCode}

Wat kunt u van ons verwachten?
• Primeurs over exclusieve micro-lots en seasonal roasts
• Tips van de meesterbrander over maling en zetmethodes
• Uitnodigingen voor cupping sessies in ons atelier

U kunt zich op elk moment uitschrijven via: ${unsubscribeUrl}

Warme groeten,
Laurent Michiels · Maison Milau`;

  const customerHtml = buildHtmlWrapper(
    'Welkom bij de Koffiefamilie',
    'Uw 10% welkomstkorting voor specialty koffie',
    `<p>Beste koffieliefhebber,</p>
    <p>Fijn dat u deel uitmaakt van de Maison Milau koffiegemeenschap. Voortaan bent u als eerste op de hoogte van onze vers gebrande micro-lots.</p>
    <div class="box" style="text-align:center;background:#fef3c7;border-color:#fde68a;">
      <p style="margin:0 0 6px 0;font-size:12px;text-transform:uppercase;color:#92400e;font-weight:700;">Uw Persoonlijke Welkomstcode</p>
      <p style="margin:0;font-size:28px;font-weight:800;letter-spacing:2px;color:#78350f;">${discountCode}</p>
      <p style="margin:6px 0 0 0;font-size:12px;color:#b45309;">Geldig voor 10% korting op al onze gebrande bonen in de webshop.</p>
    </div>
    <div style="text-align:center;margin:24px 0;">
      <a href="https://www.maison-milau.be/webshop" class="btn">Ontdek de Collectie</a>
    </div>
    <p style="font-size:11px;color:#a8a29e;text-align:center;">Uitschrijven kan via <a href="${unsubscribeUrl}" style="color:#78716c;">deze link</a>.</p>`
  );

  await sendEmail({
    type: 'newsletter_welcome',
    recipient: email,
    subject: customerSubject,
    preview: 'Uw 10% welkomstkorting bij Maison Milau',
    text: customerText,
    html: customerHtml,
  });

  const primaryAdmin = getPrimaryAdminEmail();
  await sendEmail({
    type: 'newsletter_admin',
    recipient: primaryAdmin,
    cc: getAdminCcRecipients(primaryAdmin),
    subject: `[Nieuwsbrief] Nieuwe aanmelding: ${email}`,
    preview: `Nieuwe nieuwsbriefaanmelding: ${email}`,
    text: `Beste Laurent,\n\nEr is zojuist een nieuwe inschrijving ontvangen voor de nieuwsbrief:\nE-mail: ${email}\nDatum: ${new Date().toLocaleString('nl-BE')}`,
  });
}

/**
 * 9. Failed Payment Notification
 */
export async function sendFailedPaymentEmail(order: any, reason?: string) {
  const retryUrl = order.molliePaymentUrl || `https://www.maison-milau.be/checkout?retryOrderId=${order.id}`;

  const customerSubject = `Betaling niet gelukt voor bestelling ${order.orderNumber} · Maison Milau`;
  const customerText = `Beste ${order.customerName},

Helaas konden we uw betaling van €${(order.total || 0).toFixed(2)} voor bestelling #${order.orderNumber} niet voltooien (${reason || 'transactie geannuleerd of verlopen'}).

Geen zorgen: uw geselecteerde specialty koffies zijn tijdelijk voor u gereserveerd.
U kunt de betaling eenvoudig opnieuw proberen via deze beveiligde link:
${retryUrl}

Heeft u vragen of wenst u een overschrijving te doen? Neem contact op met ons via ${WEBOWNER_EMAIL}.

Met vriendelijke groet,
Maison Milau Support`;

  const customerHtml = buildHtmlWrapper(
    'Betaling Niet Afgerond',
    `Opnieuw betalen voor bestelling #${escapeHtml(order.orderNumber)}`,
    `<p>Beste ${escapeHtml(order.customerName)},</p>
    <p>Helaas is de betaling voor uw bestelling <strong>#${escapeHtml(order.orderNumber)}</strong> (€${(Number(order.total) || 0).toFixed(2)}) niet succesvol afgerond (${escapeHtml(reason || 'geannuleerd of sessie verlopen')}).</p>
    <div class="box">
      <p style="margin:0 0 8px 0;font-weight:600;">Geen zorgen:</p>
      <p style="margin:0;font-size:14px;">Uw bestelling is tijdelijk bewaard in ons systeem. U kunt de betaling met één klik opnieuw uitvoeren via Bancontact, iDEAL of Creditcard.</p>
    </div>
    <div style="text-align:center;margin:24px 0;">
      <a href="${escapeHtml(retryUrl)}" class="btn">Betaling Nu Voltooien</a>
    </div>`
  );

  await sendEmail({
    type: 'payment_failed',
    recipient: order.customerEmail,
    subject: customerSubject,
    preview: `Betaling niet voltooid voor bestelling #${order.orderNumber}`,
    text: customerText,
    html: customerHtml,
  });

  const primaryAdmin = getPrimaryAdminEmail();
  await sendEmail({
    type: 'admin_payment_failed',
    recipient: primaryAdmin,
    cc: getAdminCcRecipients(primaryAdmin),
    subject: `[Betaling Mislukt] Order #${order.orderNumber} (€${(Number(order.total) || 0).toFixed(2)})`,
    preview: `Betaling mislukt voor order #${order.orderNumber}`,
    text: `Beste Laurent,\n\nDe betaling voor order #${order.orderNumber} van klant ${order.customerName} (${order.customerEmail}) is niet geslaagd.\nBedrag: €${(Number(order.total) || 0).toFixed(2)}\nReden: ${reason || 'Geannuleerd / Time-out'}`,
  });
}

/**
 * 10. Coffee Review Request
 */
export async function sendReviewRequestEmail(order: any) {
  const reviewUrl = 'https://www.maison-milau.be/webshop';
  const coffeeNames = (order.items || []).map((i: any) => i.productName).join(', ');

  const customerSubject = `Hoe smaakt uw vers gebrande Maison Milau koffie?`;
  const customerText = `Beste ${order.customerName},

Onlangs ontving u uw vers gebrande bonen (${coffeeNames}). Wij zijn ontzettend benieuwd naar uw smaakervaring en crema!

Deel uw cupping score en proefnotities via onze webshop:
${reviewUrl}

Uw feedback helpt ons brandprofiel continu te verfijnen.

Met aromatische groet,
Laurent Michiels · Maison Milau`;

  return sendEmail({
    type: 'review_request',
    recipient: order.customerEmail,
    subject: customerSubject,
    preview: `Deel uw ervaring over uw koffie (${coffeeNames})`,
    text: customerText,
  });
}

/**
 * 11. B2B Quote Request Emails
 */
export async function sendB2BQuoteEmails(quote: any) {
  const adminSubject = `[Maison Milau B2B] Nieuwe offerteaanvraag van ${quote.companyName}`;
  const requestKind = quote.requestType || quote.machineNeed || 'Koffiebonen leveren';
  const adminText = `Beste Laurent,\n\nEr is een nieuwe B2B aanvraag binnengekomen:\n\nBedrijf: ${quote.companyName}\nBTW: ${quote.vatNumber || 'Niet opgegeven'}\nContactpersoon: ${quote.contactPerson}\nE-mail: ${quote.email}\nTelefoon: ${quote.phone}\nSector: ${quote.sector || 'Horeca'}\nType aanvraag: ${requestKind}\nGeschat volume: ${quote.monthlyVolumeKg} kg/maand\nExtra informatie: ${quote.notes || 'Geen'}\n\nDatum: ${new Date().toLocaleString('nl-BE')}`;
  const primaryAdmin = getPrimaryAdminEmail();
  const adminHtml = buildHtmlWrapper(
    escapeHtml(adminSubject),
    `Offerteaanvraag van ${escapeHtml(quote.companyName)} (${escapeHtml(quote.monthlyVolumeKg)} kg/mnd)`,
    `<p>Beste Laurent,</p>
    <p>Er is een nieuwe B2B aanvraag ingediend:</p>
    <div class="box">
      <table style="width:100%;font-size:14px;border-collapse:collapse;">
        <tr><td style="padding:4px 0;font-weight:600;width:140px;">Bedrijf:</td><td>${escapeHtml(quote.companyName)}</td></tr>
        <tr><td style="padding:4px 0;font-weight:600;">BTW-nummer:</td><td>${escapeHtml(quote.vatNumber || 'Niet opgegeven')}</td></tr>
        <tr><td style="padding:4px 0;font-weight:600;">Contactpersoon:</td><td>${escapeHtml(quote.contactPerson)}</td></tr>
        <tr><td style="padding:4px 0;font-weight:600;">E-mail:</td><td><a href="mailto:${escapeHtml(quote.email)}">${escapeHtml(quote.email)}</a></td></tr>
        <tr><td style="padding:4px 0;font-weight:600;">Telefoon:</td><td><a href="tel:${escapeHtml(quote.phone)}">${escapeHtml(quote.phone)}</a></td></tr>
        <tr><td style="padding:4px 0;font-weight:600;">Sector:</td><td>${escapeHtml(quote.sector || 'Horeca')}</td></tr>
        <tr><td style="padding:4px 0;font-weight:600;">Type aanvraag:</td><td>${escapeHtml(requestKind)}</td></tr>
        <tr><td style="padding:4px 0;font-weight:600;">Maandvolume:</td><td><strong>${escapeHtml(quote.monthlyVolumeKg)} kg / maand</strong></td></tr>
        <tr><td style="padding:4px 0;font-weight:600;">Extra informatie:</td><td>${escapeHtml(quote.notes || 'Geen')}</td></tr>
      </table>
    </div>`
  );

  const customerSubject = `Ontvangstbevestiging: Uw B2B Aanvraag bij Maison Milau`;
  const customerText = `Beste ${quote.contactPerson},\n\nHartelijk dank voor uw interesse in Maison Milau koffie voor ${quote.companyName}.\n\nWij hebben uw offerteaanvraag goed ontvangen en bezorgen u binnen 24 uur een voorstel op maat.\n\nMet vriendelijke groet,\nLaurent Michiels · Maison Milau Ambachtelijke Branderij`;
  const customerHtml = buildHtmlWrapper(
    escapeHtml(customerSubject),
    `Uw offerteaanvraag voor ${escapeHtml(quote.companyName)} is goed ontvangen`,
    `<p>Beste ${escapeHtml(quote.contactPerson)},</p>
    <p>Hartelijk dank voor uw interesse in de ambachtelijke koffie en espressomachines van Maison Milau voor <strong>${escapeHtml(quote.companyName)}</strong>.</p>
    <div class="box">
      <p style="margin:0 0 6px 0;font-weight:600;">Overzicht van uw aanvraag:</p>
      <p style="margin:0;font-size:14px;">Sector: ${escapeHtml(quote.sector || 'Horeca')}<br>Type aanvraag: ${escapeHtml(requestKind)}<br>Geschat verbruik: ${escapeHtml(quote.monthlyVolumeKg)} kg per maand</p>
    </div>
    <p>Onze koffie-expert analyseert uw aanvraag en bezorgt u binnen 24 uur een passend staffel- en servicevoorstel.</p>
    <p style="font-size:14px;color:#78716c;margin-top:20px;">Heeft u dringende vragen? U kunt ons altijd rechtstreeks bereiken op <a href="mailto:${escapeHtml(primaryAdmin)}" style="color:#78350f;">${escapeHtml(primaryAdmin)}</a>.</p>`
  );

  await sendEmail({
    type: 'admin_b2b',
    recipient: primaryAdmin,
    cc: getAdminCcRecipients(primaryAdmin),
    replyTo: quote.email,
    subject: adminSubject,
    preview: `B2B offerteaanvraag van ${quote.companyName}`,
    text: adminText,
    html: adminHtml,
  });

  await sendEmail({
    type: 'customer_b2b',
    recipient: quote.email,
    subject: customerSubject,
    preview: `Bevestiging B2B aanvraag voor ${quote.companyName}`,
    text: customerText,
    html: customerHtml,
  });
}

/**
 * 12. Event Quote Request Emails
 */
export async function sendEventQuoteEmails(event: any) {
  const adminSubject = `[Maison Milau Events] Nieuwe catering aanvraag: ${event.eventType} op ${event.eventDate}`;
  const adminText = `Beste Laurent,\n\nEr is een nieuwe evenementen- en verhuuraanvraag binnengekomen:\n\nType: ${event.eventType}\nDatum: ${event.eventDate}\nAantal gasten: ${event.guestsCount}\nContactpersoon: ${event.contactPerson}\nE-mail: ${event.email}\nTelefoon: ${event.phone}\nMachine: ${event.machineRental}\nBarista: ${event.baristaService}\nBerekend: ~${event.calculatedBeansKg} kg bonen\nIndicatieve prijs: €${event.estimatedPrice}\nNotities: ${event.notes || 'Geen'}`;
  const primaryAdmin = getPrimaryAdminEmail();
  const adminHtml = buildHtmlWrapper(
    escapeHtml(adminSubject),
    `Catering aanvraag voor ${escapeHtml(event.eventType)} (${escapeHtml(event.guestsCount)} gasten)`,
    `<p>Beste Laurent,</p>
    <p>Er is een nieuwe evenementenaanvraag ontvangen:</p>
    <div class="box">
      <table style="width:100%;font-size:14px;border-collapse:collapse;">
        <tr><td style="padding:4px 0;font-weight:600;width:140px;">Type evenement:</td><td>${escapeHtml(event.eventType)}</td></tr>
        <tr><td style="padding:4px 0;font-weight:600;">Datum:</td><td><strong>${escapeHtml(event.eventDate)}</strong></td></tr>
        <tr><td style="padding:4px 0;font-weight:600;">Gasten:</td><td>${escapeHtml(event.guestsCount)} personen</td></tr>
        <tr><td style="padding:4px 0;font-weight:600;">Contactpersoon:</td><td>${escapeHtml(event.contactPerson)}</td></tr>
        <tr><td style="padding:4px 0;font-weight:600;">E-mail:</td><td><a href="mailto:${escapeHtml(event.email)}">${escapeHtml(event.email)}</a></td></tr>
        <tr><td style="padding:4px 0;font-weight:600;">Telefoon:</td><td><a href="tel:${escapeHtml(event.phone)}">${escapeHtml(event.phone)}</a></td></tr>
        <tr><td style="padding:4px 0;font-weight:600;">Machine huur:</td><td>${escapeHtml(event.machineRental)}</td></tr>
        <tr><td style="padding:4px 0;font-weight:600;">Barista service:</td><td>${escapeHtml(event.baristaService)}</td></tr>
        <tr><td style="padding:4px 0;font-weight:600;">Bonen (geschat):</td><td>~${escapeHtml(event.calculatedBeansKg)} kg</td></tr>
        <tr><td style="padding:4px 0;font-weight:600;">Indicatieve prijs:</td><td><strong>€${escapeHtml(event.estimatedPrice)}</strong></td></tr>
        <tr><td style="padding:4px 0;font-weight:600;">Notities:</td><td>${escapeHtml(event.notes || 'Geen')}</td></tr>
      </table>
    </div>`
  );

  const customerSubject = `Bevestiging: Uw koffiecatering aanvraag voor ${event.eventDate}`;
  const customerText = `Beste ${event.contactPerson},\n\nBedankt voor uw aanvraag voor uw ${event.eventType} op ${event.eventDate}.\n\nOns team bekijkt momenteel de beschikbaarheid van onze espressomachines en mobiele barista bars. Wij nemen spoedig telefonisch of per e-mail contact met u op.\n\nMet gastvrije groet,\nLaurent Michiels · Maison Milau Events`;
  const customerHtml = buildHtmlWrapper(
    escapeHtml(customerSubject),
    `Uw aanvraag voor ${escapeHtml(event.eventDate)} is ontvangen`,
    `<p>Beste ${escapeHtml(event.contactPerson)},</p>
    <p>Hartelijk dank voor uw aanvraag voor <strong>${escapeHtml(event.eventType)}</strong> op <strong>${escapeHtml(event.eventDate)}</strong> (${escapeHtml(event.guestsCount)} gasten).</p>
    <div class="box">
      <p style="margin:0 0 6px 0;font-weight:600;">Samenvatting opties:</p>
      <p style="margin:0;font-size:14px;">Espressomachine huur: ${escapeHtml(event.machineRental)}<br>Barista service: ${escapeHtml(event.baristaService)}<br>Indicatieve richtprijs: €${escapeHtml(event.estimatedPrice)}</p>
    </div>
    <p>Wij controleren onze agenda en nemen zo snel mogelijk contact met u op om de details af te stemmen.</p>
    <p style="font-size:14px;color:#78716c;margin-top:20px;">Vragen? Contacteer ons via <a href="mailto:${escapeHtml(primaryAdmin)}" style="color:#78350f;">${escapeHtml(primaryAdmin)}</a>.</p>`
  );

  const adminResult = await sendEmail({
    type: 'admin_event',
    recipient: primaryAdmin,
    cc: getAdminCcRecipients(primaryAdmin),
    replyTo: event.email,
    subject: adminSubject,
    preview: `Evenementenaanvraag ${event.eventType} op ${event.eventDate}`,
    text: adminText,
    html: adminHtml,
  });

  const customerResult = await sendEmail({
    type: 'customer_event',
    recipient: event.email,
    subject: customerSubject,
    preview: `Bevestiging event aanvraag voor ${event.eventDate}`,
    text: customerText,
    html: customerHtml,
  });

  if (adminResult.status !== 'sent' || !adminResult.messageId) {
    const errorMsg = `Admin notification email failed to send: ${adminResult.error || 'No messageId returned'}`;
    console.error('[EMAIL ERROR] Full error details:', errorMsg);
    throw new Error(errorMsg);
  }

  if (customerResult.status !== 'sent' || !customerResult.messageId) {
    const errorMsg = `Customer confirmation email failed to send: ${customerResult.error || 'No messageId returned'}`;
    console.error('[EMAIL ERROR] Full error details:', errorMsg);
    throw new Error(errorMsg);
  }

  return { adminResult, customerResult };
}
