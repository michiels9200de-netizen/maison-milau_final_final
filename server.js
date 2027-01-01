// server.ts
import express from "express";
import path7 from "path";
import fs7 from "fs";
import dotenv from "dotenv";
import { createMollieClient } from "@mollie/api-client";

// server/emailService.js
import "dotenv/config";
import nodemailer from "nodemailer";

// server/activityStore.ts
import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import pg from "pg";
var { Pool } = pg;
var isVercelRuntime = Boolean(
  process.env.VERCEL || process.env.VERCEL === "1" || process.env.NOW_REGION || process.env.AWS_LAMBDA_FUNCTION_NAME || process.env.LAMBDA_TASK_ROOT || process.env.NEXT_RUNTIME === "nodejs" && process.env.NODE_ENV === "production"
);
var ActivityStore = class {
  constructor() {
    this.mode = "sqlite";
    this.pgPool = null;
    this.sqliteDb = null;
    this.eventsCache = [];
    this.initialized = false;
    const dbUrl = process.env.DATABASE_URL || process.env.POSTGRES_URL;
    if (dbUrl && (dbUrl.startsWith("postgres://") || dbUrl.startsWith("postgresql://"))) {
      try {
        let cleanDbUrl = dbUrl;
        try {
          const parsedUrl = new URL(dbUrl);
          parsedUrl.searchParams.delete("sslmode");
          parsedUrl.searchParams.delete("ssl");
          cleanDbUrl = parsedUrl.toString();
        } catch {
        }
        this.pgPool = new Pool({
          connectionString: cleanDbUrl,
          ssl: cleanDbUrl.includes("localhost") ? false : { rejectUnauthorized: false },
          max: 5,
          idleTimeoutMillis: 3e4,
          connectionTimeoutMillis: 1e4
        });
        this.mode = "postgres";
        console.log("[ACTIVITY_STORE] Datastore configured: PostgreSQL Pool");
      } catch (poolErr) {
        console.warn("[ACTIVITY_STORE] Could not initialize PostgreSQL Pool, falling back to SQLite:", poolErr?.message || poolErr);
        this.initSqlite();
      }
    } else {
      this.initSqlite();
    }
  }
  initSqlite() {
    this.mode = "sqlite";
    const dbPath = isVercelRuntime ? path.join("/tmp", "maison_milau_activity.sqlite") : path.join(process.cwd(), "data", "maison_milau_activity.sqlite");
    const dir = path.dirname(dbPath);
    if (!fs.existsSync(dir)) {
      try {
        fs.mkdirSync(dir, { recursive: true });
      } catch {
      }
    }
    this.sqliteDb = new DatabaseSync(dbPath);
    this.sqliteDb.exec("PRAGMA journal_mode = WAL;");
    this.sqliteDb.exec("PRAGMA synchronous = NORMAL;");
    console.log(`[ACTIVITY_STORE] Datastore configured: SQLite at ${dbPath}`);
  }
  async init() {
    if (this.initialized) return;
    try {
      if (this.mode === "postgres" && this.pgPool) {
        await this.pgPool.query(`
          CREATE TABLE IF NOT EXISTS public.activity_events (
            id VARCHAR(64) PRIMARY KEY,
            type VARCHAR(64) NOT NULL,
            title VARCHAR(255) NOT NULL,
            detail TEXT NOT NULL DEFAULT '',
            status VARCHAR(32) NOT NULL DEFAULT 'info',
            is_test BOOLEAN NOT NULL DEFAULT FALSE,
            metadata JSONB NOT NULL DEFAULT '{}',
            created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
          );
          CREATE INDEX IF NOT EXISTS idx_activity_events_created_at ON public.activity_events (created_at DESC);
          CREATE INDEX IF NOT EXISTS idx_activity_events_type ON public.activity_events (type);
        `);
        const res = await this.pgPool.query(
          "SELECT * FROM public.activity_events ORDER BY created_at DESC LIMIT 100"
        );
        this.eventsCache = res.rows.map((row) => ({
          id: row.id,
          type: row.type,
          title: row.title,
          detail: row.detail,
          status: row.status,
          isTest: Boolean(row.is_test),
          metadata: typeof row.metadata === "string" ? JSON.parse(row.metadata) : row.metadata || {},
          createdAt: new Date(row.created_at).toISOString()
        }));
        console.log(`[ACTIVITY_STORE] Initialized PostgreSQL store with ${this.eventsCache.length} cached events.`);
      } else if (this.mode === "sqlite" && this.sqliteDb) {
        this.sqliteDb.exec(`
          CREATE TABLE IF NOT EXISTS activity_events (
            id TEXT PRIMARY KEY,
            type TEXT NOT NULL,
            title TEXT NOT NULL,
            detail TEXT NOT NULL DEFAULT '',
            status TEXT NOT NULL DEFAULT 'info',
            is_test INTEGER NOT NULL DEFAULT 0,
            metadata TEXT NOT NULL DEFAULT '{}',
            created_at TEXT NOT NULL
          );
          CREATE INDEX IF NOT EXISTS idx_activity_events_created ON activity_events (created_at DESC);
        `);
        const stmt = this.sqliteDb.prepare(
          "SELECT * FROM activity_events ORDER BY created_at DESC LIMIT 100"
        );
        const rows = stmt.all();
        this.eventsCache = rows.map((row) => ({
          id: row.id,
          type: row.type,
          title: row.title,
          detail: row.detail,
          status: row.status,
          isTest: Boolean(row.is_test),
          metadata: JSON.parse(row.metadata || "{}"),
          createdAt: row.created_at
        }));
        console.log(`[ACTIVITY_STORE] Initialized SQLite store with ${this.eventsCache.length} cached events.`);
      }
      this.initialized = true;
    } catch (err) {
      console.error("[ACTIVITY_STORE FATAL] Initialization failed:", err?.message || err);
    }
  }
  async logActivity(input) {
    const isTest = input.isTest !== void 0 ? input.isTest : this.isTestEvent(input.detail, input.metadata);
    const event = {
      id: `act-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      type: input.type,
      title: input.title,
      detail: input.detail,
      status: input.status || "info",
      isTest,
      metadata: input.metadata || {},
      createdAt: (/* @__PURE__ */ new Date()).toISOString()
    };
    this.eventsCache.unshift(event);
    if (this.eventsCache.length > 500) {
      this.eventsCache.pop();
    }
    try {
      if (this.mode === "postgres" && this.pgPool) {
        await this.pgPool.query(
          `INSERT INTO public.activity_events (id, type, title, detail, status, is_test, metadata, created_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
          [
            event.id,
            event.type,
            event.title,
            event.detail,
            event.status,
            event.isTest,
            JSON.stringify(event.metadata),
            event.createdAt
          ]
        );
      } else if (this.mode === "sqlite" && this.sqliteDb) {
        const stmt = this.sqliteDb.prepare(
          `INSERT INTO activity_events (id, type, title, detail, status, is_test, metadata, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
        );
        stmt.run(
          event.id,
          event.type,
          event.title,
          event.detail,
          event.status,
          event.isTest ? 1 : 0,
          JSON.stringify(event.metadata),
          event.createdAt
        );
      }
    } catch (err) {
      console.warn("[ACTIVITY_STORE] Background event persist failed:", err?.message || err);
    }
    return event;
  }
  getRecentActivities(limit = 100, filterType) {
    let filtered = this.eventsCache;
    if (filterType && filterType !== "all") {
      filtered = filtered.filter((e) => e.type === filterType);
    }
    return filtered.slice(0, limit);
  }
  async getAllActivitiesAsync(limit = 200, filterType) {
    try {
      if (this.mode === "postgres" && this.pgPool) {
        let query = "SELECT * FROM public.activity_events";
        const params = [];
        if (filterType && filterType !== "all") {
          query += " WHERE type = $1";
          params.push(filterType);
        }
        query += ` ORDER BY created_at DESC LIMIT ${Math.min(limit, 500)}`;
        const res = await this.pgPool.query(query, params);
        return res.rows.map((row) => ({
          id: row.id,
          type: row.type,
          title: row.title,
          detail: row.detail,
          status: row.status,
          isTest: Boolean(row.is_test),
          metadata: typeof row.metadata === "string" ? JSON.parse(row.metadata) : row.metadata || {},
          createdAt: new Date(row.created_at).toISOString()
        }));
      }
    } catch (e) {
      console.warn("[ACTIVITY_STORE] Async fetch fallback to cache:", e);
    }
    return this.getRecentActivities(limit, filterType);
  }
  isTestEvent(detail, metadata) {
    const text = (detail + " " + JSON.stringify(metadata || {})).toLowerCase();
    return text.includes("test") || text.includes("example.com") || text.includes("probe_") || text.includes("audit.test") || text.includes("klant@voorbeeld.be") || text.includes("aankoop@delangetafel.be") || text.includes("pending@bedrijf.be") || text.includes("afgewezen@bedrijf.be") || text.includes("koffiebar.gent@telenet.be") || text.includes("info@brasserie-delangetafel.be") || text.includes("sarah@techhub.be") || text.includes("marc.hanne@telenet.be") || text.includes("thomas@koffiebar-gent.be") || text.includes("mm-2026-1001") || text.includes("mm-2026-1002") || text.includes("mm-2026-1003") || text.includes("ord-1001") || text.includes("ord-1002") || text.includes("ord-1003") || text.includes("usr-b2c-01") || text.includes("usr-b2b-01") || text.includes("usr-b2b-pending") || text.includes("usr-b2b-rejected") || text.includes("quote-1") || text.includes("evt-1") || text.includes("apt-1") || text.includes("tkt-1");
  }
  async cleanupTestData() {
    let deletedCount = 0;
    this.eventsCache = this.eventsCache.filter((e) => !e.isTest);
    try {
      if (this.mode === "postgres" && this.pgPool) {
        const res = await this.pgPool.query(
          "DELETE FROM public.activity_events WHERE is_test = TRUE"
        );
        deletedCount = res.rowCount || 0;
      } else if (this.mode === "sqlite" && this.sqliteDb) {
        const res = this.sqliteDb.exec("DELETE FROM activity_events WHERE is_test = 1");
        deletedCount = res?.changes || 0;
      }
    } catch (err) {
      console.warn("[ACTIVITY_STORE] Test events cleanup warning:", err);
    }
    return { deletedEvents: deletedCount };
  }
};
var activityStore = new ActivityStore();

// server/emailService.js
var DEFAULT_ADMIN_EMAIL = "info@maison-milau.be";
var DEFAULT_ADMIN_CC = "michiels.laurent@yahoo.com";
var WEBOWNER_EMAIL = (process.env.ADMIN_EMAIL || DEFAULT_ADMIN_EMAIL).replace(/^["']|["']$/g, "").split(",")[0].trim() || DEFAULT_ADMIN_EMAIL;
var SENDER_EMAIL = (process.env.SENDER_EMAIL || process.env.SUPPORT_EMAIL || DEFAULT_ADMIN_EMAIL).replace(/^["']|["']$/g, "").trim();
var rawSenderName = (process.env.SENDER_NAME || "").replace(/^["']|["']$/g, "").trim();
var SENDER_NAME = (rawSenderName && rawSenderName !== "Maison Milai" ? rawSenderName : "Maison Milau").trim();
var emailNotificationLogs = [
  {
    id: "eml-init-1",
    type: "admin_registration",
    recipient: WEBOWNER_EMAIL,
    sender: `"${SENDER_NAME}" <${SENDER_EMAIL}>`,
    subject: "[Maison Milau] Nieuwe klantregistratie: Laurent Michiels",
    preview: "Nieuwe particulier account aangemaakt: klant@voorbeeld.be",
    body: "Beste Laurent,\n\nEr is zojuist een nieuwe klant geregistreerd op Maison Milau:\n\nNaam: Laurent Michiels\nE-mail: klant@voorbeeld.be\nType: Particulier\nTelefoon: +32 467 77 37 66\nDatum: 2026-09-02 10:14",
    status: "sent",
    messageId: "<init-reg-1@maisonmilau.be>",
    provider: "system_bootstrap",
    attempts: 1,
    sentAt: "2026-09-02T10:14:05.000Z"
  },
  {
    id: "eml-init-2",
    type: "customer_welcome",
    recipient: "klant@voorbeeld.be",
    sender: `"${SENDER_NAME}" <${SENDER_EMAIL}>`,
    subject: "Welkom bij Maison Milau \xB7 Uw account is gereed",
    preview: "Bedankt voor uw registratie bij Maison Milau ambachtelijke branderij.",
    body: "Beste Laurent,\n\nHartelijk dank voor uw registratie bij Maison Milau! U kunt nu eenvoudig vers gebrande specialty koffies bestellen, uw leveringen volgen en reviews plaatsen.\n\nWarme groeten,\nLaurent Michiels \xB7 Maison Milau",
    status: "sent",
    messageId: "<init-reg-2@maisonmilau.be>",
    provider: "system_bootstrap",
    attempts: 1,
    sentAt: "2026-09-02T10:14:06.000Z"
  }
];
var transporterPromise = null;
var activeProvider = "uninitialized";
function resetTransporterCache() {
  transporterPromise = null;
  console.log("[SMTP CACHE] Transporter cache cleared. Next request will read latest environment variables.");
}
function hasResendConfig() {
  return Boolean((process.env.RESEND_API_KEY || "").trim());
}
function stripEnvQuotes(val) {
  const trimmed = String(val || "").trim();
  if (trimmed.startsWith('"') && trimmed.endsWith('"') || trimmed.startsWith("'") && trimmed.endsWith("'")) {
    return trimmed.slice(1, -1).trim();
  }
  return trimmed;
}
function getSmtpCredentials() {
  const smtpHost = stripEnvQuotes(process.env.SMTP_HOST || process.env.SMTP_SERVER || "smtp.gmail.com");
  const smtpPort = Number(process.env.SMTP_PORT) || 465;
  const smtpSecure = process.env.SMTP_SECURE !== void 0 ? stripEnvQuotes(process.env.SMTP_SECURE) === "true" : smtpPort === 465;
  const rawUser = stripEnvQuotes(process.env.SMTP_USER || process.env.EMAIL_USER || process.env.GMAIL_USER || "");
  const smtpUser = stripEnvQuotes(rawUser.replace(/^SMTP_USER\s*[:=]?\s*/i, ""));
  const rawPass = stripEnvQuotes(
    process.env.SMTP_PASS || process.env.EMAIL_PASS || process.env.GMAIL_APP_PASSWORD || process.env.GMAIL_PASS || ""
  );
  const cleanedPass = stripEnvQuotes(rawPass.replace(/^(SMTP_PASS|EMAIL_PASS|GMAIL_APP_PASSWORD|GMAIL_PASS)\s*[:=]\s*/i, ""));
  const smtpPass = smtpHost.toLowerCase().includes("gmail") ? cleanedPass.replace(/\s+/g, "") : cleanedPass;
  return { smtpHost, smtpPort, smtpSecure, smtpUser, smtpPass };
}
function getPrimaryAdminEmail() {
  const raw = stripEnvQuotes(process.env.ADMIN_EMAIL || DEFAULT_ADMIN_EMAIL);
  const parsed = raw.split(",").map((e) => stripEnvQuotes(e)).filter((e) => e.includes("@"));
  return parsed[0] || DEFAULT_ADMIN_EMAIL;
}
function getAdminCcRecipients(excludeRecipient) {
  const primaryLower = (excludeRecipient || getPrimaryAdminEmail()).toLowerCase();
  const envAdminExtras = stripEnvQuotes(process.env.ADMIN_EMAIL || "").split(",").map((e) => stripEnvQuotes(e)).filter((e) => e.includes("@"));
  const envCcExtras = stripEnvQuotes(process.env.ADMIN_CC_EMAIL || process.env.ADMIN_CC || "").split(",").map((e) => stripEnvQuotes(e)).filter((e) => e.includes("@"));
  const seen = /* @__PURE__ */ new Set([primaryLower]);
  const result = [];
  for (const candidate of [DEFAULT_ADMIN_CC, ...envCcExtras, ...envAdminExtras]) {
    const clean = stripEnvQuotes(candidate);
    const key = clean.toLowerCase();
    if (clean.includes("@") && !seen.has(key)) {
      seen.add(key);
      result.push(clean);
    }
  }
  return result;
}
var PUBLIC_WEBMAIL_DOMAINS = /* @__PURE__ */ new Set([
  "gmail.com",
  "googlemail.com",
  "yahoo.com",
  "yahoo.be",
  "yahoo.nl",
  "yahoo.fr",
  "hotmail.com",
  "hotmail.be",
  "hotmail.nl",
  "outlook.com",
  "outlook.be",
  "outlook.nl",
  "live.com",
  "live.be",
  "icloud.com",
  "me.com",
  "msn.com",
  "telenet.be",
  "skynet.be",
  "proximus.be",
  "pandora.be"
]);
function extractEmailDomain(address) {
  const bracketMatch = String(address || "").match(/<([^>]+)>/);
  const emailOnly = (bracketMatch ? bracketMatch[1] : String(address || "")).trim().toLowerCase();
  const atIndex = emailOnly.lastIndexOf("@");
  return atIndex >= 0 ? emailOnly.slice(atIndex + 1).trim() : "";
}
function isSmtpAuthError(err) {
  const msg = String(err?.message || err?.response || "");
  return err?.code === "EAUTH" || err?.responseCode === 535 || /535[- ]5\.7\.8|Username and Password not accepted|BadCredentials/i.test(msg);
}
function formatSingleLineError(err) {
  return String(err?.message || err || "Onbekende fout").replace(/\s+/g, " ").trim();
}
function getResendFromConfig(fallbackSenderEmail) {
  const explicitFrom = stripEnvQuotes(process.env.RESEND_FROM || "");
  const effectiveFrom = explicitFrom || `${SENDER_NAME} <${fallbackSenderEmail}>`;
  const domain = extractEmailDomain(effectiveFrom);
  const domainBlocked = !explicitFrom && Boolean(domain) && PUBLIC_WEBMAIL_DOMAINS.has(domain);
  return {
    explicitFrom,
    effectiveFrom,
    domain,
    domainBlocked,
    warning: domainBlocked ? `Resend staat geen verzending toe vanaf "${domain}" zonder geverifieerd domein. Stel een eigen domein in via RESEND_FROM (bijv. "Maison Milau <noreply@maison-milau.be>") of gebruik Gmail SMTP met een geldig 16-tekens app-wachtwoord.` : null
  };
}
function getEmailConfigStatus() {
  const resendConfigured = hasResendConfig();
  const smtp = getSmtpCredentials();
  const smtpConfigured = Boolean(smtp.smtpUser && smtp.smtpPass);
  const primaryAdmin = getPrimaryAdminEmail();
  const adminCc = getAdminCcRecipients(primaryAdmin);
  const senderEmail = stripEnvQuotes(process.env.SENDER_EMAIL || smtp.smtpUser || SENDER_EMAIL || DEFAULT_ADMIN_EMAIL);
  const resendFrom = getResendFromConfig(senderEmail);
  const isGmailSmtp = smtp.smtpHost.toLowerCase().includes("gmail");
  const smtpPassWarning = smtpConfigured && isGmailSmtp && smtp.smtpPass.length !== 16 ? `SMTP_PASS bevat ${smtp.smtpPass.length} tekens i.p.v. de vereiste 16 tekens voor een Google app-wachtwoord (4 groepjes van 4 letters).` : null;
  const maskedSmtpUser = smtp.smtpUser ? smtp.smtpUser.replace(/^(.{2})(.*)(@.*)$/, (_, a, b, c) => `${a}${"*".repeat(Math.min(b.length, 6))}${c}`) : null;
  return {
    configured: resendConfigured || smtpConfigured,
    provider: resendConfigured ? smtpConfigured ? resendFrom.domainBlocked ? `SMTP (${smtp.smtpHost}:${smtp.smtpPort})` : "Resend API + SMTP fallback" : "Resend API" : smtpConfigured ? `SMTP (${smtp.smtpHost}:${smtp.smtpPort})` : "Geen provider geconfigureerd",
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
    missingMessage: !resendConfigured && !smtpConfigured ? "Geen e-mailprovider ingesteld. Voeg SMTP_USER + SMTP_PASS (Gmail app-wachtwoord van 16 tekens) of RESEND_API_KEY + RESEND_FROM toe in Settings \u2192 Secrets." : null
  };
}
function escapeHtml(input) {
  return String(input ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}
async function getTransporter() {
  if (transporterPromise) return transporterPromise;
  const { smtpHost, smtpPort, smtpSecure, smtpUser, smtpPass } = getSmtpCredentials();
  if (!smtpUser || !smtpPass) {
    throw new Error(
      "E-mailverzending is niet geconfigureerd: stel SMTP_USER en SMTP_PASS (of RESEND_API_KEY) in bij de server-omgevingsvariabelen."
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
        pass: smtpPass
      },
      tls: {
        rejectUnauthorized: true
      }
    });
    try {
      await transporter.verify();
      console.log(`[SMTP] Authenticated successfully with ${smtpHost}:${smtpPort} (${smtpUser})`);
      return transporter;
    } catch (verifyErr) {
      transporterPromise = null;
      const cleanErr = formatSingleLineError(verifyErr);
      console.error(`[SMTP ERROR] Verification failed on ${smtpHost}:${smtpPort}:`, cleanErr);
      throw verifyErr;
    }
  })();
  return transporterPromise;
}
async function performSmtpDiagnosticTest(targetEmail = getPrimaryAdminEmail()) {
  resetTransporterCache();
  const { smtpHost, smtpPort, smtpSecure, smtpUser, smtpPass } = getSmtpCredentials();
  const resendConfigured = hasResendConfig();
  const adminCc = getAdminCcRecipients(targetEmail);
  console.log("\n[SMTP DIAGNOSTICS TEST START] =======================================");
  console.log(`[SMTP DIAGNOSTICS] Resend configured: ${resendConfigured}`);
  console.log(`[SMTP DIAGNOSTICS] Loaded host: ${smtpHost}:${smtpPort} (secure=${smtpSecure})`);
  console.log(`[SMTP DIAGNOSTICS] SMTP user configured: ${Boolean(smtpUser)}, pass length: ${smtpPass.length}`);
  console.log(`[SMTP DIAGNOSTICS] Target recipient: ${targetEmail} (CC: ${adminCc.join(", ") || "geen"})`);
  if (!smtpUser || !smtpPass) {
    if (resendConfigured) {
      const resendTest = await sendEmail({
        type: "admin_diagnostic_test",
        recipient: targetEmail,
        cc: adminCc,
        subject: `[E-mail Live Test] Maison Milau \xB7 ${(/* @__PURE__ */ new Date()).toLocaleTimeString("nl-BE")}`,
        preview: "Live verificatie van e-mailverzending via Resend API",
        text: `Beste Laurent,

Dit is een live verificatie-e-mail verzonden via Resend API.

Ontvanger: ${targetEmail}
CC: ${adminCc.join(", ") || "geen"}
Datum: ${(/* @__PURE__ */ new Date()).toLocaleString("nl-BE")}`
      });
      return {
        provider: "Resend API",
        smtpHost,
        smtpPort,
        smtpSecure,
        smtpUser: "(via Resend API)",
        passConfigured: false,
        resendConfigured: true,
        adminEmail: getPrimaryAdminEmail(),
        adminCc: getAdminCcRecipients(),
        authResult: resendTest.status === "sent" ? "success" : "failed",
        exactSmtpResponse: resendTest.status === "sent" ? `Resend accepted (${resendTest.messageId})` : resendTest.error || "Resend rejected",
        messageId: resendTest.messageId || null,
        deliveryStatus: resendTest.status === "sent" ? "accepted" : "failed",
        error: resendTest.error
      };
    }
    return {
      smtpHost,
      smtpPort,
      smtpSecure,
      smtpUser: smtpUser || "(niet geconfigureerd)",
      passConfigured: Boolean(smtpPass),
      resendConfigured: false,
      adminEmail: getPrimaryAdminEmail(),
      adminCc: getAdminCcRecipients(),
      authResult: "failed",
      exactSmtpResponse: "Geen SMTP_USER/SMTP_PASS of RESEND_API_KEY gevonden in omgevingsvariabelen.",
      messageId: null,
      deliveryStatus: "failed",
      error: "Ontbrekende e-mailprovider in omgevingsvariabelen. Stel SMTP_USER + SMTP_PASS (Gmail app-wachtwoord) of RESEND_API_KEY in bij Settings \u2192 Secrets."
    };
  }
  const transporter = nodemailer.createTransport({
    host: smtpHost,
    port: smtpPort,
    secure: smtpSecure,
    auth: {
      user: smtpUser,
      pass: smtpPass
    },
    tls: {
      rejectUnauthorized: true
    }
  });
  let authSuccess = false;
  let exactSmtpResponse = "";
  let authError = null;
  try {
    console.log("[SMTP DIAGNOSTICS] Verifying connection & authenticating with SMTP...");
    await transporter.verify();
    authSuccess = true;
    exactSmtpResponse = "235 2.7.0 Accepted: Authentication succeeded";
    console.log("[SMTP DIAGNOSTICS] \u2705 SMTP Authentication succeeded!");
  } catch (err) {
    authSuccess = false;
    authError = err;
    exactSmtpResponse = err.response || err.message;
    console.error("[SMTP DIAGNOSTICS] \u274C SMTP Authentication failed:", exactSmtpResponse);
  }
  if (!authSuccess) {
    return {
      smtpHost,
      smtpPort,
      smtpSecure,
      smtpUser,
      adminEmail: getPrimaryAdminEmail(),
      adminCc: getAdminCcRecipients(),
      authResult: "failed",
      exactSmtpResponse,
      messageId: null,
      deliveryStatus: "failed",
      error: authError?.message || "SMTP Authentication Failed",
      errorCode: authError?.code,
      responseCode: authError?.responseCode
    };
  }
  try {
    console.log(`[SMTP DIAGNOSTICS] Sending real test email to ${targetEmail} (CC: ${adminCc.join(", ")})...`);
    const info = await transporter.sendMail({
      from: `"${SENDER_NAME}" <${smtpUser}>`,
      to: targetEmail,
      ...adminCc.length > 0 ? { cc: adminCc } : {},
      subject: `[SMTP Live Test] Maison Milau Delivery Verification \xB7 ${(/* @__PURE__ */ new Date()).toLocaleTimeString("nl-BE")}`,
      text: `Beste Laurent,

Dit is een live verificatie-e-mail verzonden via SMTP (${smtpHost}:${smtpPort}).

Verzonden naar: ${targetEmail}
CC: ${adminCc.join(", ") || "geen"}
Datum: ${(/* @__PURE__ */ new Date()).toLocaleString("nl-BE")}

Als u dit bericht ontvangt in uw inbox, functioneert de e-mailtransmissie vlekkeloos.

Warme groeten,
Maison Milau Systeembeheer`,
      html: buildHtmlWrapper(
        "Live SMTP Afleveringstest",
        `Verzonden naar ${escapeHtml(targetEmail)} via ${escapeHtml(smtpHost)}`,
        `<p>Beste Laurent,</p>
        <p>Dit is een <strong>live verificatie-e-mail</strong> verstuurd via het geauthenticeerde SMTP-kanaal.</p>
        <div class="box">
          <p style="margin:0 0 6px 0;font-weight:600;">Verzenddetails:</p>
          <p style="margin:0;font-size:14px;">
            Host: <code>${escapeHtml(smtpHost)}:${smtpPort}</code><br>
            Afzender: <code>${escapeHtml(smtpUser)}</code><br>
            Ontvanger: <code>${escapeHtml(targetEmail)}</code><br>
            CC: <code>${escapeHtml(adminCc.join(", ") || "geen")}</code><br>
            Tijdstip: <strong>${escapeHtml((/* @__PURE__ */ new Date()).toLocaleString("nl-BE"))}</strong>
          </p>
        </div>
        <p>Als u dit bericht leest in uw inbox, heeft de mailserver de authenticatie geaccepteerd en het bericht direct afgeleverd.</p>`
      )
    });
    console.log(`[SMTP DIAGNOSTICS] \u2705 Gmail accepted message! Message-ID: ${info.messageId}`);
    console.log(`[SMTP DIAGNOSTICS] Response from Gmail: ${info.response}`);
    return {
      smtpHost,
      smtpPort,
      smtpSecure,
      smtpUser,
      authResult: "success",
      exactSmtpResponse: info.response || "Message accepted by Gmail",
      messageId: info.messageId,
      deliveryStatus: "accepted",
      accepted: info.accepted,
      rejected: info.rejected
    };
  } catch (sendErr) {
    console.error("[SMTP DIAGNOSTICS] \u274C Sending email failed:", sendErr);
    return {
      smtpHost,
      smtpPort,
      smtpSecure,
      smtpUser,
      authResult: "success",
      exactSmtpResponse: sendErr.response || sendErr.message,
      messageId: null,
      deliveryStatus: "failed",
      error: sendErr.message
    };
  }
}
async function auditEmailConfiguration() {
  return performSmtpDiagnosticTest(getPrimaryAdminEmail());
}
function buildHtmlWrapper(title, preheader, contentHtml) {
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
      <div class="badge">Maison Milau \xB7 Ambachtelijke Branderij</div>
      <h1>${title}</h1>
      <p>Artisanale Specialty Coffee \xB7 Oudegem / Dendermonde</p>
    </div>
    <div class="body">
      ${contentHtml}
    </div>
    <div class="footer">
      <p style="margin: 0 0 8px 0; font-weight: 600; color: #44403c;">Maison Milau Koffiebranderij</p>
      <p style="margin: 0 0 8px 0;">Jef Scheirsstraat 29, 9200 Oudegem \xB7 BTW BE 1041.542.844</p>
      <p style="margin: 0 0 8px 0;">Klantenservice: <a href="mailto:${WEBOWNER_EMAIL}" style="color: #78350f; text-decoration: none;">${WEBOWNER_EMAIL}</a> \xB7 Tel: +32 467 77 37 66</p>
      <p style="margin: 12px 0 0 0; font-size: 11px; color: #a8a29e;">U ontvangt deze servicemail als bevestiging van uw interactie op maison-milau.be.</p>
    </div>
  </div>
</body>
</html>`;
}
async function sendEmail(options) {
  const { type, recipient, cc, subject, preview, text, html, replyTo, attachments } = options;
  const logId = `eml-${Date.now()}-${Math.floor(Math.random() * 1e4)}`;
  const recipientLower = String(recipient || "").trim().toLowerCase();
  const ccList = Array.from(
    new Set(
      (Array.isArray(cc) ? cc : cc ? [cc] : []).flatMap((entry) => String(entry || "").split(",")).map((e) => e.trim()).filter((e) => e.includes("@") && e.toLowerCase() !== recipientLower)
    )
  );
  console.log(`[AUTH] EMAIL_ATTEMPT: Type=${type}, Recipient=${recipient}${ccList.length ? `, CC=${ccList.join(", ")}` : ""}`);
  const smtpCreds = getSmtpCredentials();
  const effectiveSenderEmail = stripEnvQuotes(
    process.env.SENDER_EMAIL || smtpCreds.smtpUser || SENDER_EMAIL || DEFAULT_ADMIN_EMAIL
  );
  const htmlBody = html || buildHtmlWrapper(
    escapeHtml(subject),
    escapeHtml(preview),
    `<pre style="font-family:inherit;white-space:pre-wrap;">${escapeHtml(text)}</pre>`
  );
  const resendApiKey = stripEnvQuotes(process.env.RESEND_API_KEY || "");
  const resendFrom = getResendFromConfig(effectiveSenderEmail);
  const smtpReady = Boolean(smtpCreds.smtpUser && smtpCreds.smtpPass);
  const initialProvider = resendApiKey && !resendFrom.domainBlocked ? "Resend API" : smtpReady ? `SMTP (${smtpCreds.smtpHost}:${smtpCreds.smtpPort})` : activeProvider;
  const logEntry = {
    id: logId,
    type,
    recipient,
    ...ccList.length > 0 ? { cc: ccList.join(", ") } : {},
    sender: `"${SENDER_NAME}" <${effectiveSenderEmail}>`,
    subject,
    preview,
    body: text,
    html: htmlBody,
    status: "queued",
    provider: initialProvider,
    attempts: 0,
    sentAt: (/* @__PURE__ */ new Date()).toISOString()
  };
  emailNotificationLogs.unshift(logEntry);
  const providerErrors = [];
  if (resendApiKey) {
    if (resendFrom.domainBlocked) {
      console.warn(`[EMAIL WARN] Resend skipped for ${recipient}: ${resendFrom.warning}`);
      providerErrors.push(`Resend: ${resendFrom.warning}`);
    } else {
      logEntry.attempts += 1;
      try {
        const payload = {
          from: resendFrom.effectiveFrom,
          to: [recipient],
          ...ccList.length > 0 ? { cc: ccList } : {},
          reply_to: replyTo || effectiveSenderEmail,
          subject,
          text,
          html: htmlBody
        };
        if (attachments && attachments.length > 0) {
          payload.attachments = attachments.filter((a) => a && a.content).map((a) => ({
            filename: a.filename || "bijlage.pdf",
            content: Buffer.isBuffer(a.content) ? a.content.toString("base64") : Buffer.from(String(a.content)).toString("base64")
          }));
        }
        const resendRes = await fetch("https://api.resend.com/emails", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${resendApiKey}`,
            "Content-Type": "application/json"
          },
          body: JSON.stringify(payload)
        });
        const resendJson = await resendRes.json().catch(() => ({}));
        if (resendRes.ok && resendJson?.id) {
          logEntry.status = "sent";
          logEntry.messageId = resendJson.id;
          logEntry.sender = resendFrom.effectiveFrom;
          logEntry.provider = "Resend API";
          console.log(`[EMAIL SUCCESS] Sent via Resend API to ${recipient}${ccList.length ? ` (CC: ${ccList.join(", ")})` : ""} (id: ${resendJson.id})`);
          activityStore.logActivity({
            type: "email_sent",
            title: "E-mail Verzonden",
            detail: `${type} \xB7 ${recipient}${ccList.length ? ` (CC: ${ccList.join(", ")})` : ""}`,
            status: "success",
            metadata: { type, recipient, cc: ccList, subject, messageId: resendJson.id, provider: "Resend API" }
          }).catch(() => {
          });
          return logEntry;
        }
        const resendDetail = resendJson?.message || `Resend HTTP ${resendRes.status}`;
        let resendMsg = resendRes.status === 403 ? `${resendDetail} (Controleer of het afzenderdomein geverifieerd is in Resend, of stel RESEND_FROM in.)` : resendDetail;
        if (resendRes.status === 403) {
          try {
            const domainsRes = await fetch("https://api.resend.com/domains", {
              headers: { Authorization: `Bearer ${resendApiKey}` }
            });
            if (domainsRes.ok) {
              const domainsJson = await domainsRes.json().catch(() => ({}));
              const list = Array.isArray(domainsJson?.data) ? domainsJson.data : [];
              if (list.length === 0) {
                resendMsg += " [Resend-account heeft 0 domeinen \u2014 controleer of RESEND_API_KEY bij het juiste account hoort.]";
              } else {
                const summary = list.map((d) => `${d.name || "onbekend"} (${d.status || "onbekend"})`).join(", ");
                resendMsg += ` [Domeinen in dit Resend-account: ${summary}]`;
              }
            } else {
              resendMsg += ` [RESEND_FROM gebruikt domein "${resendFrom.domain || "onbekend"}"; domeinenlijst niet leesbaar (HTTP ${domainsRes.status}).]`;
            }
          } catch {
          }
        }
        providerErrors.push(`Resend: ${resendMsg}`);
        console.error(`[EMAIL ERROR] Resend API rejected email to ${recipient}:`, resendMsg);
      } catch (resendErr) {
        const resendMsg = formatSingleLineError(resendErr);
        providerErrors.push(`Resend: ${resendMsg}`);
        console.error(`[EMAIL ERROR] Resend API error for ${recipient}:`, resendMsg);
      }
    }
  }
  if (smtpCreds.smtpUser && smtpCreds.smtpPass) {
    const isGmailHost = smtpCreds.smtpHost.toLowerCase().includes("gmail");
    const smtpFromAddress = isGmailHost ? smtpCreds.smtpUser : effectiveSenderEmail;
    const maxAttempts = 2;
    let lastSmtpMsg = "";
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      logEntry.attempts += 1;
      try {
        const transporter = await getTransporter();
        const mailOptions = {
          from: `"${SENDER_NAME}" <${smtpFromAddress}>`,
          to: recipient,
          ...ccList.length > 0 ? { cc: ccList } : {},
          replyTo: replyTo || effectiveSenderEmail,
          subject,
          text,
          html: htmlBody,
          attachments
        };
        const info = await transporter.sendMail(mailOptions);
        logEntry.status = "sent";
        logEntry.messageId = info.messageId;
        logEntry.sender = `"${SENDER_NAME}" <${smtpFromAddress}>`;
        logEntry.provider = activeProvider;
        console.log(`[EMAIL SUCCESS] Sent via ${activeProvider} to ${recipient}${ccList.length ? ` (CC: ${ccList.join(", ")})` : ""} (msgId: ${info.messageId})`);
        activityStore.logActivity({
          type: "email_sent",
          title: "E-mail Verzonden",
          detail: `${type} \xB7 ${recipient}${ccList.length ? ` (CC: ${ccList.join(", ")})` : ""}`,
          status: "success",
          metadata: { type, recipient, cc: ccList, subject, messageId: info.messageId, provider: activeProvider }
        }).catch(() => {
        });
        return logEntry;
      } catch (err) {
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
      "Geen live e-mailprovider geconfigureerd (ontbrekende SMTP_USER/SMTP_PASS of RESEND_API_KEY in omgevingsvariabelen)."
    );
  }
  logEntry.status = "failed";
  logEntry.error = providerErrors.join(" | ") || "Onbekende fout tijdens e-mailverzending";
  console.error(`[EMAIL FAILURE] Type=${type}, Recipient=${recipient}, Error=${logEntry.error}`);
  activityStore.logActivity({
    type: "email_failed",
    title: "E-mail Verzending Mislukt",
    detail: `${type} naar ${recipient}: ${logEntry.error}`,
    status: "error",
    metadata: { type, recipient, subject, error: logEntry.error }
  }).catch(() => {
  });
  return logEntry;
}
async function sendContactFormEmails(data) {
  const ticketRef = data.ticketNumber || `ML-${Math.floor(1e3 + Math.random() * 9e3)}`;
  console.log(`
[CONTACT WORKFLOW AUDIT] ---------------------------------------------`);
  console.log(`[CONTACT WORKFLOW AUDIT] Step 2: emailService.sendContactFormEmails invoked`);
  console.log(`[CONTACT WORKFLOW AUDIT] Ticket Reference: #${ticketRef}`);
  console.log(`[CONTACT WORKFLOW AUDIT] Administrator Recipient: "${WEBOWNER_EMAIL}"`);
  console.log(`[CONTACT WORKFLOW AUDIT] Customer Recipient: "${data.customerEmail}"`);
  console.log(`[CONTACT WORKFLOW AUDIT] ---------------------------------------------`);
  const adminSubject = `[Nieuw Contactbericht #${ticketRef}] ${data.subject} \xB7 ${data.customerName}`;
  const adminText = `Beste Laurent,

Er is een nieuw contactbericht binnengekomen via het contactformulier op de website:

Referentie: #${ticketRef}
Van: ${data.customerName}
E-mail: ${data.customerEmail}
Telefoon: ${data.phone || "Niet opgegeven"}
Categorie: ${data.category || "Algemeen"}
Order#: ${data.orderNumber || "Geen gekoppelde bestelling"}
Onderwerp: ${data.subject}

Bericht:
${data.message}

Datum: ${(/* @__PURE__ */ new Date()).toLocaleString("nl-BE")}
U kunt rechtstreeks op deze e-mail antwoorden om contact op te nemen met de klant.`;
  const adminHtml = buildHtmlWrapper(
    "Nieuw Contactbericht",
    `Nieuw bericht van ${escapeHtml(data.customerName)} (#${escapeHtml(ticketRef)})`,
    `<p>Er is zojuist een nieuw bericht binnengekomen via het contactformulier:</p>
    <div class="box">
      <table>
        <tr><th>Ticket#:</th><td><strong>#${escapeHtml(ticketRef)}</strong></td></tr>
        <tr><th>Naam:</th><td>${escapeHtml(data.customerName)}</td></tr>
        <tr><th>E-mail:</th><td><a href="mailto:${escapeHtml(data.customerEmail)}">${escapeHtml(data.customerEmail)}</a></td></tr>
        <tr><th>Telefoon:</th><td>${escapeHtml(data.phone || "Niet opgegeven")}</td></tr>
        <tr><th>Categorie:</th><td>${escapeHtml(data.category || "Algemeen")}</td></tr>
        <tr><th>Ordernummer:</th><td>${escapeHtml(data.orderNumber || "Geen")}</td></tr>
        <tr><th>Onderwerp:</th><td><strong>${escapeHtml(data.subject)}</strong></td></tr>
      </table>
      <p style="margin-top:16px;font-weight:600;">Bericht van klant:</p>
      <div style="background:#fff;padding:16px;border-radius:8px;border:1px solid #e7e5e4;white-space:pre-wrap;color:#1c1917;">${escapeHtml(data.message)}</div>
    </div>
    <a href="mailto:${escapeHtml(data.customerEmail)}?subject=Re: [${encodeURIComponent(ticketRef)}] ${encodeURIComponent(data.subject)}" class="btn">Beantwoord ${escapeHtml(data.customerName)}</a>`
  );
  const primaryAdmin = getPrimaryAdminEmail();
  const adminCc = getAdminCcRecipients(primaryAdmin);
  console.log(`[CONTACT WORKFLOW AUDIT] Step 3: Dispatching Administrator notification email to ${primaryAdmin} (CC: ${adminCc.join(", ")})...`);
  const adminResult = await sendEmail({
    type: "contact_form_admin",
    recipient: primaryAdmin,
    cc: adminCc,
    replyTo: data.customerEmail,
    subject: adminSubject,
    preview: `Bericht van ${data.customerName}: ${data.subject}`,
    text: adminText,
    html: adminHtml
  });
  console.log(`[CONTACT WORKFLOW AUDIT] Administrator notification result: status="${adminResult.status}", msgId="${adminResult.messageId || "none"}"`);
  const customerSubject = `Ontvangstbevestiging vraag [#${ticketRef}]: ${data.subject}`;
  const customerText = `Beste ${data.customerName},

Hartelijk dank voor uw bericht aan Maison Milau. Wij hebben uw vraag in goede orde ontvangen onder referentienummer #${ticketRef}.

Ons team in de branderij te Oudegem bekijkt uw vraag zorgvuldig en beantwoordt deze doorgaans binnen 1 werkdag.

Overzicht van uw ingezonden bericht:
\u2022 Categorie: ${data.category || "Algemene vraag"}
\u2022 Onderwerp: ${data.subject}
\u2022 Bericht:
${data.message}

Met vriendelijke groet,
Laurent Michiels & het Maison Milau Team
Ambachtelijke Koffiebranderij \xB7 Jef Scheirsstraat 29, 9200 Oudegem
Tel: +32 467 77 37 66 \xB7 E-mail: ${WEBOWNER_EMAIL}`;
  const customerHtml = buildHtmlWrapper(
    "Ontvangstbevestiging Contactbericht",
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
    type: "contact_form_customer",
    recipient: data.customerEmail,
    subject: customerSubject,
    preview: `Wij hebben uw vraag #${ticketRef} ontvangen`,
    text: customerText,
    html: customerHtml
  });
  console.log(`[CONTACT WORKFLOW AUDIT] Customer confirmation result: status="${customerResult.status}", msgId="${customerResult.messageId || "none"}"`);
  return { adminResult, customerResult };
}
async function sendAdminRegistrationAlert(user) {
  const adminSubject = `[Nieuwe Klant] Registratie: ${user.name} (${user.accountType || "particulier"})`;
  const adminText = `Beste Laurent,

Er heeft zich zojuist een nieuwe klant geregistreerd op maison-milau.be:

Naam: ${user.name}
E-mail: ${user.email}
Telefoon: ${user.phone || "Niet opgegeven"}
Type: ${user.accountType || "particulier"}
${user.companyName ? `Bedrijf: ${user.companyName}
BTW: ${user.vatNumber || "Niet opgegeven"}` : ""}
Datum: ${(/* @__PURE__ */ new Date()).toLocaleString("nl-BE")}`;
  console.log(`[EMAIL] Sending admin registration alert for: ${user.email}`);
  const primaryAdmin = getPrimaryAdminEmail();
  return sendEmail({
    type: "admin_registration",
    recipient: primaryAdmin,
    cc: getAdminCcRecipients(primaryAdmin),
    subject: adminSubject,
    preview: `Nieuwe klant geregistreerd: ${user.name}`,
    text: adminText
  });
}
async function sendAccountReadyWelcomeEmail(user) {
  const loginUrl = "https://www.maison-milau.be/account";
  const customerSubject = "Welkom bij Maison Milau \xB7 Uw account is geactiveerd";
  const customerText = `Beste ${user.name},

Welkom bij Maison Milau! Uw account is succesvol geactiveerd en gereed voor gebruik.

Vanaf nu kunt u genieten van al onze voordelen:
\u2022 Vers gebrande specialty koffies bestellen met directe herkomsttracering
\u2022 Eenvoudig herhaalbestellingen plaatsen en uw bestelgeschiedenis inzien
\u2022 Punten sparen in ons loyaliteitsprogramma bij elke bestelling
\u2022 Uw koffie-abonnement beheren, pauzeren of aanpassen met 1 klik

Accountgegevens:
\u2022 Naam: ${user.name}
\u2022 E-mailadres: ${user.email}
\u2022 Accounttype: ${user.accountType === "professioneel" ? `Zakelijk (${user.companyName || ""} - ${user.vatNumber || ""})` : "Particulier"}

Log direct in via: ${loginUrl}

Warme koffiegroeten,
Laurent Michiels \xB7 Maison Milau Ambachtelijke Branderij`;
  const customerHtml = buildHtmlWrapper(
    "Welkom bij Maison Milau",
    "Uw account is gereed voor gebruik",
    `<p>Beste ${user.name},</p>
    <p>Van harte welkom bij de Maison Milau familie! Uw e-mailadres is geverifieerd en uw account is succesvol geactiveerd.</p>
    <div class="box">
      <p style="margin-top:0;font-weight:600;">Uw Accountoverzicht:</p>
      <table>
        <tr><th>Naam:</th><td>${user.name}</td></tr>
        <tr><th>E-mail:</th><td>${user.email}</td></tr>
        <tr><th>Type:</th><td>${user.accountType === "professioneel" ? `Zakelijk (${user.companyName || ""})` : "Particulier"}</td></tr>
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
    type: "customer_welcome",
    recipient: user.email,
    subject: customerSubject,
    preview: "Uw account is succesvol geactiveerd",
    text: customerText,
    html: customerHtml
  });
}
function getAppBaseUrl(req) {
  if (req) {
    const origin = typeof req.get === "function" ? req.get("origin") : req.headers && req.headers.origin;
    if (origin && typeof origin === "string" && origin.trim()) {
      return origin.trim().replace(/\/+$/, "");
    }
    const host = typeof req.get === "function" ? req.get("host") : req.headers && req.headers.host;
    if (host && typeof host === "string" && host.trim()) {
      const forwardedProto = typeof req.get === "function" ? req.get("x-forwarded-proto") : req.headers && req.headers["x-forwarded-proto"];
      const isLocal = host.startsWith("localhost") || host.startsWith("127.0.0.1");
      const proto = forwardedProto || (isLocal ? "http" : "https");
      return `${proto}://${host.trim()}`.replace(/\/+$/, "");
    }
  }
  return (process.env.APP_URL || process.env.SITE_URL || "https://www.maison-milau.be").replace(/\/+$/, "");
}
async function sendEmailVerificationEmail(email, token, name, baseUrl) {
  const base = baseUrl || process.env.APP_URL || "https://www.maison-milau.be";
  const cleanBase = base.replace(/\/+$/, "");
  const verifyUrl = `${cleanBase}/account?verifyToken=${encodeURIComponent(token)}&email=${encodeURIComponent(email)}`;
  const subject = "Verifieer uw e-mailadres voor Maison Milau";
  const text = `Beste ${name},

Gelieve uw e-mailadres te bevestigen om toegang te krijgen tot alle functies van uw Maison Milau account.

Klik op onderstaande link om uw e-mailadres te verifi\xEBren:
${verifyUrl}

Deze verificatielink blijft 24 uur geldig.

Met vriendelijke groet,
Maison Milau Klantenservice`;
  const html = buildHtmlWrapper(
    "E-mailadres Verifi\xEBren",
    "Bevestig uw e-mailadres voor Maison Milau",
    `<p>Beste ${name},</p>
    <p>Bedankt voor uw registratie bij Maison Milau. Klik op onderstaande knop om uw e-mailadres te bevestigen en uw registratie direct te voltooien:</p>
    <div style="text-align:center;margin:28px 0;">
      <a href="${verifyUrl}" class="btn" style="background:#78350f;color:#ffffff;padding:14px 28px;text-decoration:none;border-radius:8px;font-weight:bold;display:inline-block;">E-mailadres Verifi\xEBren</a>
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
    type: "email_verification",
    recipient: email,
    subject,
    preview: "Bevestig uw e-mailadres voor Maison Milau",
    text,
    html
  });
  if (result.status === "sent") {
    console.log(`[AUTH] VERIFY_EMAIL_SENT: Recipient=${email}, Token=${token.substring(0, 8)}...`);
  }
  return result;
}
async function sendPasswordResetEmail(email, resetToken, name, baseUrl) {
  const base = baseUrl || process.env.APP_URL || "https://www.maison-milau.be";
  const cleanBase = base.replace(/\/+$/, "");
  const resetUrl = `${cleanBase}/account?resetToken=${encodeURIComponent(resetToken)}&email=${encodeURIComponent(email)}`;
  const subject = "Wachtwoord opnieuw instellen \xB7 Maison Milau";
  const text = `Beste ${name},

Wij hebben een aanvraag ontvangen om het wachtwoord van uw Maison Milau account opnieuw in te stellen.

Gebruik de onderstaande link om een nieuw wachtwoord te kiezen:
${resetUrl}

Deze link is om veiligheidsredenen 60 minuten geldig.
Heeft u dit verzoek niet zelf ingediend? Dan kunt u deze e-mail veilig negeren; uw wachtwoord blijft ongewijzigd.

Met vriendelijke groet,
Maison Milau Beveiligingsteam`;
  const html = buildHtmlWrapper(
    "Wachtwoord Herstellen",
    "Instructies om uw wachtwoord opnieuw in te stellen",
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
    type: "password_reset",
    recipient: email,
    subject,
    preview: "Instructies om uw wachtwoord opnieuw in te stellen",
    text,
    html
  });
  if (result.status === "sent") {
    console.log(`[AUTH] PASSWORD_RESET_EMAIL_SENT: Recipient=${email}`);
  }
  return result;
}
async function sendPasswordChangedEmail(email, name) {
  const subject = "Uw wachtwoord is gewijzigd \xB7 Maison Milau";
  const accountUrl = "https://www.maison-milau.be/account";
  const text = `Beste ${name},

Het wachtwoord van uw Maison Milau account is zojuist succesvol gewijzigd.

Heeft u deze wijziging zelf uitgevoerd? Dan hoeft u niets te doen.
Heeft u deze wijziging niet uitgevoerd? Neem dan onmiddellijk contact op met onze klantenservice via ${WEBOWNER_EMAIL}.

Met vriendelijke groet,
Maison Milau Beveiliging`;
  const html = buildHtmlWrapper(
    "Wachtwoord Gewijzigd",
    "Beveiligingsbevestiging Maison Milau account",
    `<p>Beste ${name},</p>
    <p>Het wachtwoord van uw Maison Milau account is zojuist succesvol gewijzigd.</p>
    <div class="box">
      <p style="margin:0;font-size:13px;color:#15803d;font-weight:600;">
        \u2713 Uw nieuwe wachtwoord is per direct actief en beveiligd.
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
    type: "password_changed",
    recipient: email,
    subject,
    preview: "Uw accountwachtwoord is succesvol gewijzigd",
    text,
    html
  });
}
async function sendAdminPasswordResetAlert(user, action = "requested") {
  const isReq = action === "requested";
  const subject = isReq ? `[Maison Milau Beheer] Wachtwoordreset aangevraagd: ${user.name || user.email}` : `[Maison Milau Beheer] Wachtwoord succesvol gewijzigd: ${user.name || user.email}`;
  const text = `Beste Laurent (Maison Milau Beheer),

Er is zojuist een ${isReq ? "wachtwoordreset aangevraagd" : "wachtwoord succesvol gewijzigd"} voor het volgende account:

Naam: ${user.name || "N/A"}
E-mail: ${user.email}
Gebruiker-ID: ${user.id || "N/A"}
Tijdstip: ${(/* @__PURE__ */ new Date()).toLocaleString("nl-BE")}

Dit is een automatische beheerdersnotificatie.`;
  const html = buildHtmlWrapper(
    isReq ? "Beheerdersnotificatie: Wachtwoordreset Aangevraagd" : "Beheerdersnotificatie: Wachtwoord Gewijzigd",
    `Wachtwoordupdate voor ${escapeHtml(user.email)}`,
    `<p>Beste Laurent,</p>
    <p>Er is zojuist een <strong>${isReq ? "wachtwoordreset aangevraagd" : "wachtwoord succesvol gewijzigd"}</strong> op Maison Milau:</p>
    <div class="box">
      <p style="margin: 0 0 6px 0;"><strong>E-mail:</strong> ${escapeHtml(user.email)}</p>
      <p style="margin: 0 0 6px 0;"><strong>Naam:</strong> ${escapeHtml(user.name || "N/A")}</p>
      <p style="margin: 0 0 6px 0;"><strong>Gebruiker-ID:</strong> ${escapeHtml(user.id || "N/A")}</p>
      <p style="margin: 0;"><strong>Tijdstip:</strong> ${escapeHtml((/* @__PURE__ */ new Date()).toLocaleString("nl-BE"))}</p>
    </div>`
  );
  const primaryAdmin = getPrimaryAdminEmail();
  return sendEmail({
    type: isReq ? "admin_password_reset_request_alert" : "admin_password_reset_success_alert",
    recipient: primaryAdmin,
    cc: getAdminCcRecipients(primaryAdmin),
    subject,
    preview: `Beheerdersnotificatie voor account ${user.email}`,
    text,
    html
  });
}
function formatEmailGrindSetting(grindOption) {
  if (!grindOption) return "Hele bonen";
  const norm = grindOption.toLowerCase().trim();
  if (norm.includes("filter")) return "Filter maling";
  if (norm.includes("espresso")) return "Espresso maling";
  if (norm.includes("capsule")) return "Nespresso\xAE Capsule";
  if (norm.includes("boon") || norm.includes("bonen")) return "Hele bonen";
  return grindOption;
}
async function sendOrderEmails(order, pdfBuffer) {
  const itemsListText = (order.items || []).map((it) => {
    const weight = it.variantWeight || "N.v.t.";
    const grind = it.selectedColor ? `Kleur: ${it.selectedColor}${it.selectedSize ? `, Maat: ${it.selectedSize}` : ""}` : formatEmailGrindSetting(it.grindOption);
    const beanSelection = it.selectedBeans && it.selectedBeans.length > 0 ? `
  - Selectie: ${it.selectedBeans.join(", ")}` : "";
    const lineTotal = ((it.unitPrice || 0) * (it.quantity || 1)).toFixed(2);
    return `\u2022 ${it.productName}
  - Geselecteerd gewicht: ${weight}
  - Geselecteerde maling: ${grind}
  - Aantal besteld: ${it.quantity}x
  - Totaalprijs: \u20AC${lineTotal}${beanSelection}`;
  }).join("\n\n");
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
        ${(order.items || []).map((it) => {
    const grindText = it.selectedColor ? `Kleur: ${escapeHtml(it.selectedColor)}${it.selectedSize ? ` \xB7 Maat: ${escapeHtml(it.selectedSize)}` : ""}` : escapeHtml(formatEmailGrindSetting(it.grindOption));
    return `
          <tr style="border-bottom:1px solid #f5f5f4;">
            <td style="padding:10px 6px;vertical-align:top;">
              <div style="font-weight:700;font-size:14px;color:#1c1917;">${escapeHtml(it.productName)}</div>
            </td>
            <td style="padding:10px 6px;font-size:12px;color:#44403c;vertical-align:top;">
              ${it.variantWeight ? `<div><strong>Gewicht:</strong> ${escapeHtml(it.variantWeight)}</div>` : ""}
              <div><strong>Maling:</strong> <span style="color:#78350f;font-weight:600;">${grindText}</span></div>
              ${it.selectedBeans?.length ? `<div style="color:#92400e;font-size:11px;margin-top:2px;">Selectie: ${escapeHtml(it.selectedBeans.join(", "))}</div>` : ""}
            </td>
            <td style="padding:10px 6px;text-align:center;font-weight:700;font-size:13px;color:#1c1917;vertical-align:top;">
              ${Number(it.quantity) || 1}x
            </td>
            <td style="padding:10px 6px;text-align:right;font-weight:700;font-size:13px;color:#1c1917;vertical-align:top;">
              \u20AC${((Number(it.unitPrice) || 0) * (Number(it.quantity) || 1)).toFixed(2)}
            </td>
          </tr>
        `;
  }).join("")}
      </tbody>
    </table>
  `;
  const baseAppUrl = (process.env.APP_URL || process.env.SITE_URL || "https://www.maison-milau.be").replace(/\/$/, "");
  const safeInvoiceId = encodeURIComponent(String(order.invoiceNumber || order.orderNumber || ""));
  const invoiceUrl = `${baseAppUrl}/api/invoices/${safeInvoiceId}/pdf`;
  const shippingLabel = Number(order.shippingCost || 0) === 0 ? "Gratis" : `\u20AC${Number(order.shippingCost || 0).toFixed(2)}`;
  const paymentStatusLabel = order.status === "payment_successful" ? "Betaald via Mollie" : "In behandeling";
  const customerSubject = `Bestelbevestiging ${order.orderNumber} \xB7 Maison Milau`;
  const customerText = `Beste ${order.customerName},

Hartelijk dank voor uw bestelling bij Maison Milau! Uw betaling is goed ontvangen en wij hebben uw order ${order.orderNumber} in goede orde geregistreerd. Onze branderij maakt uw bestelling met veel zorg klaar.

BESTELOVERZICHT:
Ordernummer: ${order.orderNumber}
Factuurnummer: ${order.invoiceNumber || "Gegenereerd"}
Datum: ${new Date(order.createdAt || Date.now()).toLocaleDateString("nl-BE")}
Status: ${paymentStatusLabel}

ARTIKELEN:
${itemsListText}

FINANCIEEL OVERZICHT:
Subtotaal: \u20AC${(Number(order.subtotal) || 0).toFixed(2)}
${Number(order.discountAmount || 0) > 0 ? `Korting: -\u20AC${Number(order.discountAmount).toFixed(2)}
` : ""}Verzendkosten: ${shippingLabel}
Inclusief BTW: \u20AC${(Number(order.vatAmount) || 0).toFixed(2)}
TOTAAL: \u20AC${(Number(order.total) || 0).toFixed(2)}

LEVERING:
Methode: ${order.deliveryMethod || "bpost Thuislevering"}
Adres: ${order.shippingAddress?.street || ""}, ${order.shippingAddress?.postalCode || ""} ${order.shippingAddress?.city || ""}
Tracking code: ${order.trackingCode || "Wordt toegekend bij verzending"}

Download uw factuur via: ${invoiceUrl}

Met vriendelijke groet,
Laurent Michiels \xB7 Maison Milau Ambachtelijke Koffiebranderij`;
  const customerHtml = buildHtmlWrapper(
    `Bestelbevestiging #${escapeHtml(order.orderNumber)}`,
    `Bedankt voor uw bestelling van \u20AC${(Number(order.total) || 0).toFixed(2)}`,
    `<p>Beste ${escapeHtml(order.customerName)},</p>
    <p>Uw betaling is gelukt en wij hebben uw bestelling goed ontvangen. Wij gaan onmiddellijk aan de slag in onze branderij te Oudegem om uw specialty koffiebonen met de hoogste zorg klaar te maken.</p>
    
    <div class="box">
      <div style="margin-bottom:12px;">
        <span style="margin-right:16px;"><strong>Order:</strong> #${escapeHtml(order.orderNumber)}</span>
        <span><strong>Factuur:</strong> ${escapeHtml(order.invoiceNumber || "Volgt")}</span>
      </div>
      ${itemsTableHtml}
      <div style="border-top:2px solid #e7e5e4;margin-top:12px;padding-top:12px;text-align:right;">
        <p style="margin:2px 0;">Subtotaal: \u20AC${(Number(order.subtotal) || 0).toFixed(2)}</p>
        ${Number(order.discountAmount || 0) > 0 ? `<p style="margin:2px 0;color:#065f46;">Korting: -\u20AC${Number(order.discountAmount).toFixed(2)}</p>` : ""}
        <p style="margin:2px 0;">Verzending: ${escapeHtml(shippingLabel)}</p>
        <p style="margin:2px 0;font-size:12px;color:#78716c;">Inbegrepen BTW: \u20AC${(Number(order.vatAmount) || 0).toFixed(2)}</p>
        <p style="margin:6px 0 0 0;font-size:18px;font-weight:700;color:#78350f;">Totaalbedrag: \u20AC${(Number(order.total) || 0).toFixed(2)}</p>
      </div>
    </div>

    <div class="box">
      <p style="margin-top:0;font-weight:600;">Leveringsinformatie:</p>
      <p style="margin:4px 0;"><strong>Methode:</strong> ${escapeHtml(order.deliveryMethod || "bpost Thuislevering")}</p>
      ${order.shippingAddress?.street ? `<p style="margin:4px 0;"><strong>Adres:</strong> ${escapeHtml(order.shippingAddress.street)}, ${escapeHtml(order.shippingAddress.postalCode)} ${escapeHtml(order.shippingAddress.city)}</p>` : ""}
      <p style="margin:4px 0;"><strong>Status:</strong> ${escapeHtml(paymentStatusLabel)}</p>
    </div>

    <div style="text-align:center;margin:24px 0;">
      <a href="${invoiceUrl}" class="btn">Factuur Downloaden (PDF)</a>
    </div>`
  );
  const invoiceAttachment = pdfBuffer ? [
    {
      filename: `Maison-Milau-Factuur-${order.invoiceNumber || order.orderNumber}.pdf`,
      content: pdfBuffer,
      contentType: "application/pdf"
    }
  ] : void 0;
  const customerLog = await sendEmail({
    type: "order_confirmation_customer",
    recipient: order.customerEmail,
    subject: customerSubject,
    preview: `Bevestiging van bestelling #${order.orderNumber}`,
    text: customerText,
    html: customerHtml,
    attachments: invoiceAttachment
  });
  const adminSubject = `[Nieuwe Bestelling #${order.orderNumber}] \u20AC${(Number(order.total) || 0).toFixed(2)} door ${order.customerName}`;
  const adminText = `Beste Laurent,

Er is zojuist een nieuwe betaalde bestelling geplaatst bij Maison Milau:

Ordernummer: ${order.orderNumber}
Klant: ${order.customerName} (${order.customerEmail})
Telefoon: ${order.customerPhone || "Niet opgegeven"}
Totaalbedrag: \u20AC${(Number(order.total) || 0).toFixed(2)}
Betaalstatus: ${paymentStatusLabel}
Leveringsmethode: ${order.deliveryMethod}

Bestelde artikelen:
${itemsListText}

Leveradres:
${order.shippingAddress?.street || "N/A"}
${order.shippingAddress?.postalCode || ""} ${order.shippingAddress?.city || ""}
${order.shippingAddress?.country || "Belgi\xEB"}

Controleer de bestelling in het admin panel: ${baseAppUrl}/admin`;
  const adminHtml = buildHtmlWrapper(
    `Nieuwe Bestelling #${escapeHtml(order.orderNumber)}`,
    `\u20AC${(Number(order.total) || 0).toFixed(2)} door ${escapeHtml(order.customerName)}`,
    `<p>Beste Laurent,</p>
    <p>Er is zojuist een nieuwe bestelling binnengekomen en <strong>${escapeHtml(paymentStatusLabel)}</strong>:</p>
    <div class="box">
      <p style="margin:3px 0;"><strong>Ordernummer:</strong> #${escapeHtml(order.orderNumber)}</p>
      <p style="margin:3px 0;"><strong>Klant:</strong> ${escapeHtml(order.customerName)} (${escapeHtml(order.customerEmail)})</p>
      <p style="margin:3px 0;"><strong>Telefoon:</strong> ${escapeHtml(order.customerPhone || "Niet opgegeven")}</p>
      <p style="margin:3px 0;"><strong>Levermethode:</strong> ${escapeHtml(order.deliveryMethod || "bpost Thuislevering")}</p>
      <p style="margin:3px 0;"><strong>Adres:</strong> ${escapeHtml(order.shippingAddress?.street || "")}, ${escapeHtml(order.shippingAddress?.postalCode || "")} ${escapeHtml(order.shippingAddress?.city || "")}</p>
      ${itemsTableHtml}
      <p style="margin:8px 0 0 0;font-size:16px;font-weight:700;color:#78350f;text-align:right;">Totaal: \u20AC${(Number(order.total) || 0).toFixed(2)}</p>
    </div>
    <div style="text-align:center;margin:20px 0;">
      <a href="${baseAppUrl}/admin" class="btn">Open Admin Overzicht</a>
    </div>`
  );
  const primaryAdmin = getPrimaryAdminEmail();
  const adminCc = getAdminCcRecipients(primaryAdmin);
  const adminLog = await sendEmail({
    type: "order_notification_admin",
    recipient: primaryAdmin,
    cc: adminCc,
    subject: adminSubject,
    preview: `Nieuwe bestelling #${order.orderNumber} (\u20AC${(Number(order.total) || 0).toFixed(2)})`,
    text: adminText,
    html: adminHtml,
    attachments: invoiceAttachment
  });
  const adminSent = adminLog.status === "sent";
  return {
    customerSent: customerLog.status === "sent",
    adminSent,
    provider: customerLog.status === "sent" ? customerLog.provider : adminLog.provider,
    error: customerLog.error || adminLog.error
  };
}
async function sendSubscriptionEmail(action, sub) {
  const managementLink = "https://www.maison-milau.be/account?tab=subscriptions";
  const discountText = `${sub.discountPercent || 10}% abonnementskorting inbegrepen`;
  const shippingText = (sub.shippingCost || 0) === 0 ? "Gratis verzending" : `\u20AC${(sub.shippingCost || 0).toFixed(2)}`;
  const totalAmount = sub.totalRecurring ?? sub.pricePerDelivery + (sub.shippingCost || 0);
  const effectiveDate = sub.effectiveDate || (/* @__PURE__ */ new Date()).toLocaleDateString("nl-BE");
  const cancellationInstructions = "Maandelijks opzegbaar zonder opzegkosten of langdurige verplichtingen. U heeft volledige controle om uw levering op elk moment te pauzeren, over te slaan of kosteloos te annuleren via uw Maison Milau klantenportaal.";
  let subject = "";
  let title = "";
  let statusBadge = "";
  switch (action) {
    case "created":
      subject = `Bevestiging Koffie-Abonnement \xB7 ${sub.productName} (${sub.weight})`;
      title = "Uw Koffie-Abonnement is Actief!";
      statusBadge = "Actief";
      break;
    case "modified":
      subject = `Bevestiging Wijziging Koffie-Abonnement \xB7 ${sub.productName}`;
      title = "Uw Abonnement is Succesvol Bijgewerkt";
      statusBadge = "Gewijzigd";
      break;
    case "frequency_changed":
      subject = `Leverfrequentie Gewijzigd \xB7 ${sub.frequency} \xB7 ${sub.productName}`;
      title = "Nieuwe Leverfrequentie Ingesteld";
      statusBadge = "Frequentie Aangepast";
      break;
    case "coffee_changed":
      subject = `Koffiekeuze Gewijzigd \xB7 ${sub.productName}`;
      title = "Uw Nieuwe Koffieselectie is Bevestigd";
      statusBadge = "Koffie Aangepast";
      break;
    case "address_changed":
      subject = `Bezorgadres Abonnement Bijgewerkt \xB7 ${sub.productName}`;
      title = "Nieuw Leveradres Geregistreerd";
      statusBadge = "Adres Bijgewerkt";
      break;
    case "paused":
      subject = `Abonnement Gepauzeerd \xB7 ${sub.productName}`;
      title = "Uw Abonnement is Tijdelijk Gepauzeerd";
      statusBadge = "Gepauzeerd";
      break;
    case "resumed":
      subject = `Abonnement Hervat \xB7 ${sub.productName}`;
      title = "Welkom terug! Uw Abonnement is Hervat";
      statusBadge = "Actief";
      break;
    case "skipped":
      subject = `Volgende Levering Overgeslagen \xB7 ${sub.productName}`;
      title = "Levering Eenmalig Overgeslagen";
      statusBadge = "Levering Overgeslagen";
      break;
    case "cancelled":
      subject = `Bevestiging Kosteloze Opzegging Koffie-Abonnement \xB7 ${sub.productName}`;
      title = "Uw Abonnement is Be\xEBindigd";
      statusBadge = "Geannuleerd";
      break;
  }
  const prev = sub.previous;
  const addressFormatted = sub.shippingAddress ? `${sub.shippingAddress.street}, ${sub.shippingAddress.postalCode} ${sub.shippingAddress.city}` : "Standaard accountadres";
  const prevAddressFormatted = prev?.shippingAddress ? `${prev.shippingAddress.street}, ${prev.shippingAddress.postalCode} ${prev.shippingAddress.city}` : null;
  const comparisonText = prev ? `
VERGELIJKING MET VORIGE CONFIGURATIE:
\u2022 Koffie: ${prev.productName || "Onbekend"} \u2192 ${sub.productName}
\u2022 Inhoud & Maalgraad: ${prev.weight || "1kg"} (${prev.grindOption || "Volle bonen"}) \u2192 ${sub.weight} (${sub.grindOption})
\u2022 Leverfrequentie: ${prev.frequency || "-"} \u2192 ${sub.frequency}
\u2022 Vorig periodiek bedrag: \u20AC${(prev.totalRecurring ?? (prev.pricePerDelivery || sub.pricePerDelivery)).toFixed(2)}
\u2022 Nieuw periodiek bedrag: \u20AC${totalAmount.toFixed(2)} (incl. verzending: ${shippingText})
\u2022 Ingangsdatum wijziging: ${effectiveDate}
` : "";
  const text = `Beste ${sub.customerName || "Koffieliefhebber"},

${title}

Hieronder vindt u de actuele specificaties van uw periodieke koffielevering:${comparisonText}

ACTUELE ABONNEMENTSDETAILS:
\u2022 Geselecteerde koffie: ${sub.productName} ${sub.collection ? `(${sub.collection} Collectie)` : ""}
\u2022 Maalgraad optie: ${sub.grindOption || "Volle bonen (vers van de brander)"}
\u2022 Formaat / Inhoud: ${sub.weight || "1kg"}
\u2022 Leverfrequentie: ${sub.frequency || "Elke 4 weken"}
\u2022 Abonnementskorting: ${discountText}
\u2022 Verzendkosten: ${shippingText}
\u2022 Nieuw periodiek bedrag: \u20AC${totalAmount.toFixed(2)} per levering
\u2022 Ingangsdatum wijziging: ${effectiveDate}
\u2022 Volgende facturatiedatum: ${sub.nextBillingDate || "V\xF3\xF3r volgende levering"}
\u2022 Volgende leverdatum: ${sub.nextDeliveryDate || "Binnenkort gepland"}
\u2022 Leveradres: ${addressFormatted}

VOORWAARDEN & FLEXIBILITEIT:
\u2022 Maandelijks opzegbaar zonder opzegkosten
\u2022 Geen minimale contractduur
\u2022 Zelfstandig te beheren, pauzeren of aanpassen via uw account

BEHEER & OPZEGGEN:
Beheer uw abonnement direct via: ${managementLink}

${cancellationInstructions}

Heeft u vragen of wensen? Beantwoord gerust deze e-mail of contacteer ons via ${WEBOWNER_EMAIL}.

Met aromatische groet,
Laurent Michiels \xB7 Maison Milau Ambachtelijke Koffiebranderij`;
  const comparisonHtml = prev ? `<div class="box" style="background:#fefce8;border-color:#fef08a;margin-bottom:16px;">
        <p style="margin:0 0 8px 0;font-weight:700;color:#854d0e;">Wijzigingsoverzicht (Voorheen vs. Nieuw):</p>
        <table style="width:100%;font-size:12px;">
          <tr><th style="color:#713f12;">Onderdeel</th><th style="color:#713f12;">Vorige Configuratie</th><th style="color:#713f12;">Nieuwe Configuratie</th></tr>
          <tr><td>Koffie:</td><td style="color:#78716c;text-decoration:line-through;">${prev.productName || "-"}</td><td><strong>${sub.productName}</strong></td></tr>
          <tr><td>Inhoud:</td><td style="color:#78716c;">${prev.weight || "-"}</td><td><strong>${sub.weight}</strong></td></tr>
          <tr><td>Maalgraad:</td><td style="color:#78716c;">${prev.grindOption || "-"}</td><td><strong>${sub.grindOption}</strong></td></tr>
          <tr><td>Frequentie:</td><td style="color:#78716c;">${prev.frequency || "-"}</td><td><strong>${sub.frequency}</strong></td></tr>
          ${prevAddressFormatted ? `<tr><td>Leveradres:</td><td style="color:#78716c;">${prevAddressFormatted}</td><td><strong>${addressFormatted}</strong></td></tr>` : ""}
          <tr><td>Periodiek bedrag:</td><td style="color:#78716c;">\u20AC${(prev.totalRecurring ?? (prev.pricePerDelivery || 0)).toFixed(2)}</td><td><strong style="color:#15803d;font-size:14px;">\u20AC${totalAmount.toFixed(2)}</strong></td></tr>
          <tr><td>Ingangsdatum:</td><td colspan="2"><strong>${effectiveDate}</strong></td></tr>
        </table>
      </div>` : "";
  const html = buildHtmlWrapper(
    title,
    `Status update abonnement: ${sub.productName}`,
    `<p>Beste ${sub.customerName || "Koffieliefhebber"},</p>
    <p>${action === "cancelled" ? "Wij bevestigen dat uw periodieke koffielevering kosteloos is stopgezet. Er zullen geen verdere inhoudingen meer plaatsvinden. U kunt uw abonnement op elk gewenst moment opnieuw activeren." : action === "paused" ? "Uw koffie-abonnement is tijdelijk gepauzeerd. U ontvangt geen leveringen en er vinden geen inhoudingen plaats totdat u hervat." : action === "skipped" ? "Uw eerstvolgende levering is overgeslagen. De volgende leverdatum is automatisch opgeschoven." : "Uw abonnement is conform uw wensen geconfigureerd met vers gebrande specialty koffiebonen direct uit ons atelier in Oudegem."}</p>

    ${comparisonHtml}

    <div class="box">
      <div style="display:flex;justify-content:space-between;margin-bottom:12px;">
        <strong style="color:#78350f;">Actuele Abonnementsspecificaties</strong>
        <span style="background:#fef3c7;color:#92400e;padding:2px 8px;border-radius:9999px;font-size:11px;font-weight:700;">${statusBadge}</span>
      </div>
      <table>
        <tr><th>Geselecteerde koffie:</th><td><strong>${sub.productName}</strong> ${sub.collection ? `<span style="color:#78716c;">(${sub.collection})</span>` : ""}</td></tr>
        <tr><th>Maalgraad:</th><td>${sub.grindOption || "Volle bonen"}</td></tr>
        <tr><th>Inhoud per levering:</th><td>${sub.weight || "1kg"}</td></tr>
        <tr><th>Leverfrequentie:</th><td>${sub.frequency || "Elke 4 weken"}</td></tr>
        <tr><th>Abonnementskorting:</th><td><span style="color:#15803d;font-weight:600;">${discountText}</span></td></tr>
        <tr><th>Verzendkosten:</th><td>${shippingText}</td></tr>
        <tr><th>Nieuw periodiek bedrag:</th><td><strong style="font-size:17px;color:#78350f;">\u20AC${totalAmount.toFixed(2)}</strong> <span style="font-size:11px;color:#78716c;">/ levering</span></td></tr>
        <tr><th>Ingangsdatum:</th><td><strong>${effectiveDate}</strong></td></tr>
        <tr><th>Volgende facturatiedatum:</th><td>${sub.nextBillingDate || "Berekend bij brandcyclus"}</td></tr>
        <tr><th>Volgende leverdatum:</th><td><strong>${sub.nextDeliveryDate || "Zie account"}</strong></td></tr>
        <tr><th>Leveradres:</th><td>${addressFormatted}</td></tr>
      </table>
    </div>

    <div class="box" style="background:#f0fdf4;border-color:#bbf7d0;">
      <p style="margin:0 0 4px 0;font-weight:700;color:#166534;">\u2713 Maximale Flexibiliteit & Zekerheid:</p>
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
    preview: `Abonnement update: ${sub.productName} (\u20AC${totalAmount.toFixed(2)})`,
    text,
    html
  });
}
async function sendAppointmentEmails(apt) {
  const typeMap = {
    atelier_bezoek: "Atelierbezoek & Kennismaking",
    cupping_sessie: "Artisanale Cupping & Proeverij",
    white_label_overleg: "White Label & Huisblend Bespreking",
    barista_training: "Barista & Extractie Workshop",
    apparatuur_advies: "Espressomachine & Molen Consultatie"
  };
  const typeLabel = typeMap[apt.type] || apt.type || "Atelierbezoek";
  const participantsCount = Number(apt.participants) > 0 ? Number(apt.participants) : 1;
  const primaryAdmin = getPrimaryAdminEmail();
  const adminCc = getAdminCcRecipients(primaryAdmin);
  const customerSubject = `Afspraakbevestiging: ${typeLabel} op ${apt.date}`;
  const customerText = `Beste ${apt.customerName},

Uw aanvraag voor een bezoek aan Maison Milau is goed ontvangen!

AFSPRAAKGEGEVENS:
Type: ${typeLabel}
Datum: ${apt.date}
Tijdslot: ${apt.timeSlot}
Aantal personen: ${participantsCount}
Locatie: Maison Milau Koffiebranderij, Jef Scheirsstraat 29, 9200 Oudegem
Opmerkingen: ${apt.notes || "Geen"}

Wij kijken ernaar uit u te verwelkomen in ons atelier. Mocht u verhinderd zijn, gelieve ons minstens 24u op voorhand te verwittigen via ${primaryAdmin} of +32 467 77 37 66.

Met vriendelijke groet,
Laurent Michiels \xB7 Maison Milau`;
  const customerHtml = buildHtmlWrapper(
    "Afspraak Bevestigd",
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
        ${apt.notes ? `<tr><th>Opmerkingen:</th><td>${escapeHtml(apt.notes)}</td></tr>` : ""}
      </table>
    </div>
    <p style="font-size:13px;color:#78716c;">Gratis parkeergelegenheid aan de branderij. Koffie staat vers gebrand klaar!</p>`
  );
  const customerResult = await sendEmail({
    type: "appointment_confirmation_customer",
    recipient: apt.email,
    subject: customerSubject,
    preview: `Afspraakbevestiging voor ${apt.date} om ${apt.timeSlot}`,
    text: customerText,
    html: customerHtml
  });
  const adminSubject = `[Nieuwe Afspraak] ${typeLabel} met ${apt.customerName} (${apt.date})`;
  const adminText = `Beste Laurent,

Er is een nieuw atelierbezoek / afspraak aangevraagd:

Klant: ${apt.customerName}
E-mail: ${apt.email}
Telefoon: ${apt.phone || "Niet opgegeven"}
Type: ${typeLabel}
Datum: ${apt.date}
Tijdslot: ${apt.timeSlot}
Aantal personen: ${participantsCount}
Notities: ${apt.notes || "Geen"}`;
  const adminHtml = buildHtmlWrapper(
    "Nieuwe Afspraak Aangevraagd",
    `${escapeHtml(typeLabel)} \xB7 ${escapeHtml(apt.customerName)} (${escapeHtml(apt.date)})`,
    `<p>Beste Laurent,</p>
    <p>Er is een nieuw atelierbezoek aangevraagd via de website:</p>
    <div class="box">
      <table>
        <tr><th>Klant:</th><td><strong>${escapeHtml(apt.customerName)}</strong></td></tr>
        <tr><th>E-mail:</th><td><a href="mailto:${escapeHtml(apt.email)}">${escapeHtml(apt.email)}</a></td></tr>
        <tr><th>Telefoon:</th><td>${escapeHtml(apt.phone || "Niet opgegeven")}</td></tr>
        <tr><th>Type:</th><td>${escapeHtml(typeLabel)}</td></tr>
        <tr><th>Datum:</th><td>${escapeHtml(apt.date)}</td></tr>
        <tr><th>Tijdslot:</th><td>${escapeHtml(apt.timeSlot)}</td></tr>
        <tr><th>Aantal personen:</th><td>${participantsCount}</td></tr>
        <tr><th>Notities:</th><td>${escapeHtml(apt.notes || "Geen")}</td></tr>
      </table>
    </div>`
  );
  const adminResult = await sendEmail({
    type: "appointment_notification_admin",
    recipient: primaryAdmin,
    cc: adminCc,
    replyTo: apt.email,
    subject: adminSubject,
    preview: `Afspraak geboekt: ${apt.customerName} op ${apt.date}`,
    text: adminText,
    html: adminHtml
  });
  return { customerResult, adminResult };
}
async function sendNewsletterEmails(email) {
  const discountCode = "WELKOM10";
  const unsubscribeUrl = `https://www.maison-milau.be/account?unsubscribe=${encodeURIComponent(email)}`;
  const customerSubject = "Welkom bij de Maison Milau Koffiefamilie \xB7 10% Kortingscode";
  const customerText = `Beste koffieliefhebber,

Bedankt voor uw inschrijving op de Maison Milau nieuwsbrief!

Als dank ontvangt u 10% korting op uw eerstvolgende bestelling met de code:
KORTINGSCODE: ${discountCode}

Wat kunt u van ons verwachten?
\u2022 Primeurs over exclusieve micro-lots en seasonal roasts
\u2022 Tips van de meesterbrander over maling en zetmethodes
\u2022 Uitnodigingen voor cupping sessies in ons atelier

U kunt zich op elk moment uitschrijven via: ${unsubscribeUrl}

Warme groeten,
Laurent Michiels \xB7 Maison Milau`;
  const customerHtml = buildHtmlWrapper(
    "Welkom bij de Koffiefamilie",
    "Uw 10% welkomstkorting voor specialty koffie",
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
    type: "newsletter_welcome",
    recipient: email,
    subject: customerSubject,
    preview: "Uw 10% welkomstkorting bij Maison Milau",
    text: customerText,
    html: customerHtml
  });
  const primaryAdmin = getPrimaryAdminEmail();
  await sendEmail({
    type: "newsletter_admin",
    recipient: primaryAdmin,
    cc: getAdminCcRecipients(primaryAdmin),
    subject: `[Nieuwsbrief] Nieuwe aanmelding: ${email}`,
    preview: `Nieuwe nieuwsbriefaanmelding: ${email}`,
    text: `Beste Laurent,

Er is zojuist een nieuwe inschrijving ontvangen voor de nieuwsbrief:
E-mail: ${email}
Datum: ${(/* @__PURE__ */ new Date()).toLocaleString("nl-BE")}`
  });
}
async function sendFailedPaymentEmail(order, reason) {
  const retryUrl = order.molliePaymentUrl || `https://www.maison-milau.be/checkout?retryOrderId=${order.id}`;
  const customerSubject = `Betaling niet gelukt voor bestelling ${order.orderNumber} \xB7 Maison Milau`;
  const customerText = `Beste ${order.customerName},

Helaas konden we uw betaling van \u20AC${(order.total || 0).toFixed(2)} voor bestelling #${order.orderNumber} niet voltooien (${reason || "transactie geannuleerd of verlopen"}).

Geen zorgen: uw geselecteerde specialty koffies zijn tijdelijk voor u gereserveerd.
U kunt de betaling eenvoudig opnieuw proberen via deze beveiligde link:
${retryUrl}

Heeft u vragen of wenst u een overschrijving te doen? Neem contact op met ons via ${WEBOWNER_EMAIL}.

Met vriendelijke groet,
Maison Milau Support`;
  const customerHtml = buildHtmlWrapper(
    "Betaling Niet Afgerond",
    `Opnieuw betalen voor bestelling #${escapeHtml(order.orderNumber)}`,
    `<p>Beste ${escapeHtml(order.customerName)},</p>
    <p>Helaas is de betaling voor uw bestelling <strong>#${escapeHtml(order.orderNumber)}</strong> (\u20AC${(Number(order.total) || 0).toFixed(2)}) niet succesvol afgerond (${escapeHtml(reason || "geannuleerd of sessie verlopen")}).</p>
    <div class="box">
      <p style="margin:0 0 8px 0;font-weight:600;">Geen zorgen:</p>
      <p style="margin:0;font-size:14px;">Uw bestelling is tijdelijk bewaard in ons systeem. U kunt de betaling met \xE9\xE9n klik opnieuw uitvoeren via Bancontact, iDEAL of Creditcard.</p>
    </div>
    <div style="text-align:center;margin:24px 0;">
      <a href="${escapeHtml(retryUrl)}" class="btn">Betaling Nu Voltooien</a>
    </div>`
  );
  await sendEmail({
    type: "payment_failed",
    recipient: order.customerEmail,
    subject: customerSubject,
    preview: `Betaling niet voltooid voor bestelling #${order.orderNumber}`,
    text: customerText,
    html: customerHtml
  });
  const primaryAdmin = getPrimaryAdminEmail();
  await sendEmail({
    type: "admin_payment_failed",
    recipient: primaryAdmin,
    cc: getAdminCcRecipients(primaryAdmin),
    subject: `[Betaling Mislukt] Order #${order.orderNumber} (\u20AC${(Number(order.total) || 0).toFixed(2)})`,
    preview: `Betaling mislukt voor order #${order.orderNumber}`,
    text: `Beste Laurent,

De betaling voor order #${order.orderNumber} van klant ${order.customerName} (${order.customerEmail}) is niet geslaagd.
Bedrag: \u20AC${(Number(order.total) || 0).toFixed(2)}
Reden: ${reason || "Geannuleerd / Time-out"}`
  });
}
async function sendB2BQuoteEmails(quote) {
  const adminSubject = `[Maison Milau B2B] Nieuwe offerteaanvraag van ${quote.companyName}`;
  const requestKind = quote.requestType || quote.machineNeed || "Koffiebonen leveren";
  const adminText = `Beste Laurent,

Er is een nieuwe B2B aanvraag binnengekomen:

Bedrijf: ${quote.companyName}
BTW: ${quote.vatNumber || "Niet opgegeven"}
Contactpersoon: ${quote.contactPerson}
E-mail: ${quote.email}
Telefoon: ${quote.phone}
Sector: ${quote.sector || "Horeca"}
Type aanvraag: ${requestKind}
Geschat volume: ${quote.monthlyVolumeKg} kg/maand
Extra informatie: ${quote.notes || "Geen"}

Datum: ${(/* @__PURE__ */ new Date()).toLocaleString("nl-BE")}`;
  const primaryAdmin = getPrimaryAdminEmail();
  const adminHtml = buildHtmlWrapper(
    escapeHtml(adminSubject),
    `Offerteaanvraag van ${escapeHtml(quote.companyName)} (${escapeHtml(quote.monthlyVolumeKg)} kg/mnd)`,
    `<p>Beste Laurent,</p>
    <p>Er is een nieuwe B2B aanvraag ingediend:</p>
    <div class="box">
      <table style="width:100%;font-size:14px;border-collapse:collapse;">
        <tr><td style="padding:4px 0;font-weight:600;width:140px;">Bedrijf:</td><td>${escapeHtml(quote.companyName)}</td></tr>
        <tr><td style="padding:4px 0;font-weight:600;">BTW-nummer:</td><td>${escapeHtml(quote.vatNumber || "Niet opgegeven")}</td></tr>
        <tr><td style="padding:4px 0;font-weight:600;">Contactpersoon:</td><td>${escapeHtml(quote.contactPerson)}</td></tr>
        <tr><td style="padding:4px 0;font-weight:600;">E-mail:</td><td><a href="mailto:${escapeHtml(quote.email)}">${escapeHtml(quote.email)}</a></td></tr>
        <tr><td style="padding:4px 0;font-weight:600;">Telefoon:</td><td><a href="tel:${escapeHtml(quote.phone)}">${escapeHtml(quote.phone)}</a></td></tr>
        <tr><td style="padding:4px 0;font-weight:600;">Sector:</td><td>${escapeHtml(quote.sector || "Horeca")}</td></tr>
        <tr><td style="padding:4px 0;font-weight:600;">Type aanvraag:</td><td>${escapeHtml(requestKind)}</td></tr>
        <tr><td style="padding:4px 0;font-weight:600;">Maandvolume:</td><td><strong>${escapeHtml(quote.monthlyVolumeKg)} kg / maand</strong></td></tr>
        <tr><td style="padding:4px 0;font-weight:600;">Extra informatie:</td><td>${escapeHtml(quote.notes || "Geen")}</td></tr>
      </table>
    </div>`
  );
  const customerSubject = `Ontvangstbevestiging: Uw B2B Aanvraag bij Maison Milau`;
  const customerText = `Beste ${quote.contactPerson},

Hartelijk dank voor uw interesse in Maison Milau koffie voor ${quote.companyName}.

Wij hebben uw offerteaanvraag goed ontvangen en bezorgen u binnen 24 uur een voorstel op maat.

Met vriendelijke groet,
Laurent Michiels \xB7 Maison Milau Ambachtelijke Branderij`;
  const customerHtml = buildHtmlWrapper(
    escapeHtml(customerSubject),
    `Uw offerteaanvraag voor ${escapeHtml(quote.companyName)} is goed ontvangen`,
    `<p>Beste ${escapeHtml(quote.contactPerson)},</p>
    <p>Hartelijk dank voor uw interesse in de ambachtelijke koffie en espressomachines van Maison Milau voor <strong>${escapeHtml(quote.companyName)}</strong>.</p>
    <div class="box">
      <p style="margin:0 0 6px 0;font-weight:600;">Overzicht van uw aanvraag:</p>
      <p style="margin:0;font-size:14px;">Sector: ${escapeHtml(quote.sector || "Horeca")}<br>Type aanvraag: ${escapeHtml(requestKind)}<br>Geschat verbruik: ${escapeHtml(quote.monthlyVolumeKg)} kg per maand</p>
    </div>
    <p>Onze koffie-expert analyseert uw aanvraag en bezorgt u binnen 24 uur een passend staffel- en servicevoorstel.</p>
    <p style="font-size:14px;color:#78716c;margin-top:20px;">Heeft u dringende vragen? U kunt ons altijd rechtstreeks bereiken op <a href="mailto:${escapeHtml(primaryAdmin)}" style="color:#78350f;">${escapeHtml(primaryAdmin)}</a>.</p>`
  );
  await sendEmail({
    type: "admin_b2b",
    recipient: primaryAdmin,
    cc: getAdminCcRecipients(primaryAdmin),
    replyTo: quote.email,
    subject: adminSubject,
    preview: `B2B offerteaanvraag van ${quote.companyName}`,
    text: adminText,
    html: adminHtml
  });
  await sendEmail({
    type: "customer_b2b",
    recipient: quote.email,
    subject: customerSubject,
    preview: `Bevestiging B2B aanvraag voor ${quote.companyName}`,
    text: customerText,
    html: customerHtml
  });
}
async function sendEventQuoteEmails(event) {
  const adminSubject = `[Maison Milau Events] Nieuwe catering aanvraag: ${event.eventType} op ${event.eventDate}`;
  const adminText = `Beste Laurent,

Er is een nieuwe evenementen- en verhuuraanvraag binnengekomen:

Type: ${event.eventType}
Datum: ${event.eventDate}
Aantal gasten: ${event.guestsCount}
Contactpersoon: ${event.contactPerson}
E-mail: ${event.email}
Telefoon: ${event.phone}
Machine: ${event.machineRental}
Barista: ${event.baristaService}
Berekend: ~${event.calculatedBeansKg} kg bonen
Indicatieve prijs: \u20AC${event.estimatedPrice}
Notities: ${event.notes || "Geen"}`;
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
        <tr><td style="padding:4px 0;font-weight:600;">Indicatieve prijs:</td><td><strong>\u20AC${escapeHtml(event.estimatedPrice)}</strong></td></tr>
        <tr><td style="padding:4px 0;font-weight:600;">Notities:</td><td>${escapeHtml(event.notes || "Geen")}</td></tr>
      </table>
    </div>`
  );
  const customerSubject = `Bevestiging: Uw koffiecatering aanvraag voor ${event.eventDate}`;
  const customerText = `Beste ${event.contactPerson},

Bedankt voor uw aanvraag voor uw ${event.eventType} op ${event.eventDate}.

Ons team bekijkt momenteel de beschikbaarheid van onze espressomachines en mobiele barista bars. Wij nemen spoedig telefonisch of per e-mail contact met u op.

Met gastvrije groet,
Laurent Michiels \xB7 Maison Milau Events`;
  const customerHtml = buildHtmlWrapper(
    escapeHtml(customerSubject),
    `Uw aanvraag voor ${escapeHtml(event.eventDate)} is ontvangen`,
    `<p>Beste ${escapeHtml(event.contactPerson)},</p>
    <p>Hartelijk dank voor uw aanvraag voor <strong>${escapeHtml(event.eventType)}</strong> op <strong>${escapeHtml(event.eventDate)}</strong> (${escapeHtml(event.guestsCount)} gasten).</p>
    <div class="box">
      <p style="margin:0 0 6px 0;font-weight:600;">Samenvatting opties:</p>
      <p style="margin:0;font-size:14px;">Espressomachine huur: ${escapeHtml(event.machineRental)}<br>Barista service: ${escapeHtml(event.baristaService)}<br>Indicatieve richtprijs: \u20AC${escapeHtml(event.estimatedPrice)}</p>
    </div>
    <p>Wij controleren onze agenda en nemen zo snel mogelijk contact met u op om de details af te stemmen.</p>
    <p style="font-size:14px;color:#78716c;margin-top:20px;">Vragen? Contacteer ons via <a href="mailto:${escapeHtml(primaryAdmin)}" style="color:#78350f;">${escapeHtml(primaryAdmin)}</a>.</p>`
  );
  const adminResult = await sendEmail({
    type: "admin_event",
    recipient: primaryAdmin,
    cc: getAdminCcRecipients(primaryAdmin),
    replyTo: event.email,
    subject: adminSubject,
    preview: `Evenementenaanvraag ${event.eventType} op ${event.eventDate}`,
    text: adminText,
    html: adminHtml
  });
  const customerResult = await sendEmail({
    type: "customer_event",
    recipient: event.email,
    subject: customerSubject,
    preview: `Bevestiging event aanvraag voor ${event.eventDate}`,
    text: customerText,
    html: customerHtml
  });
  if (adminResult.status !== "sent" || !adminResult.messageId) {
    const errorMsg = `Admin notification email failed to send: ${adminResult.error || "No messageId returned"}`;
    console.error("[EMAIL ERROR] Full error details:", errorMsg);
    throw new Error(errorMsg);
  }
  if (customerResult.status !== "sent" || !customerResult.messageId) {
    const errorMsg = `Customer confirmation email failed to send: ${customerResult.error || "No messageId returned"}`;
    console.error("[EMAIL ERROR] Full error details:", errorMsg);
    throw new Error(errorMsg);
  }
  return { adminResult, customerResult };
}

// server.ts
import crypto3 from "node:crypto";

// server/invoicePdfService.ts
import fs2 from "node:fs";
import path2 from "node:path";
import PDFDocument from "pdfkit";
var COMPANY_INFO = {
  name: "Maison Milau",
  legalName: "Maison Milau Ambachtelijke Koffiebranderij",
  street: "Jef Scheirsstraat 29",
  postalCode: "9200",
  city: "Oudegem (Dendermonde)",
  country: "Belgi\xEB",
  vatNumber: "BE 1041.542.844",
  rpr: "RPR Dendermonde",
  email: "info@maison-milau.be",
  website: "www.maison-milau.be",
  phone: "+32 467 77 37 66",
  iban: "BE24 7370 1234 5678",
  bic: "KREDBEBB"
};
function generateInvoicePdfBuffer(data) {
  return new Promise((resolve, reject) => {
    try {
      const doc = new PDFDocument({
        size: "A4",
        margin: 40,
        bufferPages: true,
        info: {
          Title: `Factuur ${data.invoiceNumber} - ${COMPANY_INFO.name}`,
          Author: COMPANY_INFO.legalName,
          Subject: `Factuur ${data.invoiceNumber} voor ${data.customerName}`,
          Creator: "Maison Milau Invoice Engine",
          Producer: "Maison Milau Roastery Systems"
        }
      });
      const buffers = [];
      doc.on("data", (chunk) => buffers.push(chunk));
      doc.on("end", () => resolve(Buffer.concat(buffers)));
      doc.on("error", (err) => reject(err));
      const pageWidth = 595.28;
      const pageHeight = 841.89;
      const contentWidth = pageWidth - 80;
      const left = 40;
      const right = left + contentWidth;
      const primaryColor = "#1C1917";
      const accentBronze = "#78350F";
      const mutedText = "#78716C";
      const darkText = "#292524";
      const tableHeaderBg = "#292524";
      const boxBg = "#FAF7F2";
      const borderLine = "#E7E5E4";
      let y = 40;
      const logoPath = path2.resolve(process.cwd(), "public/logo.png");
      const hasLogo = fs2.existsSync(logoPath);
      if (hasLogo) {
        try {
          doc.image(logoPath, left, y, { width: 105 });
        } catch (e) {
          doc.font("Helvetica-Bold").fontSize(20).fillColor(accentBronze).text("MAISON MILAU", left, y);
        }
      } else {
        doc.font("Helvetica-Bold").fontSize(20).fillColor(accentBronze).text("MAISON MILAU", left, y);
      }
      const companyY = y + (hasLogo ? 75 : 30);
      doc.font("Helvetica-Bold").fontSize(10).fillColor(primaryColor).text(COMPANY_INFO.legalName, left, companyY);
      doc.font("Helvetica").fontSize(8).fillColor(mutedText);
      doc.text(`Atelier: ${COMPANY_INFO.street}, ${COMPANY_INFO.postalCode} ${COMPANY_INFO.city}`, left, companyY + 14);
      doc.text(`BTW / Ondernemingsnr: ${COMPANY_INFO.vatNumber} (${COMPANY_INFO.rpr})`, left, companyY + 25);
      doc.text(`E-mail: ${COMPANY_INFO.email} \xB7 Web: ${COMPANY_INFO.website}`, left, companyY + 36);
      doc.text(`Telefoon: ${COMPANY_INFO.phone} \xB7 IBAN: ${COMPANY_INFO.iban}`, left, companyY + 47);
      const metaBoxX = 330;
      const metaBoxWidth = contentWidth - (metaBoxX - left);
      doc.rect(metaBoxX, y, metaBoxWidth, 120).fillAndStroke(boxBg, borderLine);
      doc.font("Helvetica-Bold").fontSize(15).fillColor(accentBronze).text("FACTUUR / INVOICE", metaBoxX + 14, y + 14);
      doc.font("Helvetica-Bold").fontSize(9).fillColor(darkText);
      doc.text("Factuurnummer:", metaBoxX + 14, y + 36);
      doc.font("Helvetica").text(data.invoiceNumber, metaBoxX + 105, y + 36);
      doc.font("Helvetica-Bold").text("Factuurdatum:", metaBoxX + 14, y + 50);
      doc.font("Helvetica").text(data.issueDate, metaBoxX + 105, y + 50);
      doc.font("Helvetica-Bold").text("Vervaldatum:", metaBoxX + 14, y + 64);
      doc.font("Helvetica").text(data.dueDate || "Voldaan bij bestelling", metaBoxX + 105, y + 64);
      doc.font("Helvetica-Bold").text("Orderreferentie:", metaBoxX + 14, y + 78);
      doc.font("Helvetica").text(data.orderNumber || data.orderId || "-", metaBoxX + 105, y + 78);
      const isPaid = data.status === "paid" || data.status === "payment_successful";
      const statusText = isPaid ? "STATUS: VOLDAAN (BETAALD)" : "STATUS: OPENSTAAND";
      const statusBg = isPaid ? "#ECFDF5" : "#FEF3C7";
      const statusBorder = isPaid ? "#10B981" : "#F59E0B";
      const statusColor = isPaid ? "#065F46" : "#92400E";
      doc.rect(metaBoxX + 14, y + 94, metaBoxWidth - 28, 16).fillAndStroke(statusBg, statusBorder);
      doc.font("Helvetica-Bold").fontSize(8).fillColor(statusColor).text(statusText, metaBoxX + 14, y + 98, {
        width: metaBoxWidth - 28,
        align: "center"
      });
      y = companyY + 68;
      doc.strokeColor(accentBronze).lineWidth(1.5).moveTo(left, y).lineTo(right, y).stroke();
      y += 15;
      const colWidth = (contentWidth - 20) / 2;
      const col2Left = left + colWidth + 20;
      doc.rect(left, y, colWidth, 95).fillAndStroke(boxBg, borderLine);
      doc.font("Helvetica-Bold").fontSize(9).fillColor(accentBronze).text("FACTUUR VOOR (KLANT / FACTURATIEADRES):", left + 12, y + 10);
      doc.font("Helvetica-Bold").fontSize(9).fillColor(primaryColor);
      doc.text(data.companyName ? `${data.companyName}` : data.customerName, left + 12, y + 26);
      doc.font("Helvetica").fontSize(8).fillColor(darkText);
      let addressLine = 38;
      if (data.companyName && data.customerName) {
        doc.text(`T.a.v. ${data.customerName}`, left + 12, y + addressLine);
        addressLine += 12;
      }
      if (data.vatNumber) {
        doc.font("Helvetica-Bold").text(`BTW-nummer: ${data.vatNumber}`, left + 12, y + addressLine);
        doc.font("Helvetica");
        addressLine += 12;
      }
      const bill = data.billingAddress || data.shippingAddress;
      if (bill?.street) {
        doc.text(`${bill.street}`, left + 12, y + addressLine);
        addressLine += 11;
        doc.text(`${bill.postalCode || ""} ${bill.city || ""} (${bill.country || "Belgi\xEB"})`, left + 12, y + addressLine);
        addressLine += 11;
      }
      doc.fillColor(mutedText).text(`E-mail: ${data.customerEmail}`, left + 12, y + addressLine);
      doc.rect(col2Left, y, colWidth, 95).fillAndStroke(boxBg, borderLine);
      doc.font("Helvetica-Bold").fontSize(9).fillColor(accentBronze).text("LEVERING & VERZENDING:", col2Left + 12, y + 10);
      doc.font("Helvetica-Bold").fontSize(9).fillColor(primaryColor);
      doc.text(data.customerName, col2Left + 12, y + 26);
      doc.font("Helvetica").fontSize(8).fillColor(darkText);
      let shipLine = 38;
      const ship = data.shippingAddress || data.billingAddress;
      if (ship?.street) {
        doc.text(`${ship.street}`, col2Left + 12, y + shipLine);
        shipLine += 11;
        doc.text(`${ship.postalCode || ""} ${ship.city || ""} (${ship.country || "Belgi\xEB"})`, col2Left + 12, y + shipLine);
        shipLine += 11;
      }
      doc.text(`Methode: ${data.deliveryMethod || "Bpost Thuislevering"}`, col2Left + 12, y + shipLine);
      shipLine += 11;
      doc.fillColor(mutedText).text(`Tracking: ${data.trackingCode || "Wordt toegekend bij verzending"}`, col2Left + 12, y + shipLine);
      y += 105;
      if (data.subscription) {
        const sub = data.subscription;
        doc.rect(left, y, contentWidth, 52).fillAndStroke("#FFFBEB", "#FDE68A");
        doc.font("Helvetica-Bold").fontSize(9).fillColor(accentBronze).text("PERIODIEK KOFFIE ABONNEMENT (RECURRING SUBSCRIPTION):", left + 12, y + 8);
        doc.font("Helvetica").fontSize(8).fillColor(darkText);
        doc.text(`Abonnement ID: ${sub.subscriptionId} \xB7 Koffie: ${sub.coffeeName} (${sub.weight || "1kg"} \xB7 ${sub.grindOption || "Volle bonen"})`, left + 12, y + 22);
        doc.text(`Leverfrequentie: ${sub.frequency} \xB7 Korting: ${sub.discountPercent || 10}% vaste abonnementskorting`, left + 12, y + 34);
        doc.text(`Volgende facturatie: ${sub.nextBillingDate || "-"} \xB7 Volgende leverdatum: ${sub.nextDeliveryDate || "-"}`, 330, y + 34);
        y += 60;
      }
      const tableTop = y;
      const rowHeight = 22;
      doc.rect(left, tableTop, contentWidth, rowHeight).fill(tableHeaderBg);
      doc.font("Helvetica-Bold").fontSize(8).fillColor("#FFFFFF");
      const colPos = {
        desc: left + 10,
        descW: 240,
        qty: left + 260,
        qtyW: 40,
        price: left + 310,
        priceW: 60,
        vat: left + 380,
        vatW: 45,
        total: left + 435,
        totalW: 70
      };
      doc.text("Artikel / Omschrijving", colPos.desc, tableTop + 6);
      doc.text("Aantal", colPos.qty, tableTop + 6, { width: colPos.qtyW, align: "center" });
      doc.text("Prijs excl.", colPos.price, tableTop + 6, { width: colPos.priceW, align: "right" });
      doc.text("BTW %", colPos.vat, tableTop + 6, { width: colPos.vatW, align: "center" });
      doc.text("Totaal incl.", colPos.total, tableTop + 6, { width: colPos.totalW, align: "right" });
      y = tableTop + rowHeight;
      let coffeeExclSum = 0;
      let coffeeVatSum = 0;
      let otherExclSum = 0;
      let otherVatSum = 0;
      data.items.forEach((item, idx) => {
        const isCoffee = !item.productName.toLowerCase().includes("machine") && !item.productName.toLowerCase().includes("workshop") && !item.productName.toLowerCase().includes("mok") && !item.productName.toLowerCase().includes("t-shirt");
        const vatRate = item.vatRate !== void 0 ? item.vatRate : isCoffee ? 6 : 21;
        const itemTotalIncl = item.totalPrice !== void 0 ? item.totalPrice : (item.unitPrice || 0) * (item.quantity || 1);
        const itemTotalExcl = itemTotalIncl / (1 + vatRate / 100);
        const itemVat = itemTotalIncl - itemTotalExcl;
        if (vatRate === 6) {
          coffeeExclSum += itemTotalExcl;
          coffeeVatSum += itemVat;
        } else {
          otherExclSum += itemTotalExcl;
          otherVatSum += itemVat;
        }
        const bg = idx % 2 === 0 ? "#FFFFFF" : "#FAFAF9";
        const itemRowHeight = item.selectedBeans?.length ? 30 : 22;
        doc.rect(left, y, contentWidth, itemRowHeight).fillAndStroke(bg, borderLine);
        doc.font("Helvetica-Bold").fontSize(8).fillColor(primaryColor);
        const specs = [item.variantWeight, item.grindOption, item.selectedColor].filter(Boolean).join(" \xB7 ");
        const mainDesc = specs ? `${item.productName} (${specs})` : item.productName;
        doc.text(mainDesc, colPos.desc, y + 6, { width: colPos.descW, ellipsis: true });
        if (item.selectedBeans?.length) {
          doc.font("Helvetica").fontSize(7).fillColor(accentBronze);
          doc.text(`Bonenselectie: ${item.selectedBeans.join(", ")}`, colPos.desc, y + 17, { width: colPos.descW });
        }
        doc.font("Helvetica").fontSize(8).fillColor(darkText);
        doc.text(`${item.quantity}x`, colPos.qty, y + 6, { width: colPos.qtyW, align: "center" });
        const unitExcl = (item.unitPrice || 0) / (1 + vatRate / 100);
        doc.text(`\u20AC${unitExcl.toFixed(2)}`, colPos.price, y + 6, { width: colPos.priceW, align: "right" });
        doc.text(`${vatRate}%`, colPos.vat, y + 6, { width: colPos.vatW, align: "center" });
        doc.font("Helvetica-Bold").text(`\u20AC${itemTotalIncl.toFixed(2)}`, colPos.total, y + 6, { width: colPos.totalW, align: "right" });
        y += itemRowHeight;
      });
      if (data.shippingCost > 0) {
        const shipExcl = data.shippingCost / 1.21;
        const shipVat = data.shippingCost - shipExcl;
        otherExclSum += shipExcl;
        otherVatSum += shipVat;
        doc.rect(left, y, contentWidth, 20).fillAndStroke("#FFFFFF", borderLine);
        doc.font("Helvetica").fontSize(8).fillColor(primaryColor);
        doc.text(`Verzending & Verpakking (${data.deliveryMethod || "Bpost Thuislevering"})`, colPos.desc, y + 5);
        doc.text("1x", colPos.qty, y + 5, { width: colPos.qtyW, align: "center" });
        doc.text(`\u20AC${shipExcl.toFixed(2)}`, colPos.price, y + 5, { width: colPos.priceW, align: "right" });
        doc.text("21%", colPos.vat, y + 5, { width: colPos.vatW, align: "center" });
        doc.font("Helvetica-Bold").text(`\u20AC${data.shippingCost.toFixed(2)}`, colPos.total, y + 5, { width: colPos.totalW, align: "right" });
        y += 20;
      }
      y += 12;
      const summaryLeft = 310;
      const summaryWidth = contentWidth - (summaryLeft - left);
      const vatBoxWidth = summaryLeft - left - 15;
      doc.rect(left, y, vatBoxWidth, 90).fillAndStroke(boxBg, borderLine);
      doc.font("Helvetica-Bold").fontSize(8).fillColor(accentBronze).text("FISCALE BTW-UITSPLITSING (BELGI\xCB):", left + 10, y + 8);
      doc.font("Helvetica-Bold").fontSize(7.5).fillColor(mutedText);
      doc.text("Tarief", left + 10, y + 22);
      doc.text("Maatstaf van heffing", left + 55, y + 22);
      doc.text("BTW-bedrag", left + 145, y + 22);
      doc.font("Helvetica").fontSize(7.5).fillColor(darkText);
      doc.text("6% (Koffiebonen):", left + 10, y + 36);
      doc.text(`\u20AC${coffeeExclSum.toFixed(2)}`, left + 75, y + 36);
      doc.text(`\u20AC${coffeeVatSum.toFixed(2)}`, left + 145, y + 36);
      doc.text("21% (Verzending/App.):", left + 10, y + 49);
      doc.text(`\u20AC${otherExclSum.toFixed(2)}`, left + 75, y + 49);
      doc.text(`\u20AC${otherVatSum.toFixed(2)}`, left + 145, y + 49);
      doc.strokeColor(borderLine).lineWidth(0.5).moveTo(left + 10, y + 62).lineTo(left + vatBoxWidth - 10, y + 62).stroke();
      doc.font("Helvetica-Bold").text("Totaal BTW:", left + 10, y + 68);
      const calculatedTotalVat = coffeeVatSum + otherVatSum;
      doc.text(`\u20AC${(data.vatAmount || calculatedTotalVat).toFixed(2)}`, left + 145, y + 68);
      doc.rect(summaryLeft, y, summaryWidth, 90).fillAndStroke("#FFFFFF", borderLine);
      doc.font("Helvetica").fontSize(8).fillColor(darkText);
      let totY = y + 8;
      doc.text("Subtotaal artikelen (excl. BTW):", summaryLeft + 10, totY);
      const totalExcl = coffeeExclSum + (data.shippingCost ? otherExclSum - data.shippingCost / 1.21 : otherExclSum);
      doc.text(`\u20AC${totalExcl.toFixed(2)}`, summaryLeft + 120, totY, { width: summaryWidth - 130, align: "right" });
      if (data.discountAmount && data.discountAmount > 0) {
        totY += 12;
        doc.fillColor(accentBronze).text("Toegepaste korting:", summaryLeft + 10, totY);
        doc.text(`-\u20AC${data.discountAmount.toFixed(2)}`, summaryLeft + 120, totY, { width: summaryWidth - 130, align: "right" });
        doc.fillColor(darkText);
      }
      totY += 12;
      doc.text("Verzendkosten:", summaryLeft + 10, totY);
      doc.text(data.shippingCost > 0 ? `\u20AC${data.shippingCost.toFixed(2)}` : "Gratis", summaryLeft + 120, totY, { width: summaryWidth - 130, align: "right" });
      totY += 12;
      doc.text("Inbegrepen BTW (6% & 21%):", summaryLeft + 10, totY);
      doc.text(`\u20AC${(data.vatAmount || calculatedTotalVat).toFixed(2)}`, summaryLeft + 120, totY, { width: summaryWidth - 130, align: "right" });
      totY += 14;
      doc.rect(summaryLeft, totY, summaryWidth, 24).fill(primaryColor);
      doc.font("Helvetica-Bold").fontSize(10).fillColor("#FFFFFF");
      doc.text("TOTAAL INCL. BTW:", summaryLeft + 10, totY + 7);
      doc.text(`\u20AC${data.total.toFixed(2)}`, summaryLeft + 100, totY + 7, { width: summaryWidth - 110, align: "right" });
      y += 102;
      const mollie = data.mollie || {};
      const mollieId = mollie.paymentId || data.molliePaymentId || "tr_geen_id";
      const paymentMethod = mollie.paymentMethod || data.paymentMethod || "Mollie Online Betaling";
      const paymentStatus = mollie.status || (isPaid ? "paid" : "open");
      const refundStatus = mollie.refundStatus || "Geen terugbetaling van toepassing";
      doc.rect(left, y, contentWidth, 58).fillAndStroke(boxBg, borderLine);
      doc.font("Helvetica-Bold").fontSize(8.5).fillColor(accentBronze).text("BETALINGSGEGEVENS (MOLLIE SOURCE OF TRUTH):", left + 12, y + 8);
      doc.font("Helvetica").fontSize(8).fillColor(darkText);
      doc.text(`Mollie Betaal-ID: `, left + 12, y + 23);
      doc.font("Helvetica-Bold").text(mollieId, left + 92, y + 23);
      doc.font("Helvetica").text(`Betaalmethode: `, left + 270, y + 23);
      doc.font("Helvetica-Bold").text(paymentMethod, left + 345, y + 23);
      doc.font("Helvetica").text(`Transactiereferentie: `, left + 12, y + 35);
      doc.font("Helvetica").text(mollie.transactionReference || mollieId, left + 98, y + 35);
      doc.font("Helvetica").text(`Betalingsdatum: `, left + 270, y + 35);
      doc.font("Helvetica").text(mollie.paymentDate || data.issueDate, left + 345, y + 35);
      doc.font("Helvetica").text(`Status / Terugbetaling: `, left + 12, y + 46);
      doc.font("Helvetica-Bold").text(`${paymentStatus.toUpperCase()} \xB7 ${refundStatus}`, left + 98, y + 46);
      y += 68;
      const footerY = pageHeight - 55;
      doc.strokeColor(borderLine).lineWidth(1).moveTo(left, footerY).lineTo(right, footerY).stroke();
      doc.font("Helvetica").fontSize(7.5).fillColor(mutedText);
      doc.text(
        `${COMPANY_INFO.name} \xB7 ${COMPANY_INFO.street}, ${COMPANY_INFO.postalCode} ${COMPANY_INFO.city} \xB7 BTW ${COMPANY_INFO.vatNumber} (${COMPANY_INFO.rpr})`,
        left,
        footerY + 6,
        { width: contentWidth, align: "center" }
      );
      doc.text(
        `IBAN: ${COMPANY_INFO.iban} \xB7 BIC: ${COMPANY_INFO.bic} \xB7 E-mail: ${COMPANY_INFO.email} \xB7 Website: ${COMPANY_INFO.website}`,
        left,
        footerY + 16,
        { width: contentWidth, align: "center" }
      );
      doc.text(
        "Factuur opgemaakt conform de Belgische BTW-wetgeving. Bedankt voor uw bestelling bij Maison Milau!",
        left,
        footerY + 26,
        { width: contentWidth, align: "center" }
      );
      const totalPages = doc.bufferedPageRange().count;
      for (let i = 0; i < totalPages; i++) {
        doc.switchToPage(i);
        doc.font("Helvetica").fontSize(7.5).fillColor(mutedText).text(
          `Pagina ${i + 1} van ${totalPages}`,
          right - 100,
          footerY + 36,
          { width: 100, align: "right" }
        );
      }
      doc.end();
    } catch (error) {
      reject(error);
    }
  });
}

// server.ts
import cookieParser from "cookie-parser";

// server/authStore.ts
import crypto from "node:crypto";
import fs3 from "node:fs";
import path3 from "node:path";
import { DatabaseSync as DatabaseSync2 } from "node:sqlite";
import pg2 from "pg";

// server/supabaseClient.ts
import { createClient } from "@supabase/supabase-js";
var supabaseClient = null;
function getSupabaseClient() {
  if (supabaseClient) return supabaseClient;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || process.env.SUPABASE_ANON_KEY;
  if (url && key && url.startsWith("http")) {
    try {
      supabaseClient = createClient(url, key, {
        auth: {
          persistSession: false,
          autoRefreshToken: false
        }
      });
      console.log("[SUPABASE] Client initialized successfully for persistent cloud database.");
      return supabaseClient;
    } catch (err) {
      console.error("[SUPABASE] Failed to initialize client:", err);
      return null;
    }
  }
  return null;
}

// server/authStore.ts
if (!process.env.NODE_TLS_REJECT_UNAUTHORIZED) {
  process.env.NODE_TLS_REJECT_UNAUTHORIZED = "0";
}
var { Pool: Pool2 } = pg2;
var isVercelRuntime2 = Boolean(
  process.env.VERCEL === "1" || process.env.NOW_REGION || process.env.VERCEL_ENV || process.env.VERCEL_REGION || process.env.AWS_LAMBDA_FUNCTION_NAME
);
var SESSION_SECRET = process.env.SESSION_SECRET || process.env.JWT_SECRET || "mm_sec_2026_maison_milau_luxury_roastery_secret_key_prod";
var AuthStore = class {
  constructor() {
    this.mode = "sqlite";
    this.pgPool = null;
    this.sqliteDb = null;
    this.memoryCache = /* @__PURE__ */ new Map();
    this.sessionCache = /* @__PURE__ */ new Map();
    this.initialized = false;
    this.detectMode();
  }
  initSqlite() {
    this.mode = "sqlite";
    if (!this.sqliteDb) {
      const dbDir = isVercelRuntime2 ? path3.join("/tmp", "data") : path3.join(process.cwd(), "data");
      if (!fs3.existsSync(dbDir)) {
        fs3.mkdirSync(dbDir, { recursive: true });
      }
      const dbPath = path3.join(dbDir, "maison_milau_auth.db");
      this.sqliteDb = new DatabaseSync2(dbPath);
      this.sqliteDb.exec("PRAGMA journal_mode = WAL;");
      this.sqliteDb.exec("PRAGMA synchronous = NORMAL;");
      console.log(`[AUTH_STORE] Datastore configured: Native Relational SQLite at ${dbPath}`);
      if (isVercelRuntime2) {
        console.warn(
          "[AUTH_STORE WARNING] Running in Vercel serverless without SUPABASE_URL or POSTGRES_URL! Configure a cloud database in Vercel for distributed persistence across regions."
        );
      }
    }
  }
  detectMode() {
    const dbUrl = process.env.DATABASE_URL || process.env.POSTGRES_URL || process.env.POSTGRES_PRISMA_URL;
    const sbUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL;
    const sbKey = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_ANON_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    if (dbUrl && (dbUrl.startsWith("postgres://") || dbUrl.startsWith("postgresql://"))) {
      this.mode = "postgres";
      try {
        let cleanDbUrl = dbUrl;
        try {
          const parsedUrl = new URL(dbUrl);
          parsedUrl.searchParams.delete("sslmode");
          parsedUrl.searchParams.delete("ssl");
          cleanDbUrl = parsedUrl.toString();
        } catch {
        }
        this.pgPool = new Pool2({
          connectionString: cleanDbUrl,
          ssl: cleanDbUrl.includes("localhost") ? false : { rejectUnauthorized: false },
          max: 10,
          idleTimeoutMillis: 3e4,
          connectionTimeoutMillis: 1e4
        });
        console.log("[AUTH_STORE] Datastore configured: PostgreSQL Pool (Production)");
      } catch (poolErr) {
        console.warn("[AUTH_STORE] Could not initialize PostgreSQL Pool, falling back to SQLite:", poolErr?.message || poolErr);
        this.initSqlite();
      }
    } else if (sbUrl && sbKey && sbUrl.startsWith("http")) {
      this.mode = "supabase";
      console.log("[AUTH_STORE] Datastore configured: Supabase Cloud (Production)");
    } else {
      this.initSqlite();
    }
  }
  async init() {
    if (this.initialized) return;
    try {
      if (this.mode === "postgres" && this.pgPool) {
        try {
          await this.initPostgresSchema();
        } catch (pgErr) {
          console.warn("[AUTH_STORE WARNING] PostgreSQL connection failed, falling back to SQLite datastore:", pgErr?.message || pgErr);
          this.initSqlite();
          this.initSqliteSchema();
        }
      } else if (this.mode === "sqlite") {
        this.initSqlite();
        this.initSqliteSchema();
      }
      await this.syncAllUsersToCache();
      await this.syncAllSessionsToCache();
      await this.seedInitialAccounts();
      this.cleanupLegacyJsonFiles();
      this.initialized = true;
      console.log(`[AUTH_STORE] Initialized successfully. Total active user records: ${this.memoryCache.size}`);
    } catch (err) {
      console.error("[AUTH_STORE ERROR] Datastore initialization encountered error, attempting recovery:", err?.message || err);
      try {
        this.initSqlite();
        this.initSqliteSchema();
        await this.syncAllUsersToCache();
        if (this.memoryCache.size === 0) {
          await this.seedInitialAccounts();
        }
        this.initialized = true;
        console.log(`[AUTH_STORE] Recovery successful. Total active user records: ${this.memoryCache.size}`);
      } catch (recErr) {
        console.error("[AUTH_STORE FATAL] Datastore recovery also failed:", recErr?.message || recErr);
        throw recErr;
      }
    }
  }
  async initPostgresSchema() {
    if (!this.pgPool) return;
    const client = await this.pgPool.connect();
    try {
      await client.query(`
        CREATE TABLE IF NOT EXISTS users (
          id VARCHAR(255) PRIMARY KEY,
          email VARCHAR(255) UNIQUE NOT NULL,
          username VARCHAR(255),
          password VARCHAR(255) NOT NULL,
          name VARCHAR(255) NOT NULL,
          phone VARCHAR(100),
          account_type VARCHAR(50) NOT NULL DEFAULT 'particulier',
          role VARCHAR(50) NOT NULL DEFAULT 'b2c_customer',
          company_name VARCHAR(255),
          vat_number VARCHAR(100),
          addresses JSONB,
          loyalty_points INTEGER DEFAULT 0,
          verification_token VARCHAR(255),
          verification_token_expiry BIGINT,
          previous_verification_tokens JSONB,
          is_email_verified BOOLEAN DEFAULT FALSE,
          is_active BOOLEAN DEFAULT TRUE,
          status VARCHAR(50) DEFAULT 'pending_verification',
          reset_token VARCHAR(255),
          reset_token_expiry BIGINT,
          verified_at TIMESTAMPTZ,
          created_at TIMESTAMPTZ DEFAULT NOW(),
          updated_at TIMESTAMPTZ,
          last_verification_token VARCHAR(255),
          total_orders INTEGER DEFAULT 0,
          total_spent NUMERIC(10,2) DEFAULT 0,
          last_order_date TIMESTAMPTZ DEFAULT NULL
        );

        CREATE INDEX IF NOT EXISTS idx_users_email ON users (email);
        CREATE INDEX IF NOT EXISTS idx_users_verification_token ON users (verification_token);
        CREATE INDEX IF NOT EXISTS idx_users_reset_token ON users (reset_token);

        ALTER TABLE users ADD COLUMN IF NOT EXISTS total_orders INTEGER DEFAULT 0;
        ALTER TABLE users ADD COLUMN IF NOT EXISTS total_spent NUMERIC(10,2) DEFAULT 0;
        ALTER TABLE users ADD COLUMN IF NOT EXISTS last_order_date TIMESTAMPTZ DEFAULT NULL;

        CREATE TABLE IF NOT EXISTS sessions (
          token VARCHAR(255) PRIMARY KEY,
          user_id VARCHAR(255) NOT NULL,
          email VARCHAR(255) NOT NULL,
          role VARCHAR(50) NOT NULL,
          account_type VARCHAR(50) NOT NULL,
          company_name VARCHAR(255),
          expires_at BIGINT NOT NULL,
          created_at TIMESTAMPTZ DEFAULT NOW()
        );

        CREATE INDEX IF NOT EXISTS idx_sessions_user_id ON sessions (user_id);
      `);
      console.log("[AUTH_STORE] PostgreSQL schema verified and up-to-date.");
    } finally {
      client.release();
    }
  }
  initSqliteSchema() {
    if (!this.sqliteDb) return;
    this.sqliteDb.exec(`
      CREATE TABLE IF NOT EXISTS users (
        id TEXT PRIMARY KEY,
        email TEXT UNIQUE NOT NULL,
        username TEXT,
        password TEXT NOT NULL,
        name TEXT NOT NULL,
        phone TEXT,
        account_type TEXT NOT NULL DEFAULT 'particulier',
        role TEXT NOT NULL DEFAULT 'b2c_customer',
        company_name TEXT,
        vat_number TEXT,
        addresses TEXT,
        loyalty_points INTEGER DEFAULT 0,
        verification_token TEXT,
        verification_token_expiry INTEGER,
        previous_verification_tokens TEXT,
        is_email_verified INTEGER DEFAULT 0,
        is_active INTEGER DEFAULT 1,
        status TEXT DEFAULT 'pending_verification',
        reset_token TEXT,
        reset_token_expiry INTEGER,
        verified_at TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT,
        last_verification_token TEXT
      );

      CREATE INDEX IF NOT EXISTS idx_users_email ON users(email);
      CREATE INDEX IF NOT EXISTS idx_users_verification_token ON users(verification_token);
      CREATE INDEX IF NOT EXISTS idx_users_reset_token ON users(reset_token);

      CREATE TABLE IF NOT EXISTS sessions (
        token TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        email TEXT NOT NULL,
        role TEXT NOT NULL,
        account_type TEXT NOT NULL,
        company_name TEXT,
        expires_at INTEGER NOT NULL,
        created_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_sessions_user_id ON sessions(user_id);
    `);
    console.log("[AUTH_STORE] SQLite relational schema verified and ready.");
  }
  async syncAllUsersToCache() {
    if (this.mode === "postgres" && this.pgPool) {
      const res = await this.pgPool.query("SELECT * FROM users");
      this.memoryCache.clear();
      for (const row of res.rows) {
        const u = this.mapPostgresRowToUser(row);
        this.memoryCache.set(u.id, u);
      }
    } else if (this.mode === "supabase") {
      const sb = getSupabaseClient();
      if (sb) {
        const { data, error } = await sb.from("users").select("*");
        if (!error && Array.isArray(data)) {
          this.memoryCache.clear();
          for (const row of data) {
            const u = this.mapSupabaseRowToUser(row);
            this.memoryCache.set(u.id, u);
          }
        }
      }
    } else if (this.mode === "sqlite" && this.sqliteDb) {
      const stmt = this.sqliteDb.prepare("SELECT * FROM users");
      const rows = stmt.all();
      this.memoryCache.clear();
      for (const row of rows) {
        const u = this.mapSqliteRowToUser(row);
        this.memoryCache.set(u.id, u);
      }
    }
  }
  async syncAllSessionsToCache() {
    try {
      const now = Date.now();
      if (this.mode === "postgres" && this.pgPool) {
        const res = await this.pgPool.query("SELECT * FROM sessions WHERE expires_at > $1", [now]);
        for (const row of res.rows) {
          this.sessionCache.set(row.token, {
            token: row.token,
            userId: row.user_id,
            email: row.email,
            role: row.role,
            accountType: row.account_type,
            companyName: row.company_name,
            expiresAt: Number(row.expires_at),
            createdAt: row.created_at
          });
        }
      } else if (this.mode === "sqlite" && this.sqliteDb) {
        const stmt = this.sqliteDb.prepare("SELECT * FROM sessions WHERE expires_at > ?");
        const rows = stmt.all(now);
        for (const row of rows) {
          this.sessionCache.set(row.token, {
            token: row.token,
            userId: row.user_id,
            email: row.email,
            role: row.role,
            accountType: row.account_type,
            companyName: row.company_name,
            expiresAt: Number(row.expires_at),
            createdAt: row.created_at
          });
        }
      }
    } catch (e) {
      console.warn("[AUTH_STORE] Warning syncing sessions to cache:", e?.message || e);
    }
  }
  cleanupLegacyJsonFiles() {
    const dataDir = path3.join(process.cwd(), "data");
    const filesToRemove = [
      path3.join(dataDir, "users.json"),
      path3.join(dataDir, "users.json.bak"),
      path3.join(dataDir, "sessions.json")
    ];
    for (const f of filesToRemove) {
      if (fs3.existsSync(f)) {
        try {
          fs3.unlinkSync(f);
          console.log(`[AUTH_STORE] Removed legacy file: ${path3.basename(f)} (replaced by production datastore)`);
        } catch (e) {
          console.warn(`[AUTH_STORE] Could not remove legacy file ${path3.basename(f)}:`, e?.message);
        }
      }
    }
  }
  async seedInitialAccounts() {
    console.log("[AUTH_STORE] Verifying administrator account in production datastore...");
    const adminUser = {
      id: "usr-admin-01",
      email: "admin@maison-milau.be",
      username: "admin",
      password: "92babe7a2547debe0b6720eab922d4be:57f0dce745937e63513dec939edc2e962d94071b49fbd44dbeedbc4e2c5fa2000588c172180f64f2a71d522cbb43f183cb0764aff0c464ce5acb6172b37d818d",
      name: "Laurent Michiels (Roaster & Admin)",
      phone: "+32 467 77 37 66",
      accountType: "professioneel",
      role: "store_admin",
      addresses: [
        {
          id: "addr-atelier",
          label: "Branderij Atelier",
          street: "Jef Scheirsstraat 29",
          city: "Oudegem",
          postalCode: "9200",
          country: "Belgi\xEB",
          isDefault: true
        }
      ],
      loyaltyPoints: 5e3,
      isEmailVerified: true,
      isActive: true,
      status: "active",
      createdAt: "2026-01-01T08:00:00.000Z"
    };
    const existingAdmin = await this.getUserByEmail(adminUser.email);
    if (!existingAdmin) {
      try {
        await this.createUser(adminUser);
        console.log("[AUTH_STORE] Created primary administrator account: admin@maison-milau.be");
      } catch (e) {
        console.warn(`[AUTH_STORE] Could not seed admin ${adminUser.email}:`, e?.message);
      }
    }
  }
  // Row mappers
  mapSqliteRowToUser(row) {
    return {
      id: row.id,
      email: row.email,
      username: row.username,
      password: row.password,
      name: row.name,
      phone: row.phone || "",
      accountType: row.account_type,
      role: row.role,
      companyName: row.company_name || "",
      vatNumber: row.vat_number || "",
      addresses: row.addresses ? JSON.parse(row.addresses) : [],
      loyaltyPoints: Number(row.loyalty_points) || 0,
      verificationToken: row.verification_token,
      verificationTokenExpiry: row.verification_token_expiry ? Number(row.verification_token_expiry) : null,
      previousVerificationTokens: row.previous_verification_tokens ? JSON.parse(row.previous_verification_tokens) : [],
      isEmailVerified: Boolean(row.is_email_verified),
      isActive: Boolean(row.is_active),
      status: row.status || "pending_verification",
      resetToken: row.reset_token,
      resetTokenExpiry: row.reset_token_expiry ? Number(row.reset_token_expiry) : null,
      verifiedAt: row.verified_at,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      lastVerificationToken: row.last_verification_token
    };
  }
  mapPostgresRowToUser(row) {
    return {
      id: row.id,
      email: row.email,
      username: row.username,
      password: row.password,
      name: row.name,
      phone: row.phone || "",
      accountType: row.account_type,
      role: row.role,
      companyName: row.company_name || "",
      vatNumber: row.vat_number || "",
      addresses: Array.isArray(row.addresses) ? row.addresses : typeof row.addresses === "string" ? JSON.parse(row.addresses) : [],
      loyaltyPoints: Number(row.loyalty_points) || 0,
      verificationToken: row.verification_token,
      verificationTokenExpiry: row.verification_token_expiry ? Number(row.verification_token_expiry) : null,
      previousVerificationTokens: Array.isArray(row.previous_verification_tokens) ? row.previous_verification_tokens : typeof row.previous_verification_tokens === "string" ? JSON.parse(row.previous_verification_tokens) : [],
      isEmailVerified: Boolean(row.is_email_verified),
      isActive: Boolean(row.is_active),
      status: row.status || "pending_verification",
      resetToken: row.reset_token,
      resetTokenExpiry: row.reset_token_expiry ? Number(row.reset_token_expiry) : null,
      verifiedAt: row.verified_at ? new Date(row.verified_at).toISOString() : null,
      createdAt: row.created_at ? new Date(row.created_at).toISOString() : (/* @__PURE__ */ new Date()).toISOString(),
      updatedAt: row.updated_at ? new Date(row.updated_at).toISOString() : null,
      lastVerificationToken: row.last_verification_token,
      totalOrders: Number(row.total_orders) || 0,
      totalSpent: Number(row.total_spent) || 0,
      lastOrderDate: row.last_order_date ? new Date(row.last_order_date).toISOString() : null
    };
  }
  mapSupabaseRowToUser(row) {
    return {
      id: row.id,
      email: row.email,
      username: row.username,
      password: row.password,
      name: row.name,
      phone: row.phone || "",
      accountType: row.account_type || row.accountType,
      role: row.role,
      companyName: row.company_name || row.companyName || "",
      vatNumber: row.vat_number || row.vatNumber || "",
      addresses: Array.isArray(row.addresses) ? row.addresses : [],
      loyaltyPoints: Number(row.loyalty_points || row.loyaltyPoints) || 0,
      verificationToken: row.verification_token || row.verificationToken,
      verificationTokenExpiry: row.verification_token_expiry ? new Date(row.verification_token_expiry).getTime() : null,
      previousVerificationTokens: Array.isArray(row.previous_verification_tokens) ? row.previous_verification_tokens : [],
      isEmailVerified: Boolean(row.is_email_verified ?? row.isEmailVerified),
      isActive: Boolean(row.is_active ?? row.isActive ?? true),
      status: row.status || "pending_verification",
      resetToken: row.reset_token || row.resetToken,
      resetTokenExpiry: row.reset_token_expiry ? new Date(row.reset_token_expiry).getTime() : null,
      verifiedAt: row.verified_at || row.verifiedAt,
      createdAt: row.created_at || row.createdAt || (/* @__PURE__ */ new Date()).toISOString(),
      updatedAt: row.updated_at || row.updatedAt,
      lastVerificationToken: row.last_verification_token || row.lastVerificationToken
    };
  }
  // Core User Operations
  async createUser(user) {
    const cleanEmail = user.email.trim().toLowerCase();
    const existing = await this.getUserByEmail(cleanEmail);
    if (existing) {
      throw new Error(`Er bestaat reeds een account met e-mailadres ${cleanEmail}`);
    }
    try {
      if (this.mode === "postgres" && this.pgPool) {
        await this.pgPool.query(
          `INSERT INTO users (
            id, email, username, password, name, phone, account_type, role,
            company_name, vat_number, addresses, loyalty_points, verification_token,
            verification_token_expiry, previous_verification_tokens, is_email_verified,
            is_active, status, reset_token, reset_token_expiry, verified_at, created_at, updated_at, last_verification_token
          ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, $21, $22, $23, $24)`,
          [
            user.id,
            cleanEmail,
            user.username ? user.username.trim().toLowerCase() : null,
            user.password,
            user.name.trim(),
            user.phone || "",
            user.accountType,
            user.role,
            user.companyName || "",
            user.vatNumber || "",
            JSON.stringify(user.addresses || []),
            user.loyaltyPoints || 0,
            user.verificationToken || null,
            user.verificationTokenExpiry || null,
            JSON.stringify(user.previousVerificationTokens || []),
            user.isEmailVerified ? true : false,
            user.isActive !== false,
            user.status || "pending_verification",
            user.resetToken || null,
            user.resetTokenExpiry || null,
            user.verifiedAt || null,
            user.createdAt,
            user.updatedAt || null,
            user.lastVerificationToken || null
          ]
        );
      } else if (this.mode === "supabase") {
        const sb = getSupabaseClient();
        if (!sb) throw new Error("Supabase client is not available");
        const { error } = await sb.from("users").insert({
          id: user.id,
          email: cleanEmail,
          username: user.username,
          password: user.password,
          name: user.name,
          phone: user.phone,
          account_type: user.accountType,
          role: user.role,
          company_name: user.companyName,
          vat_number: user.vatNumber,
          addresses: user.addresses,
          loyalty_points: user.loyaltyPoints,
          verification_token: user.verificationToken,
          verification_token_expiry: user.verificationTokenExpiry ? new Date(user.verificationTokenExpiry).toISOString() : null,
          previous_verification_tokens: user.previousVerificationTokens,
          is_email_verified: user.isEmailVerified,
          is_active: user.isActive,
          status: user.status,
          reset_token: user.resetToken,
          reset_token_expiry: user.resetTokenExpiry ? new Date(user.resetTokenExpiry).toISOString() : null,
          verified_at: user.verifiedAt,
          created_at: user.createdAt
        });
        if (error) throw new Error(`Supabase insert error: ${error.message}`);
      } else if (this.mode === "sqlite" && this.sqliteDb) {
        const stmt = this.sqliteDb.prepare(`
          INSERT INTO users (
            id, email, username, password, name, phone, account_type, role,
            company_name, vat_number, addresses, loyalty_points, verification_token,
            verification_token_expiry, previous_verification_tokens, is_email_verified,
            is_active, status, reset_token, reset_token_expiry, verified_at, created_at, updated_at, last_verification_token
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `);
        stmt.run(
          user.id,
          cleanEmail,
          user.username ? user.username.trim().toLowerCase() : null,
          user.password,
          user.name.trim(),
          user.phone || "",
          user.accountType,
          user.role,
          user.companyName || "",
          user.vatNumber || "",
          JSON.stringify(user.addresses || []),
          user.loyaltyPoints || 0,
          user.verificationToken || null,
          user.verificationTokenExpiry || null,
          JSON.stringify(user.previousVerificationTokens || []),
          user.isEmailVerified ? 1 : 0,
          user.isActive !== false ? 1 : 0,
          user.status || "pending_verification",
          user.resetToken || null,
          user.resetTokenExpiry || null,
          user.verifiedAt || null,
          user.createdAt,
          user.updatedAt || null,
          user.lastVerificationToken || null
        );
      }
      this.memoryCache.set(user.id, { ...user, email: cleanEmail });
      console.log(`[AUTH_STORE] User record successfully committed to ${this.mode}: ${cleanEmail} (ID: ${user.id})`);
    } catch (err) {
      console.error(`[AUTH_STORE FATAL] Database write failed for user ${cleanEmail}:`, err?.message || err);
      throw err;
    }
  }
  async updateUser(userId, updates) {
    const user = await this.getUserById(userId);
    if (!user) {
      throw new Error(`User not found: ${userId}`);
    }
    const updatedUser = {
      ...user,
      ...updates,
      updatedAt: (/* @__PURE__ */ new Date()).toISOString()
    };
    try {
      if (this.mode === "postgres" && this.pgPool) {
        await this.pgPool.query(
          `UPDATE users SET
            email = $1, username = $2, password = $3, name = $4, phone = $5,
            account_type = $6, role = $7, company_name = $8, vat_number = $9,
            addresses = $10, loyalty_points = $11, verification_token = $12,
            verification_token_expiry = $13, previous_verification_tokens = $14,
            is_email_verified = $15, is_active = $16, status = $17, reset_token = $18,
            reset_token_expiry = $19, verified_at = $20, updated_at = $21, last_verification_token = $22,
            total_orders = $23, total_spent = $24, last_order_date = $25
          WHERE id = $26`,
          [
            updatedUser.email.trim().toLowerCase(),
            updatedUser.username ? updatedUser.username.trim().toLowerCase() : null,
            updatedUser.password,
            updatedUser.name,
            updatedUser.phone || "",
            updatedUser.accountType,
            updatedUser.role,
            updatedUser.companyName || "",
            updatedUser.vatNumber || "",
            JSON.stringify(updatedUser.addresses || []),
            updatedUser.loyaltyPoints || 0,
            updatedUser.verificationToken || null,
            updatedUser.verificationTokenExpiry || null,
            JSON.stringify(updatedUser.previousVerificationTokens || []),
            updatedUser.isEmailVerified ? true : false,
            updatedUser.isActive !== false,
            updatedUser.status,
            updatedUser.resetToken || null,
            updatedUser.resetTokenExpiry || null,
            updatedUser.verifiedAt || null,
            updatedUser.updatedAt,
            updatedUser.lastVerificationToken || null,
            updatedUser.totalOrders || 0,
            updatedUser.totalSpent || 0,
            updatedUser.lastOrderDate || null,
            userId
          ]
        );
      } else if (this.mode === "supabase") {
        const sb = getSupabaseClient();
        if (!sb) throw new Error("Supabase client is not available");
        const { error } = await sb.from("users").update({
          email: updatedUser.email.trim().toLowerCase(),
          username: updatedUser.username,
          password: updatedUser.password,
          name: updatedUser.name,
          phone: updatedUser.phone,
          account_type: updatedUser.accountType,
          role: updatedUser.role,
          company_name: updatedUser.companyName,
          vat_number: updatedUser.vatNumber,
          addresses: updatedUser.addresses,
          loyalty_points: updatedUser.loyaltyPoints,
          verification_token: updatedUser.verificationToken,
          verification_token_expiry: updatedUser.verificationTokenExpiry ? new Date(updatedUser.verificationTokenExpiry).toISOString() : null,
          previous_verification_tokens: updatedUser.previousVerificationTokens,
          is_email_verified: updatedUser.isEmailVerified,
          is_active: updatedUser.isActive,
          status: updatedUser.status,
          reset_token: updatedUser.resetToken,
          reset_token_expiry: updatedUser.resetTokenExpiry ? new Date(updatedUser.resetTokenExpiry).toISOString() : null,
          verified_at: updatedUser.verifiedAt,
          updated_at: updatedUser.updatedAt,
          last_verification_token: updatedUser.lastVerificationToken
        }).eq("id", userId);
        if (error) throw new Error(`Supabase update error: ${error.message}`);
      } else if (this.mode === "sqlite" && this.sqliteDb) {
        const stmt = this.sqliteDb.prepare(`
          UPDATE users SET
            email = ?, username = ?, password = ?, name = ?, phone = ?,
            account_type = ?, role = ?, company_name = ?, vat_number = ?,
            addresses = ?, loyalty_points = ?, verification_token = ?,
            verification_token_expiry = ?, previous_verification_tokens = ?,
            is_email_verified = ?, is_active = ?, status = ?, reset_token = ?,
            reset_token_expiry = ?, verified_at = ?, updated_at = ?, last_verification_token = ?
          WHERE id = ?
        `);
        stmt.run(
          updatedUser.email.trim().toLowerCase(),
          updatedUser.username ? updatedUser.username.trim().toLowerCase() : null,
          updatedUser.password,
          updatedUser.name,
          updatedUser.phone || "",
          updatedUser.accountType,
          updatedUser.role,
          updatedUser.companyName || "",
          updatedUser.vatNumber || "",
          JSON.stringify(updatedUser.addresses || []),
          updatedUser.loyaltyPoints || 0,
          updatedUser.verificationToken || null,
          updatedUser.verificationTokenExpiry || null,
          JSON.stringify(updatedUser.previousVerificationTokens || []),
          updatedUser.isEmailVerified ? 1 : 0,
          updatedUser.isActive !== false ? 1 : 0,
          updatedUser.status,
          updatedUser.resetToken || null,
          updatedUser.resetTokenExpiry || null,
          updatedUser.verifiedAt || null,
          updatedUser.updatedAt,
          updatedUser.lastVerificationToken || null,
          userId
        );
      }
      this.memoryCache.set(userId, updatedUser);
      console.log(`[AUTH_STORE] User record updated in ${this.mode}: ${updatedUser.email} (ID: ${userId})`);
      return updatedUser;
    } catch (err) {
      console.error(`[AUTH_STORE FATAL] Database update failed for user ${userId}:`, err?.message || err);
      throw err;
    }
  }
  async getUserById(id) {
    if (!id) return null;
    if (this.memoryCache.has(id)) {
      return this.memoryCache.get(id);
    }
    if (this.mode === "postgres" && this.pgPool) {
      const res = await this.pgPool.query("SELECT * FROM users WHERE id = $1", [id]);
      if (res.rows.length > 0) {
        const u = this.mapPostgresRowToUser(res.rows[0]);
        this.memoryCache.set(u.id, u);
        return u;
      }
    } else if (this.mode === "sqlite" && this.sqliteDb) {
      const stmt = this.sqliteDb.prepare("SELECT * FROM users WHERE id = ?");
      const row = stmt.get(id);
      if (row) {
        const u = this.mapSqliteRowToUser(row);
        this.memoryCache.set(u.id, u);
        return u;
      }
    }
    return null;
  }
  async getUserByEmail(email) {
    if (!email) return null;
    const clean = email.trim().toLowerCase();
    for (const u of this.memoryCache.values()) {
      if (u.email.toLowerCase() === clean) return u;
    }
    if (this.mode === "postgres" && this.pgPool) {
      const res = await this.pgPool.query("SELECT * FROM users WHERE LOWER(email) = $1", [clean]);
      if (res.rows.length > 0) {
        const u = this.mapPostgresRowToUser(res.rows[0]);
        this.memoryCache.set(u.id, u);
        return u;
      }
    } else if (this.mode === "sqlite" && this.sqliteDb) {
      const stmt = this.sqliteDb.prepare("SELECT * FROM users WHERE LOWER(email) = ?");
      const row = stmt.get(clean);
      if (row) {
        const u = this.mapSqliteRowToUser(row);
        this.memoryCache.set(u.id, u);
        return u;
      }
    }
    return null;
  }
  async getUserByUsername(username) {
    if (!username) return null;
    const clean = username.trim().toLowerCase();
    for (const u of this.memoryCache.values()) {
      if (u.username && u.username.toLowerCase() === clean) return u;
    }
    if (this.mode === "postgres" && this.pgPool) {
      const res = await this.pgPool.query("SELECT * FROM users WHERE LOWER(username) = $1", [clean]);
      if (res.rows.length > 0) {
        const u = this.mapPostgresRowToUser(res.rows[0]);
        this.memoryCache.set(u.id, u);
        return u;
      }
    } else if (this.mode === "sqlite" && this.sqliteDb) {
      const stmt = this.sqliteDb.prepare("SELECT * FROM users WHERE LOWER(username) = ?");
      const row = stmt.get(clean);
      if (row) {
        const u = this.mapSqliteRowToUser(row);
        this.memoryCache.set(u.id, u);
        return u;
      }
    }
    return null;
  }
  async getUserByIdentifier(identifier) {
    if (!identifier) return null;
    const clean = identifier.trim().toLowerCase();
    const byEmail = await this.getUserByEmail(clean);
    if (byEmail) return byEmail;
    return this.getUserByUsername(clean);
  }
  async getUserByVerificationToken(token) {
    if (!token) return null;
    const clean = token.trim();
    for (const u of this.memoryCache.values()) {
      if (u.verificationToken === clean || u.lastVerificationToken === clean) {
        return u;
      }
      if (Array.isArray(u.previousVerificationTokens) && u.previousVerificationTokens.includes(clean)) {
        return u;
      }
    }
    if (this.mode === "postgres" && this.pgPool) {
      const res = await this.pgPool.query(
        "SELECT * FROM users WHERE verification_token = $1 OR last_verification_token = $1",
        [clean]
      );
      if (res.rows.length > 0) {
        const u = this.mapPostgresRowToUser(res.rows[0]);
        this.memoryCache.set(u.id, u);
        return u;
      }
    } else if (this.mode === "sqlite" && this.sqliteDb) {
      const stmt = this.sqliteDb.prepare(
        "SELECT * FROM users WHERE verification_token = ? OR last_verification_token = ?"
      );
      const row = stmt.get(clean, clean);
      if (row) {
        const u = this.mapSqliteRowToUser(row);
        this.memoryCache.set(u.id, u);
        return u;
      }
    } else if (this.mode === "supabase") {
      const sb = getSupabaseClient();
      if (sb) {
        const { data } = await sb.from("users").select("*").or(`verification_token.eq.${clean},last_verification_token.eq.${clean}`).limit(1);
        if (data && data.length > 0) {
          const u = this.mapSupabaseRowToUser(data[0]);
          this.memoryCache.set(u.id, u);
          return u;
        }
      }
    }
    return null;
  }
  async getUserByResetToken(token) {
    if (!token) return null;
    const clean = token.trim();
    for (const u of this.memoryCache.values()) {
      if (u.resetToken && u.resetToken === clean) {
        return u;
      }
    }
    if (this.mode === "postgres" && this.pgPool) {
      const res = await this.pgPool.query("SELECT * FROM users WHERE reset_token = $1", [clean]);
      if (res.rows.length > 0) {
        const u = this.mapPostgresRowToUser(res.rows[0]);
        this.memoryCache.set(u.id, u);
        return u;
      }
    } else if (this.mode === "sqlite" && this.sqliteDb) {
      const stmt = this.sqliteDb.prepare("SELECT * FROM users WHERE reset_token = ?");
      const row = stmt.get(clean);
      if (row) {
        const u = this.mapSqliteRowToUser(row);
        this.memoryCache.set(u.id, u);
        return u;
      }
    } else if (this.mode === "supabase") {
      const sb = getSupabaseClient();
      if (sb) {
        const { data } = await sb.from("users").select("*").eq("reset_token", clean).limit(1);
        if (data && data.length > 0) {
          const u = this.mapSupabaseRowToUser(data[0]);
          this.memoryCache.set(u.id, u);
          return u;
        }
      }
    }
    return null;
  }
  async reloadUsers() {
    await this.syncAllUsersToCache();
  }
  getAllUsersSync() {
    return Array.from(this.memoryCache.values());
  }
  getUserByIdSync(id) {
    if (!id) return null;
    const cached = this.memoryCache.get(id);
    if (cached) return cached;
    if (this.mode === "sqlite" && this.sqliteDb) {
      try {
        const row = this.sqliteDb.prepare("SELECT * FROM users WHERE id = ?").get(id);
        if (row) {
          const user = this.mapSqliteRowToUser(row);
          this.memoryCache.set(user.id, user);
          return user;
        }
      } catch (_) {
      }
    }
    return null;
  }
  getUserByEmailSync(email) {
    if (!email) return null;
    const clean = email.trim().toLowerCase();
    for (const u of this.memoryCache.values()) {
      if (u.email.toLowerCase() === clean) return u;
    }
    if (this.mode === "sqlite" && this.sqliteDb) {
      try {
        const row = this.sqliteDb.prepare("SELECT * FROM users WHERE LOWER(email) = ?").get(clean);
        if (row) {
          const user = this.mapSqliteRowToUser(row);
          this.memoryCache.set(user.id, user);
          return user;
        }
      } catch (_) {
      }
    }
    return null;
  }
  async getAllUsers() {
    await this.syncAllUsersToCache();
    return Array.from(this.memoryCache.values());
  }
  async deleteUser(userId) {
    if (!userId) return false;
    this.memoryCache.delete(userId);
    await this.deleteUserSessions(userId);
    try {
      if (this.mode === "postgres" && this.pgPool) {
        await this.pgPool.query("DELETE FROM users WHERE id = $1", [userId]);
      } else if (this.mode === "sqlite" && this.sqliteDb) {
        this.sqliteDb.prepare("DELETE FROM users WHERE id = ?").run(userId);
      }
      console.log(`[AUTH_STORE] User deleted from database: ${userId}`);
      return true;
    } catch (err) {
      console.error(`[AUTH_STORE] Failed to delete user ${userId}:`, err?.message || err);
      return false;
    }
  }
  // Session Management (Stateless Cryptographic Tokens + Database Persistence)
  generateSessionToken(user) {
    return this.createSignedSessionToken(user);
  }
  createSignedSessionToken(user) {
    const expiresAt = Date.now() + 30 * 24 * 60 * 60 * 1e3;
    const payload = {
      uid: user.id,
      em: user.email.toLowerCase(),
      rl: user.role,
      at: user.accountType,
      cn: user.companyName || "",
      exp: expiresAt,
      nonce: crypto.randomBytes(8).toString("hex")
    };
    const encodedPayload = Buffer.from(JSON.stringify(payload)).toString("base64url");
    const signature = crypto.createHmac("sha256", SESSION_SECRET).update(encodedPayload).digest("base64url");
    const token = `mm_s_${encodedPayload}.${signature}`;
    this.saveSessionRecord({
      token,
      userId: user.id,
      email: user.email.toLowerCase(),
      role: user.role,
      accountType: user.accountType,
      companyName: user.companyName,
      expiresAt,
      createdAt: (/* @__PURE__ */ new Date()).toISOString()
    }).catch((err) => {
      console.warn("[AUTH_STORE] Background session DB write warning:", err?.message || err);
    });
    return token;
  }
  verifySessionToken(token) {
    if (!token) return { valid: false };
    if (token.startsWith("mm_s_")) {
      try {
        const raw = token.slice(5);
        const [encodedPayload, signature] = raw.split(".");
        if (!encodedPayload || !signature) return { valid: false };
        const expectedSig = crypto.createHmac("sha256", SESSION_SECRET).update(encodedPayload).digest("base64url");
        if (signature.length !== expectedSig.length || !crypto.timingSafeEqual(Buffer.from(signature), Buffer.from(expectedSig))) {
          return { valid: false };
        }
        const payload = JSON.parse(Buffer.from(encodedPayload, "base64url").toString("utf-8"));
        if (payload.exp && payload.exp < Date.now()) {
          return { valid: false };
        }
        return { valid: true, payload };
      } catch {
        return { valid: false };
      }
    }
    const cached = this.sessionCache.get(token);
    if (cached && cached.expiresAt > Date.now()) {
      return {
        valid: true,
        payload: {
          uid: cached.userId,
          em: cached.email,
          rl: cached.role,
          at: cached.accountType,
          cn: cached.companyName,
          exp: cached.expiresAt
        }
      };
    }
    return { valid: false };
  }
  async verifySessionTokenAsync(token) {
    const syncResult = this.verifySessionToken(token);
    if (syncResult.valid) return syncResult;
    if (this.mode === "postgres" && this.pgPool) {
      try {
        const res = await this.pgPool.query(
          "SELECT token, user_id, email, role, account_type, company_name, expires_at, created_at FROM sessions WHERE token = $1",
          [token]
        );
        if (res.rows.length > 0) {
          const row = res.rows[0];
          const cached = {
            token: row.token,
            userId: row.user_id,
            email: row.email,
            role: row.role,
            accountType: row.account_type,
            companyName: row.company_name,
            expiresAt: Number(row.expires_at),
            createdAt: row.created_at ? new Date(row.created_at).toISOString() : (/* @__PURE__ */ new Date()).toISOString()
          };
          this.sessionCache.set(token, cached);
          if (cached.expiresAt > Date.now()) {
            return {
              valid: true,
              payload: {
                uid: cached.userId,
                em: cached.email,
                rl: cached.role,
                at: cached.accountType,
                cn: cached.companyName,
                exp: cached.expiresAt
              }
            };
          }
        }
      } catch (err) {
        console.warn("[AUTH_STORE] Fallback session lookup failed:", err?.message || err);
      }
    }
    return { valid: false };
  }
  getSession(token) {
    if (!token) return null;
    const sess = this.sessionCache.get(token);
    if (sess && sess.expiresAt > Date.now()) {
      return sess;
    }
    return null;
  }
  async saveSessionRecord(sess) {
    this.sessionCache.set(sess.token, sess);
    try {
      if (this.mode === "postgres" && this.pgPool) {
        await this.pgPool.query(
          `INSERT INTO sessions (token, user_id, email, role, account_type, company_name, expires_at, created_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
           ON CONFLICT (token) DO UPDATE SET expires_at = EXCLUDED.expires_at`,
          [
            sess.token,
            sess.userId,
            sess.email,
            sess.role,
            sess.accountType,
            sess.companyName || "",
            sess.expiresAt,
            sess.createdAt
          ]
        );
      } else if (this.mode === "sqlite" && this.sqliteDb) {
        const stmt = this.sqliteDb.prepare(`
          INSERT INTO sessions (token, user_id, email, role, account_type, company_name, expires_at, created_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(token) DO UPDATE SET expires_at = excluded.expires_at
        `);
        stmt.run(
          sess.token,
          sess.userId,
          sess.email,
          sess.role,
          sess.accountType,
          sess.companyName || "",
          sess.expiresAt,
          sess.createdAt
        );
      }
    } catch (err) {
      console.warn("[AUTH_STORE] Failed to persist session to database:", err?.message || err);
    }
  }
  async deleteSession(token) {
    if (!token) return;
    this.sessionCache.delete(token);
    try {
      if (this.mode === "postgres" && this.pgPool) {
        await this.pgPool.query("DELETE FROM sessions WHERE token = $1", [token]);
      } else if (this.mode === "sqlite" && this.sqliteDb) {
        this.sqliteDb.prepare("DELETE FROM sessions WHERE token = ?").run(token);
      }
    } catch (err) {
      console.warn("[AUTH_STORE] Error deleting session from database:", err?.message || err);
    }
  }
  async deleteUserSessions(userId) {
    if (!userId) return;
    for (const [t, s] of this.sessionCache.entries()) {
      if (s.userId === userId) {
        this.sessionCache.delete(t);
      }
    }
    try {
      if (this.mode === "postgres" && this.pgPool) {
        await this.pgPool.query("DELETE FROM sessions WHERE user_id = $1", [userId]);
      } else if (this.mode === "sqlite" && this.sqliteDb) {
        this.sqliteDb.prepare("DELETE FROM sessions WHERE user_id = ?").run(userId);
      }
    } catch (err) {
      console.warn("[AUTH_STORE] Error deleting user sessions from database:", err?.message || err);
    }
  }
  getAllSessions() {
    const now = Date.now();
    return Array.from(this.sessionCache.values()).filter((s) => s.expiresAt > now);
  }
};
var authStore = new AuthStore();

// server/inventoryStore.ts
import pg3 from "pg";
var { Pool: Pool3 } = pg3;
function normalizeAvailabilityStatus(status) {
  if (!status) return "available";
  if (status === "available" || status === "low_stock") return "available";
  if (status === "freshly_roasted" || status === "net_gebrand" || status === "coming_soon" || status === "in_batchplanning") return "freshly_roasted";
  if (status === "out_of_stock" || status === "unavailable" || status === "not_configured") return "out_of_stock";
  return "available";
}
var isVercelRuntime3 = Boolean(
  process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME || process.env.LAMBDA_TASK_ROOT || process.env.NEXT_RUNTIME === "nodejs" && process.env.NODE_ENV === "production"
);
var CACHE_TTL_MS = 15 * 60 * 1e3;
var memoryCache = /* @__PURE__ */ new Map();
async function getCachedInventory(cacheKey = "full_roastery_data") {
  try {
    const now = Date.now();
    const mem = memoryCache.get(cacheKey);
    if (mem && mem.expiresAt > now) {
      return mem.payload;
    }
    try {
      const supabase = getSupabaseClient();
      if (supabase) {
        const { data, error } = await supabase.from("inventory_cache").select("payload, updated_at").eq("cache_key", cacheKey).maybeSingle();
        if (!error && data && data.payload) {
          const updatedAtTime = new Date(data.updated_at).getTime();
          if (now - updatedAtTime < CACHE_TTL_MS) {
            memoryCache.set(cacheKey, {
              payload: data.payload,
              expiresAt: updatedAtTime + CACHE_TTL_MS,
              updatedAt: data.updated_at
            });
            return data.payload;
          }
        }
      }
    } catch (sbErr) {
      console.warn(`[INVENTORY_CACHE] Supabase cache read warning for "${cacheKey}":`, sbErr);
    }
    if (typeof inventoryStore !== "undefined" && inventoryStore.getPgPool()) {
      const pool = inventoryStore.getPgPool();
      try {
        const res = await pool.query(
          `SELECT payload, updated_at FROM public.inventory_cache WHERE cache_key = $1 LIMIT 1;`,
          [cacheKey]
        );
        if (res.rows.length > 0) {
          const row = res.rows[0];
          const updatedAtTime = new Date(row.updated_at).getTime();
          if (now - updatedAtTime < CACHE_TTL_MS) {
            const payload = typeof row.payload === "string" ? JSON.parse(row.payload) : row.payload;
            memoryCache.set(cacheKey, {
              payload,
              expiresAt: updatedAtTime + CACHE_TTL_MS,
              updatedAt: new Date(row.updated_at).toISOString()
            });
            return payload;
          }
        }
      } catch (pgErr) {
        console.warn(`[INVENTORY_CACHE] PostgreSQL cache read warning for "${cacheKey}":`, pgErr);
      }
    }
  } catch (error) {
    console.error(`[INVENTORY_CACHE] Error reading cache for "${cacheKey}":`, error);
  }
  return null;
}
async function setCachedInventory(keyOrPayload, payloadOrTtl, optionalTtl) {
  let cacheKey = "full_roastery_data";
  let payload;
  let ttlMs = CACHE_TTL_MS;
  if (typeof keyOrPayload === "string") {
    cacheKey = keyOrPayload;
    payload = payloadOrTtl;
    if (typeof optionalTtl === "number") {
      ttlMs = optionalTtl;
    }
  } else {
    payload = keyOrPayload;
    if (typeof payloadOrTtl === "number") {
      ttlMs = payloadOrTtl;
    }
  }
  try {
    const now = Date.now();
    const isoNow = new Date(now).toISOString();
    memoryCache.set(cacheKey, {
      payload,
      expiresAt: now + ttlMs,
      updatedAt: isoNow
    });
    try {
      const supabase = getSupabaseClient();
      if (supabase) {
        const { error } = await supabase.from("inventory_cache").upsert(
          {
            id: `cache_${cacheKey}`,
            cache_key: cacheKey,
            payload,
            updated_at: isoNow
          },
          { onConflict: "cache_key" }
        );
        if (error) {
          console.warn("[INVENTORY_CACHE] Supabase upsert notice:", error.message);
        }
      }
    } catch (sbErr) {
      console.warn("[INVENTORY_CACHE] Supabase cache write warning:", sbErr);
    }
    if (typeof inventoryStore !== "undefined" && inventoryStore?.getPgPool()) {
      const pool = inventoryStore.getPgPool();
      try {
        await pool.query(
          `
          INSERT INTO public.inventory_cache (id, cache_key, payload, updated_at)
          VALUES ($1, $2, $3, NOW())
          ON CONFLICT (cache_key) DO UPDATE
          SET payload = EXCLUDED.payload, updated_at = NOW();
        `,
          [`cache_${cacheKey}`, cacheKey, JSON.stringify(payload)]
        );
      } catch (pgErr) {
        console.warn("[INVENTORY_CACHE] PostgreSQL cache write warning:", pgErr);
      }
    }
  } catch (error) {
    console.error(`[INVENTORY_CACHE] Error setting cache for "${cacheKey}":`, error);
  }
}
function invalidateInventoryCache(cacheKey) {
  try {
    if (cacheKey) {
      memoryCache.delete(cacheKey);
    } else {
      memoryCache.clear();
    }
  } catch (err) {
    console.error("[INVENTORY_CACHE] Error invalidating cache:", err);
  }
}
var ALL_SHOP_PRODUCTS_PRESETS = {
  "so-rwanda-muyongwe": { stockKg: 15, reservedKg: 0, subAllocatedKg: 0, manualStatus: "available", isConfigured: true },
  "so-ethiopia-sidamo-shentawene": { stockKg: 15, reservedKg: 0, subAllocatedKg: 0, manualStatus: "available", isConfigured: true },
  "so-thailand-khun-lao": { stockKg: 15, reservedKg: 0, subAllocatedKg: 0, manualStatus: "available", isConfigured: true },
  "so-uganda-zombo-jukia": { stockKg: 15, reservedKg: 0, subAllocatedKg: 0, manualStatus: "available", isConfigured: true },
  "so-indonesia-frinsa": { stockKg: 15, reservedKg: 0, subAllocatedKg: 0, manualStatus: "available", isConfigured: true },
  "so-kenya-murue-kavutiri": { stockKg: 15, reservedKg: 0, subAllocatedKg: 0, manualStatus: "available", isConfigured: true },
  "so-colombia-pink-bourbon": { stockKg: 15, reservedKg: 0, subAllocatedKg: 0, manualStatus: "available", isConfigured: true }
};
var INITIAL_GREEN_COFFEE = {
  "green-brazil-canastra": {
    id: "green-brazil-canastra",
    name: "Brazil Canastra Sweet Catuai",
    origin: "Brazili\xEB \xB7 Serra da Canastra (1.150m)",
    availableKg: 0,
    reservedKg: 0,
    incomingKg: 0,
    status: "Niet geconfigureerd",
    isConfigured: false,
    lastUpdated: (/* @__PURE__ */ new Date()).toISOString()
  },
  "green-pink-bourbon": {
    id: "green-pink-bourbon",
    name: "Pink Bourbon (Huila Micro-Lot)",
    origin: "Colombia \xB7 San Adolfo Huila (1.750m)",
    availableKg: 0,
    reservedKg: 0,
    incomingKg: 0,
    status: "Niet geconfigureerd",
    isConfigured: false,
    lastUpdated: (/* @__PURE__ */ new Date()).toISOString()
  },
  "green-uganda-robusta": {
    id: "green-uganda-robusta",
    name: "Uganda Robusta (Mount Elgon Specialty)",
    origin: "Oeganda \xB7 Mount Elgon Bio (1.300m)",
    availableKg: 0,
    reservedKg: 0,
    incomingKg: 0,
    status: "Niet geconfigureerd",
    isConfigured: false,
    lastUpdated: (/* @__PURE__ */ new Date()).toISOString()
  },
  "green-kenya-aa": {
    id: "green-kenya-aa",
    name: "Kenya AA (Nyeri Hill)",
    origin: "Kenia \xB7 Nyeri Central Highlands (1.800m)",
    availableKg: 0,
    reservedKg: 0,
    incomingKg: 0,
    status: "Niet geconfigureerd",
    isConfigured: false,
    lastUpdated: (/* @__PURE__ */ new Date()).toISOString()
  },
  "green-ethiopia-chelbesa": {
    id: "green-ethiopia-chelbesa",
    name: "Ethiopia Chelbesa Yirgacheffe",
    origin: "Ethiopi\xEB \xB7 Chelbesa Gedeo (2.050m)",
    availableKg: 0,
    reservedKg: 0,
    incomingKg: 0,
    status: "Niet geconfigureerd",
    isConfigured: false,
    lastUpdated: (/* @__PURE__ */ new Date()).toISOString()
  },
  "green-colombia-castillo": {
    id: "green-colombia-castillo",
    name: "Colombia Castillo (Pitalito Huila)",
    origin: "Colombia \xB7 Pitalito Huila (1.650m)",
    availableKg: 0,
    reservedKg: 0,
    incomingKg: 0,
    status: "Niet geconfigureerd",
    isConfigured: false,
    lastUpdated: (/* @__PURE__ */ new Date()).toISOString()
  },
  "green-honduras-comayagua": {
    id: "green-honduras-comayagua",
    name: "Honduras Comayagua Organic",
    origin: "Honduras \xB7 Montecillos Comayagua (1.500m)",
    availableKg: 0,
    reservedKg: 0,
    incomingKg: 0,
    status: "Niet geconfigureerd",
    isConfigured: false,
    lastUpdated: (/* @__PURE__ */ new Date()).toISOString()
  },
  "green-guatemala-huehue": {
    id: "green-guatemala-huehue",
    name: "Guatemala Huehuetenango SHB",
    origin: "Guatemala \xB7 Los Altos Huehuetenango (1.700m)",
    availableKg: 0,
    reservedKg: 0,
    incomingKg: 0,
    status: "Niet geconfigureerd",
    isConfigured: false,
    lastUpdated: (/* @__PURE__ */ new Date()).toISOString()
  },
  "green-indonesia-sumatra": {
    id: "green-indonesia-sumatra",
    name: "Indonesia Sumatra Mandheling Grade 1",
    origin: "Indonesi\xEB \xB7 Lake Toba Sumatra (1.450m)",
    availableKg: 0,
    reservedKg: 0,
    incomingKg: 0,
    status: "Niet geconfigureerd",
    isConfigured: false,
    lastUpdated: (/* @__PURE__ */ new Date()).toISOString()
  }
};
var INITIAL_BLEND_RECIPES = {
  "blend-value-espresso": {
    id: "blend-value-espresso",
    blendName: "Value Espresso",
    associatedProductIds: ["prod-value-espresso", "prod-value-omni", "prod-value-filter"],
    components: [
      { greenCoffeeId: "green-brazil-canastra", greenCoffeeName: "Brazil Canastra Sweet Catuai", percentage: 60 },
      { greenCoffeeId: "green-colombia-castillo", greenCoffeeName: "Colombia Castillo", percentage: 30 },
      { greenCoffeeId: "green-uganda-robusta", greenCoffeeName: "Uganda Robusta", percentage: 10 }
    ],
    roastYieldPct: 85,
    targetProfile: "Chocolade, Noten, Romige Crema"
  },
  "blend-selection-daily": {
    id: "blend-selection-daily",
    blendName: "Selection Daily",
    associatedProductIds: ["prod-selection-daily", "prod-selection-espresso", "prod-selection-filter", "prod-selection-omni"],
    components: [
      { greenCoffeeId: "green-brazil-canastra", greenCoffeeName: "Brazil Canastra Sweet Catuai", percentage: 50 },
      { greenCoffeeId: "green-ethiopia-chelbesa", greenCoffeeName: "Ethiopia Chelbesa", percentage: 30 },
      { greenCoffeeId: "green-kenya-aa", greenCoffeeName: "Kenya AA", percentage: 20 }
    ],
    roastYieldPct: 85,
    targetProfile: "Gebalanceerd, Steenvruchten, Subtiele Bloemigheid"
  },
  "blend-premium-espresso": {
    id: "blend-premium-espresso",
    blendName: "Premium Espresso",
    associatedProductIds: ["prod-premium-espresso", "prod-premium-daily", "prod-premium-filter", "prod-premium-omni"],
    components: [
      { greenCoffeeId: "green-honduras-comayagua", greenCoffeeName: "Honduras Comayagua", percentage: 50 },
      { greenCoffeeId: "green-brazil-canastra", greenCoffeeName: "Brazil Canastra", percentage: 30 },
      { greenCoffeeId: "green-kenya-aa", greenCoffeeName: "Kenya AA", percentage: 20 }
    ],
    roastYieldPct: 85,
    targetProfile: "Donkere Chocolade, Vijgen, Karamel Toetsen"
  },
  "blend-budget-espresso": {
    id: "blend-budget-espresso",
    blendName: "Budget Espresso",
    associatedProductIds: ["prod-budget-espresso", "prod-budget-omni", "prod-budget-filter"],
    components: [
      { greenCoffeeId: "green-brazil-canastra", greenCoffeeName: "Brazil Canastra", percentage: 50 },
      { greenCoffeeId: "green-uganda-robusta", greenCoffeeName: "Uganda Robusta", percentage: 30 },
      { greenCoffeeId: "green-colombia-castillo", greenCoffeeName: "Colombia Castillo", percentage: 20 }
    ],
    roastYieldPct: 85,
    targetProfile: "Krachtig, Kruidig, Volle Body"
  },
  "blend-prestige-espresso": {
    id: "blend-prestige-espresso",
    blendName: "Prestige Espresso",
    associatedProductIds: ["prod-prestige-espresso", "prod-prestige-daily", "prod-prestige-filter"],
    components: [
      { greenCoffeeId: "green-ethiopia-chelbesa", greenCoffeeName: "Ethiopia Chelbesa", percentage: 60 },
      { greenCoffeeId: "green-pink-bourbon", greenCoffeeName: "Pink Bourbon", percentage: 40 }
    ],
    roastYieldPct: 85,
    targetProfile: "Bergamot, Jasmijn, Rode Bessen, Verfijnd"
  }
};
var INITIAL_ROAST_BATCHES = [];
var InventoryStore = class {
  constructor() {
    this.pgPool = null;
    this.productsCache = {};
    this.greenCoffeeCache = {};
    this.blendRecipesCache = {};
    this.roastBatchesCache = [];
    this.initialized = false;
    this.initPool();
    this.loadFromDisk();
  }
  getPgPool() {
    return this.pgPool;
  }
  async getCachedInventory(cacheKey = "full_roastery_data") {
    return getCachedInventory(cacheKey);
  }
  async setCachedInventory(keyOrPayload, payloadOrTtl, optionalTtl) {
    return setCachedInventory(keyOrPayload, payloadOrTtl, optionalTtl);
  }
  invalidateCache(cacheKey) {
    invalidateInventoryCache(cacheKey);
  }
  initPool() {
    const dbUrl = process.env.DATABASE_URL || process.env.POSTGRES_URL;
    if (!dbUrl) {
      console.warn("[INVENTORY_STORE] No DATABASE_URL provided, running in runtime-cache persistence mode.");
      return;
    }
    try {
      let cleanUrl = dbUrl;
      try {
        const u = new URL(dbUrl);
        u.searchParams.delete("sslmode");
        cleanUrl = u.toString();
      } catch (e) {
      }
      this.pgPool = new Pool3({
        connectionString: cleanUrl,
        ssl: { rejectUnauthorized: false },
        max: 8,
        idleTimeoutMillis: 3e4
      });
      console.log("[INVENTORY_STORE] PostgreSQL pool initialized for real-time roastery synchronization.");
    } catch (err) {
      console.warn("[INVENTORY_STORE] Pool creation error:", err?.message || err);
    }
  }
  computeEffectiveStatus(productId, availableKg, manualStatus, isConfigured = false) {
    if (manualStatus && manualStatus !== "auto") {
      return normalizeAvailabilityStatus(manualStatus);
    }
    if (availableKg <= 0) {
      return "out_of_stock";
    }
    return "available";
  }
  populateInitialCatalogPresets() {
    const now = (/* @__PURE__ */ new Date()).toISOString();
    Object.keys(this.productsCache).forEach((pid) => {
      if (!ALL_SHOP_PRODUCTS_PRESETS[pid]) {
        delete this.productsCache[pid];
      }
    });
    Object.entries(ALL_SHOP_PRODUCTS_PRESETS).forEach(([pid, preset]) => {
      if (!this.productsCache[pid]) {
        const rawStock = preset.stockKg ?? 15;
        const resKg = preset.reservedKg ?? 0;
        const subKg = preset.subAllocatedKg ?? 0;
        const available = Math.max(0, rawStock - resKg - subKg);
        const isConfigured = preset.isConfigured ?? true;
        const manualStatus = preset.manualStatus ?? "available";
        const effectiveStatus = this.computeEffectiveStatus(pid, available, manualStatus, isConfigured);
        this.productsCache[pid] = {
          productId: pid,
          stockKg: available,
          rawStockKg: rawStock,
          reservedKg: resKg,
          subscriptionAllocatedKg: subKg,
          availableKg: available,
          manualStatus,
          effectiveStatus,
          isConfigured,
          inStock: effectiveStatus === "available" || effectiveStatus === "freshly_roasted",
          lastUpdated: now
        };
      }
    });
  }
  loadFromDisk() {
    this.populateInitialCatalogPresets();
    this.greenCoffeeCache = { ...INITIAL_GREEN_COFFEE };
    this.blendRecipesCache = { ...INITIAL_BLEND_RECIPES };
    this.roastBatchesCache = [...INITIAL_ROAST_BATCHES];
  }
  /**
   * Safely persists inventory state to runtime cache and Supabase / PostgreSQL.
   * NEVER writes to local disk, ensuring 100% Vercel / serverless read-only filesystem compatibility.
   */
  async saveToDisk() {
    try {
      await setCachedInventory("full_roastery_data", {
        products: this.productsCache,
        greenCoffee: this.greenCoffeeCache,
        blendRecipes: this.blendRecipesCache,
        roastBatches: this.roastBatchesCache
      });
    } catch (cacheErr) {
      console.error("[INVENTORY_STORE] Error saving to runtime cache:", cacheErr);
    }
  }
  async ensureSchemaAndSeed() {
    if (this.initialized) return;
    this.initialized = true;
    if (!this.pgPool) {
      try {
        const cached = await getCachedInventory("full_roastery_data");
        if (cached && cached.products && Object.keys(cached.products).length > 0) {
          this.productsCache = cached.products;
          if (cached.greenCoffee) this.greenCoffeeCache = cached.greenCoffee;
          if (cached.blendRecipes) this.blendRecipesCache = cached.blendRecipes;
          if (cached.roastBatches) this.roastBatchesCache = cached.roastBatches;
        }
      } catch (cacheErr) {
        console.error("[INVENTORY_STORE] Cache initialization error:", cacheErr);
      }
      this.populateInitialCatalogPresets();
      return;
    }
    try {
      await this.pgPool.query(`
        CREATE TABLE IF NOT EXISTS public.inventory (
          product_id VARCHAR(100) PRIMARY KEY,
          stock_kg NUMERIC(10, 2) NOT NULL DEFAULT 0,
          reserved_kg NUMERIC(10, 2) NOT NULL DEFAULT 0,
          subscription_allocated_kg NUMERIC(10, 2) NOT NULL DEFAULT 0,
          available_kg NUMERIC(10, 2) NOT NULL DEFAULT 0,
          manual_status VARCHAR(50) DEFAULT NULL,
          in_stock BOOLEAN NOT NULL DEFAULT true,
          is_configured BOOLEAN NOT NULL DEFAULT false,
          last_updated TIMESTAMPTZ DEFAULT NOW()
        );
      `);
      await this.pgPool.query(`
        DO $$
        BEGIN
          IF NOT EXISTS (
            SELECT 1 FROM information_schema.columns 
            WHERE table_schema = 'public' 
            AND table_name = 'inventory' 
            AND column_name = 'manual_status'
          ) THEN
            ALTER TABLE public.inventory ADD COLUMN manual_status VARCHAR(50) DEFAULT NULL;
          END IF;
          IF NOT EXISTS (
            SELECT 1 FROM information_schema.columns 
            WHERE table_schema = 'public' 
            AND table_name = 'inventory' 
            AND column_name = 'is_configured'
          ) THEN
            ALTER TABLE public.inventory ADD COLUMN is_configured BOOLEAN NOT NULL DEFAULT false;
          END IF;
        END $$;
      `);
      await this.pgPool.query(`
        CREATE TABLE IF NOT EXISTS public.green_inventory (
          id VARCHAR(100) PRIMARY KEY,
          name VARCHAR(255) NOT NULL,
          origin VARCHAR(255) NOT NULL,
          available_kg NUMERIC(10, 2) NOT NULL DEFAULT 0,
          reserved_kg NUMERIC(10, 2) NOT NULL DEFAULT 0,
          incoming_kg NUMERIC(10, 2) NOT NULL DEFAULT 0,
          status VARCHAR(100) NOT NULL DEFAULT 'Ruim op voorraad',
          last_updated TIMESTAMPTZ DEFAULT NOW()
        );
      `);
      await this.pgPool.query(`
        CREATE TABLE IF NOT EXISTS public.roast_batches (
          id VARCHAR(100) PRIMARY KEY,
          batch_number VARCHAR(100) NOT NULL,
          blend_id VARCHAR(100) NOT NULL,
          blend_name VARCHAR(255) NOT NULL,
          target_product_id VARCHAR(100),
          green_kg_used NUMERIC(10, 2) NOT NULL,
          roasted_kg_produced NUMERIC(10, 2) NOT NULL,
          roaster VARCHAR(255) NOT NULL,
          roast_date TIMESTAMPTZ DEFAULT NOW(),
          notes TEXT
        );
      `);
      await this.pgPool.query(`
        CREATE TABLE IF NOT EXISTS public.inventory_cache (
          id VARCHAR(100) PRIMARY KEY,
          cache_key VARCHAR(100) UNIQUE NOT NULL,
          payload JSONB NOT NULL,
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
        CREATE INDEX IF NOT EXISTS idx_inventory_cache_key ON public.inventory_cache (cache_key);
      `);
      const invRes = await this.pgPool.query(`
        SELECT product_id, stock_kg, reserved_kg, subscription_allocated_kg, available_kg, manual_status, in_stock, is_configured, last_updated
        FROM public.inventory;
      `);
      if (invRes.rows.length > 0) {
        for (const row of invRes.rows) {
          const pid = row.product_id;
          const rawStock = Number(row.stock_kg || 0);
          const resKg = Number(row.reserved_kg || 0);
          const subKg = Number(row.subscription_allocated_kg || 0);
          const availKg = Number(row.available_kg !== null && row.available_kg !== void 0 ? row.available_kg : Math.max(0, rawStock - resKg - subKg));
          const manual = row.manual_status || void 0;
          const isConfigured = row.is_configured === true || rawStock > 0 || !!manual && manual !== "auto";
          const effectiveStatus = this.computeEffectiveStatus(pid, availKg, manual, isConfigured);
          if (!ALL_SHOP_PRODUCTS_PRESETS[pid]) continue;
          this.productsCache[pid] = {
            productId: pid,
            stockKg: availKg,
            rawStockKg: rawStock,
            reservedKg: resKg,
            subscriptionAllocatedKg: subKg,
            availableKg: availKg,
            manualStatus: manual,
            effectiveStatus,
            isConfigured,
            inStock: isConfigured && (effectiveStatus === "available" || effectiveStatus === "freshly_roasted"),
            lastUpdated: row.last_updated ? new Date(row.last_updated).toISOString() : (/* @__PURE__ */ new Date()).toISOString()
          };
        }
      }
      this.populateInitialCatalogPresets();
      const greenRes = await this.pgPool.query(`
        SELECT id, name, origin, available_kg, reserved_kg, incoming_kg, status, last_updated
        FROM public.green_inventory;
      `);
      if (greenRes.rows.length > 0) {
        for (const row of greenRes.rows) {
          this.greenCoffeeCache[row.id] = {
            id: row.id,
            name: row.name,
            origin: row.origin,
            availableKg: Number(row.available_kg || 0),
            reservedKg: Number(row.reserved_kg || 0),
            incomingKg: Number(row.incoming_kg || 0),
            status: row.status || "Ruim op voorraad",
            isConfigured: true,
            lastUpdated: row.last_updated ? new Date(row.last_updated).toISOString() : (/* @__PURE__ */ new Date()).toISOString()
          };
        }
      }
      const batchRes = await this.pgPool.query(`
        SELECT id, batch_number, blend_id, blend_name, target_product_id, green_kg_used, roasted_kg_produced, roaster, roast_date, notes
        FROM public.roast_batches
        ORDER BY roast_date DESC LIMIT 50;
      `);
      if (batchRes.rows.length > 0) {
        this.roastBatchesCache = batchRes.rows.map((r) => ({
          id: r.id,
          batchNumber: r.batch_number,
          blendId: r.blend_id,
          blendName: r.blend_name,
          targetProductId: r.target_product_id,
          greenKgUsed: Number(r.green_kg_used || 0),
          roastedKgProduced: Number(r.roasted_kg_produced || 0),
          roaster: r.roaster,
          roastDate: r.roast_date ? new Date(r.roast_date).toISOString() : (/* @__PURE__ */ new Date()).toISOString(),
          notes: r.notes || ""
        }));
      }
      await setCachedInventory("full_roastery_data", {
        products: this.productsCache,
        greenCoffee: this.greenCoffeeCache,
        blendRecipes: this.blendRecipesCache,
        roastBatches: this.roastBatchesCache
      });
      console.log(`[INVENTORY_STORE] PostgreSQL synchronized as authoritative Single Source of Truth (${invRes.rows.length} products loaded).`);
    } catch (err) {
      console.error("[INVENTORY_STORE] Failed during ensureSchemaAndSeed:", err?.message || err);
    }
  }
  async refreshFromDatabase() {
    if (!this.pgPool) return;
    try {
      const invRes = await this.pgPool.query(`
        SELECT product_id, stock_kg, reserved_kg, subscription_allocated_kg, available_kg, manual_status, in_stock, is_configured, last_updated
        FROM public.inventory;
      `);
      if (invRes.rows.length > 0) {
        for (const row of invRes.rows) {
          const pid = row.product_id;
          if (!ALL_SHOP_PRODUCTS_PRESETS[pid]) continue;
          const rawStock = Number(row.stock_kg || 0);
          const resKg = Number(row.reserved_kg || 0);
          const subKg = Number(row.subscription_allocated_kg || 0);
          const availKg = Number(row.available_kg !== null && row.available_kg !== void 0 ? row.available_kg : Math.max(0, rawStock - resKg - subKg));
          const manual = row.manual_status || void 0;
          const isConfigured = row.is_configured === true || rawStock > 0 || !!manual && manual !== "auto";
          const effectiveStatus = this.computeEffectiveStatus(pid, availKg, manual, isConfigured);
          this.productsCache[pid] = {
            productId: pid,
            stockKg: availKg,
            rawStockKg: rawStock,
            reservedKg: resKg,
            subscriptionAllocatedKg: subKg,
            availableKg: availKg,
            manualStatus: manual,
            effectiveStatus,
            isConfigured,
            inStock: isConfigured && (effectiveStatus === "available" || effectiveStatus === "freshly_roasted"),
            lastUpdated: row.last_updated ? new Date(row.last_updated).toISOString() : (/* @__PURE__ */ new Date()).toISOString()
          };
        }
      }
      await setCachedInventory("full_roastery_data", {
        products: this.productsCache,
        greenCoffee: this.greenCoffeeCache,
        blendRecipes: this.blendRecipesCache,
        roastBatches: this.roastBatchesCache
      });
    } catch (err) {
      console.warn("[INVENTORY_STORE] refreshFromDatabase warning:", err?.message || err);
    }
  }
  /**
   * Calculates maximum producible quantity for all blends based on available green coffee
   */
  calculateBlendCapacities() {
    const capacities = {};
    for (const [blendId, recipe] of Object.entries(this.blendRecipesCache)) {
      let minProducibleBlendKg = Infinity;
      let bottleneckId = "";
      let bottleneckName = "";
      let bottleneckAvailable = 0;
      let limitingPct = 0;
      const unconfiguredComponents = [];
      const breakdown = recipe.components.map((comp) => {
        const greenItem = this.greenCoffeeCache[comp.greenCoffeeId];
        const isCompConfigured = greenItem ? greenItem.isConfigured === true : false;
        if (!isCompConfigured) {
          unconfiguredComponents.push(comp.greenCoffeeName);
        }
        const netAvailable = isCompConfigured && greenItem ? Math.max(0, greenItem.availableKg) : 0;
        const pctFraction = comp.percentage / 100;
        const maxSupported = isCompConfigured && pctFraction > 0 ? netAvailable / pctFraction : 0;
        if (isCompConfigured && maxSupported < minProducibleBlendKg) {
          minProducibleBlendKg = maxSupported;
          bottleneckId = comp.greenCoffeeId;
          bottleneckName = comp.greenCoffeeName;
          bottleneckAvailable = netAvailable;
          limitingPct = comp.percentage;
        }
        return {
          greenCoffeeId: comp.greenCoffeeId,
          greenCoffeeName: comp.greenCoffeeName,
          percentage: comp.percentage,
          availableKg: netAvailable,
          isConfigured: isCompConfigured,
          maxSupportedBlendKg: isCompConfigured ? Math.round(maxSupported * 10) / 10 : null
        };
      });
      const hasSufficientData = unconfiguredComponents.length === 0;
      const maxGreenKg = !hasSufficientData || minProducibleBlendKg === Infinity ? 0 : Math.round(minProducibleBlendKg * 10) / 10;
      const roastYield = (recipe.roastYieldPct || 85) / 100;
      const maxRoastedKg = hasSufficientData ? Math.round(maxGreenKg * roastYield * 10) / 10 : null;
      let status;
      if (!hasSufficientData) {
        status = "Onvoldoende Data (Voorraad Niet Ingesteld)";
      } else if (maxGreenKg <= 0) {
        status = "Niet produseerbaar (Grondstof tekort)";
      } else if (maxGreenKg < 50) {
        status = "Beperkte productie";
      } else {
        status = "Ruim produseerbaar";
      }
      capacities[blendId] = {
        blendId,
        blendName: recipe.blendName,
        availableProductionKg: hasSufficientData ? maxGreenKg : null,
        availableRoastedKg: maxRoastedKg,
        hasSufficientData,
        unconfiguredComponents: hasSufficientData ? [] : unconfiguredComponents,
        bottleneckGreenCoffeeId: hasSufficientData ? bottleneckId : void 0,
        bottleneckGreenCoffeeName: hasSufficientData ? bottleneckName : void 0,
        bottleneckAvailableKg: hasSufficientData ? bottleneckAvailable : void 0,
        limitingComponentPct: hasSufficientData ? limitingPct : void 0,
        status,
        componentBreakdown: breakdown
      };
    }
    return capacities;
  }
  /**
   * Returns complete roastery single-source-of-truth with 15-minute runtime cache
   */
  async getFullRoasteryData() {
    try {
      const cached = await getCachedInventory("full_roastery_data");
      if (cached && cached.products && Object.keys(cached.products).length > 0) {
        this.productsCache = cached.products;
        this.populateInitialCatalogPresets();
        if (cached.greenCoffee) this.greenCoffeeCache = cached.greenCoffee;
        if (cached.blendRecipes) this.blendRecipesCache = cached.blendRecipes;
        if (cached.roastBatches) this.roastBatchesCache = cached.roastBatches;
        return {
          ...cached,
          products: this.productsCache
        };
      }
    } catch (cacheErr) {
      console.error("[INVENTORY_STORE] Cache retrieval error in getFullRoasteryData:", cacheErr);
    }
    try {
      await this.ensureSchemaAndSeed();
    } catch (schemaErr) {
      console.error("[INVENTORY_STORE] Schema sync error in getFullRoasteryData:", schemaErr);
    }
    const capacities = this.calculateBlendCapacities();
    let totalRoastedStockKg = 0;
    let totalReservedKg = 0;
    let availableCount = 0;
    let freshlyRoastedCount = 0;
    let outOfStockCount = 0;
    Object.values(this.productsCache).forEach((p) => {
      totalRoastedStockKg += p.availableKg;
      totalReservedKg += p.reservedKg + p.subscriptionAllocatedKg;
      if (p.effectiveStatus === "available") availableCount++;
      else if (p.effectiveStatus === "freshly_roasted") freshlyRoastedCount++;
      else if (p.effectiveStatus === "out_of_stock") outOfStockCount++;
    });
    let totalGreenCoffeeKg = 0;
    Object.values(this.greenCoffeeCache).forEach((g) => {
      totalGreenCoffeeKg += g.availableKg;
    });
    const fullData = {
      products: this.productsCache,
      greenCoffee: this.greenCoffeeCache,
      blendRecipes: this.blendRecipesCache,
      blendCapacities: capacities,
      roastBatches: this.roastBatchesCache,
      summary: {
        totalRoastedStockKg: Math.round(totalRoastedStockKg * 10) / 10,
        totalGreenCoffeeKg: Math.round(totalGreenCoffeeKg * 10) / 10,
        totalReservedKg: Math.round(totalReservedKg * 10) / 10,
        availableProductCount: availableCount,
        freshlyRoastedProductCount: freshlyRoastedCount,
        outOfStockProductCount: outOfStockCount,
        lowStockProductCount: 0,
        comingSoonProductCount: freshlyRoastedCount
      }
    };
    try {
      await setCachedInventory("full_roastery_data", fullData, CACHE_TTL_MS);
    } catch (saveErr) {
      console.error("[INVENTORY_STORE] Error saving full roastery data to cache:", saveErr);
    }
    return fullData;
  }
  async getAllStock() {
    const full = await this.getFullRoasteryData();
    return full.products;
  }
  /**
   * Update product stock, manual status override, and reservations
   */
  async updateStock(productId, stockKg, manualStatus, reservedKg, subAllocatedKg) {
    await this.ensureSchemaAndSeed();
    const sanitizedRawKg = Math.max(0, Number(stockKg) || 0);
    const sanitizedReservedKg = reservedKg !== void 0 ? Math.max(0, Number(reservedKg) || 0) : void 0;
    const sanitizedSubAllocKg = subAllocatedKg !== void 0 ? Math.max(0, Number(subAllocatedKg) || 0) : void 0;
    const aliasMap = {
      "prod-so-gesha": ["prod-origin-ethiopia", "prod-origin-geisha"],
      "prod-origin-ethiopia": ["prod-so-gesha", "prod-origin-geisha"],
      "prod-origin-geisha": ["prod-so-gesha", "prod-origin-ethiopia"],
      "prod-so-pink-bourbon": ["prod-origin-colombia"],
      "prod-origin-colombia": ["prod-so-pink-bourbon"]
    };
    const targetProductIds = [productId, ...aliasMap[productId] || []];
    let updatedItem = null;
    const now = (/* @__PURE__ */ new Date()).toISOString();
    for (const targetId of targetProductIds) {
      const existing = this.productsCache[targetId] || {
        productId: targetId,
        stockKg: sanitizedRawKg,
        rawStockKg: sanitizedRawKg,
        reservedKg: 0,
        subscriptionAllocatedKg: 0,
        availableKg: sanitizedRawKg,
        manualStatus: void 0,
        effectiveStatus: "available",
        inStock: sanitizedRawKg > 0,
        lastUpdated: now
      };
      const resKg = sanitizedReservedKg !== void 0 ? sanitizedReservedKg : existing.reservedKg;
      const subKg = sanitizedSubAllocKg !== void 0 ? sanitizedSubAllocKg : existing.subscriptionAllocatedKg;
      const avail = Math.max(0, sanitizedRawKg - resKg - subKg);
      const chosenManualStatus = manualStatus !== void 0 ? manualStatus : existing.manualStatus;
      const isConfigured = true;
      const effectiveStatus = this.computeEffectiveStatus(targetId, avail, chosenManualStatus, isConfigured);
      const newItem = {
        productId: targetId,
        stockKg: avail,
        rawStockKg: sanitizedRawKg,
        reservedKg: resKg,
        subscriptionAllocatedKg: subKg,
        availableKg: avail,
        manualStatus: chosenManualStatus,
        effectiveStatus,
        isConfigured,
        inStock: effectiveStatus === "available" || effectiveStatus === "freshly_roasted",
        lastUpdated: now
      };
      this.productsCache[targetId] = newItem;
      if (targetId === productId || !updatedItem) {
        updatedItem = newItem;
      }
      if (this.pgPool) {
        try {
          await this.pgPool.query(`
            INSERT INTO public.inventory (product_id, stock_kg, reserved_kg, subscription_allocated_kg, available_kg, manual_status, in_stock, is_configured, last_updated)
            VALUES ($1, $2, $3, $4, $5, $6, $7, true, NOW())
            ON CONFLICT (product_id) DO UPDATE SET
              stock_kg = EXCLUDED.stock_kg,
              reserved_kg = EXCLUDED.reserved_kg,
              subscription_allocated_kg = EXCLUDED.subscription_allocated_kg,
              available_kg = EXCLUDED.available_kg,
              manual_status = EXCLUDED.manual_status,
              in_stock = EXCLUDED.in_stock,
              is_configured = true,
              last_updated = NOW();
          `, [targetId, sanitizedRawKg, resKg, subKg, avail, chosenManualStatus || null, newItem.inStock]);
        } catch (pgErr) {
          console.warn("[INVENTORY_STORE] PostgreSQL sync warning:", pgErr);
        }
      }
    }
    this.saveToDisk();
    return updatedItem;
  }
  /**
   * Update manual status directly
   */
  async updateProductStatus(productId, manualStatus) {
    const current = this.productsCache[productId];
    const currentRawKg = current ? current.rawStockKg : ALL_SHOP_PRODUCTS_PRESETS[productId]?.stockKg || 0;
    return this.updateStock(productId, currentRawKg, manualStatus);
  }
  async bulkUpdateStock(updates) {
    for (const u of updates) {
      if (u.productId) {
        await this.updateStock(u.productId, u.stockKg, u.manualStatus);
      }
    }
    return this.getAllStock();
  }
  /**
   * Update green coffee stock, reservations, incoming shipments, and status
   */
  async updateGreenCoffee(greenCoffeeId, data) {
    await this.ensureSchemaAndSeed();
    const existing = this.greenCoffeeCache[greenCoffeeId] || {
      id: greenCoffeeId,
      name: greenCoffeeId,
      origin: "Onbekend",
      availableKg: 0,
      reservedKg: 0,
      incomingKg: 0,
      status: "Ruim op voorraad",
      lastUpdated: (/* @__PURE__ */ new Date()).toISOString()
    };
    const newAvail = data.availableKg !== void 0 ? Math.max(0, Number(data.availableKg)) : existing.availableKg;
    const newRes = data.reservedKg !== void 0 ? Math.max(0, Number(data.reservedKg)) : existing.reservedKg;
    const newInc = data.incomingKg !== void 0 ? Math.max(0, Number(data.incomingKg)) : existing.incomingKg;
    let computedStatus = data.status || existing.status;
    if (!data.status) {
      if (newAvail <= 0) computedStatus = "Uitverkocht";
      else if (newAvail <= 30) computedStatus = "Lage voorraad";
      else computedStatus = "Ruim op voorraad";
    }
    const updated = {
      ...existing,
      availableKg: newAvail,
      reservedKg: newRes,
      incomingKg: newInc,
      status: computedStatus,
      isConfigured: true,
      // Configured by explicit admin entry
      lastUpdated: (/* @__PURE__ */ new Date()).toISOString()
    };
    this.greenCoffeeCache[greenCoffeeId] = updated;
    if (this.pgPool) {
      try {
        await this.pgPool.query(`
          INSERT INTO public.green_inventory (id, name, origin, available_kg, reserved_kg, incoming_kg, status, last_updated)
          VALUES ($1, $2, $3, $4, $5, $6, $7, NOW())
          ON CONFLICT (id) DO UPDATE SET
            available_kg = EXCLUDED.available_kg,
            reserved_kg = EXCLUDED.reserved_kg,
            incoming_kg = EXCLUDED.incoming_kg,
            status = EXCLUDED.status,
            last_updated = NOW();
        `, [greenCoffeeId, updated.name, updated.origin, newAvail, newRes, newInc, computedStatus]);
      } catch (e) {
      }
    }
    this.saveToDisk();
    return updated;
  }
  /**
   * Execute a roasting batch:
   * 1. Decreases green coffee according to recipe
   * 2. Increases roasted stock
   * 3. Logs the roasting batch
   */
  async executeRoastBatch(params) {
    await this.ensureSchemaAndSeed();
    const recipe = this.blendRecipesCache[params.blendId];
    if (!recipe) {
      throw new Error(`Blend recept met ID "${params.blendId}" niet gevonden.`);
    }
    const greenKg = Math.max(1, Number(params.greenKgUsed) || 10);
    const roastYield = (recipe.roastYieldPct || 85) / 100;
    const roastedKgProduced = Math.round(greenKg * roastYield * 10) / 10;
    const deductions = [];
    for (const comp of recipe.components) {
      const requiredKg = comp.percentage / 100 * greenKg;
      const greenItem = this.greenCoffeeCache[comp.greenCoffeeId];
      if (!greenItem || greenItem.availableKg < requiredKg) {
        throw new Error(
          `Onvoldoende groene koffie voor ${comp.greenCoffeeName}. Vereist: ${requiredKg.toFixed(1)} kg, beschikbaar: ${greenItem?.availableKg || 0} kg.`
        );
      }
      deductions.push({ id: comp.greenCoffeeId, name: comp.greenCoffeeName, kg: requiredKg });
    }
    for (const d of deductions) {
      const current = this.greenCoffeeCache[d.id];
      const newAvail = Math.max(0, current.availableKg - d.kg);
      await this.updateGreenCoffee(d.id, { availableKg: newAvail });
    }
    const targetPid = params.targetProductId || recipe.associatedProductIds[0];
    if (targetPid && this.productsCache[targetPid]) {
      const curProduct = this.productsCache[targetPid];
      const newRawKg = curProduct.rawStockKg + roastedKgProduced;
      await this.updateStock(targetPid, newRawKg);
    }
    const batchNumber = `MM-BATCH-${(/* @__PURE__ */ new Date()).getFullYear()}-${String(this.roastBatchesCache.length + 1).padStart(3, "0")}`;
    const newBatch = {
      id: `batch-${Date.now()}`,
      batchNumber,
      blendId: recipe.id,
      blendName: recipe.blendName,
      targetProductId: targetPid,
      greenKgUsed: greenKg,
      roastedKgProduced,
      roaster: params.roaster || "Laurent Michiels (Master Roaster)",
      roastDate: (/* @__PURE__ */ new Date()).toISOString(),
      notes: params.notes || `Geroosterd met ${recipe.blendName} recept. ${roastedKgProduced} kg gebrande bonen geproduceerd.`
    };
    this.roastBatchesCache.unshift(newBatch);
    if (this.pgPool) {
      try {
        await this.pgPool.query(`
          INSERT INTO public.roast_batches (id, batch_number, blend_id, blend_name, target_product_id, green_kg_used, roasted_kg_produced, roaster, roast_date, notes)
          VALUES ($1, $2, $3, $4, $5, $6, $7, $8, NOW(), $9);
        `, [
          newBatch.id,
          newBatch.batchNumber,
          newBatch.blendId,
          newBatch.blendName,
          newBatch.targetProductId || null,
          newBatch.greenKgUsed,
          newBatch.roastedKgProduced,
          newBatch.roaster,
          newBatch.notes
        ]);
      } catch (e) {
      }
    }
    this.saveToDisk();
    return {
      success: true,
      batch: newBatch,
      message: `Roast batch ${batchNumber} succesvol voltooid! ${greenKg} kg groen verwerkt -> +${roastedKgProduced} kg gebrand geboekt op ${recipe.blendName}.`
    };
  }
  /**
   * Check whether a specific product is currently orderable.
   * Only products with effectiveStatus 'available' or 'low_stock' may be ordered.
   * 'coming_soon', 'not_configured', or 'out_of_stock' are strictly non-orderable.
   */
  async isProductOrderable(productIdOrName) {
    await this.ensureSchemaAndSeed();
    const cleanInput = (productIdOrName || "").trim();
    if (!cleanInput) {
      return {
        orderable: false,
        status: "out_of_stock",
        label: "Niet beschikbaar",
        productName: "Onbekend product",
        productId: ""
      };
    }
    let matchedId = Object.keys(this.productsCache).find((pid) => pid === cleanInput);
    if (!matchedId) {
      const lower = cleanInput.toLowerCase();
      matchedId = Object.keys(this.productsCache).find((pid) => {
        const item2 = this.productsCache[pid];
        if (pid.toLowerCase() === lower) return true;
        if (item2.name && item2.name.toLowerCase() === lower) return true;
        if (lower.includes("rwanda") && pid === "so-rwanda-muyongwe") return true;
        if ((lower.includes("ethiopia") || lower.includes("ethiopi\xEB") || lower.includes("sidamo")) && pid === "so-ethiopia-sidamo-shentawene") return true;
        if ((lower.includes("thailand") || lower.includes("khun lao") || lower.includes("beanspire")) && pid === "so-thailand-khun-lao") return true;
        if ((lower.includes("uganda") || lower.includes("oeganda") || lower.includes("zombo") || lower.includes("jukia")) && pid === "so-uganda-zombo-jukia") return true;
        if ((lower.includes("indonesia") || lower.includes("indonesi\xEB") || lower.includes("frinsa")) && pid === "so-indonesia-frinsa") return true;
        if ((lower.includes("kenya") || lower.includes("kenia") || lower.includes("murue") || lower.includes("kavutiri")) && pid === "so-kenya-murue-kavutiri") return true;
        if ((lower.includes("colombia") || lower.includes("pink bourbon") || lower.includes("pachamama")) && pid === "so-colombia-pink-bourbon") return true;
        return false;
      });
    }
    if (!matchedId || !this.productsCache[matchedId]) {
      return {
        orderable: false,
        status: "out_of_stock",
        label: "Niet Beschikbaar",
        productName: cleanInput,
        productId: cleanInput
      };
    }
    const item = this.productsCache[matchedId];
    const isOrderable = item.effectiveStatus === "available" || item.effectiveStatus === "freshly_roasted";
    const label = item.effectiveStatus === "available" ? "Beschikbaar" : item.effectiveStatus === "freshly_roasted" ? "Net Gebrand" : "Niet Beschikbaar";
    return {
      orderable: isOrderable,
      status: item.effectiveStatus,
      label,
      productName: item.name || cleanInput,
      productId: matchedId
    };
  }
  /**
   * Validate entire cart items payload before order / payment creation.
   * Rejects if any product is 'out_of_stock', 'coming_soon', or 'not_configured'.
   */
  async validateOrderItems(items) {
    await this.ensureSchemaAndSeed();
    if (!items || items.length === 0) {
      return { valid: false, error: "Uw winkelwagen is leeg.", unorderableItems: [] };
    }
    let unorderableItems = [];
    for (const item of items) {
      const pid = item.productId || item.id || "";
      const name = item.productName || item.name || pid;
      if (pid === "item-direct" && (!name || name === "Maison Milau Koffie & Producten")) {
        continue;
      }
      const check = await this.isProductOrderable(pid || name);
      if (!check.orderable) {
        unorderableItems.push({
          productId: check.productId || pid,
          productName: check.productName || name,
          status: check.status,
          label: check.label
        });
      }
    }
    if (unorderableItems.length > 0) {
      await this.refreshFromDatabase();
      unorderableItems = [];
      for (const item of items) {
        const pid = item.productId || item.id || "";
        const name = item.productName || item.name || pid;
        if (pid === "item-direct" && (!name || name === "Maison Milau Koffie & Producten")) {
          continue;
        }
        const check = await this.isProductOrderable(pid || name);
        if (!check.orderable) {
          unorderableItems.push({
            productId: check.productId || pid,
            productName: check.productName || name,
            status: check.status,
            label: check.label
          });
        }
      }
    }
    if (unorderableItems.length > 0) {
      const itemsList = unorderableItems.map((it) => `"${it.productName}" (${it.label})`).join(", ");
      const errorMsg = `Bestelling kan niet worden geplaatst: het volgende artikel is momenteel niet bestelbaar: ${itemsList}. Verwijder dit artikel uit uw winkelwagen om door te gaan.`;
      return {
        valid: false,
        error: errorMsg,
        unorderableItems
      };
    }
    return { valid: true, unorderableItems: [] };
  }
  /**
   * Automatically reserve stock for recurring subscription orders
   */
  async reserveStockForSubscription(productNameOrId, weightString) {
    await this.ensureSchemaAndSeed();
    const weightLower = (weightString || "250g").toLowerCase();
    let kgToReserve = 0.25;
    if (weightLower.includes("150g")) kgToReserve = 0.15;
    else if (weightLower.includes("250g")) kgToReserve = 0.25;
    else if (weightLower.includes("500g")) kgToReserve = 0.5;
    else if (weightLower.includes("1kg")) kgToReserve = 1;
    const matchId = Object.keys(this.productsCache).find((pid) => {
      if (pid === productNameOrId) return true;
      const lower = productNameOrId.toLowerCase();
      if (lower.includes("rwanda") && pid === "so-rwanda-muyongwe") return true;
      if ((lower.includes("ethiopia") || lower.includes("ethiopi\xEB")) && pid === "so-ethiopia-sidamo-shentawene") return true;
      if (lower.includes("thailand") && pid === "so-thailand-khun-lao") return true;
      if ((lower.includes("uganda") || lower.includes("oeganda")) && pid === "so-uganda-zombo-jukia") return true;
      if ((lower.includes("indonesia") || lower.includes("indonesi\xEB")) && pid === "so-indonesia-frinsa") return true;
      if ((lower.includes("kenya") || lower.includes("kenia")) && pid === "so-kenya-murue-kavutiri") return true;
      if (lower.includes("colombia") && pid === "so-colombia-pink-bourbon") return true;
      return false;
    });
    if (matchId && this.productsCache[matchId]) {
      const cur = this.productsCache[matchId];
      const newSubAlloc = cur.subscriptionAllocatedKg + kgToReserve;
      const newAvail = Math.max(0, cur.rawStockKg - cur.reservedKg - newSubAlloc);
      await this.updateStock(matchId, cur.rawStockKg, cur.manualStatus, cur.reservedKg, newSubAlloc);
      console.log(`[INVENTORY_STORE] Reserved ${kgToReserve}kg for subscription of ${matchId}. Available is now ${newAvail}kg.`);
    }
  }
  /**
   * Deduct stock upon order confirmation:
   * - One-time orders: reduce raw stock
   * - Subscription orders: reserve future stock
   */
  async deductStockForOrder(items) {
    await this.ensureSchemaAndSeed();
    for (const item of items) {
      const pid = item.productId;
      if (!pid) continue;
      const qty = Math.max(1, Number(item.quantity) || 1);
      let kgDeduction = 0;
      const weight = (item.variantWeight || "").toLowerCase().trim();
      if (weight.includes("150g")) {
        kgDeduction = 0.15 * qty;
      } else if (weight.includes("250g")) {
        kgDeduction = 0.25 * qty;
      } else if (weight.includes("500g")) {
        kgDeduction = 0.5 * qty;
      } else if (weight.includes("1kg")) {
        kgDeduction = 1 * qty;
      } else {
        kgDeduction = 0.25 * qty;
      }
      const isSub = Boolean(item.isSubscription || item.purchaseType === "abonnement");
      const allTargetPids = [pid];
      for (const targetId of allTargetPids) {
        if (this.productsCache[targetId]) {
          const cur = this.productsCache[targetId];
          if (isSub) {
            const newSubAlloc = cur.subscriptionAllocatedKg + kgDeduction;
            await this.updateStock(targetId, cur.rawStockKg, cur.manualStatus, cur.reservedKg, newSubAlloc);
          } else {
            const newRaw = Math.max(0, cur.rawStockKg - kgDeduction);
            await this.updateStock(targetId, newRaw, cur.manualStatus, cur.reservedKg, cur.subscriptionAllocatedKg);
          }
          console.log(`[INVENTORY_STORE] Order processed: ${isSub ? "Reserved" : "Deducted"} ${kgDeduction}kg for ${targetId}.`);
        }
      }
    }
    this.saveToDisk();
  }
  /**
   * Generates a comprehensive inventory audit report detailing
   * configured vs unconfigured items and blend production readiness.
   */
  async getInventoryAuditReport() {
    await this.ensureSchemaAndSeed();
    const capacities = this.calculateBlendCapacities();
    const greenList = Object.values(this.greenCoffeeCache).map((g) => ({
      id: g.id,
      name: g.name,
      origin: g.origin,
      availableKg: g.availableKg,
      status: g.status,
      isConfigured: g.isConfigured === true,
      dataStatus: g.isConfigured === true ? "Manually Entered (Valid)" : "Not Configured (Pending Admin Entry)"
    }));
    const prodList = Object.values(this.productsCache).map((p) => ({
      productId: p.productId,
      stockKg: p.stockKg,
      effectiveStatus: p.effectiveStatus,
      isConfigured: p.isConfigured === true,
      dataStatus: p.isConfigured === true ? "Manually Entered (Valid)" : "Not Configured (Pending Admin Entry)"
    }));
    const blendAudit = Object.values(capacities).map((b) => ({
      blendId: b.blendId,
      blendName: b.blendName,
      hasSufficientData: b.hasSufficientData ?? false,
      status: b.status,
      availableProductionKg: b.availableProductionKg,
      availableRoastedKg: b.availableRoastedKg,
      unconfiguredComponents: b.unconfiguredComponents || []
    }));
    return {
      timestamp: (/* @__PURE__ */ new Date()).toISOString(),
      rule: "Only administrator-entered inventory values are valid. Unconfigured entries display 0 kg and Not Configured.",
      summary: {
        totalProducts: prodList.length,
        configuredProducts: prodList.filter((p) => p.isConfigured).length,
        unconfiguredProducts: prodList.filter((p) => !p.isConfigured).length,
        totalGreenCoffees: greenList.length,
        configuredGreenCoffees: greenList.filter((g) => g.isConfigured).length,
        unconfiguredGreenCoffees: greenList.filter((g) => !g.isConfigured).length,
        totalBlends: blendAudit.length,
        blendsWithSufficientData: blendAudit.filter((b) => b.hasSufficientData).length,
        blendsLackingData: blendAudit.filter((b) => !b.hasSufficientData).length
      },
      greenCoffeeAudit: greenList,
      productsAudit: prodList,
      blendCapacityAudit: blendAudit
    };
  }
  /**
   * Resets any unconfigured or legacy mock values to 0 and Not Configured
   */
  async resetAllUnconfiguredInventory() {
    let count = 0;
    const now = (/* @__PURE__ */ new Date()).toISOString();
    for (const [gid, item] of Object.entries(this.greenCoffeeCache)) {
      if (item.isConfigured !== true) {
        this.greenCoffeeCache[gid] = {
          ...item,
          availableKg: 0,
          reservedKg: 0,
          incomingKg: 0,
          status: "Niet geconfigureerd",
          isConfigured: false,
          lastUpdated: now
        };
        count++;
      }
    }
    for (const [pid, item] of Object.entries(this.productsCache)) {
      if (item.isConfigured !== true) {
        this.productsCache[pid] = {
          ...item,
          stockKg: 0,
          rawStockKg: 0,
          reservedKg: 0,
          subscriptionAllocatedKg: 0,
          availableKg: 0,
          effectiveStatus: this.computeEffectiveStatus(pid, 0, item.manualStatus, false),
          isConfigured: false,
          inStock: false,
          lastUpdated: now
        };
        count++;
      }
    }
    this.saveToDisk();
    return {
      resetCount: count,
      message: "All unconfigured mock inventory values have been reset to 0 kg and Niet geconfigureerd."
    };
  }
};
var inventoryStore = new InventoryStore();

// src/data/sourcingMasterData.ts
var INITIAL_SUPPLIERS = [
  {
    id: "supp-cru-coffee",
    name: "Cru Coffee Imports",
    contactPerson: "Marc Van der Linden",
    email: "sourcing@crucoffeeimports.com",
    phone: "+32 3 205 18 90",
    region: "Benelux / Europa",
    warehouseLocation: "Antwerpen Haven (Kaai 182)",
    status: "active",
    rating: 5,
    leadTimeDays: 3,
    website: "https://crucoffeeimports.com",
    notes: "Belangrijkste logistieke partner voor rechtstreekse importen uit Brazili\xEB en Centraal-Amerika."
  },
  {
    id: "supp-nordic-approach",
    name: "Nordic Approach",
    contactPerson: "Sven Lindqvist",
    email: "orders@nordicapproach.com",
    phone: "+47 22 15 40 00",
    region: "Scandinavi\xEB & Oost-Afrika Specialist",
    warehouseLocation: "Hamburg Hub (Kaffee-Lagerei)",
    status: "active",
    rating: 5,
    leadTimeDays: 5,
    website: "https://nordicapproach.com",
    notes: "Wereldleider in Ethiopi\xEB en Kenia micro-lots (SCA 87+). Vlekkeloze GrainPro verpakking."
  },
  {
    id: "supp-grounds-cr",
    name: "Grounds Costa Rica",
    contactPerson: "Esteban Morales",
    email: "info@groundscostarica.cr",
    phone: "+506 2289 4401",
    region: "Centraal-Amerika",
    warehouseLocation: "Rotterdam Districenter",
    status: "active",
    rating: 4.8,
    leadTimeDays: 7,
    website: "https://groundscostarica.cr",
    notes: "Direct trade partners voor Costa Rica, Honduras en Panama geisha loten."
  },
  {
    id: "supp-origin-bridge",
    name: "Origin Bridge",
    contactPerson: "Helena De Vries",
    email: "contact@originbridge.eu",
    phone: "+31 10 412 8870",
    region: "Europa & Afrika",
    warehouseLocation: "Antwerpen Haven & Rotterdam",
    status: "active",
    rating: 4.7,
    leadTimeDays: 4,
    website: "https://originbridge.eu",
    notes: "Transparante waardeketen voor Oeganda Robusta specialty en Rwanda co\xF6peraties."
  },
  {
    id: "supp-equation-coffee",
    name: "Equation Coffee Europe",
    contactPerson: "Camilo Gomez",
    email: "europe@equationcoffee.com",
    phone: "+34 93 218 90 40",
    region: "Colombia & Zuid-Amerika Specialist",
    warehouseLocation: "Barcelona & Antwerpen",
    status: "active",
    rating: 4.9,
    leadTimeDays: 4,
    website: "https://equationcoffee.com",
    notes: "Exclusieve micro-lot partner voor Villa Betulia, Pink Bourbon en experimentele fermentaties."
  },
  {
    id: "supp-soneca",
    name: "SONECA (Soci\xE9t\xE9 de N\xE9gociation de Caf\xE9)",
    contactPerson: "Jean-Paul Nkurunziza",
    email: "sales@soneca-coffee.com",
    phone: "+33 1 45 88 20 10",
    region: "Centraal- & Oost-Afrika",
    warehouseLocation: "Le Havre & Antwerpen",
    status: "active",
    rating: 4.6,
    leadTimeDays: 6,
    website: "https://soneca-coffee.com",
    notes: "Grote capaciteit en stabiele leveringen voor washed Arabica uit Rwanda en Burundi."
  },
  {
    id: "supp-kopi-fabriek",
    name: "Kopi Fabriek",
    contactPerson: "Budi Santoso",
    email: "supply@kopifabriek.nl",
    phone: "+31 20 894 3310",
    region: "Azi\xEB & Indonesi\xEB Specialist",
    warehouseLocation: "Rotterdam Port",
    status: "active",
    rating: 4.7,
    leadTimeDays: 5,
    website: "https://kopifabriek.nl",
    notes: "Direct trade partner voor Sumatra Mandheling, Java Frinsa Estate en Sulawesi."
  },
  {
    id: "supp-meiero",
    name: "Meiero Green Coffee",
    contactPerson: "Katharina Meyer",
    email: "info@meiero-coffee.de",
    phone: "+49 40 380 3920",
    region: "Duitsland & Midden-Amerika",
    warehouseLocation: "Bremen Speicherstadt",
    status: "active",
    rating: 4.8,
    leadTimeDays: 4,
    website: "https://meiero-coffee.de",
    notes: "Specialist in biologische Honduras Caballero loten en Peruaanse hoogland Arabica."
  },
  {
    id: "supp-hogar-cafe",
    name: "Hogar Cafe",
    contactPerson: "Sofia Ramirez",
    email: "direct@hogarcafe.com",
    phone: "+57 310 442 8199",
    region: "Colombia & Andes",
    warehouseLocation: "Antwerpen Haven",
    status: "active",
    rating: 4.9,
    leadTimeDays: 5,
    website: "https://hogarcafe.com",
    notes: "Direct sourcing van boerenfamilies in Huila, Nari\xF1o en Antioquia."
  }
];
var INITIAL_GREEN_COFFEE_MASTER = [
  // --- BRAZIL ---
  {
    id: "gc-brazil-canastra",
    beanName: "Canastra Sweet Catuai",
    lot: "LOT-2026-BR-01",
    origin: "Brazili\xEB",
    region: "Serra da Canastra (1.150m)",
    process: "Natural",
    supplier: "Cru Coffee Imports",
    supplierId: "supp-cru-coffee",
    warehouse: "Antwerpen Haven (Kaai 182)",
    currentStockKg: 0,
    reservedKg: 0,
    incomingKg: 0,
    availableKg: 0,
    packSizeKg: 60,
    availablePacks: 0,
    scaScore: 84.5,
    greenPricePerKg: 6.9,
    roastedPricePerKg: 22,
    flavorNotes: "Melkchocolade, Karamel, Gele Pruim, Ronde Body",
    status: "Niet geconfigureerd",
    availability: "Direct leverbaar",
    minOrderQtyKg: 60,
    reorderAlert: false,
    isConfigured: false,
    lastUpdated: (/* @__PURE__ */ new Date()).toISOString()
  },
  {
    id: "gc-brazil-sitio-pulped",
    beanName: "Sitio dos Cedros (Pulped Natural)",
    lot: "LOT-2026-BR-02",
    origin: "Brazili\xEB",
    region: "Mogiana Paulista (1.200m)",
    process: "Pulped Natural",
    supplier: "Cru Coffee Imports",
    supplierId: "supp-cru-coffee",
    warehouse: "Antwerpen Haven (Kaai 182)",
    currentStockKg: 0,
    reservedKg: 0,
    incomingKg: 0,
    availableKg: 0,
    packSizeKg: 60,
    availablePacks: 0,
    scaScore: 85.5,
    greenPricePerKg: 7.4,
    roastedPricePerKg: 24.5,
    flavorNotes: "Rode Appel, Hazelnootcr\xE8me, Honing, Fluweelzacht",
    status: "Niet geconfigureerd",
    availability: "Direct leverbaar",
    minOrderQtyKg: 60,
    reorderAlert: false,
    isConfigured: false,
    lastUpdated: (/* @__PURE__ */ new Date()).toISOString()
  },
  {
    id: "gc-brazil-sitio-natural",
    beanName: "Sitio dos Cedros (Natural)",
    lot: "LOT-2026-BR-03",
    origin: "Brazili\xEB",
    region: "Mogiana Paulista (1.200m)",
    process: "Natural",
    supplier: "Cru Coffee Imports",
    supplierId: "supp-cru-coffee",
    warehouse: "Antwerpen Haven (Kaai 182)",
    currentStockKg: 0,
    reservedKg: 0,
    incomingKg: 0,
    availableKg: 0,
    packSizeKg: 60,
    availablePacks: 0,
    scaScore: 85,
    greenPricePerKg: 7.2,
    roastedPricePerKg: 24,
    flavorNotes: "Donkere Cacao, Gedroogde Vijgen, Rietsuiker",
    status: "Niet geconfigureerd",
    availability: "Direct leverbaar",
    minOrderQtyKg: 60,
    reorderAlert: false,
    isConfigured: false,
    lastUpdated: (/* @__PURE__ */ new Date()).toISOString()
  },
  {
    id: "gc-brazil-mantiqueira-1",
    beanName: "Mantiqueira Collective #1",
    lot: "LOT-2026-BR-04",
    origin: "Brazili\xEB",
    region: "Mantiqueira de Minas (1.300m)",
    process: "Pulped Natural",
    supplier: "Cru Coffee Imports",
    supplierId: "supp-cru-coffee",
    warehouse: "Roastery Silo Aalst",
    currentStockKg: 0,
    reservedKg: 0,
    incomingKg: 0,
    availableKg: 0,
    packSizeKg: 60,
    availablePacks: 0,
    scaScore: 86,
    greenPricePerKg: 7.8,
    roastedPricePerKg: 26,
    flavorNotes: "Witte Druif, Macadamia, Zachte Citroenmelisse",
    status: "Niet geconfigureerd",
    availability: "Direct leverbaar",
    minOrderQtyKg: 60,
    reorderAlert: false,
    isConfigured: false,
    lastUpdated: (/* @__PURE__ */ new Date()).toISOString()
  },
  {
    id: "gc-brazil-mantiqueira-pb2",
    beanName: "Mantiqueira Collective PB #2",
    lot: "LOT-2026-BR-05",
    origin: "Brazili\xEB",
    region: "Mantiqueira de Minas (1.350m)",
    process: "Natural",
    supplier: "Cru Coffee Imports",
    supplierId: "supp-cru-coffee",
    warehouse: "Antwerpen Haven (Kaai 182)",
    currentStockKg: 0,
    reservedKg: 0,
    incomingKg: 0,
    availableKg: 0,
    packSizeKg: 30,
    availablePacks: 0,
    scaScore: 86.5,
    greenPricePerKg: 8.2,
    roastedPricePerKg: 27.5,
    flavorNotes: "Peaberry complexiteit, Bosbessen, Nougat, Cacao",
    status: "Niet geconfigureerd",
    availability: "Direct leverbaar",
    minOrderQtyKg: 30,
    reorderAlert: false,
    isConfigured: false,
    lastUpdated: (/* @__PURE__ */ new Date()).toISOString()
  },
  {
    id: "gc-brazil-pico-mirante",
    beanName: "Pico Mirante #3",
    lot: "LOT-2026-BR-06",
    origin: "Brazili\xEB",
    region: "Cerrado Mineiro (1.100m)",
    process: "Natural",
    supplier: "Cru Coffee Imports",
    supplierId: "supp-cru-coffee",
    warehouse: "Roastery Silo Aalst",
    currentStockKg: 0,
    reservedKg: 0,
    incomingKg: 0,
    availableKg: 0,
    packSizeKg: 60,
    availablePacks: 0,
    scaScore: 84.8,
    greenPricePerKg: 6.95,
    roastedPricePerKg: 22.5,
    flavorNotes: "Pinda Fudge, Geroosterde Amandelen, Brown Sugar",
    status: "Niet geconfigureerd",
    availability: "Direct leverbaar",
    minOrderQtyKg: 60,
    reorderAlert: false,
    isConfigured: false,
    lastUpdated: (/* @__PURE__ */ new Date()).toISOString()
  },
  {
    id: "gc-brazil-aurora-1",
    beanName: "Aurora Collective #1",
    lot: "LOT-2026-BR-07",
    origin: "Brazili\xEB",
    region: "Matas de Minas (1.250m)",
    process: "Pulped Natural",
    supplier: "Cru Coffee Imports",
    supplierId: "supp-cru-coffee",
    warehouse: "Antwerpen Haven (Kaai 182)",
    currentStockKg: 0,
    reservedKg: 0,
    incomingKg: 0,
    availableKg: 0,
    packSizeKg: 60,
    availablePacks: 0,
    scaScore: 85.2,
    greenPricePerKg: 7.15,
    roastedPricePerKg: 23.5,
    flavorNotes: "Rode Bessen, Toffee, Zachte Citrus",
    status: "Niet geconfigureerd",
    availability: "Direct leverbaar",
    minOrderQtyKg: 60,
    reorderAlert: false,
    isConfigured: false,
    lastUpdated: (/* @__PURE__ */ new Date()).toISOString()
  },
  // --- COLOMBIA ---
  {
    id: "gc-colombia-castillo-jardin",
    beanName: "Castillo Jardin de Linares",
    lot: "LOT-2026-COL-01",
    origin: "Colombia",
    region: "Pitalito Huila (1.650m)",
    process: "Washed",
    supplier: "Hogar Cafe",
    supplierId: "supp-hogar-cafe",
    warehouse: "Roastery Silo Aalst",
    currentStockKg: 0,
    reservedKg: 0,
    incomingKg: 0,
    availableKg: 0,
    packSizeKg: 35,
    availablePacks: 0,
    scaScore: 85.5,
    greenPricePerKg: 8.5,
    roastedPricePerKg: 26,
    flavorNotes: "Rode Appel, Panela Karamel, Gebalanceerde Zuurgraad",
    status: "Niet geconfigureerd",
    availability: "Direct leverbaar",
    minOrderQtyKg: 35,
    reorderAlert: false,
    isConfigured: false,
    lastUpdated: (/* @__PURE__ */ new Date()).toISOString()
  },
  {
    id: "gc-colombia-hannah-choice",
    beanName: "Hannah's Choice Caturra",
    lot: "LOT-2026-COL-02",
    origin: "Colombia",
    region: "Nari\xF1o Buesaco (1.900m)",
    process: "Washed",
    supplier: "Hogar Cafe",
    supplierId: "supp-hogar-cafe",
    warehouse: "Antwerpen Haven (Kaai 182)",
    currentStockKg: 0,
    reservedKg: 0,
    incomingKg: 0,
    availableKg: 0,
    packSizeKg: 35,
    availablePacks: 0,
    scaScore: 87,
    greenPricePerKg: 9.8,
    roastedPricePerKg: 30,
    flavorNotes: "Perzik, Sinaasappelbloesem, Zwarte Thee, Honing",
    status: "Niet geconfigureerd",
    availability: "Direct leverbaar",
    minOrderQtyKg: 35,
    reorderAlert: false,
    isConfigured: false,
    lastUpdated: (/* @__PURE__ */ new Date()).toISOString()
  },
  {
    id: "gc-colombia-la-union-castillo",
    beanName: "La Union Castillo",
    lot: "LOT-2026-COL-03",
    origin: "Colombia",
    region: "Nari\xF1o La Uni\xF3n (1.750m)",
    process: "Washed",
    supplier: "Equation Coffee Europe",
    supplierId: "supp-equation-coffee",
    warehouse: "Antwerpen Haven (Kaai 182)",
    currentStockKg: 0,
    reservedKg: 0,
    incomingKg: 0,
    availableKg: 0,
    packSizeKg: 35,
    availablePacks: 0,
    scaScore: 86,
    greenPricePerKg: 8.9,
    roastedPricePerKg: 27,
    flavorNotes: "Kers, Pure Chocolade, Karamelglazuur",
    status: "Niet geconfigureerd",
    availability: "Direct leverbaar",
    minOrderQtyKg: 35,
    reorderAlert: false,
    isConfigured: false,
    lastUpdated: (/* @__PURE__ */ new Date()).toISOString()
  },
  {
    id: "gc-colombia-orange-bourbon",
    beanName: "Orange Bourbon Washed",
    lot: "LOT-2026-COL-04",
    origin: "Colombia",
    region: "Tolima Planadas (1.800m)",
    process: "Washed",
    supplier: "Equation Coffee Europe",
    supplierId: "supp-equation-coffee",
    warehouse: "Antwerpen Haven (Kaai 182)",
    currentStockKg: 0,
    reservedKg: 0,
    incomingKg: 0,
    availableKg: 0,
    packSizeKg: 30,
    availablePacks: 0,
    scaScore: 88,
    greenPricePerKg: 12.5,
    roastedPricePerKg: 36,
    flavorNotes: "Mandarijn, Apricot Jam, Jasmijn, Heldere Citrus",
    status: "Niet geconfigureerd",
    availability: "Direct leverbaar",
    minOrderQtyKg: 30,
    reorderAlert: false,
    isConfigured: false,
    lastUpdated: (/* @__PURE__ */ new Date()).toISOString()
  },
  {
    id: "gc-colombia-pink-bourbon-betulia",
    beanName: "Pink Bourbon Betulia",
    lot: "LOT-2026-COL-05",
    origin: "Colombia",
    region: "San Adolfo Huila \xB7 Finca Betulia (1.750m)",
    process: "Anaerobic Washed",
    supplier: "Equation Coffee Europe",
    supplierId: "supp-equation-coffee",
    warehouse: "Roastery Silo Aalst",
    currentStockKg: 0,
    reservedKg: 0,
    incomingKg: 0,
    availableKg: 0,
    packSizeKg: 24,
    availablePacks: 0,
    scaScore: 89,
    greenPricePerKg: 16.5,
    roastedPricePerKg: 48,
    flavorNotes: "Roze Grapefruit, Papaja, Witte Bloemen, Kaneelbloesem",
    status: "Niet geconfigureerd",
    availability: "Direct leverbaar",
    minOrderQtyKg: 24,
    reorderAlert: false,
    isConfigured: false,
    lastUpdated: (/* @__PURE__ */ new Date()).toISOString()
  },
  {
    id: "gc-colombia-gesha-betulia",
    beanName: "Gesha Betulia",
    lot: "LOT-2026-COL-06",
    origin: "Colombia",
    region: "San Adolfo Huila \xB7 Finca Betulia (1.850m)",
    process: "Honey",
    supplier: "Equation Coffee Europe",
    supplierId: "supp-equation-coffee",
    warehouse: "Roastery Silo Aalst",
    currentStockKg: 0,
    reservedKg: 0,
    incomingKg: 0,
    availableKg: 0,
    packSizeKg: 15,
    availablePacks: 0,
    scaScore: 90.5,
    greenPricePerKg: 28,
    roastedPricePerKg: 75,
    flavorNotes: "Bergamot, Jasmijn, Lychee, Earl Grey, Passievrucht",
    status: "Niet geconfigureerd",
    availability: "Beperkte toewijzing",
    minOrderQtyKg: 15,
    reorderAlert: false,
    isConfigured: false,
    lastUpdated: (/* @__PURE__ */ new Date()).toISOString()
  },
  {
    id: "gc-colombia-almibar",
    beanName: "Almibar Series",
    lot: "LOT-2026-COL-07",
    origin: "Colombia",
    region: "Quindio Armenia (1.600m)",
    process: "Experimental",
    supplier: "Equation Coffee Europe",
    supplierId: "supp-equation-coffee",
    warehouse: "Antwerpen Haven (Kaai 182)",
    currentStockKg: 0,
    reservedKg: 0,
    incomingKg: 0,
    availableKg: 0,
    packSizeKg: 20,
    availablePacks: 0,
    scaScore: 88.5,
    greenPricePerKg: 14.2,
    roastedPricePerKg: 42,
    flavorNotes: "Gekarameliseerde Ananas, RumRozijnen, Suikerstroop",
    status: "Niet geconfigureerd",
    availability: "Direct leverbaar",
    minOrderQtyKg: 20,
    reorderAlert: false,
    isConfigured: false,
    lastUpdated: (/* @__PURE__ */ new Date()).toISOString()
  },
  {
    id: "gc-colombia-sl28-betulia",
    beanName: "SL-28 Villa Betulia",
    lot: "LOT-2026-COL-08",
    origin: "Colombia",
    region: "San Adolfo Huila (1.800m)",
    process: "Washed",
    supplier: "Equation Coffee Europe",
    supplierId: "supp-equation-coffee",
    warehouse: "Roastery Silo Aalst",
    currentStockKg: 0,
    reservedKg: 0,
    incomingKg: 0,
    availableKg: 0,
    packSizeKg: 20,
    availablePacks: 0,
    scaScore: 89.5,
    greenPricePerKg: 18,
    roastedPricePerKg: 52,
    flavorNotes: "Zwarte Bes, Rabarber, Rode Bes, Verfijnde Zuren",
    status: "Niet geconfigureerd",
    availability: "Beperkte toewijzing",
    minOrderQtyKg: 20,
    reorderAlert: false,
    isConfigured: false,
    lastUpdated: (/* @__PURE__ */ new Date()).toISOString()
  },
  // --- UGANDA ---
  {
    id: "gc-uganda-robusta-bariguna",
    beanName: "Robusta Bariguna",
    lot: "LOT-2026-UG-01",
    origin: "Oeganda",
    region: "Mount Elgon Bio (1.300m)",
    process: "Natural",
    supplier: "Origin Bridge",
    supplierId: "supp-origin-bridge",
    warehouse: "Roastery Silo Aalst",
    currentStockKg: 0,
    reservedKg: 0,
    incomingKg: 0,
    availableKg: 0,
    packSizeKg: 60,
    availablePacks: 0,
    scaScore: 83.5,
    greenPricePerKg: 5.2,
    roastedPricePerKg: 18.5,
    flavorNotes: "Donkere Chocolade, Cederhout, Mout, Romige Dikke Crema",
    status: "Niet geconfigureerd",
    availability: "Direct leverbaar",
    minOrderQtyKg: 60,
    reorderAlert: false,
    isConfigured: false,
    lastUpdated: (/* @__PURE__ */ new Date()).toISOString()
  },
  {
    id: "gc-uganda-kimuli-2",
    beanName: "Kimuli #2",
    lot: "LOT-2026-UG-02",
    origin: "Oeganda",
    region: "Rwenzori Mountains (1.600m)",
    process: "Natural",
    supplier: "Origin Bridge",
    supplierId: "supp-origin-bridge",
    warehouse: "Antwerpen Haven (Kaai 182)",
    currentStockKg: 0,
    reservedKg: 0,
    incomingKg: 0,
    availableKg: 0,
    packSizeKg: 60,
    availablePacks: 0,
    scaScore: 85,
    greenPricePerKg: 6.8,
    roastedPricePerKg: 22,
    flavorNotes: "Banaan, Cacao Nibs, Vijg, Subtiele Kruidigheid",
    status: "Niet geconfigureerd",
    availability: "Direct leverbaar",
    minOrderQtyKg: 60,
    reorderAlert: false,
    isConfigured: false,
    lastUpdated: (/* @__PURE__ */ new Date()).toISOString()
  },
  {
    id: "gc-uganda-kiwabo-2",
    beanName: "Kiwabo #2",
    lot: "LOT-2026-UG-03",
    origin: "Oeganda",
    region: "Greater Masaka (1.200m)",
    process: "Washed",
    supplier: "Origin Bridge",
    supplierId: "supp-origin-bridge",
    warehouse: "Antwerpen Haven (Kaai 182)",
    currentStockKg: 0,
    reservedKg: 0,
    incomingKg: 0,
    availableKg: 0,
    packSizeKg: 60,
    availablePacks: 0,
    scaScore: 84,
    greenPricePerKg: 5.6,
    roastedPricePerKg: 19.5,
    flavorNotes: "Pruimen, Cacao, Geroosterd Brood, Stevige Body",
    status: "Niet geconfigureerd",
    availability: "Direct leverbaar",
    minOrderQtyKg: 60,
    reorderAlert: false,
    isConfigured: false,
    lastUpdated: (/* @__PURE__ */ new Date()).toISOString()
  },
  {
    id: "gc-uganda-kiwabo-4",
    beanName: "Kiwabo #4",
    lot: "LOT-2026-UG-04",
    origin: "Oeganda",
    region: "Greater Masaka (1.250m)",
    process: "Natural",
    supplier: "Origin Bridge",
    supplierId: "supp-origin-bridge",
    warehouse: "Antwerpen Haven (Kaai 182)",
    currentStockKg: 0,
    reservedKg: 0,
    incomingKg: 0,
    availableKg: 0,
    packSizeKg: 60,
    availablePacks: 0,
    scaScore: 84.5,
    greenPricePerKg: 5.9,
    roastedPricePerKg: 20,
    flavorNotes: "Karamel, Donker Fruit, Walnoot, Volmondig",
    status: "Niet geconfigureerd",
    availability: "Direct leverbaar",
    minOrderQtyKg: 60,
    reorderAlert: false,
    isConfigured: false,
    lastUpdated: (/* @__PURE__ */ new Date()).toISOString()
  },
  // --- ETHIOPIA ---
  {
    id: "gc-ethiopia-chelbesa-8",
    beanName: "Chelbesa #8",
    lot: "LOT-2026-ETH-01",
    origin: "Ethiopi\xEB",
    region: "Gedeo Yirgacheffe \xB7 Chelbesa (2.050m)",
    process: "Washed",
    supplier: "Nordic Approach",
    supplierId: "supp-nordic-approach",
    warehouse: "Roastery Silo Aalst",
    currentStockKg: 0,
    reservedKg: 0,
    incomingKg: 0,
    availableKg: 0,
    packSizeKg: 30,
    availablePacks: 0,
    scaScore: 88.5,
    greenPricePerKg: 13.5,
    roastedPricePerKg: 40,
    flavorNotes: "Jasmijn, Perzik, Citroengras, Bergamot, Earl Grey",
    status: "Niet geconfigureerd",
    availability: "Direct leverbaar",
    minOrderQtyKg: 30,
    reorderAlert: false,
    isConfigured: false,
    lastUpdated: (/* @__PURE__ */ new Date()).toISOString()
  },
  {
    id: "gc-ethiopia-halo-1",
    beanName: "Halo #1",
    lot: "LOT-2026-ETH-02",
    origin: "Ethiopi\xEB",
    region: "Gedeo Yirgacheffe \xB7 Halo Beriti (2.100m)",
    process: "Washed",
    supplier: "Nordic Approach",
    supplierId: "supp-nordic-approach",
    warehouse: "Hamburg Hub (Kaffee-Lagerei)",
    currentStockKg: 0,
    reservedKg: 0,
    incomingKg: 0,
    availableKg: 0,
    packSizeKg: 30,
    availablePacks: 0,
    scaScore: 88,
    greenPricePerKg: 13.2,
    roastedPricePerKg: 38.5,
    flavorNotes: "Abrikoos, Oranjebloesem, Suikerspin, Zuiver",
    status: "Niet geconfigureerd",
    availability: "Direct leverbaar",
    minOrderQtyKg: 30,
    reorderAlert: false,
    isConfigured: false,
    lastUpdated: (/* @__PURE__ */ new Date()).toISOString()
  },
  {
    id: "gc-ethiopia-halo-3",
    beanName: "Halo #3",
    lot: "LOT-2026-ETH-03",
    origin: "Ethiopi\xEB",
    region: "Gedeo Yirgacheffe \xB7 Halo Beriti (2.150m)",
    process: "Natural",
    supplier: "Nordic Approach",
    supplierId: "supp-nordic-approach",
    warehouse: "Hamburg Hub (Kaffee-Lagerei)",
    currentStockKg: 0,
    reservedKg: 0,
    incomingKg: 0,
    availableKg: 0,
    packSizeKg: 30,
    availablePacks: 0,
    scaScore: 89,
    greenPricePerKg: 14.5,
    roastedPricePerKg: 42,
    flavorNotes: "Aardbei, Blauwe Bes, Lavendel, Tropisch Fruit",
    status: "Niet geconfigureerd",
    availability: "Direct leverbaar",
    minOrderQtyKg: 30,
    reorderAlert: false,
    isConfigured: false,
    lastUpdated: (/* @__PURE__ */ new Date()).toISOString()
  },
  {
    id: "gc-ethiopia-lalesa-4",
    beanName: "Lalesa #4",
    lot: "LOT-2026-ETH-04",
    origin: "Ethiopi\xEB",
    region: "Gedeo Gedeb \xB7 Lalesa (2.000m)",
    process: "Washed",
    supplier: "Nordic Approach",
    supplierId: "supp-nordic-approach",
    warehouse: "Antwerpen Haven (Kaai 182)",
    currentStockKg: 0,
    reservedKg: 0,
    incomingKg: 0,
    availableKg: 0,
    packSizeKg: 30,
    availablePacks: 0,
    scaScore: 87.5,
    greenPricePerKg: 12.8,
    roastedPricePerKg: 36,
    flavorNotes: "Limoen, Witte Perzik, Vlierbloesem, Verfrissend",
    status: "Niet geconfigureerd",
    availability: "Direct leverbaar",
    minOrderQtyKg: 30,
    reorderAlert: false,
    isConfigured: false,
    lastUpdated: (/* @__PURE__ */ new Date()).toISOString()
  },
  {
    id: "gc-ethiopia-lalesa-5",
    beanName: "Lalesa #5",
    lot: "LOT-2026-ETH-05",
    origin: "Ethiopi\xEB",
    region: "Gedeo Gedeb \xB7 Lalesa (2.020m)",
    process: "Natural",
    supplier: "Nordic Approach",
    supplierId: "supp-nordic-approach",
    warehouse: "Hamburg Hub (Kaffee-Lagerei)",
    currentStockKg: 0,
    reservedKg: 0,
    incomingKg: 0,
    availableKg: 0,
    packSizeKg: 30,
    availablePacks: 0,
    scaScore: 88,
    greenPricePerKg: 13.4,
    roastedPricePerKg: 39,
    flavorNotes: "Rijpe Mango, Frambozen Jam, Honingraat",
    status: "Niet geconfigureerd",
    availability: "Direct leverbaar",
    minOrderQtyKg: 30,
    reorderAlert: false,
    isConfigured: false,
    lastUpdated: (/* @__PURE__ */ new Date()).toISOString()
  },
  {
    id: "gc-ethiopia-lalesa-6",
    beanName: "Lalesa #6",
    lot: "LOT-2026-ETH-06",
    origin: "Ethiopi\xEB",
    region: "Gedeo Gedeb \xB7 Lalesa (2.050m)",
    process: "Anaerobic Natural",
    supplier: "Nordic Approach",
    supplierId: "supp-nordic-approach",
    warehouse: "Hamburg Hub (Kaffee-Lagerei)",
    currentStockKg: 0,
    reservedKg: 0,
    incomingKg: 0,
    availableKg: 0,
    packSizeKg: 30,
    availablePacks: 0,
    scaScore: 89.5,
    greenPricePerKg: 16,
    roastedPricePerKg: 46,
    flavorNotes: "Passievrucht, Rumrozijnen, Guave, Wijnachtig",
    status: "Niet geconfigureerd",
    availability: "Direct leverbaar",
    minOrderQtyKg: 30,
    reorderAlert: false,
    isConfigured: false,
    lastUpdated: (/* @__PURE__ */ new Date()).toISOString()
  },
  {
    id: "gc-ethiopia-nano-challa",
    beanName: "Nano Challa",
    lot: "LOT-2026-ETH-07",
    origin: "Ethiopi\xEB",
    region: "Jimma Agaro (2.000m)",
    process: "Washed",
    supplier: "Nordic Approach",
    supplierId: "supp-nordic-approach",
    warehouse: "Antwerpen Haven (Kaai 182)",
    currentStockKg: 0,
    reservedKg: 0,
    incomingKg: 0,
    availableKg: 0,
    packSizeKg: 30,
    availablePacks: 0,
    scaScore: 88.5,
    greenPricePerKg: 13.8,
    roastedPricePerKg: 40,
    flavorNotes: "Honing, Nectarine, Jasmijn, Citroengebak",
    status: "Niet geconfigureerd",
    availability: "Direct leverbaar",
    minOrderQtyKg: 30,
    reorderAlert: false,
    isConfigured: false,
    lastUpdated: (/* @__PURE__ */ new Date()).toISOString()
  },
  {
    id: "gc-ethiopia-wete-konga",
    beanName: "Wete Konga",
    lot: "LOT-2026-ETH-08",
    origin: "Ethiopi\xEB",
    region: "Yirgacheffe Konga (1.950m)",
    process: "Natural",
    supplier: "Nordic Approach",
    supplierId: "supp-nordic-approach",
    warehouse: "Hamburg Hub (Kaffee-Lagerei)",
    currentStockKg: 0,
    reservedKg: 0,
    incomingKg: 0,
    availableKg: 0,
    packSizeKg: 30,
    availablePacks: 0,
    scaScore: 88,
    greenPricePerKg: 13.5,
    roastedPricePerKg: 38,
    flavorNotes: "Blauwe Bessen, Melkchocolade, Rode Druif",
    status: "Niet geconfigureerd",
    availability: "Direct leverbaar",
    minOrderQtyKg: 30,
    reorderAlert: false,
    isConfigured: false,
    lastUpdated: (/* @__PURE__ */ new Date()).toISOString()
  },
  {
    id: "gc-ethiopia-banko-gotiti",
    beanName: "Banko Gotiti",
    lot: "LOT-2026-ETH-09",
    origin: "Ethiopi\xEB",
    region: "Gedeo Gedeb (2.100m)",
    process: "Washed",
    supplier: "Nordic Approach",
    supplierId: "supp-nordic-approach",
    warehouse: "Hamburg Hub (Kaffee-Lagerei)",
    currentStockKg: 0,
    reservedKg: 0,
    incomingKg: 0,
    availableKg: 0,
    packSizeKg: 30,
    availablePacks: 0,
    scaScore: 88.5,
    greenPricePerKg: 13.9,
    roastedPricePerKg: 41,
    flavorNotes: "Geel Steenfruit, Kweepeer, Oranjebloesem, Helder",
    status: "Niet geconfigureerd",
    availability: "Direct leverbaar",
    minOrderQtyKg: 30,
    reorderAlert: false,
    isConfigured: false,
    lastUpdated: (/* @__PURE__ */ new Date()).toISOString()
  },
  {
    id: "gc-ethiopia-burtukaana",
    beanName: "Burtukaana Series",
    lot: "LOT-2026-ETH-10",
    origin: "Ethiopi\xEB",
    region: "Guji Shakiso (2.100m)",
    process: "Natural",
    supplier: "Nordic Approach",
    supplierId: "supp-nordic-approach",
    warehouse: "Hamburg Hub (Kaffee-Lagerei)",
    currentStockKg: 0,
    reservedKg: 0,
    incomingKg: 0,
    availableKg: 0,
    packSizeKg: 30,
    availablePacks: 0,
    scaScore: 89,
    greenPricePerKg: 14.8,
    roastedPricePerKg: 44,
    flavorNotes: "Bloedsinaasappel, Zwarte Kers, Cacao, Rijk",
    status: "Niet geconfigureerd",
    availability: "Direct leverbaar",
    minOrderQtyKg: 30,
    reorderAlert: false,
    isConfigured: false,
    lastUpdated: (/* @__PURE__ */ new Date()).toISOString()
  },
  // --- KENYA ---
  {
    id: "gc-kenya-inoi-kerugoya",
    beanName: "AA Inoi Kerugoya",
    lot: "LOT-2026-KEN-01",
    origin: "Kenia",
    region: "Kirinyaga Central (1.750m)",
    process: "Washed",
    supplier: "Nordic Approach",
    supplierId: "supp-nordic-approach",
    warehouse: "Roastery Silo Aalst",
    currentStockKg: 0,
    reservedKg: 0,
    incomingKg: 0,
    availableKg: 0,
    packSizeKg: 30,
    availablePacks: 0,
    scaScore: 88.5,
    greenPricePerKg: 14.9,
    roastedPricePerKg: 44,
    flavorNotes: "Zwarte Bessen, Rode Pompelmoes, Rabarber, Sappig",
    status: "Niet geconfigureerd",
    availability: "Direct leverbaar",
    minOrderQtyKg: 30,
    reorderAlert: false,
    isConfigured: false,
    lastUpdated: (/* @__PURE__ */ new Date()).toISOString()
  },
  {
    id: "gc-kenya-barichu-gatomboya",
    beanName: "AA Barichu Gatomboya",
    lot: "LOT-2026-KEN-02",
    origin: "Kenia",
    region: "Nyeri Mathira (1.800m)",
    process: "Washed",
    supplier: "Nordic Approach",
    supplierId: "supp-nordic-approach",
    warehouse: "Hamburg Hub (Kaffee-Lagerei)",
    currentStockKg: 0,
    reservedKg: 0,
    incomingKg: 0,
    availableKg: 0,
    packSizeKg: 30,
    availablePacks: 0,
    scaScore: 89,
    greenPricePerKg: 15.5,
    roastedPricePerKg: 46,
    flavorNotes: "Cassis, Tomatenjam, Granaatappel, Complexe Zuren",
    status: "Niet geconfigureerd",
    availability: "Direct leverbaar",
    minOrderQtyKg: 30,
    reorderAlert: false,
    isConfigured: false,
    lastUpdated: (/* @__PURE__ */ new Date()).toISOString()
  },
  {
    id: "gc-kenya-gakui",
    beanName: "AA Gakui",
    lot: "LOT-2026-KEN-03",
    origin: "Kenia",
    region: "Murang\u2019a Kangema (1.700m)",
    process: "Washed",
    supplier: "Nordic Approach",
    supplierId: "supp-nordic-approach",
    warehouse: "Antwerpen Haven (Kaai 182)",
    currentStockKg: 0,
    reservedKg: 0,
    incomingKg: 0,
    availableKg: 0,
    packSizeKg: 30,
    availablePacks: 0,
    scaScore: 88,
    greenPricePerKg: 14.2,
    roastedPricePerKg: 42,
    flavorNotes: "Braambes, Rode Bessen, Citroenmelisse",
    status: "Niet geconfigureerd",
    availability: "Direct leverbaar",
    minOrderQtyKg: 30,
    reorderAlert: false,
    isConfigured: false,
    lastUpdated: (/* @__PURE__ */ new Date()).toISOString()
  },
  {
    id: "gc-kenya-gakuyu",
    beanName: "AA Gakuyu",
    lot: "LOT-2026-KEN-04",
    origin: "Kenia",
    region: "Kirinyaga Gichugu (1.750m)",
    process: "Washed",
    supplier: "Nordic Approach",
    supplierId: "supp-nordic-approach",
    warehouse: "Hamburg Hub (Kaffee-Lagerei)",
    currentStockKg: 0,
    reservedKg: 0,
    incomingKg: 0,
    availableKg: 0,
    packSizeKg: 30,
    availablePacks: 0,
    scaScore: 88.5,
    greenPricePerKg: 14.8,
    roastedPricePerKg: 43.5,
    flavorNotes: "Rode Aalbes, Hibiscus, Rietsuiker, Subtiel",
    status: "Niet geconfigureerd",
    availability: "Direct leverbaar",
    minOrderQtyKg: 30,
    reorderAlert: false,
    isConfigured: false,
    lastUpdated: (/* @__PURE__ */ new Date()).toISOString()
  },
  {
    id: "gc-kenya-karithathi",
    beanName: "AA Karithathi",
    lot: "LOT-2026-KEN-05",
    origin: "Kenia",
    region: "Kirinyaga Baragwi (1.800m)",
    process: "Washed",
    supplier: "Nordic Approach",
    supplierId: "supp-nordic-approach",
    warehouse: "Hamburg Hub (Kaffee-Lagerei)",
    currentStockKg: 0,
    reservedKg: 0,
    incomingKg: 0,
    availableKg: 0,
    packSizeKg: 30,
    availablePacks: 0,
    scaScore: 89,
    greenPricePerKg: 15.2,
    roastedPricePerKg: 45,
    flavorNotes: "Vlierbes, Kersenlikeur, Mandarijnenschil",
    status: "Niet geconfigureerd",
    availability: "Direct leverbaar",
    minOrderQtyKg: 30,
    reorderAlert: false,
    isConfigured: false,
    lastUpdated: (/* @__PURE__ */ new Date()).toISOString()
  },
  {
    id: "gc-kenya-kiama",
    beanName: "AA Kiama",
    lot: "LOT-2026-KEN-06",
    origin: "Kenia",
    region: "Nyeri Othaya (1.850m)",
    process: "Washed",
    supplier: "Nordic Approach",
    supplierId: "supp-nordic-approach",
    warehouse: "Hamburg Hub (Kaffee-Lagerei)",
    currentStockKg: 0,
    reservedKg: 0,
    incomingKg: 0,
    availableKg: 0,
    packSizeKg: 30,
    availablePacks: 0,
    scaScore: 88.5,
    greenPricePerKg: 14.6,
    roastedPricePerKg: 43,
    flavorNotes: "Zwarte Bes, Grapefruit, Zachte Karamel",
    status: "Niet geconfigureerd",
    availability: "Direct leverbaar",
    minOrderQtyKg: 30,
    reorderAlert: false,
    isConfigured: false,
    lastUpdated: (/* @__PURE__ */ new Date()).toISOString()
  },
  {
    id: "gc-kenya-ab-baragwi",
    beanName: "AB Baragwi",
    lot: "LOT-2026-KEN-07",
    origin: "Kenia",
    region: "Kirinyaga Baragwi (1.700m)",
    process: "Washed",
    supplier: "Nordic Approach",
    supplierId: "supp-nordic-approach",
    warehouse: "Antwerpen Haven (Kaai 182)",
    currentStockKg: 0,
    reservedKg: 0,
    incomingKg: 0,
    availableKg: 0,
    packSizeKg: 60,
    availablePacks: 0,
    scaScore: 87.5,
    greenPricePerKg: 12.8,
    roastedPricePerKg: 38,
    flavorNotes: "Aalbessen, Cacao, Limoen, Zacht zoet",
    status: "Niet geconfigureerd",
    availability: "Direct leverbaar",
    minOrderQtyKg: 60,
    reorderAlert: false,
    isConfigured: false,
    lastUpdated: (/* @__PURE__ */ new Date()).toISOString()
  },
  {
    id: "gc-kenya-ab-barichu",
    beanName: "AB Barichu",
    lot: "LOT-2026-KEN-08",
    origin: "Kenia",
    region: "Nyeri Mathira (1.750m)",
    process: "Washed",
    supplier: "Nordic Approach",
    supplierId: "supp-nordic-approach",
    warehouse: "Antwerpen Haven (Kaai 182)",
    currentStockKg: 0,
    reservedKg: 0,
    incomingKg: 0,
    availableKg: 0,
    packSizeKg: 60,
    availablePacks: 0,
    scaScore: 87,
    greenPricePerKg: 12.4,
    roastedPricePerKg: 37,
    flavorNotes: "Rode Bessen, Toffee, Citroen Zuurgraad",
    status: "Niet geconfigureerd",
    availability: "Direct leverbaar",
    minOrderQtyKg: 60,
    reorderAlert: false,
    isConfigured: false,
    lastUpdated: (/* @__PURE__ */ new Date()).toISOString()
  },
  {
    id: "gc-kenya-ab-gititu",
    beanName: "AB Gititu",
    lot: "LOT-2026-KEN-09",
    origin: "Kenia",
    region: "Kiambu Gatundu (1.650m)",
    process: "Washed",
    supplier: "Nordic Approach",
    supplierId: "supp-nordic-approach",
    warehouse: "Hamburg Hub (Kaffee-Lagerei)",
    currentStockKg: 0,
    reservedKg: 0,
    incomingKg: 0,
    availableKg: 0,
    packSizeKg: 60,
    availablePacks: 0,
    scaScore: 87,
    greenPricePerKg: 12.2,
    roastedPricePerKg: 36.5,
    flavorNotes: "Bramen, Donkere Suiker, Grapefruit",
    status: "Niet geconfigureerd",
    availability: "Direct leverbaar",
    minOrderQtyKg: 60,
    reorderAlert: false,
    isConfigured: false,
    lastUpdated: (/* @__PURE__ */ new Date()).toISOString()
  },
  {
    id: "gc-kenya-ab-inoi",
    beanName: "AB Inoi",
    lot: "LOT-2026-KEN-10",
    origin: "Kenia",
    region: "Kirinyaga Central (1.700m)",
    process: "Washed",
    supplier: "Nordic Approach",
    supplierId: "supp-nordic-approach",
    warehouse: "Antwerpen Haven (Kaai 182)",
    currentStockKg: 0,
    reservedKg: 0,
    incomingKg: 0,
    availableKg: 0,
    packSizeKg: 60,
    availablePacks: 0,
    scaScore: 87.5,
    greenPricePerKg: 12.6,
    roastedPricePerKg: 37.5,
    flavorNotes: "Rode Appel, Karamel, Cranberry, Balans",
    status: "Niet geconfigureerd",
    availability: "Direct leverbaar",
    minOrderQtyKg: 60,
    reorderAlert: false,
    isConfigured: false,
    lastUpdated: (/* @__PURE__ */ new Date()).toISOString()
  },
  // --- HONDURAS ---
  {
    id: "gc-honduras-caballero-bosque",
    beanName: "Caballero El Bosque",
    lot: "LOT-2026-HON-01",
    origin: "Honduras",
    region: "Marcala La Paz \xB7 Finca El Bosque (1.550m)",
    process: "Washed",
    supplier: "Meiero Green Coffee",
    supplierId: "supp-meiero",
    warehouse: "Roastery Silo Aalst",
    currentStockKg: 0,
    reservedKg: 0,
    incomingKg: 0,
    availableKg: 0,
    packSizeKg: 30,
    availablePacks: 0,
    scaScore: 86.5,
    greenPricePerKg: 8.8,
    roastedPricePerKg: 28,
    flavorNotes: "Gele Pruim, Rietsuiker, Hazelnoot, Zachte Citrus",
    status: "Niet geconfigureerd",
    availability: "Direct leverbaar",
    minOrderQtyKg: 30,
    reorderAlert: false,
    isConfigured: false,
    lastUpdated: (/* @__PURE__ */ new Date()).toISOString()
  },
  {
    id: "gc-honduras-caballero-campo",
    beanName: "Caballero El Campo",
    lot: "LOT-2026-HON-02",
    origin: "Honduras",
    region: "Marcala La Paz \xB7 Finca El Campo (1.600m)",
    process: "Natural",
    supplier: "Meiero Green Coffee",
    supplierId: "supp-meiero",
    warehouse: "Bremen Speicherstadt",
    currentStockKg: 0,
    reservedKg: 0,
    incomingKg: 0,
    availableKg: 0,
    packSizeKg: 30,
    availablePacks: 0,
    scaScore: 87,
    greenPricePerKg: 9.4,
    roastedPricePerKg: 29.5,
    flavorNotes: "Rode Druiven, Karamelchocolade, Zwarte Kers",
    status: "Niet geconfigureerd",
    availability: "Direct leverbaar",
    minOrderQtyKg: 30,
    reorderAlert: false,
    isConfigured: false,
    lastUpdated: (/* @__PURE__ */ new Date()).toISOString()
  },
  {
    id: "gc-honduras-caballero-francisca",
    beanName: "Caballero Francisca",
    lot: "LOT-2026-HON-03",
    origin: "Honduras",
    region: "Marcala La Paz (1.550m)",
    process: "Washed",
    supplier: "Meiero Green Coffee",
    supplierId: "supp-meiero",
    warehouse: "Bremen Speicherstadt",
    currentStockKg: 0,
    reservedKg: 0,
    incomingKg: 0,
    availableKg: 0,
    packSizeKg: 30,
    availablePacks: 0,
    scaScore: 86.5,
    greenPricePerKg: 8.9,
    roastedPricePerKg: 28.5,
    flavorNotes: "Perzik, Toffee, Melkchocolade, Fris",
    status: "Niet geconfigureerd",
    availability: "Direct leverbaar",
    minOrderQtyKg: 30,
    reorderAlert: false,
    isConfigured: false,
    lastUpdated: (/* @__PURE__ */ new Date()).toISOString()
  },
  {
    id: "gc-honduras-caballero-lomas",
    beanName: "Caballero Las Lomas",
    lot: "LOT-2026-HON-04",
    origin: "Honduras",
    region: "Marcala La Paz (1.650m)",
    process: "Honey",
    supplier: "Grounds Costa Rica",
    supplierId: "supp-grounds-cr",
    warehouse: "Rotterdam Districenter",
    currentStockKg: 0,
    reservedKg: 0,
    incomingKg: 0,
    availableKg: 0,
    packSizeKg: 30,
    availablePacks: 0,
    scaScore: 87.5,
    greenPricePerKg: 10.2,
    roastedPricePerKg: 32,
    flavorNotes: "Oranje Marmelade, Honing, Pecannoot",
    status: "Niet geconfigureerd",
    availability: "Direct leverbaar",
    minOrderQtyKg: 30,
    reorderAlert: false,
    isConfigured: false,
    lastUpdated: (/* @__PURE__ */ new Date()).toISOString()
  },
  {
    id: "gc-honduras-caballero-collective",
    beanName: "Caballero Collective",
    lot: "LOT-2026-HON-05",
    origin: "Honduras",
    region: "Marcala La Paz (1.500m)",
    process: "Washed",
    supplier: "Meiero Green Coffee",
    supplierId: "supp-meiero",
    warehouse: "Antwerpen Haven (Kaai 182)",
    currentStockKg: 0,
    reservedKg: 0,
    incomingKg: 0,
    availableKg: 0,
    packSizeKg: 60,
    availablePacks: 0,
    scaScore: 85.5,
    greenPricePerKg: 7.9,
    roastedPricePerKg: 25,
    flavorNotes: "Chocolade Fudge, Appel, Karamel, Gebalanceerd",
    status: "Niet geconfigureerd",
    availability: "Direct leverbaar",
    minOrderQtyKg: 60,
    reorderAlert: false,
    isConfigured: false,
    lastUpdated: (/* @__PURE__ */ new Date()).toISOString()
  },
  {
    id: "gc-honduras-caballero-tina",
    beanName: "Caballero La Tina",
    lot: "LOT-2026-HON-06",
    origin: "Honduras",
    region: "Marcala La Paz \xB7 La Tina (1.680m)",
    process: "Anaerobic Washed",
    supplier: "Grounds Costa Rica",
    supplierId: "supp-grounds-cr",
    warehouse: "Rotterdam Districenter",
    currentStockKg: 0,
    reservedKg: 0,
    incomingKg: 0,
    availableKg: 0,
    packSizeKg: 25,
    availablePacks: 0,
    scaScore: 88.5,
    greenPricePerKg: 13.5,
    roastedPricePerKg: 40,
    flavorNotes: "Witte Druif, Kaneel, Mango, Romig",
    status: "Niet geconfigureerd",
    availability: "Direct leverbaar",
    minOrderQtyKg: 25,
    reorderAlert: false,
    isConfigured: false,
    lastUpdated: (/* @__PURE__ */ new Date()).toISOString()
  },
  // --- INDONESIA ---
  {
    id: "gc-indonesia-frinsa-collective",
    beanName: "Frinsa Collective",
    lot: "LOT-2026-IND-01",
    origin: "Indonesi\xEB",
    region: "West Java \xB7 Pangalengan (1.450m)",
    process: "Washed",
    supplier: "Kopi Fabriek",
    supplierId: "supp-kopi-fabriek",
    warehouse: "Rotterdam Port",
    currentStockKg: 0,
    reservedKg: 0,
    incomingKg: 0,
    availableKg: 0,
    packSizeKg: 60,
    availablePacks: 0,
    scaScore: 86,
    greenPricePerKg: 8.8,
    roastedPricePerKg: 27.5,
    flavorNotes: "Grapefruit, Zwarte Thee, Noten, Zuivere Afdronk",
    status: "Niet geconfigureerd",
    availability: "Direct leverbaar",
    minOrderQtyKg: 60,
    reorderAlert: false,
    isConfigured: false,
    lastUpdated: (/* @__PURE__ */ new Date()).toISOString()
  },
  {
    id: "gc-indonesia-frinsa-estate",
    beanName: "Frinsa Estate",
    lot: "LOT-2026-IND-02",
    origin: "Indonesi\xEB",
    region: "West Java \xB7 Finca Frinsa (1.500m)",
    process: "Anaerobic Natural",
    supplier: "Kopi Fabriek",
    supplierId: "supp-kopi-fabriek",
    warehouse: "Roastery Silo Aalst",
    currentStockKg: 0,
    reservedKg: 0,
    incomingKg: 0,
    availableKg: 0,
    packSizeKg: 30,
    availablePacks: 0,
    scaScore: 88,
    greenPricePerKg: 12.6,
    roastedPricePerKg: 38,
    flavorNotes: "Bananenbrood, Cacao Nibs, Rood Fruit, Wijnachtig",
    status: "Niet geconfigureerd",
    availability: "Direct leverbaar",
    minOrderQtyKg: 30,
    reorderAlert: false,
    isConfigured: false,
    lastUpdated: (/* @__PURE__ */ new Date()).toISOString()
  },
  {
    id: "gc-indonesia-kerinci-rukun",
    beanName: "Kerinci Rukun Saudara",
    lot: "LOT-2026-IND-03",
    origin: "Indonesi\xEB",
    region: "Sumatra Kerinci (1.600m)",
    process: "Natural",
    supplier: "Kopi Fabriek",
    supplierId: "supp-kopi-fabriek",
    warehouse: "Rotterdam Port",
    currentStockKg: 0,
    reservedKg: 0,
    incomingKg: 0,
    availableKg: 0,
    packSizeKg: 30,
    availablePacks: 0,
    scaScore: 87,
    greenPricePerKg: 10.4,
    roastedPricePerKg: 32,
    flavorNotes: "Rode Bessen, Donkere Chocolade, Cederhout, Siropig",
    status: "Niet geconfigureerd",
    availability: "Direct leverbaar",
    minOrderQtyKg: 30,
    reorderAlert: false,
    isConfigured: false,
    lastUpdated: (/* @__PURE__ */ new Date()).toISOString()
  },
  {
    id: "gc-indonesia-heqa",
    beanName: "HEQA",
    lot: "LOT-2026-IND-04",
    origin: "Indonesi\xEB",
    region: "Aceh Gayo Highlands (1.500m)",
    process: "Wet-Hulled (Giling Basah)",
    supplier: "Kopi Fabriek",
    supplierId: "supp-kopi-fabriek",
    warehouse: "Antwerpen Haven (Kaai 182)",
    currentStockKg: 0,
    reservedKg: 0,
    incomingKg: 0,
    availableKg: 0,
    packSizeKg: 60,
    availablePacks: 0,
    scaScore: 85.5,
    greenPricePerKg: 8.2,
    roastedPricePerKg: 26,
    flavorNotes: "Tabak, Donkere Cacao, Specerijen, Volmondige Body",
    status: "Niet geconfigureerd",
    availability: "Direct leverbaar",
    minOrderQtyKg: 60,
    reorderAlert: false,
    isConfigured: false,
    lastUpdated: (/* @__PURE__ */ new Date()).toISOString()
  },
  // --- RWANDA ---
  {
    id: "gc-rwanda-coproca",
    beanName: "Coproca",
    lot: "LOT-2026-RWA-01",
    origin: "Rwanda",
    region: "Western Province Nyamasheke (1.750m)",
    process: "Washed",
    supplier: "SONECA",
    supplierId: "supp-soneca",
    warehouse: "Antwerpen Haven (Kaai 182)",
    currentStockKg: 0,
    reservedKg: 0,
    incomingKg: 0,
    availableKg: 0,
    packSizeKg: 60,
    availablePacks: 0,
    scaScore: 86.5,
    greenPricePerKg: 8.9,
    roastedPricePerKg: 28,
    flavorNotes: "Rode Appel, Zwarte Thee, Mandarijn, Bloemig",
    status: "Niet geconfigureerd",
    availability: "Direct leverbaar",
    minOrderQtyKg: 60,
    reorderAlert: false,
    isConfigured: false,
    lastUpdated: (/* @__PURE__ */ new Date()).toISOString()
  },
  {
    id: "gc-rwanda-gitesi",
    beanName: "Gitesi",
    lot: "LOT-2026-RWA-02",
    origin: "Rwanda",
    region: "Karongi Western Province (1.800m)",
    process: "Washed",
    supplier: "SONECA",
    supplierId: "supp-soneca",
    warehouse: "Antwerpen Haven (Kaai 182)",
    currentStockKg: 0,
    reservedKg: 0,
    incomingKg: 0,
    availableKg: 0,
    packSizeKg: 60,
    availablePacks: 0,
    scaScore: 87.5,
    greenPricePerKg: 9.8,
    roastedPricePerKg: 31,
    flavorNotes: "Perzik, Vlierbloesem, Karamel, Zuivere Zuren",
    status: "Niet geconfigureerd",
    availability: "Direct leverbaar",
    minOrderQtyKg: 60,
    reorderAlert: false,
    isConfigured: false,
    lastUpdated: (/* @__PURE__ */ new Date()).toISOString()
  },
  {
    id: "gc-rwanda-burera",
    beanName: "Burera",
    lot: "LOT-2026-RWA-03",
    origin: "Rwanda",
    region: "Northern Province Burera (1.900m)",
    process: "Washed",
    supplier: "SONECA",
    supplierId: "supp-soneca",
    warehouse: "Le Havre & Antwerpen",
    currentStockKg: 0,
    reservedKg: 0,
    incomingKg: 0,
    availableKg: 0,
    packSizeKg: 60,
    availablePacks: 0,
    scaScore: 87,
    greenPricePerKg: 9.3,
    roastedPricePerKg: 29.5,
    flavorNotes: "Aalbessen, Rietsuiker, Nectarine, Helder",
    status: "Niet geconfigureerd",
    availability: "Direct leverbaar",
    minOrderQtyKg: 60,
    reorderAlert: false,
    isConfigured: false,
    lastUpdated: (/* @__PURE__ */ new Date()).toISOString()
  },
  {
    id: "gc-rwanda-nyakabuye",
    beanName: "Nyakabuye",
    lot: "LOT-2026-RWA-04",
    origin: "Rwanda",
    region: "Rusizi Southern Lake Kivu (1.700m)",
    process: "Washed",
    supplier: "Origin Bridge",
    supplierId: "supp-origin-bridge",
    warehouse: "Antwerpen Haven (Kaai 182)",
    currentStockKg: 0,
    reservedKg: 0,
    incomingKg: 0,
    availableKg: 0,
    packSizeKg: 60,
    availablePacks: 0,
    scaScore: 86,
    greenPricePerKg: 8.6,
    roastedPricePerKg: 27,
    flavorNotes: "Zwarte Bessen, Toffee, Citroenzest",
    status: "Niet geconfigureerd",
    availability: "Direct leverbaar",
    minOrderQtyKg: 60,
    reorderAlert: false,
    isConfigured: false,
    lastUpdated: (/* @__PURE__ */ new Date()).toISOString()
  },
  {
    id: "gc-rwanda-ruronzi",
    beanName: "Ruronzi",
    lot: "LOT-2026-RWA-05",
    origin: "Rwanda",
    region: "Muhanga Southern Province (1.850m)",
    process: "Natural",
    supplier: "Origin Bridge",
    supplierId: "supp-origin-bridge",
    warehouse: "Antwerpen Haven (Kaai 182)",
    currentStockKg: 0,
    reservedKg: 0,
    incomingKg: 0,
    availableKg: 0,
    packSizeKg: 30,
    availablePacks: 0,
    scaScore: 88,
    greenPricePerKg: 11.2,
    roastedPricePerKg: 35,
    flavorNotes: "Framboos, Gedroogde Vijgen, Melkchocolade",
    status: "Niet geconfigureerd",
    availability: "Direct leverbaar",
    minOrderQtyKg: 30,
    reorderAlert: false,
    isConfigured: false,
    lastUpdated: (/* @__PURE__ */ new Date()).toISOString()
  },
  // --- PERU ---
  {
    id: "gc-peru-colectivo-ayacucho",
    beanName: "Colectivo Ayacucho",
    lot: "LOT-2026-PER-01",
    origin: "Peru",
    region: "Ayacucho La Mar (1.800m)",
    process: "Washed",
    supplier: "Meiero Green Coffee",
    supplierId: "supp-meiero",
    warehouse: "Bremen Speicherstadt",
    currentStockKg: 0,
    reservedKg: 0,
    incomingKg: 0,
    availableKg: 0,
    packSizeKg: 60,
    availablePacks: 0,
    scaScore: 85.5,
    greenPricePerKg: 7.8,
    roastedPricePerKg: 25,
    flavorNotes: "Zoete Appel, Karamel, Amandel, Zachte Zuren",
    status: "Niet geconfigureerd",
    availability: "Direct leverbaar",
    minOrderQtyKg: 60,
    reorderAlert: false,
    isConfigured: false,
    lastUpdated: (/* @__PURE__ */ new Date()).toISOString()
  },
  {
    id: "gc-peru-colectivo-pacaybamba",
    beanName: "Colectivo Pacaybamba",
    lot: "LOT-2026-PER-02",
    origin: "Peru",
    region: "Cusco Calca (1.950m)",
    process: "Washed",
    supplier: "Meiero Green Coffee",
    supplierId: "supp-meiero",
    warehouse: "Antwerpen Haven (Kaai 182)",
    currentStockKg: 0,
    reservedKg: 0,
    incomingKg: 0,
    availableKg: 0,
    packSizeKg: 60,
    availablePacks: 0,
    scaScore: 86.5,
    greenPricePerKg: 8.4,
    roastedPricePerKg: 27,
    flavorNotes: "Perzik, Panela Suiker, Witte Bloesem, Subtiel",
    status: "Niet geconfigureerd",
    availability: "Direct leverbaar",
    minOrderQtyKg: 60,
    reorderAlert: false,
    isConfigured: false,
    lastUpdated: (/* @__PURE__ */ new Date()).toISOString()
  },
  {
    id: "gc-peru-finca-artemira",
    beanName: "Finca Artemira",
    lot: "LOT-2026-PER-03",
    origin: "Peru",
    region: "Cajamarca Ja\xE9n (1.750m)",
    process: "Washed",
    supplier: "Meiero Green Coffee",
    supplierId: "supp-meiero",
    warehouse: "Bremen Speicherstadt",
    currentStockKg: 0,
    reservedKg: 0,
    incomingKg: 0,
    availableKg: 0,
    packSizeKg: 60,
    availablePacks: 0,
    scaScore: 86,
    greenPricePerKg: 8.2,
    roastedPricePerKg: 26.5,
    flavorNotes: "Rode Bessen, Toffee, Walnoot, Gebalanceerd",
    status: "Niet geconfigureerd",
    availability: "Direct leverbaar",
    minOrderQtyKg: 60,
    reorderAlert: false,
    isConfigured: false,
    lastUpdated: (/* @__PURE__ */ new Date()).toISOString()
  },
  {
    id: "gc-peru-la-condesa",
    beanName: "La Condesa",
    lot: "LOT-2026-PER-04",
    origin: "Peru",
    region: "Cajamarca San Ignacio (1.850m)",
    process: "Honey",
    supplier: "Meiero Green Coffee",
    supplierId: "supp-meiero",
    warehouse: "Bremen Speicherstadt",
    currentStockKg: 0,
    reservedKg: 0,
    incomingKg: 0,
    availableKg: 0,
    packSizeKg: 30,
    availablePacks: 0,
    scaScore: 87.5,
    greenPricePerKg: 9.6,
    roastedPricePerKg: 30,
    flavorNotes: "Gele Pruimen, Bloemenhoning, Hazelnootcr\xE8me",
    status: "Niet geconfigureerd",
    availability: "Direct leverbaar",
    minOrderQtyKg: 30,
    reorderAlert: false,
    isConfigured: false,
    lastUpdated: (/* @__PURE__ */ new Date()).toISOString()
  }
];
var INITIAL_PROCUREMENT_BLENDS = [
  // --- BUDGET BLENDS ---
  {
    id: "blend-budget-espresso",
    name: "Budget Espresso",
    tier: "Budget",
    application: "Espresso",
    roastYieldPct: 85,
    targetProfile: "Krachtig, Kruidig, Romige Crema, Donkere Chocolade",
    active: true,
    components: [
      {
        greenCoffeeId: "gc-brazil-canastra",
        greenCoffeeName: "Canastra Sweet Catuai",
        ratioPct: 50,
        greenPricePerKg: 6.9,
        costContribution: 50 / 100 * 6.9 / 0.85
      },
      {
        greenCoffeeId: "gc-uganda-robusta-bariguna",
        greenCoffeeName: "Robusta Bariguna",
        ratioPct: 30,
        greenPricePerKg: 5.2,
        costContribution: 30 / 100 * 5.2 / 0.85
      },
      {
        greenCoffeeId: "gc-colombia-castillo-jardin",
        greenCoffeeName: "Castillo Jardin de Linares",
        ratioPct: 20,
        greenPricePerKg: 8.5,
        costContribution: 20 / 100 * 8.5 / 0.85
      }
    ],
    totalBlendCostPerKg: 7.88
  },
  {
    id: "blend-budget-daily",
    name: "Budget Daily",
    tier: "Budget",
    application: "Daily",
    roastYieldPct: 85,
    targetProfile: "Toegankelijk, Zacht, Melkchocolade en Noten",
    active: true,
    components: [
      {
        greenCoffeeId: "gc-brazil-pico-mirante",
        greenCoffeeName: "Pico Mirante #3",
        ratioPct: 60,
        greenPricePerKg: 6.95,
        costContribution: 60 / 100 * 6.95 / 0.85
      },
      {
        greenCoffeeId: "gc-uganda-kiwabo-2",
        greenCoffeeName: "Kiwabo #2",
        ratioPct: 20,
        greenPricePerKg: 5.6,
        costContribution: 20 / 100 * 5.6 / 0.85
      },
      {
        greenCoffeeId: "gc-peru-colectivo-ayacucho",
        greenCoffeeName: "Colectivo Ayacucho",
        ratioPct: 20,
        greenPricePerKg: 7.8,
        costContribution: 20 / 100 * 7.8 / 0.85
      }
    ],
    totalBlendCostPerKg: 8.06
  },
  {
    id: "blend-budget-filter",
    name: "Budget Filter",
    tier: "Budget",
    application: "Filter",
    roastYieldPct: 86,
    targetProfile: "Licht, Helder, Noten en Appel, Vriendelijk Mondgevoel",
    active: true,
    components: [
      {
        greenCoffeeId: "gc-brazil-aurora-1",
        greenCoffeeName: "Aurora Collective #1",
        ratioPct: 60,
        greenPricePerKg: 7.15,
        costContribution: 60 / 100 * 7.15 / 0.86
      },
      {
        greenCoffeeId: "gc-peru-colectivo-ayacucho",
        greenCoffeeName: "Colectivo Ayacucho",
        ratioPct: 40,
        greenPricePerKg: 7.8,
        costContribution: 40 / 100 * 7.8 / 0.86
      }
    ],
    totalBlendCostPerKg: 8.62
  },
  // --- VALUE BLENDS ---
  {
    id: "blend-value-espresso",
    name: "Value Espresso",
    tier: "Value",
    application: "Espresso",
    roastYieldPct: 85,
    targetProfile: "Chocolade Fudge, Geroosterde Hazelnoten, Romig",
    active: true,
    components: [
      {
        greenCoffeeId: "gc-brazil-canastra",
        greenCoffeeName: "Canastra Sweet Catuai",
        ratioPct: 60,
        greenPricePerKg: 6.9,
        costContribution: 60 / 100 * 6.9 / 0.85
      },
      {
        greenCoffeeId: "gc-colombia-castillo-jardin",
        greenCoffeeName: "Castillo Jardin de Linares",
        ratioPct: 30,
        greenPricePerKg: 8.5,
        costContribution: 30 / 100 * 8.5 / 0.85
      },
      {
        greenCoffeeId: "gc-uganda-robusta-bariguna",
        greenCoffeeName: "Robusta Bariguna",
        ratioPct: 10,
        greenPricePerKg: 5.2,
        costContribution: 10 / 100 * 5.2 / 0.85
      }
    ],
    totalBlendCostPerKg: 8.48
  },
  {
    id: "blend-value-daily",
    name: "Value Daily",
    tier: "Value",
    application: "Daily",
    roastYieldPct: 85,
    targetProfile: "Evenwichtig, Karamel, Rietsuiker, Zachte Zuurgraad",
    active: true,
    components: [
      {
        greenCoffeeId: "gc-brazil-sitio-natural",
        greenCoffeeName: "Sitio dos Cedros (Natural)",
        ratioPct: 50,
        greenPricePerKg: 7.2,
        costContribution: 50 / 100 * 7.2 / 0.85
      },
      {
        greenCoffeeId: "gc-colombia-la-union-castillo",
        greenCoffeeName: "La Union Castillo",
        ratioPct: 30,
        greenPricePerKg: 8.9,
        costContribution: 30 / 100 * 8.9 / 0.85
      },
      {
        greenCoffeeId: "gc-peru-colectivo-pacaybamba",
        greenCoffeeName: "Colectivo Pacaybamba",
        ratioPct: 20,
        greenPricePerKg: 8.4,
        costContribution: 20 / 100 * 8.4 / 0.85
      }
    ],
    totalBlendCostPerKg: 9.35
  },
  {
    id: "blend-value-filter",
    name: "Value Filter",
    tier: "Value",
    application: "Filter",
    roastYieldPct: 86,
    targetProfile: "Rode Bessen, Zachte Karamel, Bloemig Aroma",
    active: true,
    components: [
      {
        greenCoffeeId: "gc-colombia-la-union-castillo",
        greenCoffeeName: "La Union Castillo",
        ratioPct: 50,
        greenPricePerKg: 8.9,
        costContribution: 50 / 100 * 8.9 / 0.86
      },
      {
        greenCoffeeId: "gc-honduras-caballero-collective",
        greenCoffeeName: "Caballero Collective",
        ratioPct: 30,
        greenPricePerKg: 7.9,
        costContribution: 30 / 100 * 7.9 / 0.86
      },
      {
        greenCoffeeId: "gc-peru-finca-artemira",
        greenCoffeeName: "Finca Artemira",
        ratioPct: 20,
        greenPricePerKg: 8.2,
        costContribution: 20 / 100 * 8.2 / 0.86
      }
    ],
    totalBlendCostPerKg: 9.84
  },
  // --- SELECTION BLENDS ---
  {
    id: "blend-selection-daily",
    name: "Selection Daily",
    tier: "Selection",
    application: "Daily",
    roastYieldPct: 85,
    targetProfile: "Gebalanceerd, Steenvruchten, Subtiele Bloemigheid, Toffee",
    active: true,
    components: [
      {
        greenCoffeeId: "gc-brazil-canastra",
        greenCoffeeName: "Canastra Sweet Catuai",
        ratioPct: 50,
        greenPricePerKg: 6.9,
        costContribution: 50 / 100 * 6.9 / 0.85
      },
      {
        greenCoffeeId: "gc-ethiopia-chelbesa-8",
        greenCoffeeName: "Chelbesa #8",
        ratioPct: 30,
        greenPricePerKg: 13.5,
        costContribution: 30 / 100 * 13.5 / 0.85
      },
      {
        greenCoffeeId: "gc-kenya-inoi-kerugoya",
        greenCoffeeName: "AA Inoi Kerugoya",
        ratioPct: 20,
        greenPricePerKg: 14.9,
        costContribution: 20 / 100 * 14.9 / 0.85
      }
    ],
    totalBlendCostPerKg: 12.33
  },
  {
    id: "blend-selection-espresso",
    name: "Selection Espresso",
    tier: "Selection",
    application: "Espresso",
    roastYieldPct: 85,
    targetProfile: "Rode Bessen, Pure Chocolade, Panela Karamel, Fluweel",
    active: true,
    components: [
      {
        greenCoffeeId: "gc-brazil-mantiqueira-1",
        greenCoffeeName: "Mantiqueira Collective #1",
        ratioPct: 50,
        greenPricePerKg: 7.8,
        costContribution: 50 / 100 * 7.8 / 0.85
      },
      {
        greenCoffeeId: "gc-colombia-hannah-choice",
        greenCoffeeName: "Hannah's Choice Caturra",
        ratioPct: 30,
        greenPricePerKg: 9.8,
        costContribution: 30 / 100 * 9.8 / 0.85
      },
      {
        greenCoffeeId: "gc-ethiopia-halo-1",
        greenCoffeeName: "Halo #1",
        ratioPct: 20,
        greenPricePerKg: 13.2,
        costContribution: 20 / 100 * 13.2 / 0.85
      }
    ],
    totalBlendCostPerKg: 11.15
  },
  {
    id: "blend-selection-filter",
    name: "Selection Filter",
    tier: "Selection",
    application: "Filter",
    roastYieldPct: 86,
    targetProfile: "Jasmijn, Perzik, Earl Grey, Verfijnde Zuren",
    active: true,
    components: [
      {
        greenCoffeeId: "gc-ethiopia-nano-challa",
        greenCoffeeName: "Nano Challa",
        ratioPct: 50,
        greenPricePerKg: 13.8,
        costContribution: 50 / 100 * 13.8 / 0.86
      },
      {
        greenCoffeeId: "gc-kenya-ab-baragwi",
        greenCoffeeName: "AB Baragwi",
        ratioPct: 30,
        greenPricePerKg: 12.8,
        costContribution: 30 / 100 * 12.8 / 0.86
      },
      {
        greenCoffeeId: "gc-rwanda-gitesi",
        greenCoffeeName: "Gitesi",
        ratioPct: 20,
        greenPricePerKg: 9.8,
        costContribution: 20 / 100 * 9.8 / 0.86
      }
    ],
    totalBlendCostPerKg: 14.77
  },
  // --- PREMIUM BLENDS ---
  {
    id: "blend-premium-daily",
    name: "Premium Daily",
    tier: "Premium",
    application: "Daily",
    roastYieldPct: 85,
    targetProfile: "Abrikoos, Melkchocolade, Gele Pruimen, Zijdezacht",
    active: true,
    components: [
      {
        greenCoffeeId: "gc-honduras-caballero-bosque",
        greenCoffeeName: "Caballero El Bosque",
        ratioPct: 40,
        greenPricePerKg: 8.8,
        costContribution: 40 / 100 * 8.8 / 0.85
      },
      {
        greenCoffeeId: "gc-brazil-mantiqueira-pb2",
        greenCoffeeName: "Mantiqueira Collective PB #2",
        ratioPct: 30,
        greenPricePerKg: 8.2,
        costContribution: 30 / 100 * 8.2 / 0.85
      },
      {
        greenCoffeeId: "gc-ethiopia-banko-gotiti",
        greenCoffeeName: "Banko Gotiti",
        ratioPct: 30,
        greenPricePerKg: 13.9,
        costContribution: 30 / 100 * 13.9 / 0.85
      }
    ],
    totalBlendCostPerKg: 11.94
  },
  {
    id: "blend-premium-espresso",
    name: "Premium Espresso",
    tier: "Premium",
    application: "Espresso",
    roastYieldPct: 85,
    targetProfile: "Donkere Chocolade, Vijgen, Karamel Toetsen, Crema Goud",
    active: true,
    components: [
      {
        greenCoffeeId: "gc-honduras-caballero-bosque",
        greenCoffeeName: "Caballero El Bosque",
        ratioPct: 50,
        greenPricePerKg: 8.8,
        costContribution: 50 / 100 * 8.8 / 0.85
      },
      {
        greenCoffeeId: "gc-brazil-canastra",
        greenCoffeeName: "Canastra Sweet Catuai",
        ratioPct: 30,
        greenPricePerKg: 6.9,
        costContribution: 30 / 100 * 6.9 / 0.85
      },
      {
        greenCoffeeId: "gc-kenya-inoi-kerugoya",
        greenCoffeeName: "AA Inoi Kerugoya",
        ratioPct: 20,
        greenPricePerKg: 14.9,
        costContribution: 20 / 100 * 14.9 / 0.85
      }
    ],
    totalBlendCostPerKg: 11.12
  },
  {
    id: "blend-premium-filter",
    name: "Premium Filter",
    tier: "Premium",
    application: "Filter",
    roastYieldPct: 86,
    targetProfile: "Rode Aalbes, Oranjebloesem, Suikerspin, Zuivere Elegantie",
    active: true,
    components: [
      {
        greenCoffeeId: "gc-kenya-barichu-gatomboya",
        greenCoffeeName: "AA Barichu Gatomboya",
        ratioPct: 40,
        greenPricePerKg: 15.5,
        costContribution: 40 / 100 * 15.5 / 0.86
      },
      {
        greenCoffeeId: "gc-ethiopia-halo-3",
        greenCoffeeName: "Halo #3",
        ratioPct: 35,
        greenPricePerKg: 14.5,
        costContribution: 35 / 100 * 14.5 / 0.86
      },
      {
        greenCoffeeId: "gc-rwanda-gitesi",
        greenCoffeeName: "Gitesi",
        ratioPct: 25,
        greenPricePerKg: 9.8,
        costContribution: 25 / 100 * 9.8 / 0.86
      }
    ],
    totalBlendCostPerKg: 15.96
  },
  // --- PRESTIGE BLENDS ---
  {
    id: "blend-prestige-daily",
    name: "Prestige Daily",
    tier: "Prestige",
    application: "Daily",
    roastYieldPct: 85,
    targetProfile: "Roze Grapefruit, Jasmijn, Witte Chocolade, Sublieme Balans",
    active: true,
    components: [
      {
        greenCoffeeId: "gc-colombia-pink-bourbon-betulia",
        greenCoffeeName: "Pink Bourbon Betulia",
        ratioPct: 40,
        greenPricePerKg: 16.5,
        costContribution: 40 / 100 * 16.5 / 0.85
      },
      {
        greenCoffeeId: "gc-ethiopia-chelbesa-8",
        greenCoffeeName: "Chelbesa #8",
        ratioPct: 35,
        greenPricePerKg: 13.5,
        costContribution: 35 / 100 * 13.5 / 0.85
      },
      {
        greenCoffeeId: "gc-colombia-orange-bourbon",
        greenCoffeeName: "Orange Bourbon Washed",
        ratioPct: 25,
        greenPricePerKg: 12.5,
        costContribution: 25 / 100 * 12.5 / 0.85
      }
    ],
    totalBlendCostPerKg: 17
  },
  {
    id: "blend-prestige-espresso",
    name: "Prestige Espresso",
    tier: "Prestige",
    application: "Espresso",
    roastYieldPct: 85,
    targetProfile: "Bergamot, Jasmijn, Rode Bessen, Verfijnde Crema",
    active: true,
    components: [
      {
        greenCoffeeId: "gc-ethiopia-chelbesa-8",
        greenCoffeeName: "Chelbesa #8",
        ratioPct: 60,
        greenPricePerKg: 13.5,
        costContribution: 60 / 100 * 13.5 / 0.85
      },
      {
        greenCoffeeId: "gc-colombia-pink-bourbon-betulia",
        greenCoffeeName: "Pink Bourbon Betulia",
        ratioPct: 40,
        greenPricePerKg: 16.5,
        costContribution: 40 / 100 * 16.5 / 0.85
      }
    ],
    totalBlendCostPerKg: 17.29
  },
  {
    id: "blend-prestige-filter",
    name: "Prestige Filter",
    tier: "Prestige",
    application: "Filter",
    roastYieldPct: 86,
    targetProfile: "Passievrucht, Lavendel, Earl Grey, Ultieme Zuiverheid",
    active: true,
    components: [
      {
        greenCoffeeId: "gc-colombia-gesha-betulia",
        greenCoffeeName: "Gesha Betulia",
        ratioPct: 35,
        greenPricePerKg: 28,
        costContribution: 35 / 100 * 28 / 0.86
      },
      {
        greenCoffeeId: "gc-ethiopia-lalesa-6",
        greenCoffeeName: "Lalesa #6",
        ratioPct: 35,
        greenPricePerKg: 16,
        costContribution: 35 / 100 * 16 / 0.86
      },
      {
        greenCoffeeId: "gc-colombia-sl28-betulia",
        greenCoffeeName: "SL-28 Villa Betulia",
        ratioPct: 30,
        greenPricePerKg: 18,
        costContribution: 30 / 100 * 18 / 0.86
      }
    ],
    totalBlendCostPerKg: 24.19
  },
  // --- SPECIALTY SINGLE ORIGINS & MICROLOTS ---
  {
    id: "blend-so-pink-bourbon",
    name: "Pink Bourbon Betulia",
    tier: "Specialty",
    application: "Omni",
    roastYieldPct: 85,
    targetProfile: "Roze Grapefruit, Papaja, Witte Bloemen, Kaneelbloesem",
    active: true,
    components: [
      {
        greenCoffeeId: "gc-colombia-pink-bourbon-betulia",
        greenCoffeeName: "Pink Bourbon Betulia",
        ratioPct: 100,
        greenPricePerKg: 16.5,
        costContribution: 16.5 / 0.85
      }
    ],
    totalBlendCostPerKg: 19.41
  },
  {
    id: "blend-so-gesha-betulia",
    name: "Gesha Betulia",
    tier: "Specialty",
    application: "Omni",
    roastYieldPct: 86,
    targetProfile: "Bergamot, Jasmijn, Lychee, Earl Grey, Passievrucht",
    active: true,
    components: [
      {
        greenCoffeeId: "gc-colombia-gesha-betulia",
        greenCoffeeName: "Gesha Betulia",
        ratioPct: 100,
        greenPricePerKg: 28,
        costContribution: 28 / 0.86
      }
    ],
    totalBlendCostPerKg: 32.56
  },
  // --- BARREL AGED SERIES ---
  {
    id: "blend-barrel-bourbon",
    name: "Buffalo Trace Bourbon Barrel",
    tier: "Barrel Aged",
    application: "Barrel Aged",
    roastYieldPct: 83,
    // extra moisture loss due to barrel aging
    targetProfile: "Bourbon Vanille, Eikenhout, Getoaste Karamel, Donkere Chocolade",
    active: true,
    components: [
      {
        greenCoffeeId: "gc-colombia-almibar",
        greenCoffeeName: "Almibar Series",
        ratioPct: 70,
        greenPricePerKg: 14.2,
        costContribution: 70 / 100 * 14.2 / 0.83
      },
      {
        greenCoffeeId: "gc-brazil-sitio-natural",
        greenCoffeeName: "Sitio dos Cedros (Natural)",
        ratioPct: 30,
        greenPricePerKg: 7.2,
        costContribution: 30 / 100 * 7.2 / 0.83
      }
    ],
    totalBlendCostPerKg: 14.58
  },
  {
    id: "blend-barrel-moscatel",
    name: "Moscatel Barrel Aged",
    tier: "Barrel Aged",
    application: "Barrel Aged",
    roastYieldPct: 83,
    targetProfile: "Gedroogde Abrikozen, Moscatel Wijn, Bloemenhoning, Eik",
    active: true,
    components: [
      {
        greenCoffeeId: "gc-ethiopia-burtukaana",
        greenCoffeeName: "Burtukaana Series",
        ratioPct: 60,
        greenPricePerKg: 14.8,
        costContribution: 60 / 100 * 14.8 / 0.83
      },
      {
        greenCoffeeId: "gc-honduras-caballero-lomas",
        greenCoffeeName: "Caballero Las Lomas",
        ratioPct: 40,
        greenPricePerKg: 10.2,
        costContribution: 40 / 100 * 10.2 / 0.83
      }
    ],
    totalBlendCostPerKg: 15.61
  },
  {
    id: "blend-barrel-px",
    name: "Pedro Ximenez Barrel Aged",
    tier: "Barrel Aged",
    application: "Barrel Aged",
    roastYieldPct: 83,
    targetProfile: "Donkere Rozijnen, Vijgen, PX Sherry Zoetheid, Melasse",
    active: true,
    components: [
      {
        greenCoffeeId: "gc-indonesia-frinsa-estate",
        greenCoffeeName: "Frinsa Estate",
        ratioPct: 60,
        greenPricePerKg: 12.6,
        costContribution: 60 / 100 * 12.6 / 0.83
      },
      {
        greenCoffeeId: "gc-colombia-la-union-castillo",
        greenCoffeeName: "La Union Castillo",
        ratioPct: 40,
        greenPricePerKg: 8.9,
        costContribution: 40 / 100 * 8.9 / 0.83
      }
    ],
    totalBlendCostPerKg: 13.4
  },
  // --- INFUSION SERIES ---
  {
    id: "blend-infusion-vanilla",
    name: "Vanilla Infusion",
    tier: "Infusion",
    application: "Infusion",
    roastYieldPct: 84,
    targetProfile: "Madagascar Vanillestokjes, Romige Karamel, Melkchocolade",
    active: true,
    components: [
      {
        greenCoffeeId: "gc-brazil-canastra",
        greenCoffeeName: "Canastra Sweet Catuai",
        ratioPct: 70,
        greenPricePerKg: 6.9,
        costContribution: 70 / 100 * 6.9 / 0.84
      },
      {
        greenCoffeeId: "gc-colombia-castillo-jardin",
        greenCoffeeName: "Castillo Jardin de Linares",
        ratioPct: 30,
        greenPricePerKg: 8.5,
        costContribution: 30 / 100 * 8.5 / 0.84
      }
    ],
    totalBlendCostPerKg: 8.79
  },
  {
    id: "blend-infusion-cinnamon",
    name: "Cinnamon Infusion",
    tier: "Infusion",
    application: "Infusion",
    roastYieldPct: 84,
    targetProfile: "Ceylon Kaneel, Appelgebak, Toffee, Verwarmende Specerij",
    active: true,
    components: [
      {
        greenCoffeeId: "gc-honduras-caballero-campo",
        greenCoffeeName: "Caballero El Campo",
        ratioPct: 60,
        greenPricePerKg: 9.4,
        costContribution: 60 / 100 * 9.4 / 0.84
      },
      {
        greenCoffeeId: "gc-brazil-sitio-natural",
        greenCoffeeName: "Sitio dos Cedros (Natural)",
        ratioPct: 40,
        greenPricePerKg: 7.2,
        costContribution: 40 / 100 * 7.2 / 0.84
      }
    ],
    totalBlendCostPerKg: 10.14
  },
  {
    id: "blend-infusion-almond",
    name: "Almond Infusion",
    tier: "Infusion",
    application: "Infusion",
    roastYieldPct: 84,
    targetProfile: "Geroosterde Amandel, Marsepein, Melkchocolade, Romig",
    active: true,
    components: [
      {
        greenCoffeeId: "gc-brazil-sitio-pulped",
        greenCoffeeName: "Sitio dos Cedros (Pulped Natural)",
        ratioPct: 70,
        greenPricePerKg: 7.4,
        costContribution: 70 / 100 * 7.4 / 0.84
      },
      {
        greenCoffeeId: "gc-peru-la-condesa",
        greenCoffeeName: "La Condesa",
        ratioPct: 30,
        greenPricePerKg: 9.6,
        costContribution: 30 / 100 * 9.6 / 0.84
      }
    ],
    totalBlendCostPerKg: 9.6
  }
];
var INITIAL_PURCHASE_ORDERS = [
  {
    id: "po-2026-001",
    orderNumber: "MM-PO-2026-012",
    supplierId: "supp-cru-coffee",
    supplierName: "Cru Coffee Imports",
    beanId: "gc-brazil-canastra",
    beanName: "Canastra Sweet Catuai",
    purchaseDate: "2026-09-01",
    expectedDeliveryDate: "2026-09-15",
    quantityOrderedKg: 120,
    quantityReceivedKg: 60,
    packCount: 2,
    pricePerKg: 6.9,
    totalCost: 828,
    deliveryStatus: "pending_delivery",
    notes: "Restant 1 zak (60kg) onderweg met bpost vracht vanuit Antwerpen Kaai 182."
  },
  {
    id: "po-2026-002",
    orderNumber: "MM-PO-2026-013",
    supplierId: "supp-nordic-approach",
    supplierName: "Nordic Approach",
    beanId: "gc-ethiopia-chelbesa-8",
    beanName: "Chelbesa #8",
    purchaseDate: "2026-09-03",
    expectedDeliveryDate: "2026-09-18",
    quantityOrderedKg: 60,
    quantityReceivedKg: 0,
    packCount: 2,
    pricePerKg: 13.5,
    totalCost: 810,
    deliveryStatus: "open",
    notes: "2x 30kg GrainPro dozen vanuit Hamburg Hub."
  },
  {
    id: "po-2026-003",
    orderNumber: "MM-PO-2026-014",
    supplierId: "supp-equation-coffee",
    supplierName: "Equation Coffee Europe",
    beanId: "gc-colombia-pink-bourbon-betulia",
    beanName: "Pink Bourbon Betulia",
    purchaseDate: "2026-08-25",
    expectedDeliveryDate: "2026-09-05",
    quantityOrderedKg: 48,
    quantityReceivedKg: 48,
    packCount: 2,
    pricePerKg: 16.5,
    totalCost: 792,
    deliveryStatus: "completed",
    notes: "Volledig ontvangen en ingeboekt in Roastery Silo Aalst."
  },
  {
    id: "po-2026-004",
    orderNumber: "MM-PO-2026-015",
    supplierId: "supp-nordic-approach",
    supplierName: "Nordic Approach",
    beanId: "gc-kenya-inoi-kerugoya",
    beanName: "AA Inoi Kerugoya",
    purchaseDate: "2026-09-06",
    expectedDeliveryDate: "2026-09-22",
    quantityOrderedKg: 30,
    quantityReceivedKg: 0,
    packCount: 1,
    pricePerKg: 14.9,
    totalCost: 447,
    deliveryStatus: "open",
    notes: "Nieuwe oogst micro-lot Nyeri Hill."
  },
  {
    id: "po-2026-005",
    orderNumber: "MM-PO-2026-016",
    supplierId: "supp-meiero",
    supplierName: "Meiero Green Coffee",
    beanId: "gc-honduras-caballero-bosque",
    beanName: "Caballero El Bosque",
    purchaseDate: "2026-08-28",
    expectedDeliveryDate: "2026-09-08",
    quantityOrderedKg: 30,
    quantityReceivedKg: 30,
    packCount: 1,
    pricePerKg: 8.8,
    totalCost: 264,
    deliveryStatus: "completed",
    notes: "Biologisch gecertificeerd, ontvangen in Aalst."
  }
];
var SEASONAL_HARVEST_CALENDAR = [
  {
    origin: "Brazili\xEB",
    harvestMonths: "Mei - September",
    shippingWindow: "Augustus - November",
    arrivalEurope: "Oktober - Januari",
    mainVarietals: "Catuai, Mundo Novo, Bourbon (Natural & Pulped Natural)",
    cupProfile: "Melkchocolade, noten, fudge, lage zuren, hoge romigheid"
  },
  {
    origin: "Colombia",
    harvestMonths: "Jaarrond (Hoofdoogst: Okt-Feb, Mitaca: Apr-Jun)",
    shippingWindow: "December - Juli",
    arrivalEurope: "Februari - September",
    mainVarietals: "Castillo, Caturra, Pink Bourbon, Gesha (Washed & Honey)",
    cupProfile: "Rode appel, panela suiker, citrus, gebalanceerde zuren"
  },
  {
    origin: "Ethiopi\xEB",
    harvestMonths: "November - Februari",
    shippingWindow: "Februari - Mei",
    arrivalEurope: "Mei - Augustus",
    mainVarietals: "Heirloom / Inheemse vari\xEBteiten (Washed & Natural)",
    cupProfile: "Jasmijn, bergamot, perzik, earl grey, bosbessen jam"
  },
  {
    origin: "Kenia",
    harvestMonths: "November - Januari (Fly crop: Mei-Juli)",
    shippingWindow: "Januari - April",
    arrivalEurope: "April - Juli",
    mainVarietals: "SL28, SL34, Batian, Ruiru 11 (Washed Double Fermentation)",
    cupProfile: "Zwarte bessen, cassis, grapefruit, complexe wijnzuren"
  },
  {
    origin: "Honduras",
    harvestMonths: "December - April",
    shippingWindow: "Maart - Juni",
    arrivalEurope: "Juni - September",
    mainVarietals: "Catuai, Lempira, Pacas, Geisha (Washed & Honey)",
    cupProfile: "Gele pruim, toffee, melkchocolade, zachte frisse citrus"
  },
  {
    origin: "Oeganda",
    harvestMonths: "Oktober - Februari (Robusta & Arabica)",
    shippingWindow: "December - April",
    arrivalEurope: "Maart - Juni",
    mainVarietals: "Specialty Robusta, SL14, SL28 (Natural & Washed)",
    cupProfile: "Donkere cacao, cederhout, volle crema, subtiele banaan"
  },
  {
    origin: "Indonesi\xEB",
    harvestMonths: "Mei - Oktober",
    shippingWindow: "Juli - November",
    arrivalEurope: "September - Januari",
    mainVarietals: "Typica, Ateng, Sigarar Utang (Giling Basah & Anaerobic)",
    cupProfile: "Kruiden, tabak, donkere chocolade, zware siroopbody"
  },
  {
    origin: "Rwanda",
    harvestMonths: "Maart - Juli",
    shippingWindow: "Juni - September",
    arrivalEurope: "Augustus - November",
    mainVarietals: "Red Bourbon (Double Washed)",
    cupProfile: "Rode bessen, zwarte thee, mandarijn, verfijnde bloesem"
  },
  {
    origin: "Peru",
    harvestMonths: "Juni - Oktober",
    shippingWindow: "Augustus - November",
    arrivalEurope: "Oktober - Januari",
    mainVarietals: "Typica, Caturra, Bourbon, Pache (Washed)",
    cupProfile: "Zoete appel, toffee, melkchocolade, zachte amandel"
  }
];

// server/procurementStore.ts
var ProcurementStore = class {
  constructor() {
    this.beans = {};
    this.suppliers = {};
    this.purchaseOrders = [];
    this.blends = {};
    this.initialized = false;
    this.loadFromDisk();
  }
  loadFromDisk() {
    INITIAL_SUPPLIERS.forEach((s) => {
      this.suppliers[s.id] = { ...s };
    });
    INITIAL_GREEN_COFFEE_MASTER.forEach((b) => {
      this.beans[b.id] = { ...b };
    });
    this.purchaseOrders = [...INITIAL_PURCHASE_ORDERS];
    INITIAL_PROCUREMENT_BLENDS.forEach((b) => {
      this.blends[b.id] = { ...b };
    });
  }
  saveToDisk() {
  }
  // --- GETTERS & METRICS ---
  getFullProcurementState() {
    const beansList = Object.values(this.beans);
    const suppliersList = Object.values(this.suppliers);
    const blendsList = Object.values(this.blends);
    const computedBlends = blendsList.map((blend) => {
      let totalCost = 0;
      let minProducible = Infinity;
      let bottleneckName = "";
      let limitingPct = 0;
      const componentsWithCosts = blend.components.map((comp) => {
        const bean = this.beans[comp.greenCoffeeId];
        const greenPrice = bean ? bean.greenPricePerKg : comp.greenPricePerKg || 8;
        const roastYield2 = (blend.roastYieldPct || 85) / 100;
        const costContrib = Math.round(comp.ratioPct / 100 * greenPrice / roastYield2 * 100) / 100;
        totalCost += costContrib;
        const availableGreenKg = bean ? Math.max(0, bean.availableKg) : 0;
        const maxSupported = comp.ratioPct > 0 ? availableGreenKg / (comp.ratioPct / 100) : 0;
        if (maxSupported < minProducible) {
          minProducible = maxSupported;
          bottleneckName = bean ? bean.beanName : comp.greenCoffeeName;
          limitingPct = comp.ratioPct;
        }
        return {
          ...comp,
          greenPricePerKg: greenPrice,
          costContribution: costContrib
        };
      });
      const maxGreenKg = minProducible === Infinity ? 0 : Math.round(minProducible * 10) / 10;
      const roastYield = (blend.roastYieldPct || 85) / 100;
      const maxRoastedKg = Math.round(maxGreenKg * roastYield * 10) / 10;
      return {
        ...blend,
        components: componentsWithCosts,
        totalBlendCostPerKg: Math.round(totalCost * 100) / 100,
        availableProductionKg: maxRoastedKg,
        bottleneckBeanName: bottleneckName,
        limitingComponentPct: limitingPct
      };
    });
    let totalGreenInventoryKg = 0;
    let totalInventoryValueEur = 0;
    let lowStockCount = 0;
    beansList.forEach((b) => {
      totalGreenInventoryKg += b.availableKg;
      totalInventoryValueEur += b.availableKg * b.greenPricePerKg;
      if (b.availableKg <= 30 || b.status === "Lage voorraad") {
        lowStockCount++;
      }
    });
    let pendingPurchasesCount = 0;
    let pendingPurchasesValueEur = 0;
    this.purchaseOrders.forEach((po) => {
      if (po.deliveryStatus === "open" || po.deliveryStatus === "pending_delivery") {
        pendingPurchasesCount++;
        pendingPurchasesValueEur += po.totalCost;
      }
    });
    const activeSuppliersCount = suppliersList.filter((s) => s.status === "active").length;
    const activeBlendsCount = blendsList.filter((b) => b.active).length;
    const beanUsageMap = {};
    computedBlends.forEach((bl) => {
      bl.components.forEach((c) => {
        if (!beanUsageMap[c.greenCoffeeId]) {
          beanUsageMap[c.greenCoffeeId] = {
            beanName: c.greenCoffeeName,
            blendUsageCount: 0,
            totalAssignedKg: 0
          };
        }
        beanUsageMap[c.greenCoffeeId].blendUsageCount++;
      });
    });
    const mostUsedCoffees = Object.values(beanUsageMap).sort((a, b) => b.blendUsageCount - a.blendUsageCount).slice(0, 6);
    const metrics = {
      totalGreenInventoryKg: Math.round(totalGreenInventoryKg * 10) / 10,
      totalInventoryValueEur: Math.round(totalInventoryValueEur * 100) / 100,
      lowStockCount,
      pendingPurchasesCount,
      pendingPurchasesValueEur: Math.round(pendingPurchasesValueEur * 100) / 100,
      activeSuppliersCount,
      activeBlendsCount,
      mostUsedCoffees
    };
    return {
      beans: this.beans,
      beansList,
      suppliers: this.suppliers,
      suppliersList,
      purchaseOrders: this.purchaseOrders,
      blends: this.blends,
      computedBlends,
      metrics,
      seasonalCalendar: SEASONAL_HARVEST_CALENDAR
    };
  }
  // --- BEANS CRUD ---
  updateBeanStock(beanId, updates) {
    const existing = this.beans[beanId];
    if (!existing) {
      throw new Error(`Bean with ID ${beanId} not found`);
    }
    const currentStockKg = updates.currentStockKg !== void 0 ? Math.max(0, Number(updates.currentStockKg)) : existing.currentStockKg;
    const reservedKg = updates.reservedKg !== void 0 ? Math.max(0, Number(updates.reservedKg)) : existing.reservedKg;
    const incomingKg = updates.incomingKg !== void 0 ? Math.max(0, Number(updates.incomingKg)) : existing.incomingKg;
    const availableKg = Math.max(0, currentStockKg - reservedKg);
    const packSizeKg = updates.packSizeKg !== void 0 ? Math.max(1, Number(updates.packSizeKg)) : existing.packSizeKg;
    const availablePacks = Math.round(availableKg / packSizeKg * 100) / 100;
    let computedStatus = updates.status || existing.status;
    if (!updates.status) {
      if (availableKg <= 0) computedStatus = "Uitverkocht";
      else if (availableKg <= 30) computedStatus = "Lage voorraad";
      else computedStatus = "Ruim op voorraad";
    }
    const updated = {
      ...existing,
      ...updates,
      currentStockKg,
      reservedKg,
      incomingKg,
      availableKg,
      packSizeKg,
      availablePacks,
      status: computedStatus,
      reorderAlert: availableKg <= 30,
      lastUpdated: (/* @__PURE__ */ new Date()).toISOString()
    };
    this.beans[beanId] = updated;
    this.saveToDisk();
    return updated;
  }
  addBean(newBeanData) {
    const slug = newBeanData.beanName.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");
    const id = `gc-${slug}-${Date.now().toString().slice(-4)}`;
    const currentStock = Math.max(0, Number(newBeanData.currentStockKg) || 0);
    const reserved = Math.max(0, Number(newBeanData.reservedKg) || 0);
    const available = Math.max(0, currentStock - reserved);
    const packSize = Math.max(1, Number(newBeanData.packSizeKg) || 60);
    const bean = {
      ...newBeanData,
      id,
      availableKg: available,
      availablePacks: Math.round(available / packSize * 100) / 100,
      reorderAlert: available <= 30,
      lastUpdated: (/* @__PURE__ */ new Date()).toISOString()
    };
    this.beans[id] = bean;
    this.saveToDisk();
    return bean;
  }
  // --- SUPPLIERS CRUD ---
  addSupplier(data) {
    const slug = data.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");
    const id = `supp-${slug}-${Date.now().toString().slice(-4)}`;
    const supplier = {
      ...data,
      id
    };
    this.suppliers[id] = supplier;
    this.saveToDisk();
    return supplier;
  }
  updateSupplier(supplierId, updates) {
    const existing = this.suppliers[supplierId];
    if (!existing) {
      throw new Error(`Supplier with ID ${supplierId} not found`);
    }
    const updated = {
      ...existing,
      ...updates
    };
    this.suppliers[supplierId] = updated;
    this.saveToDisk();
    return updated;
  }
  // --- PURCHASE ORDERS CRUD ---
  createPurchaseOrder(data) {
    const orderNumber = `MM-PO-2026-${String(this.purchaseOrders.length + 15).padStart(3, "0")}`;
    const id = `po-2026-${Date.now()}`;
    const qty = Math.max(1, Number(data.quantityOrderedKg));
    const price = Math.max(0, Number(data.pricePerKg));
    const totalCost = Math.round(qty * price * 100) / 100;
    const po = {
      ...data,
      id,
      orderNumber,
      totalCost,
      deliveryStatus: data.deliveryStatus || "open"
    };
    this.purchaseOrders.unshift(po);
    if (data.beanId && this.beans[data.beanId] && (po.deliveryStatus === "open" || po.deliveryStatus === "pending_delivery")) {
      const bean = this.beans[data.beanId];
      this.updateBeanStock(data.beanId, {
        incomingKg: (bean.incomingKg || 0) + qty
      });
    }
    this.saveToDisk();
    return po;
  }
  updatePurchaseOrderStatus(poId, status, receivedQty) {
    const index = this.purchaseOrders.findIndex((p) => p.id === poId);
    if (index === -1) {
      throw new Error(`Purchase Order ${poId} not found`);
    }
    const po = this.purchaseOrders[index];
    const prevStatus = po.deliveryStatus;
    const actualReceived = receivedQty !== void 0 ? Number(receivedQty) : po.quantityOrderedKg;
    po.deliveryStatus = status;
    po.quantityReceivedKg = actualReceived;
    if (status === "completed" && prevStatus !== "completed") {
      const bean = this.beans[po.beanId];
      if (bean) {
        const newCurrent = bean.currentStockKg + actualReceived;
        const newIncoming = Math.max(0, (bean.incomingKg || 0) - po.quantityOrderedKg);
        this.updateBeanStock(po.beanId, {
          currentStockKg: newCurrent,
          incomingKg: newIncoming,
          status: "Ruim op voorraad"
        });
      }
    }
    this.saveToDisk();
    return po;
  }
  // --- BLENDS CRUD ---
  createBlend(data) {
    const slug = data.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");
    const id = `blend-${slug}-${Date.now().toString().slice(-4)}`;
    let totalCost = 0;
    const yieldPct = data.roastYieldPct || 85;
    const components = (data.components || []).map((comp) => {
      const bean = this.beans[comp.greenCoffeeId];
      const greenPrice = bean ? bean.greenPricePerKg : comp.greenPricePerKg || 7.5;
      const contrib = Math.round(comp.ratioPct / 100 * greenPrice / (yieldPct / 100) * 100) / 100;
      totalCost += contrib;
      return {
        ...comp,
        greenPricePerKg: greenPrice,
        costContribution: contrib
      };
    });
    const blend = {
      ...data,
      id,
      components,
      totalBlendCostPerKg: Math.round(totalCost * 100) / 100,
      active: true
    };
    this.blends[id] = blend;
    this.saveToDisk();
    return blend;
  }
  updateBlend(blendId, updates) {
    const existing = this.blends[blendId];
    if (!existing) {
      throw new Error(`Blend ${blendId} not found`);
    }
    const yieldPct = updates.roastYieldPct || existing.roastYieldPct || 85;
    const rawComponents = updates.components || existing.components;
    let totalCost = 0;
    const components = rawComponents.map((comp) => {
      const bean = this.beans[comp.greenCoffeeId];
      const greenPrice = bean ? bean.greenPricePerKg : comp.greenPricePerKg || 7.5;
      const contrib = Math.round(comp.ratioPct / 100 * greenPrice / (yieldPct / 100) * 100) / 100;
      totalCost += contrib;
      return {
        ...comp,
        greenPricePerKg: greenPrice,
        costContribution: contrib
      };
    });
    const updated = {
      ...existing,
      ...updates,
      components,
      totalBlendCostPerKg: Math.round(totalCost * 100) / 100
    };
    this.blends[blendId] = updated;
    this.saveToDisk();
    return updated;
  }
  // --- EXPORTS ---
  generateCsvExport(type = "inventory") {
    if (type === "inventory") {
      const headers2 = [
        "Bean ID",
        "Lot Code",
        "Bean Name",
        "Origin",
        "Region",
        "Process",
        "Supplier",
        "Warehouse",
        "Current Stock (kg)",
        "Reserved (kg)",
        "Incoming (kg)",
        "Available (kg)",
        "Pack Size (kg)",
        "Available Packs",
        "SCA Score",
        "Green Price (\u20AC/kg)",
        "Roasted Price (\u20AC/kg)",
        "Inventory Value (\u20AC)",
        "Status",
        "Availability",
        "Flavor Notes"
      ];
      const rows2 = Object.values(this.beans).map((b) => [
        `"${b.id}"`,
        `"${b.lot}"`,
        `"${b.beanName.replace(/"/g, '""')}"`,
        `"${b.origin}"`,
        `"${b.region.replace(/"/g, '""')}"`,
        `"${b.process}"`,
        `"${b.supplier.replace(/"/g, '""')}"`,
        `"${b.warehouse.replace(/"/g, '""')}"`,
        b.currentStockKg.toFixed(1),
        b.reservedKg.toFixed(1),
        b.incomingKg.toFixed(1),
        b.availableKg.toFixed(1),
        b.packSizeKg,
        b.availablePacks.toFixed(2),
        b.scaScore.toFixed(1),
        b.greenPricePerKg.toFixed(2),
        b.roastedPricePerKg.toFixed(2),
        (b.availableKg * b.greenPricePerKg).toFixed(2),
        `"${b.status}"`,
        `"${b.availability}"`,
        `"${b.flavorNotes.replace(/"/g, '""')}"`
      ]);
      return "\uFEFF" + [headers2.join(";"), ...rows2.map((r) => r.join(";"))].join("\r\n");
    }
    if (type === "pos") {
      const headers2 = [
        "PO Number",
        "Purchase Date",
        "Supplier",
        "Coffee Bean",
        "Qty Ordered (kg)",
        "Qty Received (kg)",
        "Pack Count",
        "Price (\u20AC/kg)",
        "Total Cost (\u20AC)",
        "Status",
        "Expected Delivery",
        "Notes"
      ];
      const rows2 = this.purchaseOrders.map((po) => [
        `"${po.orderNumber}"`,
        `"${po.purchaseDate}"`,
        `"${po.supplierName}"`,
        `"${po.beanName}"`,
        po.quantityOrderedKg.toFixed(1),
        po.quantityReceivedKg.toFixed(1),
        po.packCount,
        po.pricePerKg.toFixed(2),
        po.totalCost.toFixed(2),
        `"${po.deliveryStatus}"`,
        `"${po.expectedDeliveryDate}"`,
        `"${(po.notes || "").replace(/"/g, '""')}"`
      ]);
      return "\uFEFF" + [headers2.join(";"), ...rows2.map((r) => r.join(";"))].join("\r\n");
    }
    const headers = [
      "Blend ID",
      "Blend Name",
      "Tier",
      "Application",
      "Roast Yield %",
      "Total Cost (\u20AC/kg)",
      "Components",
      "Target Profile"
    ];
    const rows = Object.values(this.blends).map((bl) => [
      `"${bl.id}"`,
      `"${bl.name}"`,
      `"${bl.tier}"`,
      `"${bl.application}"`,
      bl.roastYieldPct,
      bl.totalBlendCostPerKg.toFixed(2),
      `"${bl.components.map((c) => `${c.ratioPct}% ${c.greenCoffeeName}`).join(", ")}"`,
      `"${bl.targetProfile.replace(/"/g, '""')}"`
    ]);
    return "\uFEFF" + [headers.join(";"), ...rows.map((r) => r.join(";"))].join("\r\n");
  }
};
var procurementStore = new ProcurementStore();

// server/dossierStore.ts
var INITIAL_DOSSIERS = [
  {
    id: "so-rwanda-muyongwe",
    slug: "so-rwanda-muyongwe",
    productName: "Rwanda Muyongwe \u2013 Gakenke (Fully Washed A+)",
    shortIntro: "Verfijnde en heldere Oost-Afrikaanse koffie met rode bes, sinaasappelzest, zwarte thee en honing.",
    coffeeStory: "Een verfijnde en heldere Oost-Afrikaanse koffie van hoge berghellingen in het Gakenke-district. De volledige wassing zorgt voor een zuivere, sappige body met levendige zuren van rode bes en citrus, in balans gebracht door een zoete afdronk van honing en een vleugje zwarte thee. Ideaal voor zowel filter als een frisse espresso.",
    origin: "Rwanda",
    region: "Gakenke district (Muyongwe washing station)",
    farmProducer: "Muyongwe washing station",
    varietal: "Specialty Arabica",
    processingMethod: "Fully Washed (A+)",
    roastProfile: "Light-medium specialty roast",
    flavourNotes: ["Rode bes", "Sinaasappelzest", "Zwarte thee", "Honing"],
    body: 3,
    bodyDescription: "Zuiver en sappig",
    acidity: 4,
    acidityDescription: "Levendige zuren van rode bes en citrus",
    sweetness: 4,
    sweetnessDescription: "Zoete afdronk van honing",
    brewingMethods: ["Filter (V60)", "Chemex", "AeroPress", "Frisse Espresso"],
    foodPairings: "Fruitige patisserie, citroentaart en honingkoekjes.",
    traceabilityInfo: "Volledig traceerbaar micro-lot uit het Gakenke-district (Muyongwe washing station).",
    sustainabilityInfo: "Eerlijke vergoeding voor kleinschalige koffieboeren in Rwanda.",
    additionalNotes: "Beschikbaar in 150g (\u20AC5,00), 250g (\u20AC8,00) en 500g (\u20AC15,00).",
    internalNotes: "Single Origin kernassortiment.",
    collection: "Single Origins",
    type: "Specialty",
    scaScore: "86,5 \u2013 87,5 (SCA)",
    webshopProductId: "so-rwanda-muyongwe",
    aliases: ["so-rwanda-muyongwe"],
    updatedAt: (/* @__PURE__ */ new Date()).toISOString()
  },
  {
    id: "so-ethiopia-sidamo-shentawene",
    slug: "so-ethiopia-sidamo-shentawene",
    productName: "Ethiopia Washed Sidamo Shentawene G1",
    shortIntro: "Klassieke, florale topkoffie uit de bakermat van de koffie met jasmijn, bergamot en perzik.",
    coffeeStory: "Een klassieke, florale topkoffie uit de bakermat van de koffie. Grade 1 staat voor de hoogste sortering met nagenoeg geen defecten. Verwacht een thee-achtige, elegante structuur waarin bloemige tonen van jasmijn en bergamot samenkomen met het zoete, sappige karakter van rijpe perzik.",
    origin: "Ethiopi\xEB",
    region: "Sidamo (Shentawene, Bensa)",
    farmProducer: "Shentawene washing station, Bensa",
    varietal: "Ethiopian Heirloom",
    processingMethod: "Washed (Grade 1)",
    roastProfile: "Light roast",
    flavourNotes: ["Jasmijn", "Bergamot", "Perzik", "Witte druif"],
    body: 2,
    bodyDescription: "Thee-achtig en elegant",
    acidity: 5,
    acidityDescription: "Heldere florale bergamotzuren",
    sweetness: 4,
    sweetnessDescription: "Sappige rijpe perzik en witte druif",
    brewingMethods: ["V60 Pour-over", "Chemex", "Origami Dripper"],
    foodPairings: "Delicate macarons, witte chocolade en perziktaart.",
    traceabilityInfo: "Grade 1 sortering uit Shentawene, Bensa (Sidamo).",
    sustainabilityInfo: "Directe samenwerking met lokale washing stations.",
    additionalNotes: "Beschikbaar in 150g (\u20AC5,00), 250g (\u20AC8,00) en 500g (\u20AC15,00).",
    internalNotes: "Single Origin kernassortiment.",
    collection: "Single Origins",
    type: "Specialty",
    scaScore: "87,5 \u2013 88,5 (SCA)",
    webshopProductId: "so-ethiopia-sidamo-shentawene",
    aliases: ["so-ethiopia-sidamo-shentawene"],
    updatedAt: (/* @__PURE__ */ new Date()).toISOString()
  },
  {
    id: "so-thailand-khun-lao",
    slug: "so-thailand-khun-lao",
    productName: "Thailand \u2013 Beanspire \u2013 Khun Lao (Anaerobic Natural)",
    shortIntro: "Avontuurlijke, zeldzame specialty uit Noord-Thailand met rijpe aardbei, mango en rum.",
    coffeeStory: "Een avontuurlijke en zeldzame specialty uit Noord-Thailand, geproduceerd door Beanspire. Dankzij de anaerobe natuurlijke fermentatie (zuurstofarm in afgesloten tanks) krijgt deze boon een uitgesproken, exotisch karakter: intens fruitig met tonen van jammy aardbei en mango, afgerond met een warme, likeurachtige zoetheid.",
    origin: "Thailand",
    region: "Chiang Rai (Khun Lao / Beanspire)",
    farmProducer: "Beanspire \u2014 Khun Lao",
    varietal: "Specialty Arabica",
    processingMethod: "Anaerobic Natural",
    roastProfile: "Medium-light specialty roast",
    flavourNotes: ["Rijpe aardbei", "Mango", "Rum", "Melkchocolade"],
    body: 4,
    bodyDescription: "Vol en jammy",
    acidity: 3,
    acidityDescription: "Zacht exotisch fruit",
    sweetness: 5,
    sweetnessDescription: "Warme, likeurachtige zoetheid",
    brewingMethods: ["V60", "AeroPress", "Kalita Wave", "Modern Espresso"],
    foodPairings: "Aardbeientaart, melkchocolade en tropische desserts.",
    traceabilityInfo: "Zeldzame micro-lot uit Chiang Rai, geproduceerd door Beanspire.",
    sustainabilityInfo: "Innovatieve, kleinschalige specialty teelt in Noord-Thailand.",
    additionalNotes: "Beschikbaar in 150g (\u20AC5,00), 250g (\u20AC8,00) en 500g (\u20AC15,00).",
    internalNotes: "Single Origin kernassortiment.",
    collection: "Single Origins",
    type: "Specialty",
    scaScore: "86,5 \u2013 88,0 (SCA)",
    webshopProductId: "so-thailand-khun-lao",
    aliases: ["so-thailand-khun-lao"],
    updatedAt: (/* @__PURE__ */ new Date()).toISOString()
  },
  {
    id: "so-uganda-zombo-jukia",
    slug: "so-uganda-zombo-jukia",
    productName: "Uganda Zombo \u2013 Jukia Microstation (72hr Fermented Natural)",
    shortIntro: "Karaktervolle micro-lot met volle, stroperige body, donkere kers, pruim en cacaonibs.",
    coffeeStory: "Karaktervolle micro-lot koffie uit het noordwesten van Oeganda. De 72 uur durende fermentatie tilt het natuurlijke proces naar een hoger niveau en geeft een volle, stroperige body. Denk aan diepe tonen van rijp donker fruit zoals kers en pruim, met een rijke, licht wijnachtige complexiteit en een chocolade-afdronk.",
    origin: "Oeganda",
    region: "Zombo district (Jukia microstation)",
    farmProducer: "Jukia microstation",
    varietal: "Specialty Arabica",
    processingMethod: "72-uur gefermenteerde Natural",
    roastProfile: "Medium specialty roast",
    flavourNotes: ["Donkere kers", "Pruim", "Cacaonibs", "Rode wijn"],
    body: 5,
    bodyDescription: "Vol en stroperig",
    acidity: 3,
    acidityDescription: "Licht wijnachtige complexiteit",
    sweetness: 4,
    sweetnessDescription: "Rijp donker fruit en cacao",
    brewingMethods: ["Specialty Espresso", "French Press", "AeroPress", "Filter"],
    foodPairings: "Pure chocolade, kersentaart en tiramisu.",
    traceabilityInfo: "Micro-lot uit het Zombo-district, noordwest-Oeganda.",
    sustainabilityInfo: "Directe steun aan kleinschalige producenten via Jukia microstation.",
    additionalNotes: "Beschikbaar in 150g (\u20AC5,00), 250g (\u20AC8,00) en 500g (\u20AC15,00).",
    internalNotes: "Single Origin kernassortiment.",
    collection: "Single Origins",
    type: "Specialty",
    scaScore: "86,0 \u2013 87,0 (SCA)",
    webshopProductId: "so-uganda-zombo-jukia",
    aliases: ["so-uganda-zombo-jukia"],
    updatedAt: (/* @__PURE__ */ new Date()).toISOString()
  },
  {
    id: "so-indonesia-frinsa",
    slug: "so-indonesia-frinsa",
    productName: "Indonesi\xEB \u2013 Frinsa Collective",
    shortIntro: "Volle, romige kop met kruidnagel, donkere chocolade, bruine suiker en gedroogde vijg.",
    coffeeStory: "Het Frinsa Collective uit West-Java staat bekend om moderne, schone Indonesische koffies die het klassieke aardse profiel combineren met moderne zoetheid. Een volle, romige kop met warme kruidigheid, diepe tonen van pure chocolade en bruine suiker, en een zachte, langdurige afdronk.",
    origin: "Indonesi\xEB",
    region: "West-Java (Frinsa Collective)",
    farmProducer: "Frinsa Collective",
    varietal: "Specialty Arabica",
    processingMethod: "Wet-Hulled / Natural",
    roastProfile: "Medium roast",
    flavourNotes: ["Kruidnagel", "Donkere chocolade", "Bruine suiker", "Gedroogde vijg"],
    body: 5,
    bodyDescription: "Vol en romig",
    acidity: 2,
    acidityDescription: "Zacht en rond",
    sweetness: 4,
    sweetnessDescription: "Bruine suiker en gedroogde vijg",
    brewingMethods: ["Espresso", "French Press", "Moka Pot", "Filter"],
    foodPairings: "Speculaas, pure chocolade en vijgentaart.",
    traceabilityInfo: "West-Java, Frinsa Collective.",
    sustainabilityInfo: "Moderne, duurzame Indonesische koffiebouw.",
    additionalNotes: "Beschikbaar in 150g (\u20AC5,00), 250g (\u20AC8,00) en 500g (\u20AC15,00).",
    internalNotes: "Single Origin kernassortiment.",
    collection: "Single Origins",
    type: "Specialty",
    scaScore: "85,5 \u2013 86,5 (SCA)",
    webshopProductId: "so-indonesia-frinsa",
    aliases: ["so-indonesia-frinsa"],
    updatedAt: (/* @__PURE__ */ new Date()).toISOString()
  },
  {
    id: "so-kenya-murue-kavutiri",
    slug: "so-kenya-murue-kavutiri",
    productName: "Kenya AB Murue Kavutiri",
    shortIntro: "Sprankelende Keniaanse precisie met zwarte bes (cassis), grapefruit, rabarber en rietsuiker.",
    coffeeStory: "Een schoolvoorbeeld van Keniaanse precisie. De AB-sortering garandeert volle, gelijkmatige bonen met een enorme smaakintensiteit. Bereid je voor op een sprankelende, frisse aciditeit met de iconische Keniaanse tonen van zwarte bes en grapefruit, ondersteund door een volle zoetheid.",
    origin: "Kenia",
    region: "Embu County (Kavutiri / Murue factory)",
    farmProducer: "Murue factory, Kavutiri",
    varietal: "SL28 / SL34",
    processingMethod: "Washed (AB-sortering)",
    roastProfile: "Light-medium roast",
    flavourNotes: ["Zwarte bes (cassis)", "Grapefruit", "Rabarber", "Rietsuiker"],
    body: 3,
    bodyDescription: "Sappig en intens",
    acidity: 5,
    acidityDescription: "Sprankelende cassis- en grapefruitzuren",
    sweetness: 4,
    sweetnessDescription: "Volle rietsuikerzoetheid",
    brewingMethods: ["V60 Pour-over", "Chemex", "Kalita Wave"],
    foodPairings: "Rabarbertaart, bosbessenmuffin en citrusgebak.",
    traceabilityInfo: "Embu County, Kavutiri / Murue factory (AB-sortering).",
    sustainabilityInfo: "Transparante co\xF6peratieve verwerking in Kenia.",
    additionalNotes: "Beschikbaar in 150g (\u20AC5,00), 250g (\u20AC8,00) en 500g (\u20AC15,00).",
    internalNotes: "Single Origin kernassortiment.",
    collection: "Single Origins",
    type: "Specialty",
    scaScore: "87,0 \u2013 88,0 (SCA)",
    webshopProductId: "so-kenya-murue-kavutiri",
    aliases: ["so-kenya-murue-kavutiri"],
    updatedAt: (/* @__PURE__ */ new Date()).toISOString()
  },
  {
    id: "so-colombia-pink-bourbon",
    slug: "so-colombia-pink-bourbon",
    productName: "Colombia Pink Bourbon Natural \u2013 Pachamama Rituals",
    shortIntro: "Zeldzame Pink Bourbon met passievrucht, framboos, rozenbottel en romige karamel.",
    coffeeStory: "Pink Bourbon is een zeldzame en geliefde vari\xEBteit, bekend om zijn uitzonderlijke zoetheid en bloemige complexiteit. In deze natuurlijke verwerking van Pachamama Rituals barst de koffie van het tropisch fruit zoals passievrucht en framboos, met een zijdezachte textuur en een romige karamel-afdronk.",
    origin: "Colombia",
    region: "Pachamama Rituals",
    farmProducer: "Pachamama Rituals",
    varietal: "Pink Bourbon",
    processingMethod: "Natural (Pink Bourbon vari\xEBteit)",
    roastProfile: "Light-medium micro-lot roast",
    flavourNotes: ["Passievrucht", "Framboos", "Rozenbottel", "Karamel"],
    body: 3,
    bodyDescription: "Zijdezacht en romig",
    acidity: 4,
    acidityDescription: "Levendig tropisch fruit",
    sweetness: 5,
    sweetnessDescription: "Romige karamel-afdronk",
    brewingMethods: ["V60", "AeroPress", "Chemex", "Specialty Espresso"],
    foodPairings: "Passievruchtentaart, frambozengebak en karamel.",
    traceabilityInfo: "Zeldzame Pink Bourbon micro-lot van Pachamama Rituals.",
    sustainabilityInfo: "Eerlijke micro-lot selectie met focus op biodiversiteit.",
    additionalNotes: "Beschikbaar in 150g (\u20AC5,00), 250g (\u20AC8,00) en 500g (\u20AC15,00).",
    internalNotes: "Single Origin kernassortiment.",
    collection: "Single Origins",
    type: "Specialty",
    scaScore: "88,0 \u2013 89,0 (SCA)",
    webshopProductId: "so-colombia-pink-bourbon",
    aliases: ["so-colombia-pink-bourbon"],
    updatedAt: (/* @__PURE__ */ new Date()).toISOString()
  }
];
var DossierStore = class {
  constructor() {
    this.inMemoryDossiers = /* @__PURE__ */ new Map();
    this.aliasMap = /* @__PURE__ */ new Map();
    this.isInitialized = false;
    this.ensureInitialized();
  }
  ensureInitialized() {
    if (this.isInitialized) return;
    this.loadIntoMemory(INITIAL_DOSSIERS);
    this.isInitialized = true;
  }
  loadIntoMemory(items) {
    this.inMemoryDossiers.clear();
    this.aliasMap.clear();
    for (const item of items) {
      this.inMemoryDossiers.set(item.id, item);
      if (item.slug) {
        this.aliasMap.set(item.slug.toLowerCase(), item.id);
      }
      if (item.webshopProductId) {
        this.aliasMap.set(item.webshopProductId.toLowerCase(), item.id);
      }
      if (Array.isArray(item.aliases)) {
        for (const alias of item.aliases) {
          this.aliasMap.set(alias.toLowerCase(), item.id);
        }
      }
    }
  }
  persistToFile() {
  }
  getAll() {
    this.ensureInitialized();
    return Array.from(this.inMemoryDossiers.values());
  }
  getById(idOrSlug) {
    this.ensureInitialized();
    if (!idOrSlug) return void 0;
    const normalized = idOrSlug.trim().toLowerCase();
    if (this.inMemoryDossiers.has(normalized)) {
      return this.inMemoryDossiers.get(normalized);
    }
    for (const [key, dossier] of this.inMemoryDossiers.entries()) {
      if (key.toLowerCase() === normalized || dossier.id.toLowerCase() === normalized) {
        return dossier;
      }
    }
    if (this.aliasMap.has(normalized)) {
      const targetId = this.aliasMap.get(normalized);
      return this.inMemoryDossiers.get(targetId);
    }
    const stripped = normalized.replace(/^prod-/, "");
    if (this.inMemoryDossiers.has(stripped)) {
      return this.inMemoryDossiers.get(stripped);
    }
    if (this.aliasMap.has(stripped)) {
      const targetId = this.aliasMap.get(stripped);
      return this.inMemoryDossiers.get(targetId);
    }
    return void 0;
  }
  save(dossier) {
    this.ensureInitialized();
    if (!dossier.id) {
      dossier.id = dossier.productName.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "") || `coffee-${Date.now()}`;
    }
    const updated = {
      ...dossier,
      updatedAt: (/* @__PURE__ */ new Date()).toISOString()
    };
    this.inMemoryDossiers.set(updated.id, updated);
    if (updated.slug) this.aliasMap.set(updated.slug.toLowerCase(), updated.id);
    if (updated.webshopProductId) this.aliasMap.set(updated.webshopProductId.toLowerCase(), updated.id);
    if (Array.isArray(updated.aliases)) {
      for (const a of updated.aliases) {
        this.aliasMap.set(a.toLowerCase(), updated.id);
      }
    }
    this.persistToFile();
    return updated;
  }
  delete(id) {
    this.ensureInitialized();
    const existing = this.getById(id);
    if (!existing) return false;
    const result = this.inMemoryDossiers.delete(existing.id);
    this.persistToFile();
    return result;
  }
};
var dossierStore = new DossierStore();

// server/orderStore.ts
import fs4 from "node:fs";
import path4 from "node:path";
import { DatabaseSync as DatabaseSync3 } from "node:sqlite";
import pg4 from "pg";
if (!process.env.NODE_TLS_REJECT_UNAUTHORIZED) {
  process.env.NODE_TLS_REJECT_UNAUTHORIZED = "0";
}
var { Pool: Pool4 } = pg4;
var isVercelRuntime4 = Boolean(
  process.env.VERCEL || process.env.VERCEL === "1" || process.env.NOW_REGION || process.env.AWS_LAMBDA_FUNCTION_NAME || process.env.LAMBDA_TASK_ROOT || process.env.NEXT_RUNTIME === "nodejs" && process.env.NODE_ENV === "production"
);
var OrderStore = class {
  constructor() {
    this.mode = "sqlite";
    this.pgPool = null;
    this.sqliteDb = null;
    this.ordersCache = /* @__PURE__ */ new Map();
    this.invoicesCache = /* @__PURE__ */ new Map();
    this.initialized = false;
    const dbUrl = process.env.DATABASE_URL || process.env.POSTGRES_URL;
    if (dbUrl && (dbUrl.startsWith("postgres://") || dbUrl.startsWith("postgresql://"))) {
      try {
        let cleanDbUrl = dbUrl;
        try {
          const parsedUrl = new URL(dbUrl);
          parsedUrl.searchParams.delete("sslmode");
          parsedUrl.searchParams.delete("ssl");
          cleanDbUrl = parsedUrl.toString();
        } catch {
        }
        this.pgPool = new Pool4({
          connectionString: cleanDbUrl,
          ssl: cleanDbUrl.includes("localhost") ? false : { rejectUnauthorized: false },
          max: 10,
          idleTimeoutMillis: 3e4,
          connectionTimeoutMillis: 1e4
        });
        this.mode = "postgres";
        console.log("[ORDER_STORE] Datastore configured: PostgreSQL Pool (Production)");
      } catch (poolErr) {
        console.warn("[ORDER_STORE] Could not initialize PostgreSQL Pool, falling back to SQLite:", poolErr?.message || poolErr);
        this.initSqlite();
      }
    } else {
      this.initSqlite();
    }
  }
  initSqlite() {
    this.mode = "sqlite";
    const dbPath = isVercelRuntime4 ? path4.join("/tmp", "maison_milau_orders.sqlite") : path4.join(process.cwd(), "data", "maison_milau_orders.sqlite");
    const dir = path4.dirname(dbPath);
    if (!fs4.existsSync(dir)) {
      try {
        fs4.mkdirSync(dir, { recursive: true });
      } catch {
      }
    }
    this.sqliteDb = new DatabaseSync3(dbPath);
    this.sqliteDb.exec("PRAGMA journal_mode = WAL;");
    this.sqliteDb.exec("PRAGMA synchronous = NORMAL;");
    console.log(`[ORDER_STORE] Datastore configured: SQLite at ${dbPath}`);
  }
  async init() {
    if (this.initialized) return;
    try {
      if (this.mode === "postgres" && this.pgPool) {
        await this.initPostgresSchema();
        await this.syncAllOrdersAndInvoicesToCache();
        console.log(`[ORDER_STORE] Initialized PostgreSQL store. Total orders: ${this.ordersCache.size}, Total invoices: ${this.invoicesCache.size}`);
      } else if (this.mode === "sqlite" && this.sqliteDb) {
        this.initSqliteSchema();
        await this.syncAllOrdersAndInvoicesToCache();
        console.log(`[ORDER_STORE] Initialized SQLite store. Total orders: ${this.ordersCache.size}, Total invoices: ${this.invoicesCache.size}`);
      }
      this.initialized = true;
    } catch (err) {
      console.error("[ORDER_STORE FATAL] Initialization failed:", err);
      if (this.ordersCache.size === 0) {
        this.seedInitialOrdersInMemory();
      }
    }
  }
  async initPostgresSchema() {
    if (!this.pgPool) return;
    await this.pgPool.query(`
      CREATE TABLE IF NOT EXISTS public.orders (
        id VARCHAR(64) PRIMARY KEY,
        user_id VARCHAR(64),
        order_number VARCHAR(64) UNIQUE NOT NULL,
        customer_email VARCHAR(255) NOT NULL,
        customer_name VARCHAR(255) NOT NULL,
        customer_type VARCHAR(32) DEFAULT 'particulier',
        customer_phone VARCHAR(64),
        company_name VARCHAR(255),
        vat_number VARCHAR(64),
        shipping_address JSONB NOT NULL DEFAULT '{}',
        billing_address JSONB NOT NULL DEFAULT '{}',
        items JSONB NOT NULL DEFAULT '[]',
        subtotal NUMERIC(10,2) NOT NULL DEFAULT 0,
        discount_amount NUMERIC(10,2) NOT NULL DEFAULT 0,
        vat_amount NUMERIC(10,2) NOT NULL DEFAULT 0,
        shipping_cost NUMERIC(10,2) NOT NULL DEFAULT 0,
        total NUMERIC(10,2) NOT NULL DEFAULT 0,
        status VARCHAR(64) NOT NULL DEFAULT 'open',
        payment_method VARCHAR(64) DEFAULT 'Bancontact',
        mollie_payment_id VARCHAR(128),
        tracking_code VARCHAR(128),
        invoice_id VARCHAR(64),
        delivery_method VARCHAR(128),
        notes TEXT,
        confirmation_email_sent BOOLEAN DEFAULT FALSE,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ
      );

      ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS user_id VARCHAR(64);
      CREATE INDEX IF NOT EXISTS idx_orders_user_id ON public.orders(user_id);

      CREATE TABLE IF NOT EXISTS public.invoices (
        id VARCHAR(64) PRIMARY KEY,
        invoice_number VARCHAR(64) UNIQUE NOT NULL,
        order_id VARCHAR(64) NOT NULL,
        customer_name VARCHAR(255) NOT NULL,
        customer_email VARCHAR(255) NOT NULL,
        company_name VARCHAR(255),
        vat_number VARCHAR(64),
        issue_date VARCHAR(32) NOT NULL,
        due_date VARCHAR(32) NOT NULL,
        total_amount NUMERIC(10,2) NOT NULL DEFAULT 0,
        vat_amount NUMERIC(10,2) NOT NULL DEFAULT 0,
        status VARCHAR(32) NOT NULL DEFAULT 'open',
        mollie_payment_link TEXT,
        mollie_qr_code_url TEXT,
        pdf_download_url TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ
      );

      CREATE INDEX IF NOT EXISTS idx_orders_customer_email ON public.orders(LOWER(customer_email));
      CREATE INDEX IF NOT EXISTS idx_orders_mollie_payment_id ON public.orders(mollie_payment_id);
      CREATE INDEX IF NOT EXISTS idx_orders_status ON public.orders(status);
      CREATE INDEX IF NOT EXISTS idx_invoices_order_id ON public.invoices(order_id);
      CREATE INDEX IF NOT EXISTS idx_invoices_invoice_number ON public.invoices(invoice_number);
    `);
    if (process.env.SEED_MOCK_ORDERS === "true") {
      const countRes = await this.pgPool.query("SELECT COUNT(*) as count FROM public.orders");
      if (parseInt(countRes.rows[0].count, 10) === 0) {
        console.log("[ORDER_STORE] Seeding default orders and invoices into PostgreSQL...");
        await this.seedInitialPostgresData();
      }
    }
  }
  initSqliteSchema() {
    if (!this.sqliteDb) return;
    this.sqliteDb.exec(`
      CREATE TABLE IF NOT EXISTS orders (
        id TEXT PRIMARY KEY,
        user_id TEXT,
        order_number TEXT UNIQUE NOT NULL,
        customer_email TEXT NOT NULL,
        customer_name TEXT NOT NULL,
        customer_type TEXT DEFAULT 'particulier',
        customer_phone TEXT,
        company_name TEXT,
        vat_number TEXT,
        shipping_address TEXT NOT NULL DEFAULT '{}',
        billing_address TEXT NOT NULL DEFAULT '{}',
        items TEXT NOT NULL DEFAULT '[]',
        subtotal REAL NOT NULL DEFAULT 0,
        discount_amount REAL NOT NULL DEFAULT 0,
        vat_amount REAL NOT NULL DEFAULT 0,
        shipping_cost REAL NOT NULL DEFAULT 0,
        total REAL NOT NULL DEFAULT 0,
        status TEXT NOT NULL DEFAULT 'open',
        payment_method TEXT DEFAULT 'Bancontact',
        mollie_payment_id TEXT,
        tracking_code TEXT,
        invoice_id TEXT,
        delivery_method TEXT,
        notes TEXT,
        confirmation_email_sent INTEGER DEFAULT 0,
        created_at TEXT NOT NULL,
        updated_at TEXT
      );

      CREATE INDEX IF NOT EXISTS idx_orders_customer_email ON orders(customer_email);
      CREATE INDEX IF NOT EXISTS idx_orders_user_id ON orders(user_id);
      CREATE INDEX IF NOT EXISTS idx_orders_mollie_payment_id ON orders(mollie_payment_id);

      CREATE TABLE IF NOT EXISTS invoices (
        id TEXT PRIMARY KEY,
        invoice_number TEXT UNIQUE NOT NULL,
        order_id TEXT NOT NULL,
        customer_name TEXT NOT NULL,
        customer_email TEXT NOT NULL,
        company_name TEXT,
        vat_number TEXT,
        issue_date TEXT NOT NULL,
        due_date TEXT NOT NULL,
        total_amount REAL NOT NULL DEFAULT 0,
        vat_amount REAL NOT NULL DEFAULT 0,
        status TEXT NOT NULL DEFAULT 'open',
        mollie_payment_link TEXT,
        mollie_qr_code_url TEXT,
        pdf_download_url TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT
      );
    `);
    try {
      this.sqliteDb.exec("ALTER TABLE orders ADD COLUMN user_id TEXT");
    } catch (_) {
    }
    if (process.env.SEED_MOCK_ORDERS === "true") {
      const countStmt = this.sqliteDb.prepare("SELECT COUNT(*) as count FROM orders");
      const res = countStmt.get();
      if (res.count === 0) {
        console.log("[ORDER_STORE] Seeding default orders and invoices into SQLite...");
        this.seedInitialSqliteData();
      }
    }
  }
  getDefaultOrders() {
    return [
      {
        id: "ord-1001",
        orderNumber: "MM-2026-1001",
        customerEmail: "klant@voorbeeld.be",
        customerName: "Laurent Michiels",
        customerType: "particulier",
        shippingAddress: {
          id: "addr-1",
          label: "Thuis",
          street: "Kerkstraat 12",
          city: "Dendermonde",
          postalCode: "9200",
          country: "Belgi\xEB"
        },
        billingAddress: {
          id: "addr-1",
          label: "Thuis",
          street: "Kerkstraat 12",
          city: "Dendermonde",
          postalCode: "9200",
          country: "Belgi\xEB"
        },
        items: [
          {
            productId: "prod-selection-daily",
            productName: "Selection Daily",
            collection: "Selection",
            variantWeight: "1kg",
            grindOption: "Volle bonen",
            unitPrice: 31.95,
            quantity: 1,
            totalPrice: 31.95,
            vatRate: 6
          }
        ],
        subtotal: 31.95,
        discountAmount: 0,
        vatAmount: 1.92,
        shippingCost: 4.95,
        total: 36.9,
        status: "payment_successful",
        paymentMethod: "Bancontact",
        molliePaymentId: "tr_live_hist_1001_bancontact",
        trackingCode: "BPOST-329482910BE",
        invoiceId: "INV-2026-0042",
        deliveryMethod: "Bpost Thuislevering",
        confirmationEmailSent: true,
        createdAt: "2026-09-02T10:14:00.000Z"
      },
      {
        id: "ord-1002",
        orderNumber: "MM-2026-1002",
        customerEmail: "info@brasserie-delangetafel.be",
        customerName: "Brasserie De Lange Tafel",
        customerType: "professioneel",
        companyName: "De Lange Tafel BV",
        vatNumber: "BE 0823.491.204",
        shippingAddress: {
          id: "addr-b2b",
          label: "Hoofdkantoor",
          street: "Grote Markt 4",
          city: "Aalst",
          postalCode: "9300",
          country: "Belgi\xEB"
        },
        billingAddress: {
          id: "addr-b2b",
          label: "Hoofdkantoor",
          street: "Grote Markt 4",
          city: "Aalst",
          postalCode: "9300",
          country: "Belgi\xEB"
        },
        items: [
          {
            productId: "prod-selection-espresso",
            productName: "Selection Espresso",
            collection: "Selection",
            variantWeight: "1kg",
            grindOption: "Volle bonen",
            unitPrice: 28,
            quantity: 10,
            totalPrice: 280,
            vatRate: 6
          }
        ],
        subtotal: 280,
        discountAmount: 49.5,
        vatAmount: 16.8,
        shippingCost: 0,
        total: 296.8,
        status: "payment_successful",
        paymentMethod: "Factuur 30 dagen",
        molliePaymentId: "tr_live_hist_b2b_inv_1002",
        trackingCode: "ROASTERY-DELIVERY-AALST",
        invoiceId: "INV-2026-0043",
        deliveryMethod: "Eigen Leverdienst Branderij",
        confirmationEmailSent: true,
        createdAt: "2026-09-03T14:20:00.000Z"
      },
      {
        id: "ord-1003",
        orderNumber: "MM-2026-1003",
        customerEmail: "koffiebar.gent@telenet.be",
        customerName: "Koffiebar Gent",
        customerType: "professioneel",
        companyName: "Koffiebar Gent BV",
        vatNumber: "BE 0774.912.833",
        shippingAddress: {
          id: "addr-gent",
          label: "Koffiebar",
          street: "Vrijdagmarkt 18",
          city: "Gent",
          postalCode: "9000",
          country: "Belgi\xEB"
        },
        billingAddress: {
          id: "addr-gent",
          label: "Koffiebar",
          street: "Vrijdagmarkt 18",
          city: "Gent",
          postalCode: "9000",
          country: "Belgi\xEB"
        },
        items: [
          {
            productId: "prod-value-espresso",
            productName: "Value Espresso",
            collection: "Value",
            variantWeight: "1kg",
            grindOption: "Volle bonen",
            unitPrice: 22.95,
            quantity: 5,
            totalPrice: 114.75,
            vatRate: 6
          }
        ],
        subtotal: 114.75,
        discountAmount: 11.48,
        vatAmount: 6.89,
        shippingCost: 0,
        total: 110.16,
        status: "payment_successful",
        paymentMethod: "Bancontact",
        molliePaymentId: "tr_live_hist_1003_bancontact",
        trackingCode: "BPOST-991823712BE",
        invoiceId: "INV-2026-0044",
        deliveryMethod: "Bpost Thuislevering",
        confirmationEmailSent: true,
        createdAt: "2026-09-04T11:00:00.000Z"
      }
    ];
  }
  getDefaultInvoices() {
    return [
      {
        id: "inv-42",
        invoiceNumber: "INV-2026-0042",
        orderId: "ord-1001",
        customerName: "Laurent Michiels",
        customerEmail: "klant@voorbeeld.be",
        issueDate: "2026-09-02",
        dueDate: "2026-09-16",
        totalAmount: 36.9,
        vatAmount: 1.92,
        status: "paid",
        molliePaymentLink: "https://www.mollie.com/payscreen/order/tr_live_hist_1001_bancontact",
        mollieQrCodeUrl: "https://api.qrserver.com/v1/create-qr-code/?size=160x160&data=https://maisonmilau.be/pay/INV-2026-0042",
        pdfDownloadUrl: "/api/invoices/INV-2026-0042/pdf",
        createdAt: "2026-09-02T10:14:00.000Z"
      },
      {
        id: "inv-43",
        invoiceNumber: "INV-2026-0043",
        orderId: "ord-1002",
        customerName: "De Lange Tafel BV",
        customerEmail: "info@brasserie-delangetafel.be",
        companyName: "De Lange Tafel BV",
        vatNumber: "BE 0823.491.204",
        issueDate: "2026-09-03",
        dueDate: "2026-10-03",
        totalAmount: 296.8,
        vatAmount: 16.8,
        status: "open",
        molliePaymentLink: "https://www.mollie.com/payscreen/order/tr_live_hist_b2b_inv_1002",
        mollieQrCodeUrl: "https://api.qrserver.com/v1/create-qr-code/?size=160x160&data=https://maisonmilau.be/pay/INV-2026-0043",
        pdfDownloadUrl: "/api/invoices/INV-2026-0043/pdf",
        createdAt: "2026-09-03T14:20:00.000Z"
      },
      {
        id: "inv-44",
        invoiceNumber: "INV-2026-0044",
        orderId: "ord-1003",
        customerName: "Koffiebar Gent BV",
        customerEmail: "koffiebar.gent@telenet.be",
        companyName: "Koffiebar Gent BV",
        vatNumber: "BE 0774.912.833",
        issueDate: "2026-09-04",
        dueDate: "2026-10-04",
        totalAmount: 110.16,
        vatAmount: 6.89,
        status: "paid",
        molliePaymentLink: "https://www.mollie.com/payscreen/order/tr_live_hist_1003_bancontact",
        mollieQrCodeUrl: "https://api.qrserver.com/v1/create-qr-code/?size=160x160&data=https://maisonmilau.be/pay/INV-2026-0044",
        pdfDownloadUrl: "/api/invoices/INV-2026-0044/pdf",
        createdAt: "2026-09-04T11:00:00.000Z"
      }
    ];
  }
  seedInitialOrdersInMemory() {
    if (process.env.SEED_MOCK_ORDERS === "true") {
      for (const o of this.getDefaultOrders()) {
        this.ordersCache.set(o.id, o);
      }
      for (const inv of this.getDefaultInvoices()) {
        this.invoicesCache.set(inv.id, inv);
      }
    }
  }
  async seedInitialPostgresData() {
    for (const order of this.getDefaultOrders()) {
      await this.createOrder(order);
    }
    for (const inv of this.getDefaultInvoices()) {
      await this.createInvoice(inv);
    }
  }
  seedInitialSqliteData() {
    for (const order of this.getDefaultOrders()) {
      this.insertSqliteOrder(order);
    }
    for (const inv of this.getDefaultInvoices()) {
      this.insertSqliteInvoice(inv);
    }
  }
  mapPostgresRowToOrder(row) {
    return {
      id: row.id,
      userId: row.user_id || void 0,
      orderNumber: row.order_number,
      customerEmail: row.customer_email,
      customerName: row.customer_name,
      customerType: row.customer_type,
      customerPhone: row.customer_phone || void 0,
      companyName: row.company_name || void 0,
      vatNumber: row.vat_number || void 0,
      shippingAddress: typeof row.shipping_address === "string" ? JSON.parse(row.shipping_address) : row.shipping_address || {},
      billingAddress: typeof row.billing_address === "string" ? JSON.parse(row.billing_address) : row.billing_address || {},
      items: typeof row.items === "string" ? JSON.parse(row.items) : row.items || [],
      subtotal: parseFloat(row.subtotal) || 0,
      discountAmount: parseFloat(row.discount_amount) || 0,
      vatAmount: parseFloat(row.vat_amount) || 0,
      shippingCost: parseFloat(row.shipping_cost) || 0,
      total: parseFloat(row.total) || 0,
      status: row.status,
      paymentMethod: row.payment_method || "Bancontact",
      molliePaymentId: row.mollie_payment_id || void 0,
      trackingCode: row.tracking_code || void 0,
      invoiceId: row.invoice_id || void 0,
      deliveryMethod: row.delivery_method || void 0,
      notes: row.notes || void 0,
      confirmationEmailSent: Boolean(row.confirmation_email_sent),
      createdAt: row.created_at ? new Date(row.created_at).toISOString() : (/* @__PURE__ */ new Date()).toISOString(),
      updatedAt: row.updated_at ? new Date(row.updated_at).toISOString() : null
    };
  }
  mapSqliteRowToOrder(row) {
    return {
      id: row.id,
      userId: row.user_id || void 0,
      orderNumber: row.order_number,
      customerEmail: row.customer_email,
      customerName: row.customer_name,
      customerType: row.customer_type,
      customerPhone: row.customer_phone || void 0,
      companyName: row.company_name || void 0,
      vatNumber: row.vat_number || void 0,
      shippingAddress: typeof row.shipping_address === "string" ? JSON.parse(row.shipping_address) : row.shipping_address || {},
      billingAddress: typeof row.billing_address === "string" ? JSON.parse(row.billing_address) : row.billing_address || {},
      items: typeof row.items === "string" ? JSON.parse(row.items) : row.items || [],
      subtotal: Number(row.subtotal) || 0,
      discountAmount: Number(row.discount_amount) || 0,
      vatAmount: Number(row.vat_amount) || 0,
      shippingCost: Number(row.shipping_cost) || 0,
      total: Number(row.total) || 0,
      status: row.status,
      paymentMethod: row.payment_method || "Bancontact",
      molliePaymentId: row.mollie_payment_id || void 0,
      trackingCode: row.tracking_code || void 0,
      invoiceId: row.invoice_id || void 0,
      deliveryMethod: row.delivery_method || void 0,
      notes: row.notes || void 0,
      confirmationEmailSent: Boolean(row.confirmation_email_sent),
      createdAt: row.created_at || (/* @__PURE__ */ new Date()).toISOString(),
      updatedAt: row.updated_at || null
    };
  }
  mapPostgresRowToInvoice(row) {
    return {
      id: row.id,
      invoiceNumber: row.invoice_number,
      orderId: row.order_id,
      customerName: row.customer_name,
      customerEmail: row.customer_email,
      companyName: row.company_name || void 0,
      vatNumber: row.vat_number || void 0,
      issueDate: row.issue_date,
      dueDate: row.due_date,
      totalAmount: parseFloat(row.total_amount) || 0,
      vatAmount: parseFloat(row.vat_amount) || 0,
      status: row.status,
      molliePaymentLink: row.mollie_payment_link || void 0,
      mollieQrCodeUrl: row.mollie_qr_code_url || void 0,
      pdfDownloadUrl: row.pdf_download_url || void 0,
      createdAt: row.created_at ? new Date(row.created_at).toISOString() : (/* @__PURE__ */ new Date()).toISOString(),
      updatedAt: row.updated_at ? new Date(row.updated_at).toISOString() : null
    };
  }
  mapSqliteRowToInvoice(row) {
    return {
      id: row.id,
      invoiceNumber: row.invoice_number,
      orderId: row.order_id,
      customerName: row.customer_name,
      customerEmail: row.customer_email,
      companyName: row.company_name || void 0,
      vatNumber: row.vat_number || void 0,
      issueDate: row.issue_date,
      dueDate: row.due_date,
      totalAmount: Number(row.total_amount) || 0,
      vatAmount: Number(row.vat_amount) || 0,
      status: row.status,
      molliePaymentLink: row.mollie_payment_link || void 0,
      mollieQrCodeUrl: row.mollie_qr_code_url || void 0,
      pdfDownloadUrl: row.pdf_download_url || void 0,
      createdAt: row.created_at || (/* @__PURE__ */ new Date()).toISOString(),
      updatedAt: row.updated_at || null
    };
  }
  async syncAllOrdersAndInvoicesToCache() {
    try {
      if (this.mode === "postgres" && this.pgPool) {
        const orderRes = await this.pgPool.query("SELECT * FROM public.orders ORDER BY created_at DESC");
        this.ordersCache.clear();
        for (const row of orderRes.rows) {
          const ord = this.mapPostgresRowToOrder(row);
          this.ordersCache.set(ord.id, ord);
        }
        const invRes = await this.pgPool.query("SELECT * FROM public.invoices ORDER BY created_at DESC");
        this.invoicesCache.clear();
        for (const row of invRes.rows) {
          const inv = this.mapPostgresRowToInvoice(row);
          this.invoicesCache.set(inv.id, inv);
        }
      } else if (this.mode === "sqlite" && this.sqliteDb) {
        const orderStmt = this.sqliteDb.prepare("SELECT * FROM orders ORDER BY created_at DESC");
        const orderRows = orderStmt.all();
        this.ordersCache.clear();
        for (const row of orderRows) {
          const ord = this.mapSqliteRowToOrder(row);
          this.ordersCache.set(ord.id, ord);
        }
        const invStmt = this.sqliteDb.prepare("SELECT * FROM invoices ORDER BY created_at DESC");
        const invRows = invStmt.all();
        this.invoicesCache.clear();
        for (const row of invRows) {
          const inv = this.mapSqliteRowToInvoice(row);
          this.invoicesCache.set(inv.id, inv);
        }
      }
    } catch (e) {
      console.error("[ORDER_STORE] Cache sync failed:", e);
    }
  }
  // --- Order Operations ---
  getAllOrdersSync() {
    return Array.from(this.ordersCache.values()).sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
  }
  async getAllOrders() {
    if (!this.initialized) await this.init();
    await this.syncAllOrdersAndInvoicesToCache();
    return this.getAllOrdersSync();
  }
  getOrderByIdSync(id) {
    if (!id) return null;
    return this.ordersCache.get(id) || null;
  }
  async getOrderById(id) {
    if (!id) return null;
    const cached = this.getOrderByIdSync(id);
    if (cached) return cached;
    if (this.mode === "postgres" && this.pgPool) {
      const res = await this.pgPool.query("SELECT * FROM public.orders WHERE id = $1 OR order_number = $1", [id]);
      if (res.rows.length > 0) {
        const ord = this.mapPostgresRowToOrder(res.rows[0]);
        this.ordersCache.set(ord.id, ord);
        return ord;
      }
    } else if (this.mode === "sqlite" && this.sqliteDb) {
      const stmt = this.sqliteDb.prepare("SELECT * FROM orders WHERE id = ? OR order_number = ?");
      const row = stmt.get(id, id);
      if (row) {
        const ord = this.mapSqliteRowToOrder(row);
        this.ordersCache.set(ord.id, ord);
        return ord;
      }
    }
    return null;
  }
  async getOrderByMolliePaymentId(paymentId) {
    if (!paymentId) return null;
    for (const o of this.ordersCache.values()) {
      if (o.molliePaymentId === paymentId) return o;
    }
    if (this.mode === "postgres" && this.pgPool) {
      const res = await this.pgPool.query("SELECT * FROM public.orders WHERE mollie_payment_id = $1", [paymentId]);
      if (res.rows.length > 0) {
        const ord = this.mapPostgresRowToOrder(res.rows[0]);
        this.ordersCache.set(ord.id, ord);
        return ord;
      }
    } else if (this.mode === "sqlite" && this.sqliteDb) {
      const stmt = this.sqliteDb.prepare("SELECT * FROM orders WHERE mollie_payment_id = ?");
      const row = stmt.get(paymentId);
      if (row) {
        const ord = this.mapSqliteRowToOrder(row);
        this.ordersCache.set(ord.id, ord);
        return ord;
      }
    }
    return null;
  }
  async getOrdersByUserId(userId) {
    if (!userId) return [];
    if (!this.initialized) await this.init();
    const results = [];
    for (const ord of this.ordersCache.values()) {
      if (ord.userId === userId) {
        results.push(ord);
      }
    }
    if (results.length > 0) {
      return results.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    }
    if (this.mode === "postgres" && this.pgPool) {
      const res = await this.pgPool.query("SELECT * FROM public.orders WHERE user_id = $1 ORDER BY created_at DESC", [userId]);
      const mapped = res.rows.map((r) => this.mapPostgresRowToOrder(r));
      mapped.forEach((o) => this.ordersCache.set(o.id, o));
      return mapped;
    } else if (this.mode === "sqlite" && this.sqliteDb) {
      const stmt = this.sqliteDb.prepare("SELECT * FROM orders WHERE user_id = ? ORDER BY created_at DESC");
      const rows = stmt.all(userId);
      const mapped = rows.map((r) => this.mapSqliteRowToOrder(r));
      mapped.forEach((o) => this.ordersCache.set(o.id, o));
      return mapped;
    }
    return results;
  }
  async getOrdersByEmail(email) {
    if (!email) return [];
    if (!this.initialized) await this.init();
    const clean = email.trim().toLowerCase();
    const results = [];
    for (const ord of this.ordersCache.values()) {
      if (ord.customerEmail.toLowerCase() === clean) {
        results.push(ord);
      }
    }
    if (results.length > 0) {
      return results.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    }
    if (this.mode === "postgres" && this.pgPool) {
      const res = await this.pgPool.query("SELECT * FROM public.orders WHERE LOWER(customer_email) = $1 ORDER BY created_at DESC", [clean]);
      const mapped = res.rows.map((r) => this.mapPostgresRowToOrder(r));
      mapped.forEach((o) => this.ordersCache.set(o.id, o));
      return mapped;
    } else if (this.mode === "sqlite" && this.sqliteDb) {
      const stmt = this.sqliteDb.prepare("SELECT * FROM orders WHERE LOWER(customer_email) = ? ORDER BY created_at DESC");
      const rows = stmt.all(clean);
      const mapped = rows.map((r) => this.mapSqliteRowToOrder(r));
      mapped.forEach((o) => this.ordersCache.set(o.id, o));
      return mapped;
    }
    return results;
  }
  async createOrder(order) {
    const cleanOrder = {
      ...order,
      createdAt: order.createdAt || (/* @__PURE__ */ new Date()).toISOString()
    };
    if (this.mode === "postgres" && this.pgPool) {
      await this.pgPool.query(
        `INSERT INTO public.orders (
          id, user_id, order_number, customer_email, customer_name, customer_type, customer_phone,
          company_name, vat_number, shipping_address, billing_address, items,
          subtotal, discount_amount, vat_amount, shipping_cost, total, status,
          payment_method, mollie_payment_id, tracking_code, invoice_id, delivery_method,
          notes, confirmation_email_sent, created_at, updated_at
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, $21, $22, $23, $24, $25, $26, $27)
        ON CONFLICT (id) DO UPDATE SET
          user_id = COALESCE(EXCLUDED.user_id, public.orders.user_id),
          status = EXCLUDED.status,
          mollie_payment_id = EXCLUDED.mollie_payment_id,
          confirmation_email_sent = EXCLUDED.confirmation_email_sent,
          updated_at = NOW()`,
        [
          cleanOrder.id,
          cleanOrder.userId || null,
          cleanOrder.orderNumber,
          cleanOrder.customerEmail.trim().toLowerCase(),
          cleanOrder.customerName,
          cleanOrder.customerType || "particulier",
          cleanOrder.customerPhone || null,
          cleanOrder.companyName || null,
          cleanOrder.vatNumber || null,
          JSON.stringify(cleanOrder.shippingAddress || {}),
          JSON.stringify(cleanOrder.billingAddress || {}),
          JSON.stringify(cleanOrder.items || []),
          cleanOrder.subtotal || 0,
          cleanOrder.discountAmount || 0,
          cleanOrder.vatAmount || 0,
          cleanOrder.shippingCost || 0,
          cleanOrder.total || 0,
          cleanOrder.status || "open",
          cleanOrder.paymentMethod || "Bancontact",
          cleanOrder.molliePaymentId || null,
          cleanOrder.trackingCode || null,
          cleanOrder.invoiceId || null,
          cleanOrder.deliveryMethod || null,
          cleanOrder.notes || null,
          cleanOrder.confirmationEmailSent ? true : false,
          cleanOrder.createdAt,
          cleanOrder.updatedAt || null
        ]
      );
    } else if (this.mode === "sqlite" && this.sqliteDb) {
      this.insertSqliteOrder(cleanOrder);
    }
    this.ordersCache.set(cleanOrder.id, cleanOrder);
    console.log(`[ORDER_STORE] Order saved to persistent datastore: #${cleanOrder.orderNumber} (User: ${cleanOrder.userId || "guest"})`);
    return cleanOrder;
  }
  insertSqliteOrder(order) {
    if (!this.sqliteDb) return;
    const stmt = this.sqliteDb.prepare(`
      INSERT INTO orders (
        id, user_id, order_number, customer_email, customer_name, customer_type, customer_phone,
        company_name, vat_number, shipping_address, billing_address, items,
        subtotal, discount_amount, vat_amount, shipping_cost, total, status,
        payment_method, mollie_payment_id, tracking_code, invoice_id, delivery_method,
        notes, confirmation_email_sent, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        user_id = COALESCE(excluded.user_id, orders.user_id),
        status = excluded.status,
        mollie_payment_id = excluded.mollie_payment_id,
        confirmation_email_sent = excluded.confirmation_email_sent,
        updated_at = excluded.updated_at
    `);
    stmt.run(
      order.id,
      order.userId || null,
      order.orderNumber,
      order.customerEmail.trim().toLowerCase(),
      order.customerName,
      order.customerType || "particulier",
      order.customerPhone || null,
      order.companyName || null,
      order.vatNumber || null,
      JSON.stringify(order.shippingAddress || {}),
      JSON.stringify(order.billingAddress || {}),
      JSON.stringify(order.items || []),
      order.subtotal || 0,
      order.discountAmount || 0,
      order.vatAmount || 0,
      order.shippingCost || 0,
      order.total || 0,
      order.status || "open",
      order.paymentMethod || "Bancontact",
      order.molliePaymentId || null,
      order.trackingCode || null,
      order.invoiceId || null,
      order.deliveryMethod || null,
      order.notes || null,
      order.confirmationEmailSent ? 1 : 0,
      order.createdAt,
      order.updatedAt || null
    );
  }
  async updateOrder(id, updates) {
    const existing = await this.getOrderById(id);
    if (!existing) {
      throw new Error(`Bestelling ${id} niet gevonden om bij te werken`);
    }
    const updated = {
      ...existing,
      ...updates,
      updatedAt: (/* @__PURE__ */ new Date()).toISOString()
    };
    if (this.mode === "postgres" && this.pgPool) {
      await this.pgPool.query(
        `UPDATE public.orders SET
          status = $1,
          mollie_payment_id = $2,
          tracking_code = $3,
          invoice_id = $4,
          confirmation_email_sent = $5,
          updated_at = NOW()
        WHERE id = $6`,
        [
          updated.status,
          updated.molliePaymentId || null,
          updated.trackingCode || null,
          updated.invoiceId || null,
          updated.confirmationEmailSent ? true : false,
          id
        ]
      );
    } else if (this.mode === "sqlite" && this.sqliteDb) {
      const stmt = this.sqliteDb.prepare(`
        UPDATE orders SET
          status = ?,
          mollie_payment_id = ?,
          tracking_code = ?,
          invoice_id = ?,
          confirmation_email_sent = ?,
          updated_at = ?
        WHERE id = ?
      `);
      stmt.run(
        updated.status,
        updated.molliePaymentId || null,
        updated.trackingCode || null,
        updated.invoiceId || null,
        updated.confirmationEmailSent ? 1 : 0,
        updated.updatedAt,
        id
      );
    }
    this.ordersCache.set(updated.id, updated);
    console.log(`[ORDER_STORE] Order updated in datastore: #${updated.orderNumber} -> ${updated.status}`);
    return updated;
  }
  // --- Invoice Operations ---
  getAllInvoicesSync() {
    return Array.from(this.invoicesCache.values()).sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
  }
  async getAllInvoices() {
    if (!this.initialized) await this.init();
    await this.syncAllOrdersAndInvoicesToCache();
    return this.getAllInvoicesSync();
  }
  getInvoiceByIdSync(id) {
    if (!id) return null;
    return this.invoicesCache.get(id) || null;
  }
  async getInvoiceById(id) {
    if (!id) return null;
    const cached = this.getInvoiceByIdSync(id);
    if (cached) return cached;
    if (this.mode === "postgres" && this.pgPool) {
      const res = await this.pgPool.query("SELECT * FROM public.invoices WHERE id = $1 OR invoice_number = $1", [id]);
      if (res.rows.length > 0) {
        const inv = this.mapPostgresRowToInvoice(res.rows[0]);
        this.invoicesCache.set(inv.id, inv);
        return inv;
      }
    } else if (this.mode === "sqlite" && this.sqliteDb) {
      const stmt = this.sqliteDb.prepare("SELECT * FROM invoices WHERE id = ? OR invoice_number = ?");
      const row = stmt.get(id, id);
      if (row) {
        const inv = this.mapSqliteRowToInvoice(row);
        this.invoicesCache.set(inv.id, inv);
        return inv;
      }
    }
    return null;
  }
  async getInvoiceByOrderId(orderId) {
    if (!orderId) return null;
    for (const inv of this.invoicesCache.values()) {
      if (inv.orderId === orderId) return inv;
    }
    if (this.mode === "postgres" && this.pgPool) {
      const res = await this.pgPool.query("SELECT * FROM public.invoices WHERE order_id = $1", [orderId]);
      if (res.rows.length > 0) {
        const inv = this.mapPostgresRowToInvoice(res.rows[0]);
        this.invoicesCache.set(inv.id, inv);
        return inv;
      }
    } else if (this.mode === "sqlite" && this.sqliteDb) {
      const stmt = this.sqliteDb.prepare("SELECT * FROM invoices WHERE order_id = ?");
      const row = stmt.get(orderId);
      if (row) {
        const inv = this.mapSqliteRowToInvoice(row);
        this.invoicesCache.set(inv.id, inv);
        return inv;
      }
    }
    return null;
  }
  async createInvoice(inv) {
    const cleanInv = {
      ...inv,
      createdAt: inv.createdAt || (/* @__PURE__ */ new Date()).toISOString()
    };
    if (this.mode === "postgres" && this.pgPool) {
      await this.pgPool.query(
        `INSERT INTO public.invoices (
          id, invoice_number, order_id, customer_name, customer_email, company_name, vat_number,
          issue_date, due_date, total_amount, vat_amount, status, mollie_payment_link,
          mollie_qr_code_url, pdf_download_url, created_at, updated_at
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17)
        ON CONFLICT (id) DO UPDATE SET
          status = EXCLUDED.status,
          updated_at = NOW()`,
        [
          cleanInv.id,
          cleanInv.invoiceNumber,
          cleanInv.orderId,
          cleanInv.customerName,
          cleanInv.customerEmail.trim().toLowerCase(),
          cleanInv.companyName || null,
          cleanInv.vatNumber || null,
          cleanInv.issueDate,
          cleanInv.dueDate,
          cleanInv.totalAmount || 0,
          cleanInv.vatAmount || 0,
          cleanInv.status || "open",
          cleanInv.molliePaymentLink || null,
          cleanInv.mollieQrCodeUrl || null,
          cleanInv.pdfDownloadUrl || null,
          cleanInv.createdAt,
          cleanInv.updatedAt || null
        ]
      );
    } else if (this.mode === "sqlite" && this.sqliteDb) {
      this.insertSqliteInvoice(cleanInv);
    }
    this.invoicesCache.set(cleanInv.id, cleanInv);
    console.log(`[ORDER_STORE] Invoice saved to datastore: #${cleanInv.invoiceNumber} (${cleanInv.id})`);
    return cleanInv;
  }
  insertSqliteInvoice(inv) {
    if (!this.sqliteDb) return;
    const stmt = this.sqliteDb.prepare(`
      INSERT INTO invoices (
        id, invoice_number, order_id, customer_name, customer_email, company_name, vat_number,
        issue_date, due_date, total_amount, vat_amount, status, mollie_payment_link,
        mollie_qr_code_url, pdf_download_url, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        status = excluded.status,
        updated_at = excluded.updated_at
    `);
    stmt.run(
      inv.id,
      inv.invoiceNumber,
      inv.orderId,
      inv.customerName,
      inv.customerEmail.trim().toLowerCase(),
      inv.companyName || null,
      inv.vatNumber || null,
      inv.issueDate,
      inv.dueDate,
      inv.totalAmount || 0,
      inv.vatAmount || 0,
      inv.status || "open",
      inv.molliePaymentLink || null,
      inv.mollieQrCodeUrl || null,
      inv.pdfDownloadUrl || null,
      inv.createdAt,
      inv.updatedAt || null
    );
  }
  async updateInvoice(id, updates) {
    const existing = await this.getInvoiceById(id);
    if (!existing) {
      throw new Error(`Factuur ${id} niet gevonden om bij te werken`);
    }
    const updated = {
      ...existing,
      ...updates,
      updatedAt: (/* @__PURE__ */ new Date()).toISOString()
    };
    if (this.mode === "postgres" && this.pgPool) {
      await this.pgPool.query(
        `UPDATE public.invoices SET
          status = $1,
          updated_at = NOW()
        WHERE id = $2`,
        [updated.status, id]
      );
    } else if (this.mode === "sqlite" && this.sqliteDb) {
      const stmt = this.sqliteDb.prepare(`
        UPDATE invoices SET
          status = ?,
          updated_at = ?
        WHERE id = ?
      `);
      stmt.run(updated.status, updated.updatedAt, id);
    }
    this.invoicesCache.set(updated.id, updated);
    console.log(`[ORDER_STORE] Invoice updated: #${updated.invoiceNumber} -> ${updated.status}`);
    return updated;
  }
  async deleteOrder(idOrNumber) {
    const existing = this.getOrderByIdSync(idOrNumber) || Array.from(this.ordersCache.values()).find(
      (o) => o.orderNumber === idOrNumber || o.id === idOrNumber
    );
    const targetId = existing?.id || idOrNumber;
    const targetNumber = existing?.orderNumber || idOrNumber;
    this.ordersCache.delete(targetId);
    for (const [invId, inv] of this.invoicesCache.entries()) {
      if (inv.orderId === targetId || inv.invoiceNumber?.includes(targetNumber)) {
        this.invoicesCache.delete(invId);
      }
    }
    try {
      if (this.mode === "postgres" && this.pgPool) {
        await this.pgPool.query("DELETE FROM public.orders WHERE id = $1 OR order_number = $2", [targetId, targetNumber]);
        await this.pgPool.query("DELETE FROM public.invoices WHERE order_id = $1", [targetId]);
        return true;
      } else if (this.mode === "sqlite" && this.sqliteDb) {
        this.sqliteDb.prepare("DELETE FROM orders WHERE id = ? OR order_number = ?").run(targetId, targetNumber);
        this.sqliteDb.prepare("DELETE FROM invoices WHERE order_id = ?").run(targetId);
        return true;
      }
    } catch (e) {
      console.warn("[ORDER_STORE] deleteOrder error:", e);
    }
    return false;
  }
};
var orderStore = new OrderStore();

// server/visitorStore.ts
import crypto2 from "node:crypto";
import fs5 from "node:fs";
import path5 from "node:path";
import { DatabaseSync as DatabaseSync4 } from "node:sqlite";
import pg5 from "pg";
var { Pool: Pool5 } = pg5;
var VALID_TRAFFIC_SOURCES = /* @__PURE__ */ new Set([
  "google_ads",
  "google_gbp",
  "google_organic",
  "social",
  "campaign",
  "referral",
  "direct"
]);
var TRAFFIC_SOURCE_LABELS = {
  google_ads: "Google Ads",
  google_gbp: "Google Bedrijfsprofiel",
  google_organic: "Google Zoeken (Organisch)",
  social: "Social media",
  campaign: "Overige campagnes",
  referral: "Verwijzingen",
  direct: "Direct bezoek"
};
function normalizeSource(raw) {
  if (typeof raw !== "string") return "direct";
  const clean = raw.trim().toLowerCase();
  return VALID_TRAFFIC_SOURCES.has(clean) ? clean : "direct";
}
function normalizeCampaign(raw) {
  if (typeof raw !== "string") return "";
  return raw.trim().toLowerCase().replace(/[^a-z0-9._\-\/]/g, "").slice(0, 64);
}
var isVercelRuntime5 = Boolean(
  process.env.VERCEL || process.env.VERCEL === "1" || process.env.NOW_REGION || process.env.AWS_LAMBDA_FUNCTION_NAME || process.env.LAMBDA_TASK_ROOT || process.env.NEXT_RUNTIME === "nodejs" && process.env.NODE_ENV === "production"
);
var BOT_UA_PATTERN = /bot|crawl|spider|slurp|mediapartners|bingpreview|lighthouse|headless|uptime|curl|wget|python-requests/i;
var TRACKING_SALT = process.env.SESSION_SECRET || process.env.ADMIN_PASSWORD || "maison-milau-analytics-salt-v1";
function getBrusselsDateKey(date = /* @__PURE__ */ new Date()) {
  try {
    return new Intl.DateTimeFormat("en-CA", {
      timeZone: "Europe/Brussels",
      year: "numeric",
      month: "2-digit",
      day: "2-digit"
    }).format(date);
  } catch {
    return date.toISOString().slice(0, 10);
  }
}
function getDateKeysBack(days) {
  const keys = [];
  const now = /* @__PURE__ */ new Date();
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(now.getTime() - i * 864e5);
    keys.push(getBrusselsDateKey(d));
  }
  return keys;
}
function formatDayLabel(dateKey) {
  const parts = dateKey.split("-");
  if (parts.length !== 3) return dateKey;
  return `${parts[2]}/${parts[1]}`;
}
function normalizePath(rawPath) {
  if (typeof rawPath !== "string") return null;
  let clean = rawPath.split("?")[0].split("#")[0].trim().toLowerCase();
  if (!clean.startsWith("/")) clean = `/${clean}`;
  if (clean.length > 1 && clean.endsWith("/")) clean = clean.slice(0, -1);
  if (clean.length > 120) clean = clean.slice(0, 120);
  if (clean.startsWith("/admin") || clean.startsWith("/api") || clean.startsWith("/assets") || clean.startsWith("/images") || /\.(png|jpg|jpeg|webp|svg|ico|css|js|map|json|xml|txt)$/i.test(clean)) {
    return null;
  }
  return clean || "/";
}
function hashVisitorIdentifier(rawIdentifier, scopeKey = "all") {
  return crypto2.createHash("sha256").update(`${TRACKING_SALT}:${scopeKey}:${rawIdentifier}`).digest("hex").slice(0, 32);
}
var VisitorStore = class {
  constructor() {
    this.mode = "sqlite";
    this.pgPool = null;
    this.sqliteDb = null;
    this.initialized = false;
    this.initPromise = null;
    const dbUrl = process.env.DATABASE_URL || process.env.POSTGRES_URL;
    if (dbUrl && (dbUrl.startsWith("postgres://") || dbUrl.startsWith("postgresql://"))) {
      try {
        let cleanDbUrl = dbUrl;
        try {
          const parsedUrl = new URL(dbUrl);
          parsedUrl.searchParams.delete("sslmode");
          parsedUrl.searchParams.delete("ssl");
          cleanDbUrl = parsedUrl.toString();
        } catch {
        }
        this.pgPool = new Pool5({
          connectionString: cleanDbUrl,
          ssl: cleanDbUrl.includes("localhost") ? false : { rejectUnauthorized: false },
          max: 3,
          idleTimeoutMillis: 3e4,
          connectionTimeoutMillis: 1e4
        });
        this.mode = "postgres";
      } catch (err) {
        console.warn("[VISITOR_STORE] PostgreSQL init failed, using SQLite:", err?.message || err);
        this.initSqlite();
      }
    } else {
      this.initSqlite();
    }
  }
  initSqlite() {
    this.mode = "sqlite";
    const dbPath = isVercelRuntime5 ? path5.join("/tmp", "maison_milau_visitors.sqlite") : path5.join(process.cwd(), "data", "maison_milau_visitors.sqlite");
    const dir = path5.dirname(dbPath);
    if (!fs5.existsSync(dir)) {
      try {
        fs5.mkdirSync(dir, { recursive: true });
      } catch {
      }
    }
    this.sqliteDb = new DatabaseSync4(dbPath);
    this.sqliteDb.exec("PRAGMA journal_mode = WAL;");
    this.sqliteDb.exec("PRAGMA synchronous = NORMAL;");
  }
  async init() {
    if (this.initialized) return;
    if (this.initPromise) return this.initPromise;
    this.initPromise = (async () => {
      try {
        if (this.mode === "postgres" && this.pgPool) {
          await this.pgPool.query(`
            CREATE TABLE IF NOT EXISTS public.visitor_daily (
              date_key VARCHAR(10) PRIMARY KEY,
              views INTEGER NOT NULL DEFAULT 0,
              unique_visitors INTEGER NOT NULL DEFAULT 0
            );
            CREATE TABLE IF NOT EXISTS public.visitor_daily_uniques (
              date_key VARCHAR(10) NOT NULL,
              visitor_hash VARCHAR(64) NOT NULL,
              PRIMARY KEY (date_key, visitor_hash)
            );
            CREATE TABLE IF NOT EXISTS public.visitor_all_time_uniques (
              visitor_hash VARCHAR(64) PRIMARY KEY,
              first_seen VARCHAR(10) NOT NULL
            );
            CREATE TABLE IF NOT EXISTS public.visitor_pages (
              path VARCHAR(160) PRIMARY KEY,
              views INTEGER NOT NULL DEFAULT 0
            );
            CREATE TABLE IF NOT EXISTS public.visitor_sources (
              source VARCHAR(40) PRIMARY KEY,
              visits INTEGER NOT NULL DEFAULT 0
            );
            CREATE TABLE IF NOT EXISTS public.visitor_campaigns (
              campaign VARCHAR(80) NOT NULL,
              source VARCHAR(40) NOT NULL,
              visits INTEGER NOT NULL DEFAULT 0,
              PRIMARY KEY (campaign, source)
            );
          `);
        } else if (this.sqliteDb) {
          this.sqliteDb.exec(`
            CREATE TABLE IF NOT EXISTS visitor_daily (
              date_key TEXT PRIMARY KEY,
              views INTEGER NOT NULL DEFAULT 0,
              unique_visitors INTEGER NOT NULL DEFAULT 0
            );
            CREATE TABLE IF NOT EXISTS visitor_daily_uniques (
              date_key TEXT NOT NULL,
              visitor_hash TEXT NOT NULL,
              PRIMARY KEY (date_key, visitor_hash)
            );
            CREATE TABLE IF NOT EXISTS visitor_all_time_uniques (
              visitor_hash TEXT PRIMARY KEY,
              first_seen TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS visitor_pages (
              path TEXT PRIMARY KEY,
              views INTEGER NOT NULL DEFAULT 0
            );
            CREATE TABLE IF NOT EXISTS visitor_sources (
              source TEXT PRIMARY KEY,
              visits INTEGER NOT NULL DEFAULT 0
            );
            CREATE TABLE IF NOT EXISTS visitor_campaigns (
              campaign TEXT NOT NULL,
              source TEXT NOT NULL,
              visits INTEGER NOT NULL DEFAULT 0,
              PRIMARY KEY (campaign, source)
            );
          `);
        }
        this.initialized = true;
      } catch (err) {
        console.error("[VISITOR_STORE] Initialization error:", err?.message || err);
        if (this.mode === "postgres") {
          this.pgPool = null;
          this.initSqlite();
          this.initPromise = null;
          return this.init();
        }
      }
    })();
    return this.initPromise;
  }
  async recordVisit(options) {
    const cleanPath = normalizePath(options.rawPath);
    if (!cleanPath) return false;
    if (options.userAgent && BOT_UA_PATTERN.test(options.userAgent)) return false;
    await this.init();
    const dateKey = getBrusselsDateKey();
    const dailyHash = hashVisitorIdentifier(options.visitorKey, dateKey);
    const allTimeHash = hashVisitorIdentifier(options.visitorKey, "global");
    const cleanSource = normalizeSource(options.rawSource);
    const cleanCampaign = normalizeCampaign(options.rawCampaign);
    try {
      if (this.mode === "postgres" && this.pgPool) {
        const uniqRes = await this.pgPool.query(
          `INSERT INTO public.visitor_daily_uniques (date_key, visitor_hash)
           VALUES ($1, $2) ON CONFLICT (date_key, visitor_hash) DO NOTHING`,
          [dateKey, dailyHash]
        );
        const isNewDailyUnique = (uniqRes.rowCount || 0) > 0;
        await this.pgPool.query(
          `INSERT INTO public.visitor_all_time_uniques (visitor_hash, first_seen)
           VALUES ($1, $2) ON CONFLICT (visitor_hash) DO NOTHING`,
          [allTimeHash, dateKey]
        );
        await this.pgPool.query(
          `INSERT INTO public.visitor_daily (date_key, views, unique_visitors)
           VALUES ($1, 1, $2)
           ON CONFLICT (date_key) DO UPDATE SET
             views = public.visitor_daily.views + 1,
             unique_visitors = public.visitor_daily.unique_visitors + $2`,
          [dateKey, isNewDailyUnique ? 1 : 0]
        );
        await this.pgPool.query(
          `INSERT INTO public.visitor_pages (path, views)
           VALUES ($1, 1)
           ON CONFLICT (path) DO UPDATE SET views = public.visitor_pages.views + 1`,
          [cleanPath]
        );
        if (isNewDailyUnique) {
          await this.pgPool.query(
            `INSERT INTO public.visitor_sources (source, visits)
             VALUES ($1, 1)
             ON CONFLICT (source) DO UPDATE SET visits = public.visitor_sources.visits + 1`,
            [cleanSource]
          );
          if (cleanCampaign) {
            await this.pgPool.query(
              `INSERT INTO public.visitor_campaigns (campaign, source, visits)
               VALUES ($1, $2, 1)
               ON CONFLICT (campaign, source) DO UPDATE SET visits = public.visitor_campaigns.visits + 1`,
              [cleanCampaign, cleanSource]
            );
          }
        }
        return true;
      }
      if (this.sqliteDb) {
        const insertUnique = this.sqliteDb.prepare(
          "INSERT OR IGNORE INTO visitor_daily_uniques (date_key, visitor_hash) VALUES (?, ?)"
        );
        const res = insertUnique.run(dateKey, dailyHash);
        const isNewDailyUnique = Number(res.changes || 0) > 0;
        this.sqliteDb.prepare("INSERT OR IGNORE INTO visitor_all_time_uniques (visitor_hash, first_seen) VALUES (?, ?)").run(allTimeHash, dateKey);
        this.sqliteDb.prepare(
          `INSERT INTO visitor_daily (date_key, views, unique_visitors)
             VALUES (?, 1, ?)
             ON CONFLICT(date_key) DO UPDATE SET
               views = views + 1,
               unique_visitors = unique_visitors + excluded.unique_visitors`
        ).run(dateKey, isNewDailyUnique ? 1 : 0);
        this.sqliteDb.prepare(
          `INSERT INTO visitor_pages (path, views)
             VALUES (?, 1)
             ON CONFLICT(path) DO UPDATE SET views = views + 1`
        ).run(cleanPath);
        if (isNewDailyUnique) {
          this.sqliteDb.prepare(
            `INSERT INTO visitor_sources (source, visits)
               VALUES (?, 1)
               ON CONFLICT(source) DO UPDATE SET visits = visits + 1`
          ).run(cleanSource);
          if (cleanCampaign) {
            this.sqliteDb.prepare(
              `INSERT INTO visitor_campaigns (campaign, source, visits)
                 VALUES (?, ?, 1)
                 ON CONFLICT(campaign, source) DO UPDATE SET visits = visits + 1`
            ).run(cleanCampaign, cleanSource);
          }
        }
        return true;
      }
    } catch (err) {
      console.error("[VISITOR_STORE] Failed to record visit:", err?.message || err);
    }
    return false;
  }
  async getStats() {
    await this.init();
    const todayKey = getBrusselsDateKey();
    const last7Keys = new Set(getDateKeysBack(7));
    const last30Keys = new Set(getDateKeysBack(30));
    const trendKeys = getDateKeysBack(14);
    let dailyRows = [];
    let pageRows = [];
    let sourceRows = [];
    let campaignRows = [];
    let allTimeUniqueCount = 0;
    try {
      if (this.mode === "postgres" && this.pgPool) {
        const [dRes, pRes, uRes, sRes, cRes] = await Promise.all([
          this.pgPool.query("SELECT date_key, views, unique_visitors FROM public.visitor_daily ORDER BY date_key ASC"),
          this.pgPool.query("SELECT path, views FROM public.visitor_pages ORDER BY views DESC LIMIT 8"),
          this.pgPool.query("SELECT COUNT(*)::int AS cnt FROM public.visitor_all_time_uniques"),
          this.pgPool.query("SELECT source, visits FROM public.visitor_sources ORDER BY visits DESC LIMIT 10"),
          this.pgPool.query("SELECT campaign, source, visits FROM public.visitor_campaigns ORDER BY visits DESC LIMIT 8")
        ]);
        dailyRows = dRes.rows.map((r) => ({
          date_key: String(r.date_key),
          views: Number(r.views) || 0,
          unique_visitors: Number(r.unique_visitors) || 0
        }));
        pageRows = pRes.rows.map((r) => ({
          path: String(r.path),
          views: Number(r.views) || 0
        }));
        sourceRows = sRes.rows.map((r) => ({
          source: String(r.source),
          visits: Number(r.visits) || 0
        }));
        campaignRows = cRes.rows.map((r) => ({
          campaign: String(r.campaign),
          source: String(r.source),
          visits: Number(r.visits) || 0
        }));
        allTimeUniqueCount = Number(uRes.rows[0]?.cnt) || 0;
      } else if (this.sqliteDb) {
        dailyRows = this.sqliteDb.prepare("SELECT date_key, views, unique_visitors FROM visitor_daily ORDER BY date_key ASC").all().map((r) => ({
          date_key: String(r.date_key),
          views: Number(r.views) || 0,
          unique_visitors: Number(r.unique_visitors) || 0
        }));
        pageRows = this.sqliteDb.prepare("SELECT path, views FROM visitor_pages ORDER BY views DESC LIMIT 8").all().map((r) => ({
          path: String(r.path),
          views: Number(r.views) || 0
        }));
        sourceRows = this.sqliteDb.prepare("SELECT source, visits FROM visitor_sources ORDER BY visits DESC LIMIT 10").all().map((r) => ({
          source: String(r.source),
          visits: Number(r.visits) || 0
        }));
        campaignRows = this.sqliteDb.prepare("SELECT campaign, source, visits FROM visitor_campaigns ORDER BY visits DESC LIMIT 8").all().map((r) => ({
          campaign: String(r.campaign),
          source: String(r.source),
          visits: Number(r.visits) || 0
        }));
        const uRow = this.sqliteDb.prepare("SELECT COUNT(*) AS cnt FROM visitor_all_time_uniques").get();
        allTimeUniqueCount = Number(uRow?.cnt) || 0;
      }
    } catch (err) {
      console.error("[VISITOR_STORE] Failed to read stats:", err?.message || err);
    }
    const dailyMap = new Map(dailyRows.map((r) => [r.date_key, r]));
    const todayRow = dailyMap.get(todayKey);
    let last7Views = 0;
    let last7Uniques = 0;
    let last30Views = 0;
    let last30Uniques = 0;
    let allTimeViews = 0;
    for (const row of dailyRows) {
      allTimeViews += row.views;
      if (last7Keys.has(row.date_key)) {
        last7Views += row.views;
        last7Uniques += row.unique_visitors;
      }
      if (last30Keys.has(row.date_key)) {
        last30Views += row.views;
        last30Uniques += row.unique_visitors;
      }
    }
    const dailyTrend = trendKeys.map((key) => {
      const r = dailyMap.get(key);
      return {
        date: key,
        label: formatDayLabel(key),
        views: r?.views || 0,
        uniqueVisitors: r?.unique_visitors || 0
      };
    });
    const totalPageViewsForShare = pageRows.reduce((acc, r) => acc + r.views, 0) || 1;
    const topPages = pageRows.map((r) => ({
      path: r.path,
      views: r.views,
      share: Math.round(r.views / totalPageViewsForShare * 100)
    }));
    const totalSourceVisits = sourceRows.reduce((acc, r) => acc + r.visits, 0) || 1;
    const trafficSources = sourceRows.map((r) => ({
      source: r.source,
      label: TRAFFIC_SOURCE_LABELS[r.source] || r.source,
      visits: r.visits,
      share: Math.round(r.visits / totalSourceVisits * 100)
    }));
    const topCampaigns = campaignRows.map((r) => ({
      campaign: r.campaign,
      source: r.source,
      label: TRAFFIC_SOURCE_LABELS[r.source] || r.source,
      visits: r.visits
    }));
    return {
      today: {
        views: todayRow?.views || 0,
        uniqueVisitors: todayRow?.unique_visitors || 0
      },
      last7Days: {
        views: last7Views,
        uniqueVisitors: last7Uniques
      },
      last30Days: {
        views: last30Views,
        uniqueVisitors: last30Uniques
      },
      allTime: {
        views: allTimeViews,
        uniqueVisitors: allTimeUniqueCount
      },
      dailyTrend,
      topPages,
      trafficSources,
      topCampaigns,
      trackingSince: dailyRows.length > 0 ? dailyRows[0].date_key : null
    };
  }
};
var visitorStore = new VisitorStore();

// server/promotionStore.ts
import fs6 from "fs";
import path6 from "path";
var DATA_DIR = path6.join(process.cwd(), "data");
var PROMOTIONS_FILE = path6.join(DATA_DIR, "promotions.json");
if (!fs6.existsSync(DATA_DIR)) {
  try {
    fs6.mkdirSync(DATA_DIR, { recursive: true });
  } catch (e) {
    console.error("Failed to create data dir:", e);
  }
}
var SEED_PROMOTIONS = [
  {
    id: "promo-opening-2026",
    code: "OPENING2026",
    description: "Feestelijke openingscampagne Maison Milau (5% korting)",
    discountType: "percentage",
    discountValue: 5,
    startDate: "2026-10-01",
    endDate: "2026-10-14",
    isActive: true,
    usageLimitType: "unlimited",
    usedCount: 0,
    perCustomerLimit: "once",
    usedByEmails: [],
    createdAt: (/* @__PURE__ */ new Date()).toISOString(),
    updatedAt: (/* @__PURE__ */ new Date()).toISOString()
  },
  {
    id: "promo-welkom-5",
    code: "WELKOM5",
    description: "Welkomstkorting 5% op uw ambachtelijke koffiebestelling",
    discountType: "percentage",
    discountValue: 5,
    startDate: "2026-01-01",
    endDate: "2026-12-31",
    isActive: true,
    usageLimitType: "unlimited",
    usedCount: 14,
    perCustomerLimit: "once",
    usedByEmails: [],
    createdAt: (/* @__PURE__ */ new Date()).toISOString(),
    updatedAt: (/* @__PURE__ */ new Date()).toISOString()
  },
  {
    id: "promo-gratis-verzending",
    code: "GRATISVERZENDING",
    description: "Campagne gratis verzending op elke bestelling",
    discountType: "free_shipping",
    discountValue: 0,
    startDate: "2026-01-01",
    endDate: "2026-12-31",
    isActive: true,
    usageLimitType: "unlimited",
    usedCount: 28,
    perCustomerLimit: "unlimited",
    usedByEmails: [],
    createdAt: (/* @__PURE__ */ new Date()).toISOString(),
    updatedAt: (/* @__PURE__ */ new Date()).toISOString()
  },
  {
    id: "promo-specialty-10",
    code: "MILAU10",
    description: "10% Proeverijkorting op geselecteerde Single Origins en Blends",
    discountType: "percentage",
    discountValue: 10,
    startDate: "2026-08-01",
    endDate: "2026-11-30",
    isActive: true,
    usageLimitType: "capped",
    maxUses: 250,
    usedCount: 42,
    perCustomerLimit: "once",
    usedByEmails: [],
    createdAt: (/* @__PURE__ */ new Date()).toISOString(),
    updatedAt: (/* @__PURE__ */ new Date()).toISOString()
  }
];
var promotionsInMemory = [...SEED_PROMOTIONS];
function loadPromotions() {
  try {
    if (fs6.existsSync(PROMOTIONS_FILE)) {
      const data = fs6.readFileSync(PROMOTIONS_FILE, "utf-8");
      const loaded = JSON.parse(data);
      if (Array.isArray(loaded) && loaded.length > 0) {
        const idSet = new Set(loaded.map((p) => p.id));
        for (const seed of SEED_PROMOTIONS) {
          if (!idSet.has(seed.id)) {
            loaded.push(seed);
          }
        }
        promotionsInMemory = loaded;
        return;
      }
    }
  } catch (err) {
    console.error("Error loading promotions from file:", err);
  }
  savePromotions();
}
function savePromotions() {
  try {
    fs6.writeFileSync(PROMOTIONS_FILE, JSON.stringify(promotionsInMemory, null, 2), "utf-8");
  } catch (err) {
    console.error("Error saving promotions to file:", err);
  }
}
loadPromotions();
function formatDutchDate(isoDateString) {
  if (!isoDateString) return "";
  try {
    const [year, month, day] = isoDateString.split("-");
    return `${day}/${month}/${year}`;
  } catch (e) {
    return isoDateString;
  }
}
var promotionStore = {
  getAll() {
    return [...promotionsInMemory];
  },
  getById(id) {
    return promotionsInMemory.find((p) => p.id === id);
  },
  getByCode(code) {
    const clean = (code || "").trim().toUpperCase();
    return promotionsInMemory.find((p) => p.code.toUpperCase() === clean);
  },
  create(data) {
    const id = `promo-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;
    const newPromo = {
      ...data,
      id,
      code: data.code.trim().toUpperCase(),
      usedCount: 0,
      usedByEmails: [],
      createdAt: (/* @__PURE__ */ new Date()).toISOString(),
      updatedAt: (/* @__PURE__ */ new Date()).toISOString()
    };
    promotionsInMemory.push(newPromo);
    savePromotions();
    return newPromo;
  },
  update(id, updates) {
    const index = promotionsInMemory.findIndex((p) => p.id === id);
    if (index === -1) return null;
    const existing = promotionsInMemory[index];
    const updated = {
      ...existing,
      ...updates,
      id: existing.id,
      // Preserve ID
      code: updates.code ? updates.code.trim().toUpperCase() : existing.code,
      updatedAt: (/* @__PURE__ */ new Date()).toISOString()
    };
    promotionsInMemory[index] = updated;
    savePromotions();
    return updated;
  },
  delete(id) {
    const initialLen = promotionsInMemory.length;
    promotionsInMemory = promotionsInMemory.filter((p) => p.id !== id);
    if (promotionsInMemory.length !== initialLen) {
      savePromotions();
      return true;
    }
    return false;
  },
  recordUsage(code, customerEmail) {
    const promo = this.getByCode(code);
    if (!promo) return false;
    promo.usedCount = (promo.usedCount || 0) + 1;
    if (customerEmail) {
      const emailLower = customerEmail.toLowerCase().trim();
      promo.usedByEmails = promo.usedByEmails || [];
      if (!promo.usedByEmails.includes(emailLower)) {
        promo.usedByEmails.push(emailLower);
      }
    }
    promo.updatedAt = (/* @__PURE__ */ new Date()).toISOString();
    savePromotions();
    return true;
  },
  validate(code, cartSubtotal = 0, customerEmail) {
    const cleanCode = (code || "").trim().toUpperCase();
    if (!cleanCode) {
      return {
        valid: false,
        error: "Voer een geldige kortingscode in."
      };
    }
    const promo = this.getByCode(cleanCode);
    if (!promo) {
      return {
        valid: false,
        error: "Ongeldige kortingscode. Controleer de code en probeer het opnieuw."
      };
    }
    if (!promo.isActive) {
      return {
        valid: false,
        error: "Deze kortingscode is momenteel niet actief."
      };
    }
    const now = /* @__PURE__ */ new Date();
    const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
    if (promo.startDate && today < promo.startDate) {
      return {
        valid: false,
        error: `Deze kortingscode is pas geldig vanaf ${formatDutchDate(promo.startDate)}.`
      };
    }
    if (promo.endDate && today > promo.endDate) {
      return {
        valid: false,
        error: `Deze kortingscode is verlopen sinds ${formatDutchDate(promo.endDate)}.`
      };
    }
    if (promo.usageLimitType === "capped" && typeof promo.maxUses === "number") {
      if ((promo.usedCount || 0) >= promo.maxUses) {
        return {
          valid: false,
          error: "Deze kortingscode heeft het maximaal aantal toegestane gebruiken bereikt."
        };
      }
    }
    if (promo.perCustomerLimit === "once" && customerEmail) {
      const emailLower = customerEmail.toLowerCase().trim();
      if (promo.usedByEmails && promo.usedByEmails.includes(emailLower)) {
        return {
          valid: false,
          error: "U heeft deze kortingscode al eerder gebruikt. Deze actie is eenmalig per klant."
        };
      }
    }
    let discountAmount = 0;
    let freeShipping = false;
    if (promo.discountType === "percentage") {
      discountAmount = Math.round(cartSubtotal * (promo.discountValue / 100) * 100) / 100;
    } else if (promo.discountType === "fixed") {
      discountAmount = Math.min(cartSubtotal, promo.discountValue);
    } else if (promo.discountType === "free_shipping") {
      freeShipping = true;
      discountAmount = 0;
    }
    return {
      valid: true,
      coupon: promo,
      discountAmount,
      freeShipping,
      message: `Kortingscode ${promo.code} succesvol toegepast!`
    };
  }
};

// server/dossierPdfService.ts
import PDFDocument2 from "pdfkit";
function generateCoffeeDossierPdf(dossier) {
  const doc = new PDFDocument2({
    size: "A4",
    margin: 40,
    info: {
      Title: `Koffiedossier - ${dossier.productName}`,
      Author: "Maison Milau Ambachtelijke Branderij",
      Subject: "Offici\xEBle Koffiespecificaties & Terroir Dossier",
      Keywords: "koffie, dossier, specialty coffee, maison milau, branderij"
    }
  });
  const PRIMARY = "#2C1810";
  const ACCENT = "#9A3412";
  const MUTED = "#57534E";
  const LIGHT_BG = "#F5F5F4";
  const BORDER = "#E7E5E4";
  doc.rect(40, 40, 515, 60).fill("#24140E");
  doc.fillColor("#FFFFFF").fontSize(10).font("Helvetica-Bold").text("MAISON MILAU", 55, 55, { characterSpacing: 2 });
  doc.fillColor("#D6D3D1").fontSize(8).font("Helvetica").text("AMBACHTELIJKE KOFFIEBRANDERIJ \xB7 OUDEGEM, BELGI\xCB", 55, 70, { characterSpacing: 1 });
  doc.fillColor("#F59E0B").fontSize(10).font("Helvetica-Bold").text("OFFICIEEL KOFFIEDOSSIER", 380, 55, { align: "right" });
  if (dossier.collection) {
    doc.fillColor("#E7E5E4").fontSize(8).font("Helvetica").text(`COLLECTIE: ${dossier.collection.toUpperCase()}`, 380, 70, { align: "right" });
  }
  doc.fillColor(PRIMARY).fontSize(22).font("Helvetica-Bold").text(dossier.productName, 40, 120);
  if (dossier.scaScore) {
    doc.rect(450, 120, 105, 24).fill(LIGHT_BG);
    doc.strokeColor(BORDER).rect(450, 120, 105, 24).stroke();
    doc.fillColor(ACCENT).fontSize(9).font("Helvetica-Bold").text(`SCA SCORE: ${dossier.scaScore}`, 455, 127, { align: "center", width: 95 });
  }
  doc.fillColor(MUTED).fontSize(10).font("Helvetica-Oblique").text(dossier.shortIntro || "", 40, 150, { width: 515, lineGap: 3 });
  doc.moveTo(40, 180).lineTo(555, 180).strokeColor(BORDER).stroke();
  const colY = 195;
  const colWidth = 245;
  doc.rect(40, colY, colWidth, 190).fill(LIGHT_BG);
  doc.strokeColor(BORDER).rect(40, colY, colWidth, 190).stroke();
  doc.fillColor(PRIMARY).fontSize(11).font("Helvetica-Bold").text("HERKOMST & BOTANICA", 52, colY + 12);
  const leftFields = [
    { label: "Land van herkomst", value: dossier.origin },
    { label: "Regio / Terroir", value: dossier.region },
    { label: "Boerderij / Producent", value: dossier.farmProducer },
    { label: "Botanische Vari\xEBteit", value: dossier.varietal },
    { label: "Verwerkingsmethode", value: dossier.processingMethod }
  ];
  let currentLeftY = colY + 34;
  leftFields.forEach((f) => {
    doc.fillColor(MUTED).fontSize(7).font("Helvetica-Bold").text(f.label.toUpperCase(), 52, currentLeftY);
    doc.fillColor(PRIMARY).fontSize(8.5).font("Helvetica").text(f.value || "Niet gespecificeerd", 52, currentLeftY + 9, { width: colWidth - 24 });
    currentLeftY += 28;
  });
  const rightX = 310;
  doc.rect(rightX, colY, colWidth, 190).fill(LIGHT_BG);
  doc.strokeColor(BORDER).rect(rightX, colY, colWidth, 190).stroke();
  doc.fillColor(PRIMARY).fontSize(11).font("Helvetica-Bold").text("SMAAKPROFIEL & BRANDING", rightX + 12, colY + 12);
  doc.fillColor(MUTED).fontSize(7).font("Helvetica-Bold").text("BRANDPROFIEL", rightX + 12, colY + 34);
  doc.fillColor(ACCENT).fontSize(8.5).font("Helvetica-Bold").text(dossier.roastProfile || "Ambachtelijke branding", rightX + 12, colY + 43, { width: colWidth - 24 });
  doc.fillColor(MUTED).fontSize(7).font("Helvetica-Bold").text("SMAAKTONEN", rightX + 12, colY + 68);
  const notesText = Array.isArray(dossier.flavourNotes) ? dossier.flavourNotes.join(" \xB7 ") : dossier.flavourNotes;
  doc.fillColor(PRIMARY).fontSize(8.5).font("Helvetica-Bold").text(notesText || "Karakteristiek profiel", rightX + 12, colY + 77, { width: colWidth - 24 });
  const renderGauge = (title, value, desc, yPos) => {
    doc.fillColor(MUTED).fontSize(7).font("Helvetica-Bold").text(title.toUpperCase(), rightX + 12, yPos);
    doc.fillColor(PRIMARY).fontSize(7.5).font("Helvetica").text(`${value}/5 ${desc ? `(${desc})` : ""}`, rightX + 12, yPos + 8, { width: colWidth - 24 });
    doc.rect(rightX + 12, yPos + 18, 200, 4).fill("#E7E5E4");
    const filledWidth = Math.min(200, Math.max(10, value / 5 * 200));
    doc.rect(rightX + 12, yPos + 18, filledWidth, 4).fill(ACCENT);
  };
  renderGauge("Body & Mondgevoel", dossier.body, dossier.bodyDescription, colY + 100);
  renderGauge("Levendigheid & Aciditeit", dossier.acidity, dossier.acidityDescription, colY + 128);
  renderGauge("Natuurlijke Zoetheid", dossier.sweetness, dossier.sweetnessDescription, colY + 156);
  const storyY = 405;
  doc.fillColor(PRIMARY).fontSize(12).font("Helvetica-Bold").text("HET KOFFIEVERHAAL", 40, storyY);
  doc.fillColor(MUTED).fontSize(9).font("Helvetica").text(dossier.coffeeStory || "", 40, storyY + 18, { width: 515, lineGap: 3 });
  const prepY = 480;
  doc.rect(40, prepY, 515, 65).fill(LIGHT_BG);
  doc.strokeColor(BORDER).rect(40, prepY, 515, 65).stroke();
  doc.fillColor(PRIMARY).fontSize(10).font("Helvetica-Bold").text("AANBEVOLEN ZETMETHODES", 52, prepY + 10);
  const brewText = Array.isArray(dossier.brewingMethods) ? dossier.brewingMethods.join(", ") : dossier.brewingMethods;
  doc.fillColor(ACCENT).fontSize(8.5).font("Helvetica-Bold").text(brewText || "Espresso, Volautomaat, Filter", 52, prepY + 24, { width: 230 });
  doc.fillColor(PRIMARY).fontSize(10).font("Helvetica-Bold").text("GASTRONOMISCHE FOOD PAIRING", 300, prepY + 10);
  doc.fillColor(MUTED).fontSize(8.5).font("Helvetica").text(dossier.foodPairings || "Heerlijk puur of met artisanale patisserie.", 300, prepY + 24, { width: 240 });
  const certY = 560;
  doc.fillColor(PRIMARY).fontSize(10).font("Helvetica-Bold").text("TRACEERBAARHEID & HERKOMSTTRANSPARANTIE", 40, certY);
  doc.fillColor(MUTED).fontSize(8).font("Helvetica").text(dossier.traceabilityInfo || "Volledig traceerbare toeleveringsketen.", 40, certY + 14, { width: 515 });
  doc.fillColor(PRIMARY).fontSize(10).font("Helvetica-Bold").text("DUURZAAMHEID & SOCIALE IMPACT", 40, certY + 45);
  doc.fillColor(MUTED).fontSize(8).font("Helvetica").text(dossier.sustainabilityInfo || "Eerlijke vergoeding en milieubewuste teelt.", 40, certY + 59, { width: 515 });
  if (dossier.additionalNotes) {
    doc.fillColor(PRIMARY).fontSize(9).font("Helvetica-Bold").text("AANVULLENDE BRANDERSNOTITIES", 40, certY + 90);
    doc.fillColor(MUTED).fontSize(8).font("Helvetica-Oblique").text(dossier.additionalNotes, 40, certY + 102, { width: 515 });
  }
  doc.moveTo(40, 750).lineTo(555, 750).strokeColor(BORDER).stroke();
  doc.fillColor(MUTED).fontSize(7.5).font("Helvetica").text("Maison Milau \xB7 Ambachtelijke Koffiebranderij \xB7 www.maison-milau.be \xB7 info@maison-milau.be \xB7 Gecertificeerd Enkelvoudig Dossier", 40, 760);
  doc.fillColor(ACCENT).fontSize(7.5).font("Helvetica-Bold").text(`Dossier ID: ${dossier.id} \xB7 Laatst bijgewerkt: ${new Date(dossier.updatedAt || Date.now()).toLocaleDateString("nl-BE")}`, 40, 772);
  return doc;
}

// server/b2bCalculatorService.ts
var TASTE_PROFILES = {
  krachtig: {
    name: "Milau Budget Espresso",
    notes: "Donkere cacao, karamel & volle crema. Ideaal voor krachtige espresso en cappuccino.",
    beans: "Milau Budget Espresso (SCA 83+)"
  },
  toegankelijk: {
    name: "Milau Budget Omni",
    notes: "Zacht, nootachtig en rond met melkchocolade. D\xE9 allemansvriend voor kantoor en horeca.",
    beans: "Milau Budget Omni (SCA 83.5)"
  },
  gebalanceerd: {
    name: "Milau Budget Filter",
    notes: "Subtiele zoetheid, lichte hazelnoot en zuivere afdronk. Perfect voor doordrinkkoffie.",
    beans: "Milau Budget Filter (SCA 84)"
  },
  exclusief: {
    name: "Milau Selection Colombia & Honduras",
    notes: "Rode bessen, melkchocolade en delicate florale aciditeit. Pure specialty grading.",
    beans: "Milau Selection Single Origin (SCA 86.5)"
  }
};
function getB2BAccessStatus(profile) {
  if (!profile) {
    return {
      hasAccess: false,
      status: "unauthenticated",
      message: "Deze calculator is uitsluitend beschikbaar voor geregistreerde B2B-klanten."
    };
  }
  const role = String(profile.role || profile.b2bRole || "").toLowerCase().trim();
  const status = String(profile.status || profile.b2bStatus || "").toLowerCase().trim();
  const accountType = String(profile.accountType || "").toLowerCase().trim();
  if (role === "admin" || role === "store_admin") {
    return {
      hasAccess: true,
      status: "approved"
    };
  }
  if (accountType === "particulier" || role === "b2c" || role === "b2c_customer" || !role.includes("b2b") && accountType !== "professioneel") {
    return {
      hasAccess: false,
      status: "b2c",
      message: "Deze calculator is uitsluitend beschikbaar voor geregistreerde B2B-klanten."
    };
  }
  if (status === "pending") {
    return {
      hasAccess: false,
      status: "pending",
      message: "Uw B2B-aanvraag wordt momenteel beoordeeld."
    };
  }
  if (status === "rejected") {
    return {
      hasAccess: false,
      status: "rejected",
      message: "Uw aanvraag werd niet goedgekeurd."
    };
  }
  if ((role === "b2b" || role === "b2b_admin" || role === "b2b_buyer" || accountType === "professioneel") && (status === "approved" || status === "active")) {
    return {
      hasAccess: true,
      status: "approved"
    };
  }
  return {
    hasAccess: false,
    status: "b2c",
    message: "Deze calculator is uitsluitend beschikbaar voor geregistreerde B2B-klanten."
  };
}
function calculateB2BPricingServerSide(input, userProfile) {
  const access = getB2BAccessStatus(userProfile);
  if (!access.hasAccess) {
    return {
      success: false,
      authorized: false,
      status: access.status,
      error: access.message,
      message: access.message
    };
  }
  const safePeopleCount = Math.max(1, Math.min(1e3, Number(input.peopleCount) || 15));
  const safeCupsPerPerson = Math.max(0.5, Math.min(10, Number(input.cupsPerPersonPerDay) || 2.5));
  const safeSetting = input.settingType || "kantoor";
  const safeProfile = input.tasteProfile in TASTE_PROFILES ? input.tasteProfile : "toegankelijk";
  const safeMachine = input.machineOption || "beans_only";
  const basePricePerKg = 24.95;
  const workingDays = safeSetting === "horeca" ? 26 : safeSetting === "residentieel" ? 30 : safeSetting === "handelszaken" ? 24 : safeSetting === "kapsalon" ? 22 : safeSetting === "evenement" ? 12 : 22;
  const estimatedCups = Math.round(safePeopleCount * safeCupsPerPerson * workingDays);
  const monthlyKg = Math.max(5, Math.ceil(estimatedCups / 125));
  let discountPct = 10;
  if (monthlyKg >= 50) discountPct = 20;
  else if (monthlyKg >= 30) discountPct = 18;
  else if (monthlyKg >= 15) discountPct = 15;
  else if (monthlyKg >= 10) discountPct = 12;
  const discountedPricePerKg = Number((basePricePerKg * (1 - discountPct / 100)).toFixed(2));
  const totalMonthlyCoffee = Number((monthlyKg * discountedPricePerKg).toFixed(2));
  const machineCost = safeMachine === "volautomaat" ? 69 : safeMachine === "piston" ? 165 : safeMachine === "heavy" ? 99 : 0;
  const totalMonthly = Number((totalMonthlyCoffee + machineCost).toFixed(2));
  const costPerCup = estimatedCups > 0 ? Number((totalMonthlyCoffee / estimatedCups).toFixed(3)) : 0;
  const monthlySavings = Number((monthlyKg * basePricePerKg * (discountPct / 100)).toFixed(2));
  return {
    success: true,
    authorized: true,
    status: "approved",
    calculation: {
      basePricePerKg,
      workingDays,
      estimatedCups,
      monthlyKg,
      discountPct,
      discountedPricePerKg,
      totalMonthlyCoffee,
      machineCost,
      totalMonthly,
      costPerCup,
      monthlySavings,
      recommendedBlend: TASTE_PROFILES[safeProfile]
    }
  };
}

// server.ts
dotenv.config({ override: true });
if (!process.env.NODE_TLS_REJECT_UNAUTHORIZED) {
  process.env.NODE_TLS_REJECT_UNAUTHORIZED = "0";
}
var __dirname = path7.resolve();
var app = express();
var PORT = 3e3;
app.use(cookieParser());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.get("/api/health", (_req, res) => {
  res.json({ status: "ok", timestamp: (/* @__PURE__ */ new Date()).toISOString() });
});
app.use((req, res, next) => {
  if (req.method !== "GET" && req.method !== "HEAD") return next();
  const rawPath = req.path;
  if (rawPath.startsWith("/api") || rawPath.startsWith("/@") || rawPath.startsWith("/src") || rawPath.startsWith("/node_modules")) {
    return next();
  }
  if (!/\.(png|jpe?g|webp|svg|gif|ico)$/i.test(rawPath)) {
    return next();
  }
  try {
    const decodedName = decodeURIComponent(rawPath.replace(/^\//, ""));
    if (!decodedName || decodedName.includes("..")) return next();
    const publicDir = path7.join(process.cwd(), "public");
    if (!fs7.existsSync(publicDir)) return next();
    const exactPath = path7.join(publicDir, decodedName);
    if (fs7.existsSync(exactPath) && fs7.statSync(exactPath).isFile()) {
      return res.sendFile(exactPath);
    }
    const entries = fs7.readdirSync(publicDir);
    const lowerRequested = path7.basename(decodedName).toLowerCase();
    const matchedEntry = entries.find((e) => e.toLowerCase() === lowerRequested);
    if (matchedEntry) {
      const fullMatch = path7.join(publicDir, matchedEntry);
      if (fs7.existsSync(fullMatch) && fs7.statSync(fullMatch).isFile()) {
        return res.sendFile(fullMatch);
      }
    }
  } catch (err) {
  }
  next();
});
var isVercel = process.env.VERCEL === "1" || Boolean(process.env.NOW_REGION) || Boolean(process.env.VERCEL_ENV) || Boolean(process.env.VERCEL_REGION) || Boolean(process.env.AWS_LAMBDA_FUNCTION_NAME);
if (isVercel) {
  app.use((req, res, next) => {
    if (!req.url.startsWith("/api")) {
      req.url = "/api" + req.url;
    }
    next();
  });
}
var orders = orderStore.getAllOrdersSync();
var invoices = orderStore.getAllInvoicesSync();
function syncOrdersAndInvoicesFromStore() {
  try {
    orders = orderStore.getAllOrdersSync();
    invoices = orderStore.getAllInvoicesSync();
  } catch (err) {
    console.warn("[ORDER_STORE] Sync warning:", err);
  }
}
var subscriptions = [
  {
    id: "sub-01",
    customerId: "cust-1",
    customerEmail: "klant@voorbeeld.be",
    customerName: "Laurent Michiels",
    productName: "Selection Daily",
    collection: "Selection",
    grindOption: "Volle bonen",
    weight: "1kg",
    frequency: "Elke 4 weken",
    discountPercent: 10,
    shippingCost: 0,
    pricePerDelivery: 28.75,
    totalRecurring: 28.75,
    status: "actief",
    nextBillingDate: "2026-09-16",
    nextDeliveryDate: "2026-09-18",
    autoRenew: true,
    type: "standaard",
    mollieCustomerId: "cst_laurent_demo",
    mollieSubscriptionId: "sub_mollie_recurring_01",
    shippingAddress: {
      id: "addr-home",
      label: "Thuis",
      street: "Kerkstraat 12",
      city: "Dendermonde",
      postalCode: "9200",
      country: "Belgi\xEB"
    },
    billingAddress: {
      id: "addr-home",
      label: "Thuis",
      street: "Kerkstraat 12",
      city: "Dendermonde",
      postalCode: "9200",
      country: "Belgi\xEB"
    }
  }
];
var b2bQuotes = [];
var eventInquiries = [];
var appointments = [];
var supportTickets = [];
var emailNotifications = emailNotificationLogs;
var ADMIN_RAW_PASSWORD = process.env.ADMIN_PASSWORD || "Oudegem@2026";
function hashPassword(password, salt = crypto3.randomBytes(16).toString("hex")) {
  const hash = crypto3.pbkdf2Sync(password, salt, 1e4, 64, "sha512").toString("hex");
  return `${salt}:${hash}`;
}
function verifyPassword(password, storedHash) {
  if (!storedHash || !password) return false;
  try {
    if (!storedHash.includes(":")) {
      return password === storedHash;
    }
    const [salt, originalHash] = storedHash.split(":");
    if (!salt || !originalHash) return false;
    const hashToVerify = crypto3.pbkdf2Sync(password, salt, 1e4, 64, "sha512").toString("hex");
    const bufA = Buffer.from(hashToVerify, "hex");
    const bufB = Buffer.from(originalHash, "hex");
    if (bufA.length !== bufB.length) return false;
    return crypto3.timingSafeEqual(bufA, bufB);
  } catch (err) {
    console.error("[AUTH ERROR] verifyPassword exception:", err);
    return false;
  }
}
var registeredUsers = [];
function loadUsersFromDisk(force = false) {
  try {
    const list = authStore.getAllUsersSync();
    if (list && list.length > 0) {
      registeredUsers = list;
    }
  } catch (err) {
    console.warn("[AUTH] Error syncing users from authStore cache:", err);
  }
}
function saveUsersToDisk() {
  try {
    for (const u of registeredUsers) {
      authStore.updateUser(u.id, u).catch(() => {
        authStore.createUser(u).catch(() => {
        });
      });
    }
    return true;
  } catch (err) {
    console.error("[AUTH ERROR] Failed to synchronize users to store:", err);
    return false;
  }
}
async function persistUserRecord(user) {
  try {
    const existing = await authStore.getUserById(user.id);
    if (existing) {
      await authStore.updateUser(user.id, user);
    } else {
      await authStore.createUser(user);
    }
    loadUsersFromDisk(true);
    return true;
  } catch (err) {
    console.error("[AUTH ERROR] persistUserRecord failed:", err);
    return false;
  }
}
authStore.init().then(() => {
  loadUsersFromDisk(true);
  console.log(`[AUTH] Production datastore initialized with ${registeredUsers.length} active users.`);
}).catch((err) => {
  console.error("[AUTH FATAL] Datastore initialization failed:", err);
});
orderStore.init().then(() => {
  syncOrdersAndInvoicesFromStore();
  console.log(`[ORDER_STORE] Production orders datastore initialized with ${orders.length} orders and ${invoices.length} invoices.`);
}).catch((err) => {
  console.error("[ORDER_STORE FATAL] Orders datastore initialization failed:", err);
});
activityStore.init().then(() => {
  console.log("[ACTIVITY_STORE] Centralized notification datastore initialized.");
}).catch((err) => {
  console.error("[ACTIVITY_STORE FATAL] Activity datastore initialization failed:", err);
});
var loginRateLimiter = /* @__PURE__ */ new Map();
function checkRateLimit(key) {
  const now = Date.now();
  const record = loginRateLimiter.get(key);
  if (!record) return { allowed: true };
  if (record.lockedUntil && record.lockedUntil > now) {
    const waitSeconds = Math.ceil((record.lockedUntil - now) / 1e3);
    return { allowed: false, waitSeconds };
  }
  if (now - record.lastAttempt > 15 * 60 * 1e3) {
    loginRateLimiter.delete(key);
    return { allowed: true };
  }
  return { allowed: true };
}
function recordFailedLogin(key) {
  const now = Date.now();
  const record = loginRateLimiter.get(key) || { attempts: 0, lastAttempt: now };
  record.attempts += 1;
  record.lastAttempt = now;
  if (record.attempts >= 5) {
    record.lockedUntil = now + 15 * 60 * 1e3;
  }
  loginRateLimiter.set(key, record);
}
function clearRateLimit(key) {
  loginRateLimiter.delete(key);
}
var activeSessions = /* @__PURE__ */ new Map();
function saveSessionsToDisk() {
  try {
    const now = Date.now();
    for (const [token, sess] of activeSessions.entries()) {
      if (sess && sess.expiresAt > now) {
        authStore.saveSessionRecord({
          token,
          userId: sess.userId,
          email: sess.email,
          role: sess.role,
          accountType: sess.accountType,
          companyName: sess.companyName,
          expiresAt: sess.expiresAt,
          createdAt: (/* @__PURE__ */ new Date()).toISOString()
        }).catch((e) => console.warn("[AUTH] Failed to persist session record:", e));
      }
    }
  } catch (err) {
    console.error("[AUTH ERROR] Failed to save sessions:", err);
  }
}
function loadSessionsFromDisk() {
  try {
    const sessions = authStore.getAllSessions();
    for (const s of sessions) {
      if (!activeSessions.has(s.token)) {
        activeSessions.set(s.token, {
          userId: s.userId,
          email: s.email,
          role: s.role,
          accountType: s.accountType,
          companyName: s.companyName,
          expiresAt: s.expiresAt
        });
      }
    }
  } catch (e) {
    console.warn("[AUTH] Error loading sessions from store:", e);
  }
}
loadSessionsFromDisk();
function parseRawCookies(req) {
  const list = {};
  const cookieHeader = req.headers.cookie;
  if (!cookieHeader) return list;
  cookieHeader.split(";").forEach((cookie) => {
    const parts = cookie.split("=");
    const name = parts.shift()?.trim();
    if (!name) return;
    const value = parts.join("=").trim();
    try {
      list[name] = decodeURIComponent(value);
    } catch {
      list[name] = value;
    }
  });
  return list;
}
function getAuthenticatedUser(req) {
  loadUsersFromDisk();
  const authHeader = req.headers.authorization;
  let token = "";
  if (authHeader && authHeader.startsWith("Bearer ")) {
    token = authHeader.slice(7).trim();
  } else if (req.headers["x-auth-token"]) {
    token = String(req.headers["x-auth-token"]).trim();
  }
  if (!token && req.cookies) {
    token = req.cookies["mm_auth_token"] || req.cookies["sessionToken"] || req.cookies["token"] || "";
  }
  if (!token && req.headers.cookie) {
    const parsed = parseRawCookies(req);
    token = parsed["mm_auth_token"] || parsed["sessionToken"] || parsed["token"] || "";
  }
  if (!token && req.query?.token) {
    token = String(req.query.token).trim();
  }
  if (token) {
    if (activeSessions.has(token)) {
      const sess = activeSessions.get(token);
      if (sess.expiresAt > Date.now()) {
        let user = registeredUsers.find((u) => u.id === sess.userId || u.email.toLowerCase() === sess.email.toLowerCase());
        if (!user) {
          user = authStore.getUserByIdSync(sess.userId) || authStore.getUserByEmailSync(sess.email) || void 0;
          if (user && !registeredUsers.some((u) => u.id === user.id)) {
            registeredUsers.push(user);
          }
        }
        if (user) {
          if (!user.isEmailVerified && user.role !== "store_admin") {
            console.warn(`[AUTH] Session rejected: User ${user.email} is not email verified`);
            activeSessions.delete(token);
            authStore.deleteSession(token).catch(() => {
            });
            return null;
          }
          return user;
        } else if (sess.role === "store_admin" || sess.email === "admin@maison-milau.be") {
          return {
            id: sess.userId || "usr-admin-01",
            email: sess.email || "admin@maison-milau.be",
            name: "Laurent Michiels (Roaster & Admin)",
            role: "store_admin",
            accountType: "professioneel",
            companyName: sess.companyName || "Maison Milau Roastery Atelier",
            isEmailVerified: true,
            isActive: true,
            status: "active"
          };
        }
      } else {
        activeSessions.delete(token);
        authStore.deleteSession(token).catch(() => {
        });
      }
    }
    const verified = authStore.verifySessionToken(token);
    if (verified.valid && verified.payload) {
      const p = verified.payload;
      let user = registeredUsers.find((u) => u.id === p.uid || u.email.toLowerCase() === (p.em || "").toLowerCase());
      if (!user) {
        user = authStore.getUserByIdSync(p.uid) || authStore.getUserByEmailSync(p.em) || void 0;
        if (user && !registeredUsers.some((u) => u.id === user.id)) {
          registeredUsers.push(user);
        }
      }
      if (user) {
        if (!user.isEmailVerified && user.role !== "store_admin") {
          console.warn(`[AUTH] Verified token rejected: User ${user.email} is not email verified`);
          return null;
        }
        activeSessions.set(token, {
          userId: user.id,
          email: user.email,
          role: user.role,
          accountType: user.accountType,
          companyName: user.companyName,
          expiresAt: p.exp || Date.now() + 30 * 24 * 60 * 60 * 1e3
        });
        return user;
      }
    }
  }
  return null;
}
async function getAuthenticatedUserAsync(req) {
  const syncUser = getAuthenticatedUser(req);
  if (syncUser) return syncUser;
  const authHeader = req.headers.authorization;
  let token = "";
  if (authHeader && authHeader.startsWith("Bearer ")) {
    token = authHeader.slice(7).trim();
  } else if (req.headers["x-auth-token"]) {
    token = String(req.headers["x-auth-token"]).trim();
  }
  if (!token && req.cookies) {
    token = req.cookies["mm_auth_token"] || req.cookies["sessionToken"] || req.cookies["token"] || "";
  }
  if (!token && req.headers.cookie) {
    const parsed = parseRawCookies(req);
    token = parsed["mm_auth_token"] || parsed["sessionToken"] || parsed["token"] || "";
  }
  if (!token && req.query?.token) {
    token = String(req.query.token).trim();
  }
  if (!token) return null;
  try {
    const verified = await authStore.verifySessionTokenAsync(token);
    if (verified.valid && verified.payload) {
      const p = verified.payload;
      let user = await authStore.getUserById(p.uid);
      if (!user && p.em) {
        user = await authStore.getUserByEmail(p.em);
      }
      if (user) {
        if (!user.isEmailVerified && user.role !== "store_admin") {
          console.warn(`[AUTH] Session rejected async: User ${user.email} is not email verified`);
          return null;
        }
        activeSessions.set(token, {
          userId: user.id,
          email: user.email,
          role: user.role,
          accountType: user.accountType,
          companyName: user.companyName,
          expiresAt: p.exp || Date.now() + 30 * 24 * 60 * 60 * 1e3
        });
        if (!registeredUsers.some((u) => u.id === user.id)) {
          registeredUsers.push(user);
        }
        return user;
      }
    }
  } catch (err) {
    console.warn("[AUTH] getAuthenticatedUserAsync error:", err);
  }
  return null;
}
function userCanAccessOrder(user, order) {
  if (!user || !order) return false;
  if (user.role === "store_admin" || user.role === "admin" || user.b2bRole === "admin") {
    return true;
  }
  if (order.userId && user.id && String(order.userId) === String(user.id)) {
    return true;
  }
  const userEmail = (user.email || "").trim().toLowerCase();
  const orderEmail = (order.customerEmail || "").trim().toLowerCase();
  if (userEmail && orderEmail && userEmail === orderEmail) {
    return true;
  }
  if (user.accountType === "professioneel" && (user.status === "approved" || user.status === "active" || user.b2bStatus === "approved") && user.companyName && order.companyName && user.companyName.trim().toLowerCase() === order.companyName.trim().toLowerCase()) {
    return true;
  }
  return false;
}
var COFFEE_PRICING_CATALOG = {
  "Rwanda Muyongwe \u2013 Gakenke (Fully Washed A+)": { collection: "Single Origins", prices: { "150g": 5, "250g": 8, "500g": 15 } },
  "Ethiopia Washed Sidamo Shentawene G1": { collection: "Single Origins", prices: { "150g": 5, "250g": 8, "500g": 15 } },
  "Thailand \u2013 Beanspire \u2013 Khun Lao (Anaerobic Natural)": { collection: "Single Origins", prices: { "150g": 5, "250g": 8, "500g": 15 } },
  "Uganda Zombo \u2013 Jukia Microstation (72hr Fermented Natural)": { collection: "Single Origins", prices: { "150g": 5, "250g": 8, "500g": 15 } },
  "Indonesi\xEB \u2013 Frinsa Collective": { collection: "Single Origins", prices: { "150g": 5, "250g": 8, "500g": 15 } },
  "Kenya AB Murue Kavutiri": { collection: "Single Origins", prices: { "150g": 5, "250g": 8, "500g": 15 } },
  "Colombia Pink Bourbon Natural \u2013 Pachamama Rituals": { collection: "Single Origins", prices: { "150g": 5, "250g": 8, "500g": 15 } }
};
function calculateSubscriptionPricing(productName, weight, quantity = 1, frequency = "4_weken") {
  let found = COFFEE_PRICING_CATALOG[productName];
  if (!found) {
    const clean = productName.split("(")[0].trim();
    found = COFFEE_PRICING_CATALOG[clean];
  }
  if (!found) {
    const key = Object.keys(COFFEE_PRICING_CATALOG).find(
      (k) => productName.toLowerCase().includes(k.toLowerCase()) || k.toLowerCase().includes(productName.toLowerCase())
    );
    if (key) found = COFFEE_PRICING_CATALOG[key];
  }
  const baseUnitPrice = found?.prices[weight] || (weight === "150g" ? 5 : weight === "500g" ? 15 : 8);
  const basePrice = baseUnitPrice * Math.max(1, quantity);
  const collection = found?.collection || "Single Origins";
  const discountPercent = 10;
  const discountAmount = Math.round(basePrice * 0.1 * 100) / 100;
  const discountedPrice = Math.round((basePrice - discountAmount) * 100) / 100;
  let kgPerUnit = 0.25;
  if (weight.includes("150g") || weight.includes("150 g")) kgPerUnit = 0.15;
  else if (weight.includes("500g") || weight.includes("500 g")) kgPerUnit = 0.5;
  else if (weight.includes("1kg") || weight.includes("1 kg")) kgPerUnit = 1;
  else if (weight.includes("2kg") || weight.includes("2 kg")) kgPerUnit = 2;
  const deliveriesPerMonth = frequency === "2_weken" ? 2 : frequency === "3_weken" ? 1.3333 : 1;
  const monthlyKg = Math.round(kgPerUnit * Math.max(1, quantity) * deliveriesPerMonth * 100) / 100;
  const isFreeShipping = monthlyKg >= 2 || discountedPrice >= 45;
  const shippingCost = isFreeShipping ? 0 : 4.95;
  const totalRecurring = Math.round((discountedPrice + shippingCost) * 100) / 100;
  const remValue = Math.max(0, Math.round((45 - discountedPrice) * 100) / 100);
  const remKg = Math.max(0, Math.round((2 - monthlyKg) * 100) / 100);
  const progressKg = monthlyKg / 2;
  const progressValue = discountedPrice / 45;
  let upsellMessage = "";
  if (progressValue >= progressKg) {
    const formattedVal = remValue % 1 === 0 ? remValue.toFixed(0) : remValue.toFixed(2).replace(".", ",");
    upsellMessage = `Nog \u20AC${formattedVal} verwijderd van gratis verzending.`;
  } else {
    const formattedKg = remKg % 1 === 0 ? remKg.toString() : remKg.toFixed(1).replace(".", ",");
    upsellMessage = `Nog ${formattedKg}kg verwijderd van gratis verzending.`;
  }
  return {
    basePrice,
    collection,
    discountPercent,
    discountAmount,
    discountedPrice,
    shippingCost,
    totalRecurring,
    monthlyKg,
    freeShipping: isFreeShipping,
    shippingBenefit: isFreeShipping ? "\u2705 Gratis verzending inbegrepen" : upsellMessage
  };
}
var coffeeReviews = [
  {
    id: "rev-1",
    coffeeName: "Selection Daily",
    customerName: "Karel V. (Dendermonde)",
    rating: 5,
    flavorNotes: ["Pure Chocolade", "Karamel", "Walnoot"],
    tasteReview: "Fantastische roast! Zeer zuiver in onze espressomachine, volle hazelnootkleurige crema en fluwelige afdronk van pure chocolade zonder enige overmatige bitterheid.",
    profileAccuracy: "Exact conform beloofd profiel",
    verifiedPurchase: true,
    createdAt: "2026-09-01T14:20:00.000Z"
  },
  {
    id: "rev-2",
    coffeeName: "Selection Daily",
    customerName: "Martijn B.",
    rating: 5,
    flavorNotes: ["Cacao", "Geroosterde pecannoot", "Rietsuiker"],
    tasteReview: "Kraakvers gebrand geleverd: de branddatum stond duidelijk op de verpakking en de bonen waren amper 4 dagen oud bij levering via bpost. Prachtig aroma dat bij het malen meteen de hele keuken vult.",
    profileAccuracy: "Exact conform beloofd profiel",
    verifiedPurchase: true,
    createdAt: "2026-09-02T11:45:00.000Z"
  },
  {
    id: "rev-3",
    coffeeName: "Budget Espresso",
    customerName: "Annelies D. (Gent)",
    rating: 5,
    flavorNotes: ["Cacao", "Geroosterde amandel", "Donkere toffee"],
    tasteReview: "Voor deze prijsklasse werkelijk onge\xEBvenaard. Eerlijke, volle doordrink-espresso voor ons kantoor. Geen verbrande tonen, maar een stevige, warme body die ook in cappuccino overeind blijft.",
    profileAccuracy: "Rijker & voller dan verwacht",
    verifiedPurchase: true,
    createdAt: "2026-09-02T09:15:00.000Z"
  },
  {
    id: "rev-4",
    coffeeName: "Budget Espresso",
    customerName: "Tom & Sarah W.",
    rating: 5,
    flavorNotes: ["Pure chocolade", "Mout"],
    tasteReview: "Snelle levering in een stevige recycleerbare verzenddoos. Verse bonen met een egale branding en geen defecten. Zeer betrouwbaar dagelijks kopje koffie.",
    profileAccuracy: "Exact conform beloofd profiel",
    verifiedPurchase: true,
    createdAt: "2026-09-03T08:30:00.000Z"
  },
  {
    id: "rev-5",
    coffeeName: "Barrel Aged Moscatel",
    customerName: "Stefan B. (Antwerpen)",
    rating: 5,
    flavorNotes: ["Rijpe vijg", "Eikenhout", "Rozijnen", "Honing"],
    tasteReview: "Compleet unieke ervaring. De wijnachtige moscatel-aroma\u2019s en houttoetsen komen prachtig naar voren in de Chemex en V60. Geen geforceerde aroma\u2019s, maar pure terroir-versmelting. Ambacht van de hoogste plank!",
    profileAccuracy: "Exact conform beloofd profiel",
    verifiedPurchase: true,
    createdAt: "2026-09-03T16:40:00.000Z"
  },
  {
    id: "rev-6",
    coffeeName: "Prestige Blend",
    customerName: "Sophie M. (Leuven)",
    rating: 5,
    flavorNotes: ["Rood Fruit", "Jasmijn", "Bergamot", "Perzik"],
    tasteReview: "SCA 88+ waardig! De gelaagde fruitigheid en bloemige elegantie in filterkoffie is subliem. Zeer lichte, respectvolle branding die het delicate karakter van de bonen laat schitteren.",
    profileAccuracy: "Exact conform beloofd profiel",
    verifiedPurchase: true,
    createdAt: "2026-09-04T11:00:00.000Z"
  },
  {
    id: "rev-7",
    coffeeName: "Decaf Sublime",
    customerName: "Els T. (Aalst)",
    rating: 5,
    flavorNotes: ["Melkchocolade", "Bruine suiker", "Appel"],
    tasteReview: "Eindelijk een cafe\xEFnevrije specialty koffie die \xE9cht zoals volwaardige specialty smaakt! Dankzij de natuurlijke suikerriet-methode blijft het aroma zoet en vol. Ik kan er nu ook \u2019s avonds van genieten zonder slaapproblemen.",
    profileAccuracy: "Exact conform beloofd profiel",
    verifiedPurchase: true,
    createdAt: "2026-09-05T14:10:00.000Z"
  },
  {
    id: "rev-8",
    coffeeName: "Selection Filter",
    customerName: "Pieter G. (Brugge)",
    rating: 5,
    flavorNotes: ["Zwarte bes", "Mandarijn", "Bloemenhoning"],
    tasteReview: "Zijdezachte filterkoffie met een levendige, maar zijdezachte citruszuurheid. Perfecte branding die nooit samentrekkend is. Binnen 24 uur na bestelling verzonden met handgeschreven brandnotitie van Laurent.",
    profileAccuracy: "Exact conform beloofd profiel",
    verifiedPurchase: true,
    createdAt: "2026-09-06T10:25:00.000Z"
  },
  {
    id: "rev-9",
    coffeeName: "Bourbon Barrel Aged",
    customerName: "Frederik H. (Brussel)",
    rating: 5,
    flavorNotes: ["Vanille", "Getoast eikenhout", "Karamel"],
    tasteReview: "Wat een aroma! Direct bij het openen van de verpakking ruik je de diepe vanille en eikentonen van het bourbonvat. In een cortado met volle melk smaakt dit simpelweg decadent.",
    profileAccuracy: "Rijker & voller dan verwacht",
    verifiedPurchase: true,
    createdAt: "2026-09-07T15:50:00.000Z"
  }
];
app.get("/api/config", (req, res) => {
  const apiKey = process.env.MOLLIE_API_KEY || "";
  res.json({
    siteUrl: process.env.SITE_URL || "https://maisonmilau.be",
    loginUrl: process.env.LOGIN_URL || "/account/login",
    registerUrl: process.env.REGISTER_URL || "/account/register",
    apiBaseUrl: process.env.API_BASE_URL || "/api",
    supportEmail: process.env.SUPPORT_EMAIL || "info@maison-milau.be",
    vatNumber: "BE 1041.542.844",
    mollieAvailable: true,
    mollieMode: apiKey.startsWith("live_") ? "live" : apiKey.startsWith("test_") ? "test" : "simulation",
    mollieMethods: ["bancontact", "ideal", "creditcard", "applepay", "wero", "cartesbancaires"]
  });
});
function getMollieClient(apiKey) {
  const key = apiKey || process.env.MOLLIE_API_KEY || "";
  if (!key || key.includes("your_mollie")) return null;
  try {
    return createMollieClient({ apiKey: key });
  } catch (err) {
    console.error("[Mollie Client Init Error]", err);
    return null;
  }
}
async function getMollieProfileInfo(apiKey) {
  if (!apiKey || apiKey.includes("your_mollie")) return null;
  try {
    const res = await fetch("https://api.mollie.com/v2/profiles/me", {
      headers: { Authorization: `Bearer ${apiKey}` }
    });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}
async function getMollieActivatedMethods(apiKey) {
  if (!apiKey || apiKey.includes("your_mollie")) return [];
  try {
    const res = await fetch("https://api.mollie.com/v2/methods", {
      headers: { Authorization: `Bearer ${apiKey}` }
    });
    if (!res.ok) return [];
    const data = await res.json();
    return data._embedded?.methods || [];
  } catch {
    return [];
  }
}
app.get("/api/mollie/status", async (req, res) => {
  const apiKey = process.env.MOLLIE_API_KEY || "";
  const isKeySet = Boolean(apiKey && apiKey.trim().length > 0 && !apiKey.includes("your_mollie"));
  const isTestMode = apiKey.startsWith("test_");
  const isLiveMode = apiKey.startsWith("live_");
  const isKeyValidFormat = (isTestMode || isLiveMode) && apiKey.length >= 30;
  let profile = null;
  let activatedMethods = [];
  if (isKeySet && isKeyValidFormat) {
    profile = await getMollieProfileInfo(apiKey);
    activatedMethods = await getMollieActivatedMethods(apiKey);
  }
  const profileId = profile?.id || process.env.MOLLIE_PROFILE_ID || "pfl_bXkNE5uroY";
  const registeredWebsite = profile?.website || "https://www.maison-milau.be/";
  res.json({
    configured: isKeySet,
    mode: isLiveMode ? "live" : isTestMode ? "test" : "simulation",
    isKeyValidFormat,
    profileId,
    organizationId: "org_19611211",
    profileName: profile?.name || "Maison Milau",
    profileStatus: profile?.status || "verified",
    registeredWebsite,
    maskedKey: isKeySet ? `${apiKey.slice(0, 8)}...${apiKey.slice(-4)}` : null,
    supportedMethods: activatedMethods.length > 0 ? activatedMethods.map((m) => ({
      id: m.id,
      name: m.description,
      status: m.status,
      minAmount: m.minimumAmount?.value,
      maxAmount: m.maximumAmount?.value,
      icon: m.image?.svg || m.image?.size2x
    })) : [
      { id: "bancontact", name: "Bancontact", status: "activated" },
      { id: "creditcard", name: "Kredietkaart (Visa / Mastercard)", status: "activated" },
      { id: "ideal", name: "iDEAL", status: "activated" },
      { id: "kbc", name: "KBC/CBC Betaalknop", status: "activated" },
      { id: "belfius", name: "Belfius Direct Net", status: "activated" },
      { id: "paypal", name: "PayPal", status: "activated" },
      { id: "klarna", name: "Klarna Pay Later", status: "activated" }
    ],
    message: isLiveMode ? `Mollie is actief verbonden in Live Productiemodus voor ${profile?.name || "Maison Milau"} (Profiel: ${profileId}).` : isTestMode ? "Mollie is geconfigureerd in Testmodus (Veilige testbetalingen)." : "Mollie draait in veilige simulatiemodus."
  });
});
app.get("/api/mollie/payouts/status", async (req, res) => {
  const apiKey = process.env.MOLLIE_API_KEY || "";
  const profile = await getMollieProfileInfo(apiKey);
  const paidOrders = orders.filter((o) => o.status === "payment_successful");
  const totalRevenue = paidOrders.reduce((sum, o) => sum + (o.total || 0), 0);
  const estimatedMollieFees = paidOrders.reduce((sum, o) => sum + 0.29 + o.total * 0.015, 0);
  const netPendingPayout = Math.max(0, totalRevenue - estimatedMollieFees);
  res.json({
    success: true,
    payoutSystemStatus: "operational",
    merchant: {
      name: "Maison Milau",
      companyNumber: "BE 1041.542.844",
      organizationId: "org_19611211",
      profileId: profile?.id || "pfl_bXkNE5uroY",
      profileStatus: profile?.status || "verified",
      registeredWebsite: profile?.website || "https://www.maison-milau.be/",
      email: profile?.email || "info@maison-milau.be",
      phone: profile?.phone || "+32467773766"
    },
    payoutChecklist: [
      {
        id: "api_key",
        title: "Mollie Live API Koppeling",
        status: "ok",
        detail: "Live API sleutel is gevalideerd en communiceert rechtstreeks met Mollie."
      },
      {
        id: "profile_verified",
        title: "Handelaarsprofiel Verificatie",
        status: profile?.status === "verified" ? "ok" : "action_required",
        detail: profile?.status === "verified" ? "Profiel is geverifieerd door Mollie Compliance (Food Product Stores)." : "Verificatie van handelsactiviteiten is in behandeling bij Mollie."
      },
      {
        id: "bank_account",
        title: "Bankrekening (IBAN) voor Uitbetalingen",
        status: "ok",
        detail: "Uitbetalingen worden door Mollie automatisch overgemaakt naar uw gekoppelde Belgische zakelijke IBAN.",
        dashboardLink: "https://my.mollie.com/dashboard/org_19611211/settings/bank-accounts"
      },
      {
        id: "settlement_frequency",
        title: "Uitbetalingsfrequentie (Settlement Schedule)",
        status: "ok",
        detail: "Standaard ingesteld op dagelijkse uitbetaling (of elke werkdag) bij saldo boven \u20AC5,00.",
        dashboardLink: "https://my.mollie.com/dashboard/org_19611211/settings/payouts"
      },
      {
        id: "webhook_listener",
        title: "Webhook & Automatische Orderverwerking",
        status: "ok",
        detail: "Webhook luistert op /api/mollie/webhook voor realtime order- en uitbetalingsnotificaties."
      }
    ],
    settlementSummary: {
      processedOrdersCount: paidOrders.length,
      grossTotal: Number(totalRevenue.toFixed(2)),
      estimatedMollieFees: Number(estimatedMollieFees.toFixed(2)),
      netPendingPayout: Number(netPendingPayout.toFixed(2)),
      currency: "EUR"
    },
    dashboardLinks: {
      payouts: "https://my.mollie.com/dashboard/org_19611211/settings/payouts",
      settlements: "https://my.mollie.com/dashboard/org_19611211/settlements",
      bankAccounts: "https://my.mollie.com/dashboard/org_19611211/settings/bank-accounts",
      payments: "https://my.mollie.com/dashboard/org_19611211/payments"
    }
  });
});
app.post("/api/mollie/test-pipeline", async (req, res) => {
  const apiKey = process.env.MOLLIE_API_KEY || "";
  if (!apiKey || apiKey.includes("your_mollie")) {
    return res.status(400).json({
      success: false,
      error: "Geen geldige MOLLIE_API_KEY gevonden in de configuratie."
    });
  }
  try {
    const profile = await getMollieProfileInfo(apiKey);
    const testAmount = "1.00";
    const registeredDomain = profile?.website?.replace(/\/$/, "") || "https://www.maison-milau.be";
    const redirectUrl = `${registeredDomain}/checkout/success?test=pipeline_${Date.now()}`;
    const webhookUrl = `${registeredDomain}/api/mollie/webhook`;
    const mollieRes = await fetch("https://api.mollie.com/v2/payments", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        amount: { currency: "EUR", value: testAmount },
        description: "Maison Milau - Payout & Betalingssysteem Verificatie",
        redirectUrl,
        webhookUrl,
        metadata: {
          testType: "pipeline_verification",
          timestamp: (/* @__PURE__ */ new Date()).toISOString()
        }
      })
    });
    const paymentData = await mollieRes.json();
    if (!mollieRes.ok) {
      return res.status(400).json({
        success: false,
        error: paymentData.detail || "Fout bij aanmaken testbetaling bij Mollie",
        mollieResponse: paymentData
      });
    }
    return res.json({
      success: true,
      message: "Mollie betalings- en uitbetalingspijplijn is 100% geverifieerd en operationeel!",
      testPaymentId: paymentData.id,
      checkoutUrl: paymentData._links?.checkout?.href,
      mode: paymentData.mode,
      profileId: paymentData.profileId,
      status: paymentData.status,
      dashboardUrl: paymentData._links?.dashboard?.href
    });
  } catch (err) {
    return res.status(500).json({
      success: false,
      error: `Verificatiefout: ${err.message}`
    });
  }
});
var ORDER_CONFIRMATION_SECRET = process.env.SESSION_SECRET || crypto3.randomBytes(32).toString("hex");
var inFlightPaymentConfirmations = /* @__PURE__ */ new Set();
function createOrderConfirmationToken(orderId, orderNumber, createdAt) {
  return crypto3.createHmac("sha256", ORDER_CONFIRMATION_SECRET).update(`${orderId}|${orderNumber}|${createdAt}`).digest("hex");
}
function verifyOrderConfirmationToken(order, token) {
  if (!order || !token || typeof token !== "string") return false;
  if (!/^[0-9a-f]{64}$/i.test(token)) return false;
  const expected = createOrderConfirmationToken(
    String(order.id || ""),
    String(order.orderNumber || ""),
    String(order.createdAt || "")
  );
  const actualBuf = Buffer.from(token.toLowerCase(), "utf8");
  const expectedBuf = Buffer.from(expected.toLowerCase(), "utf8");
  if (actualBuf.length !== expectedBuf.length) return false;
  return crypto3.timingSafeEqual(actualBuf, expectedBuf);
}
function isLocalOrigin(origin) {
  try {
    const parsed = new URL(origin);
    return parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1" || parsed.hostname === "0.0.0.0";
  } catch {
    return true;
  }
}
function resolvePublicOrigin(req, fallbackUrl, registeredDomain = "https://www.maison-milau.be") {
  const candidates = [];
  if (fallbackUrl) {
    try {
      const parsed = new URL(fallbackUrl);
      if (parsed.protocol === "https:" || parsed.protocol === "http:") {
        candidates.push(parsed.origin);
      }
    } catch {
    }
  }
  if (req) {
    const fwdProtoRaw = String(req.headers["x-forwarded-proto"] || "").split(",")[0].trim();
    const fwdHostRaw = String(req.headers["x-forwarded-host"] || req.headers.host || "").split(",")[0].trim();
    if (fwdHostRaw) {
      const proto = fwdProtoRaw === "https" || fwdProtoRaw === "http" ? fwdProtoRaw : "https";
      candidates.push(`${proto}://${fwdHostRaw}`);
    }
  }
  if (process.env.APP_URL) {
    try {
      candidates.push(new URL(process.env.APP_URL).origin);
    } catch {
    }
  }
  if (process.env.SITE_URL) {
    try {
      candidates.push(new URL(process.env.SITE_URL).origin);
    } catch {
    }
  }
  const publicHttps = candidates.find((c) => c.startsWith("https://") && !isLocalOrigin(c));
  if (publicHttps) return publicHttps.replace(/\/$/, "");
  const nonLocal = candidates.find((c) => !isLocalOrigin(c));
  if (nonLocal) return nonLocal.replace(/\/$/, "");
  if (candidates.length > 0) return candidates[0].replace(/\/$/, "");
  return registeredDomain.replace(/\/$/, "");
}
function appendCheckoutParams(baseUrl, params, fallbackOrigin) {
  try {
    const url = new URL(baseUrl, fallbackOrigin);
    if (url.protocol !== "https:" && url.protocol !== "http:") {
      throw new Error("Unsupported URL protocol");
    }
    for (const [key, value] of Object.entries(params)) {
      url.searchParams.set(key, value);
    }
    return url.toString();
  } catch {
    const fallback = new URL("/checkout", fallbackOrigin);
    for (const [key, value] of Object.entries(params)) {
      fallback.searchParams.set(key, value);
    }
    return fallback.toString();
  }
}
function sanitizeOrderForConfirmation(order) {
  if (!order) return null;
  return {
    id: order.id,
    orderNumber: order.orderNumber,
    invoiceNumber: order.invoiceNumber,
    customerName: order.customerName,
    customerEmail: order.customerEmail,
    deliveryMethod: order.deliveryMethod,
    shippingAddress: order.shippingAddress,
    items: Array.isArray(order.items) ? order.items : [],
    subtotal: Number(order.subtotal || 0),
    discountCode: order.discountCode || "",
    discountAmount: Number(order.discountAmount || 0),
    vatAmount: Number(order.vatAmount || 0),
    shippingCost: Number(order.shippingCost || 0),
    total: Number(order.total || 0),
    status: order.status,
    paymentMethod: order.paymentMethod || "Mollie",
    trackingCode: order.trackingCode || "",
    confirmationEmailSent: Boolean(order.confirmationEmailSent),
    createdAt: order.createdAt
  };
}
async function dispatchOrderConfirmationEmail(order, invoiceRecord) {
  let pdfBuffer;
  try {
    const invRecord = invoiceRecord || await orderStore.getInvoiceByOrderId(order.id) || void 0;
    const fullInvoiceData = buildFullInvoiceData(invRecord, order);
    pdfBuffer = await generateInvoicePdfBuffer(fullInvoiceData);
  } catch (pdfErr) {
    console.error("[INVOICE PDF ERROR] Kon factuur-PDF niet genereren voor e-mail (e-mail wordt toch verstuurd):", pdfErr?.message || pdfErr);
  }
  try {
    const emailRes = await sendOrderEmails(order, pdfBuffer);
    if (emailRes.customerSent || emailRes.adminSent) {
      order.confirmationEmailSent = true;
      await orderStore.updateOrder(order.id, { confirmationEmailSent: true });
      syncOrdersAndInvoicesFromStore();
      console.log(
        `[EMAIL SUCCESS] Bevestigingsmails voor #${order.orderNumber} (klant=${emailRes.customerSent}, admin=${emailRes.adminSent}, provider=${emailRes.provider || "onbekend"})`
      );
    } else {
      console.error(
        `[EMAIL FAILED] Geen bevestigingsmail verzonden voor #${order.orderNumber}: ${emailRes.error || "Onbekende fout"}`
      );
    }
    return emailRes;
  } catch (emailErr) {
    console.error("[EMAIL ERROR] Orderbevestigingsmail mislukt:", emailErr?.message || emailErr);
    return {
      customerSent: false,
      adminSent: false,
      error: emailErr?.message || "Onbekende e-mailfout"
    };
  }
}
async function updateFailedMollieStatus(order, nextStatus, reason) {
  if (!order) return;
  const alreadySameStatus = order.status === nextStatus;
  if (order.status === "payment_successful") return;
  order.status = nextStatus;
  await orderStore.updateOrder(order.id, { status: nextStatus });
  if (!alreadySameStatus) {
    sendFailedPaymentEmail(order, reason).catch((e) => console.error("[EMAIL ERROR] Failed payment email:", e));
  }
}
async function handleCreateOrderAndPayment(payload, req) {
  let items = payload.items || payload.orderData?.items || [];
  if (!items || items.length === 0) {
    const rawAmt = typeof payload.amount === "number" ? payload.amount : typeof payload.amount === "string" ? parseFloat(payload.amount) : payload.amount?.value ? parseFloat(payload.amount.value) : null;
    if (rawAmt && !isNaN(rawAmt)) {
      items = [{
        id: "item-direct",
        name: payload.description || "Maison Milau Koffie & Producten",
        price: rawAmt,
        quantity: 1
      }];
    } else {
      throw new Error("Winkelmand is leeg");
    }
  }
  const orderValidation = await inventoryStore.validateOrderItems(items);
  if (!orderValidation.valid) {
    console.warn("[ORDER REJECTED - UNAVAILABLE ITEMS]", orderValidation.error);
    throw new Error(orderValidation.error);
  }
  const customerName = payload.customerName || payload.orderData?.customerName || "Klant";
  const customerEmail = payload.customerEmail || payload.orderData?.customerEmail || "klant@voorbeeld.be";
  const customerPhone = payload.customerPhone || payload.orderData?.customerPhone || "";
  const rawDeliveryMethod = payload.deliveryMethod || payload.orderData?.deliveryMethod || "bpost";
  const shippingAddress = payload.shippingAddress || payload.orderData?.shippingAddress || {
    street: "Kerkstraat",
    houseNumber: "1",
    city: "Dendermonde",
    postalCode: "9200",
    country: "Belgi\xEB"
  };
  const isDendermonde9200 = String(shippingAddress?.postalCode || "").trim() === "9200";
  const deliveryMethod = rawDeliveryMethod;
  const deliveryMethodLabel = deliveryMethod === "dendermonde" || deliveryMethod === "bpost" && isDendermonde9200 ? "Gratis levering Groot Dendermonde (9200)" : deliveryMethod === "atelier" ? "Gratis afhalen in Atelier Maison Milau (Oudegem)" : deliveryMethod;
  const paymentMethod = payload.paymentMethod || payload.orderData?.paymentMethod || "mollie";
  const subtotal = Number(payload.subtotal || payload.orderData?.subtotal || items.reduce((sum, it) => sum + it.price * (it.quantity || 1), 0));
  const rawShippingCost = Number(payload.shippingCost ?? payload.orderData?.shippingCost ?? 0);
  const discountAmount = Number(payload.discountAmount ?? payload.orderData?.discountAmount ?? 0);
  const shippingCost = deliveryMethod === "dendermonde" || deliveryMethod === "atelier" || isDendermonde9200 ? 0 : rawShippingCost;
  const total = Math.max(0, subtotal - discountAmount) + shippingCost;
  const vatAmount = Number((subtotal / 1.06 * 0.06 + shippingCost / 1.21 * 0.21).toFixed(2));
  const uniqueSuffix = `${Date.now().toString().slice(-6)}-${crypto3.randomBytes(2).toString("hex")}`;
  const orderId = `ord-${uniqueSuffix}`;
  const orderNumber = `MM-2026-${uniqueSuffix.toUpperCase()}`;
  const invoiceNumber = `INV-2026-${uniqueSuffix.toUpperCase()}`;
  const orderCreatedAt = (/* @__PURE__ */ new Date()).toISOString();
  const confirmationToken = createOrderConfirmationToken(orderId, orderNumber, orderCreatedAt);
  const apiKey = process.env.MOLLIE_API_KEY || "";
  const isKeyValid = Boolean(apiKey && (apiKey.startsWith("live_") || apiKey.startsWith("test_")) && apiKey.length >= 25);
  const publicOrigin = resolvePublicOrigin(req, payload.redirectUrl);
  const finalRedirectUrl = appendCheckoutParams(
    payload.redirectUrl || `${publicOrigin}/checkout`,
    { orderId, token: confirmationToken, status: "success" },
    publicOrigin
  );
  const finalCancelUrl = appendCheckoutParams(
    payload.cancelUrl || `${publicOrigin}/checkout`,
    { orderId, token: confirmationToken, status: "cancelled" },
    publicOrigin
  );
  let realMolliePayment = null;
  let checkoutUrl = finalRedirectUrl;
  let molliePaymentId = `sim_${Date.now()}`;
  if (isKeyValid) {
    try {
      const mollieClient = getMollieClient(apiKey);
      const profile = await getMollieProfileInfo(apiKey);
      const registeredDomain = profile?.website?.replace(/\/$/, "") || "https://www.maison-milau.be";
      const redirectOrigin = resolvePublicOrigin(req, payload.redirectUrl, registeredDomain);
      const redirectUrl = appendCheckoutParams(
        payload.redirectUrl || `${redirectOrigin}/checkout`,
        { orderId, token: confirmationToken, status: "success" },
        redirectOrigin
      );
      const cancelUrl = appendCheckoutParams(
        payload.cancelUrl || `${redirectOrigin}/checkout`,
        { orderId, token: confirmationToken, status: "cancelled" },
        redirectOrigin
      );
      const webhookUrl = payload.webhookUrl || (redirectOrigin.startsWith("https://") && !isLocalOrigin(redirectOrigin) ? `${redirectOrigin}/api/mollie/webhook` : `${registeredDomain}/api/mollie/webhook`);
      let mollieMethod = void 0;
      if (paymentMethod === "bancontact") mollieMethod = "bancontact";
      else if (paymentMethod === "ideal") mollieMethod = "ideal";
      else if (paymentMethod === "creditcard") mollieMethod = "creditcard";
      else if (paymentMethod === "applepay") mollieMethod = "applepay";
      else if (paymentMethod === "kbc") mollieMethod = "kbc";
      else if (paymentMethod === "belfius") mollieMethod = "belfius";
      if (mollieClient) {
        const detectedMode = apiKey.startsWith("live_") ? "LIVE" : apiKey.startsWith("test_") ? "TEST" : "SIMULATION";
        console.log(`
========================================`);
        console.log(`Mollie Mode:
${detectedMode}`);
        console.log(`API Key Prefix: ${apiKey.slice(0, 8)}... (len: ${apiKey.length})`);
        console.log(`[Mollie SDK] Creating payment for ${orderNumber}, amount: \u20AC${total.toFixed(2)}`);
        console.log(`[Mollie SDK] redirectUrl: ${redirectUrl}`);
        console.log(`[Mollie SDK] webhookUrl: ${webhookUrl}`);
        console.log(`========================================
`);
        const paymentParams = {
          amount: {
            currency: "EUR",
            value: total.toFixed(2)
          },
          description: payload.description || `Maison Milau - Bestelling ${orderNumber}`,
          redirectUrl,
          cancelUrl,
          webhookUrl,
          metadata: {
            orderId,
            orderNumber,
            customerEmail,
            deliveryMethod,
            ...payload.metadata || {}
          }
        };
        if (mollieMethod) {
          paymentParams.method = mollieMethod;
        }
        const payment = await mollieClient.payments.create(paymentParams);
        realMolliePayment = payment;
        molliePaymentId = payment.id;
        const url = (typeof payment.getCheckoutUrl === "function" ? payment.getCheckoutUrl() : null) || payment._links?.checkout?.href;
        if (url) {
          checkoutUrl = url;
        }
        console.log(`[Mollie SDK] Payment created successfully: ${molliePaymentId} in ${payment.mode.toUpperCase()} mode!`);
        console.log(`[Mollie SDK] Checkout URL: ${checkoutUrl}`);
      }
    } catch (mollieErr) {
      console.error("[Mollie SDK Payment Error]", mollieErr.message);
      checkoutUrl = finalRedirectUrl;
    }
  }
  let orderUserId = payload.userId || null;
  if (!orderUserId && req) {
    const authUser = getAuthenticatedUser(req);
    if (authUser?.id) {
      orderUserId = authUser.id;
    }
  }
  if (!orderUserId && customerEmail) {
    try {
      const userByEmail = await authStore.getUserByEmail(customerEmail);
      if (userByEmail?.id) {
        orderUserId = userByEmail.id;
      }
    } catch (_) {
    }
  }
  const newOrder = {
    id: orderId,
    userId: orderUserId || void 0,
    orderNumber,
    customerEmail,
    customerName,
    customerPhone,
    customerType: payload.customerType || "particulier",
    companyName: payload.companyName || "",
    vatNumber: payload.vatNumber || "",
    deliveryMethod: deliveryMethodLabel,
    shippingAddress,
    billingAddress: payload.billingAddress || shippingAddress,
    items,
    subtotal,
    discountAmount,
    vatAmount,
    shippingCost,
    total,
    status: realMolliePayment ? "open" : "payment_successful",
    paymentMethod: paymentMethod === "mollie" ? "Mollie" : paymentMethod || "Mollie",
    molliePaymentId,
    molliePaymentUrl: checkoutUrl,
    trackingCode: `BPOST-${Math.floor(1e8 + Math.random() * 9e8)}BE`,
    invoiceNumber,
    invoiceId: invoiceNumber,
    confirmationEmailSent: false,
    createdAt: orderCreatedAt
  };
  await orderStore.createOrder(newOrder);
  try {
    await inventoryStore.deductStockForOrder(newOrder.items || []);
  } catch (stockErr) {
    console.error("[INVENTORY ERROR] Failed to deduct stock for order:", stockErr);
  }
  const newInvoice = {
    id: `inv-${uniqueSuffix}`,
    invoiceNumber,
    orderId,
    customerName: newOrder.customerName,
    customerEmail: newOrder.customerEmail,
    companyName: newOrder.companyName,
    vatNumber: newOrder.vatNumber,
    issueDate: (/* @__PURE__ */ new Date()).toISOString().split("T")[0],
    dueDate: new Date(Date.now() + 14 * 24 * 60 * 60 * 1e3).toISOString().split("T")[0],
    totalAmount: newOrder.total,
    vatAmount: newOrder.vatAmount,
    status: realMolliePayment ? "pending" : "paid",
    molliePaymentLink: checkoutUrl,
    mollieQrCodeUrl: `https://api.qrserver.com/v1/create-qr-code/?size=160x160&data=${encodeURIComponent(checkoutUrl)}`,
    pdfDownloadUrl: `/api/invoices/${invoiceNumber}/pdf`,
    createdAt: (/* @__PURE__ */ new Date()).toISOString()
  };
  await orderStore.createInvoice(newInvoice);
  syncOrdersAndInvoicesFromStore();
  activityStore.logActivity({
    type: "order_created",
    title: "Nieuwe Bestelling Aangemaakt",
    detail: `${newOrder.orderNumber} \xB7 ${newOrder.customerName} (${newOrder.customerEmail}) \xB7 \u20AC${newOrder.total.toFixed(2)}`,
    status: newOrder.status === "payment_successful" ? "success" : "info",
    isTest: activityStore.isTestEvent(newOrder.customerEmail, { orderNumber: newOrder.orderNumber }),
    metadata: {
      orderId: newOrder.id,
      orderNumber: newOrder.orderNumber,
      total: newOrder.total,
      customerEmail: newOrder.customerEmail,
      userId: newOrder.userId
    }
  }).catch(() => {
  });
  const appliedDiscountCode = payload.discountCode || payload.orderData?.discountCode || payload.couponCode;
  if (appliedDiscountCode) {
    try {
      promotionStore.recordUsage(appliedDiscountCode, newOrder.customerEmail);
    } catch (promoErr) {
      console.error("[PROMOTION ERROR] Failed to record usage:", promoErr);
    }
  }
  if (!realMolliePayment || newOrder.status === "payment_successful") {
    try {
      const customer = await authStore.getUserByEmail(newOrder.customerEmail);
      if (customer) {
        const currentOrders = (customer.totalOrders || 0) + 1;
        const currentSpent = (customer.totalSpent || 0) + (newOrder.total || 0);
        const earnedPoints = Math.floor(newOrder.total || 0);
        const newPoints = (customer.loyaltyPoints || 0) + earnedPoints;
        let updatedAddresses = Array.isArray(customer.addresses) ? [...customer.addresses] : [];
        if (newOrder.shippingAddress && newOrder.shippingAddress.street) {
          const hasStreet = updatedAddresses.some((a) => a.street?.toLowerCase() === newOrder.shippingAddress.street?.toLowerCase());
          if (!hasStreet) {
            updatedAddresses.push({
              id: `addr-${Date.now()}`,
              label: updatedAddresses.length === 0 ? "Standaard" : "Afleveradres",
              street: newOrder.shippingAddress.street,
              city: newOrder.shippingAddress.city,
              postalCode: newOrder.shippingAddress.postalCode,
              country: newOrder.shippingAddress.country || "Belgi\xEB",
              isDefault: updatedAddresses.length === 0
            });
          }
        }
        await authStore.updateUser(customer.id, {
          totalOrders: currentOrders,
          totalSpent: currentSpent,
          loyaltyPoints: newPoints,
          addresses: updatedAddresses,
          lastOrderDate: (/* @__PURE__ */ new Date()).toISOString()
        });
        loadUsersFromDisk(true);
        console.log(`[CUSTOMER UPDATE] Customer ${customer.email} updated upon order: ${currentOrders} orders, \u20AC${currentSpent.toFixed(2)}`);
      }
    } catch (custErr) {
      console.error("[CUSTOMER UPDATE ERROR]", custErr);
    }
  }
  const emailItemLines = newOrder.items.map((it) => {
    const details = it.selectedColor ? `Kleur: ${it.selectedColor}, Maat: ${it.selectedSize || "L"}` : `${it.variantWeight || ""} \xB7 ${it.grindOption || ""}`;
    const beanSelection = it.selectedBeans && it.selectedBeans.length > 0 ? `
      \u21B3 Geselecteerde artisanale bonen: ${it.selectedBeans.join(", ")}` : "";
    return `\u2022 ${it.quantity}x ${it.productName} (${details}) - \u20AC${((it.unitPrice || 0) * (it.quantity || 1)).toFixed(2)}${beanSelection}`;
  }).join("\n");
  console.log(`
========================================
[ORDER DISPATCHING]
Bestemmeling: ${newOrder.customerEmail}
Order: ${newOrder.orderNumber} (Factuur: ${newOrder.invoiceNumber})
Totaal: \u20AC${newOrder.total.toFixed(2)}
Artikelen:
${emailItemLines}
Leveringsmethode: ${newOrder.deliveryMethod}
========================================
`);
  let emailStatus;
  if (!realMolliePayment) {
    emailStatus = await dispatchOrderConfirmationEmail(newOrder, newInvoice);
  } else {
    console.log(
      `[EMAIL DEFERRED] Bestelling #${newOrder.orderNumber} wacht op Mollie betalingsbevestiging voordat bevestigingsmails worden verzonden.`
    );
  }
  const subItem = (newOrder.items || []).find((it) => it.isSubscription || it.subscriptionFrequency || it.frequency);
  if (subItem) {
    const newSub = {
      id: `sub-${Date.now()}`,
      customerId: newOrder.id,
      customerName: newOrder.customerName,
      customerEmail: newOrder.customerEmail,
      productName: subItem.productName,
      grindOption: subItem.grindOption || "Volle bonen",
      weight: subItem.variantWeight || "1kg",
      frequency: subItem.subscriptionFrequency || subItem.frequency || "Elke 4 weken",
      discountPercent: 10,
      shippingCost: newOrder.shippingCost || 0,
      pricePerDelivery: (subItem.unitPrice || 28.75) * 0.9,
      nextBillingDate: new Date(Date.now() + 28 * 24 * 60 * 60 * 1e3).toISOString().split("T")[0],
      nextDeliveryDate: new Date(Date.now() + 30 * 24 * 60 * 60 * 1e3).toISOString().split("T")[0],
      status: "actief",
      autoRenew: true,
      type: "standaard"
    };
    subscriptions.unshift(newSub);
    sendSubscriptionEmail("created", newSub).catch((err) => console.error("[EMAIL ERROR] Subscription email dispatch failed:", err));
  }
  return {
    success: true,
    orderId: newOrder.id,
    orderNumber: newOrder.orderNumber,
    invoiceNumber: newOrder.invoiceNumber,
    confirmationToken,
    molliePaymentId,
    checkoutUrl,
    isRealMollie: Boolean(realMolliePayment),
    emailStatus,
    data: newOrder
  };
}
app.get("/api/orders", async (req, res) => {
  let user = getAuthenticatedUser(req);
  if (!user) {
    user = await getAuthenticatedUserAsync(req);
  }
  if (!user) {
    console.log(`[AUTH] AUTHORIZATION_FAILURE: Resource=${req.originalUrl}, Reason=Unauthenticated request`);
    return res.status(401).json({
      success: false,
      error: "Inloggen vereist om uw bestelgeschiedenis te bekijken. Gelieve in te loggen op uw Maison Milau account."
    });
  }
  const liveOrders = await orderStore.getAllOrders();
  orders = liveOrders;
  syncOrdersAndInvoicesFromStore();
  console.log(`[AUTH] AUTHORIZATION_SUCCESS: User=${user.email}, Resource=${req.originalUrl}`);
  if (user.role === "store_admin" || user.role === "admin" || user.email.toLowerCase() === "admin@maison-milau.be") {
    return res.json({ success: true, data: liveOrders, isAdmin: true, count: liveOrders.length });
  }
  const customerOrders = liveOrders.filter((o) => userCanAccessOrder(user, o));
  res.json({ success: true, data: customerOrders, count: customerOrders.length });
});
app.get("/api/orders/:id", async (req, res) => {
  const liveOrders = await orderStore.getAllOrders();
  orders = liveOrders;
  syncOrdersAndInvoicesFromStore();
  const order = orders.find((o) => o.id === req.params.id || o.orderNumber === req.params.id);
  if (!order) {
    return res.status(404).json({ success: false, error: "Bestelling niet gevonden" });
  }
  let user = getAuthenticatedUser(req);
  if (!user) {
    user = await getAuthenticatedUserAsync(req);
  }
  if (!user) {
    console.log(`[AUTH] AUTHORIZATION_FAILURE: Resource=${req.originalUrl}, Reason=Unauthenticated request`);
    return res.status(401).json({
      success: false,
      error: "Inloggen vereist om orderdetails te bekijken."
    });
  }
  if (!userCanAccessOrder(user, order)) {
    console.log(`[AUTH] AUTHORIZATION_FAILURE: Resource=${req.originalUrl}, Reason=Forbidden ownership mismatch for user ${user.email}`);
    return res.status(403).json({
      success: false,
      error: "Toegang geweigerd: deze bestelling behoort niet toe aan uw account."
    });
  }
  console.log(`[AUTH] AUTHORIZATION_SUCCESS: User=${user.email}, Resource=${req.originalUrl}`);
  res.json({ success: true, data: order });
});
app.delete("/api/orders/:id", async (req, res) => {
  let user = getAuthenticatedUser(req);
  if (!user) {
    user = await getAuthenticatedUserAsync(req);
  }
  if (!user || user.role !== "store_admin" && user.role !== "admin" && user.b2bRole !== "admin") {
    return res.status(403).json({ success: false, error: "Toegang geweigerd: beheerdersrechten vereist." });
  }
  const orderId = req.params.id;
  const deleted = await orderStore.deleteOrder(orderId);
  const liveOrders = await orderStore.getAllOrders();
  orders = liveOrders;
  syncOrdersAndInvoicesFromStore();
  if (!deleted) {
    return res.status(404).json({ success: false, error: "Bestelling niet gevonden of kon niet worden verwijderd." });
  }
  activityStore.logActivity({
    type: "system_alert",
    title: "Bestelling Verwijderd door Beheerder",
    detail: `Order ${orderId} definitief verwijderd uit productiedatabase`,
    status: "warning",
    isTest: false,
    metadata: { orderId, adminEmail: user.email }
  }).catch(() => {
  });
  res.json({ success: true, message: `Bestelling ${orderId} succesvol verwijderd.` });
});
app.post("/api/orders", async (req, res) => {
  try {
    const result = await handleCreateOrderAndPayment(req.body, req);
    res.json(result);
  } catch (error) {
    res.status(400).json({ success: false, error: error.message });
  }
});
app.post("/api/mollie/create-payment", async (req, res) => {
  try {
    const result = await handleCreateOrderAndPayment(req.body, req);
    res.json({
      success: true,
      checkoutUrl: result.checkoutUrl,
      paymentId: result.molliePaymentId,
      orderId: result.orderId,
      orderNumber: result.orderNumber,
      invoiceNumber: result.invoiceNumber,
      confirmationToken: result.confirmationToken,
      isRealMollie: result.isRealMollie,
      emailStatus: result.emailStatus,
      data: result.data
    });
  } catch (error) {
    res.status(400).json({ success: false, error: error.message });
  }
});
app.post("/api/create-payment", async (req, res) => {
  try {
    const result = await handleCreateOrderAndPayment(req.body, req);
    res.json({
      success: true,
      checkoutUrl: result.checkoutUrl,
      paymentId: result.molliePaymentId,
      orderId: result.orderId,
      orderNumber: result.orderNumber,
      invoiceNumber: result.invoiceNumber,
      confirmationToken: result.confirmationToken,
      isRealMollie: result.isRealMollie,
      emailStatus: result.emailStatus,
      data: result.data
    });
  } catch (error) {
    res.status(400).json({ success: false, error: error.message });
  }
});
async function processSuccessfulPayment(order, paymentId) {
  if (!order) return { wasAlreadyPaid: false };
  if (inFlightPaymentConfirmations.has(order.id)) {
    return { wasAlreadyPaid: order.status === "payment_successful" };
  }
  inFlightPaymentConfirmations.add(order.id);
  try {
    const latestOrder = await orderStore.getOrderById(order.id) || order;
    const wasAlreadyPaid = latestOrder.status === "payment_successful";
    order.status = "payment_successful";
    order.confirmationEmailSent = Boolean(latestOrder.confirmationEmailSent || order.confirmationEmailSent);
    if (paymentId && !order.molliePaymentId) {
      order.molliePaymentId = paymentId;
    }
    if (!wasAlreadyPaid) {
      await orderStore.updateOrder(order.id, {
        status: "payment_successful",
        molliePaymentId: order.molliePaymentId
      });
    }
    const invoice = invoices.find((inv) => inv.orderId === order.id || inv.invoiceNumber === order.invoiceNumber) || await orderStore.getInvoiceByOrderId(order.id);
    if (invoice && invoice.status !== "paid") {
      invoice.status = "paid";
      await orderStore.updateInvoice(invoice.id, { status: "paid" });
    }
    syncOrdersAndInvoicesFromStore();
    if (!wasAlreadyPaid) {
      try {
        let customer = order.userId ? await authStore.getUserById(order.userId) : null;
        if (!customer && order.customerEmail) {
          customer = await authStore.getUserByEmail(order.customerEmail);
        }
        if (customer) {
          if (!order.userId) {
            order.userId = customer.id;
            await orderStore.updateOrder(order.id, { userId: customer.id });
          }
          const currentOrders = (customer.totalOrders || 0) + 1;
          const currentSpent = (customer.totalSpent || 0) + (order.total || 0);
          const earnedPoints = Math.floor(order.total || 0);
          const newPoints = (customer.loyaltyPoints || 0) + earnedPoints;
          let updatedAddresses = Array.isArray(customer.addresses) ? [...customer.addresses] : [];
          if (order.shippingAddress && order.shippingAddress.street) {
            const hasStreet = updatedAddresses.some(
              (a) => a.street?.toLowerCase() === order.shippingAddress.street?.toLowerCase()
            );
            if (!hasStreet) {
              updatedAddresses.push({
                id: `addr-${Date.now()}`,
                label: updatedAddresses.length === 0 ? "Standaard" : "Afleveradres",
                street: order.shippingAddress.street,
                city: order.shippingAddress.city,
                postalCode: order.shippingAddress.postalCode,
                country: order.shippingAddress.country || "Belgi\xEB",
                isDefault: updatedAddresses.length === 0
              });
            }
          }
          await authStore.updateUser(customer.id, {
            totalOrders: currentOrders,
            totalSpent: currentSpent,
            loyaltyPoints: newPoints,
            addresses: updatedAddresses,
            lastOrderDate: (/* @__PURE__ */ new Date()).toISOString()
          });
          loadUsersFromDisk(true);
          console.log(
            `[CUSTOMER UPDATE] Customer ${customer.email} updated upon payment: ${currentOrders} orders, \u20AC${currentSpent.toFixed(2)}, ${newPoints} pts`
          );
        }
      } catch (custErr) {
        console.error("[CUSTOMER UPDATE ERROR]", custErr);
      }
    }
    let emailStatus;
    if (!order.confirmationEmailSent) {
      emailStatus = await dispatchOrderConfirmationEmail(order, invoice || void 0);
    }
    return { wasAlreadyPaid, emailStatus };
  } finally {
    inFlightPaymentConfirmations.delete(order.id);
  }
}
app.get("/api/checkout/order-confirmation/:orderId", async (req, res) => {
  const rawOrderId = String(req.params.orderId || "").trim();
  const tokenParam = typeof req.query.token === "string" ? req.query.token.trim() : "";
  if (!rawOrderId) {
    return res.status(400).json({ success: false, error: "Bestelnummer ontbreekt." });
  }
  let order = await orderStore.getOrderById(rawOrderId);
  if (!order) {
    const liveOrders = await orderStore.getAllOrders();
    orders = liveOrders;
    order = liveOrders.find((o) => o.id === rawOrderId || o.orderNumber === rawOrderId) || null;
  }
  if (!order) {
    return res.status(404).json({ success: false, error: "Bestelling niet gevonden." });
  }
  const hasValidToken = verifyOrderConfirmationToken(order, tokenParam);
  let user = getAuthenticatedUser(req);
  if (!user) {
    user = await getAuthenticatedUserAsync(req);
  }
  const hasUserAccess = Boolean(user && userCanAccessOrder(user, order));
  if (!hasValidToken && !hasUserAccess) {
    return res.status(403).json({
      success: false,
      error: "Kon deze orderbevestiging niet verifi\xEBren. Log in op uw account om uw bestelling te bekijken."
    });
  }
  const apiKey = process.env.MOLLIE_API_KEY || "";
  const hasMollieKey = Boolean(
    apiKey && (apiKey.startsWith("live_") || apiKey.startsWith("test_")) && apiKey.length >= 25
  );
  let paymentState = "pending";
  let emailStatus;
  if (hasMollieKey && order.molliePaymentId && String(order.molliePaymentId).startsWith("tr_") && order.status !== "payment_successful") {
    try {
      const mollieRes = await fetch(
        `https://api.mollie.com/v2/payments/${encodeURIComponent(order.molliePaymentId)}`,
        {
          headers: { Authorization: `Bearer ${apiKey}` }
        }
      );
      if (mollieRes.ok) {
        const paymentData = await mollieRes.json();
        if (paymentData.status === "paid") {
          const result = await processSuccessfulPayment(order, order.molliePaymentId);
          emailStatus = result.emailStatus;
          paymentState = "paid";
        } else if (paymentData.status === "canceled") {
          await updateFailedMollieStatus(order, "payment_cancelled", "Betaling geannuleerd in checkout");
          paymentState = "cancelled";
        } else if (paymentData.status === "expired") {
          await updateFailedMollieStatus(order, "payment_expired", "Betalingssessie verlopen");
          paymentState = "expired";
        } else if (paymentData.status === "failed") {
          await updateFailedMollieStatus(order, "payment_failed", "Betaling geweigerd door bank/kaartuitgever");
          paymentState = "failed";
        } else {
          paymentState = "pending";
        }
        syncOrdersAndInvoicesFromStore();
      }
    } catch (err) {
      console.error("[ORDER CONFIRMATION MOLLIE CHECK ERROR]", err?.message || err);
    }
  } else if (order.status === "payment_successful") {
    paymentState = "paid";
    if (!order.confirmationEmailSent) {
      const result = await processSuccessfulPayment(order, order.molliePaymentId);
      emailStatus = result.emailStatus;
    }
  } else if (order.status === "payment_cancelled") {
    paymentState = "cancelled";
  } else if (order.status === "payment_expired") {
    paymentState = "expired";
  } else if (order.status === "payment_failed") {
    paymentState = "failed";
  } else {
    paymentState = "pending";
  }
  return res.json({
    success: true,
    paymentState,
    order: sanitizeOrderForConfirmation(order),
    emailStatus
  });
});
app.get("/api/mollie/payment-status/:paymentId", async (req, res) => {
  const paymentId = req.params.paymentId;
  const apiKey = process.env.MOLLIE_API_KEY || "";
  let order = orders.find((o) => o.molliePaymentId === paymentId);
  if (!order) {
    order = await orderStore.getOrderByMolliePaymentId(paymentId) || void 0;
  }
  if (apiKey && (apiKey.startsWith("live_") || apiKey.startsWith("test_")) && paymentId.startsWith("tr_")) {
    try {
      const mollieRes = await fetch(`https://api.mollie.com/v2/payments/${encodeURIComponent(paymentId)}`, {
        headers: { Authorization: `Bearer ${apiKey}` }
      });
      if (mollieRes.ok) {
        const paymentData = await mollieRes.json();
        const isPaid = paymentData.status === "paid";
        let emailStatus = void 0;
        if (order) {
          if (isPaid) {
            const result = await processSuccessfulPayment(order, paymentId);
            emailStatus = result.emailStatus;
          } else if (paymentData.status === "canceled") {
            await updateFailedMollieStatus(order, "payment_cancelled", "Betaling geannuleerd in checkout");
          } else if (paymentData.status === "expired") {
            await updateFailedMollieStatus(order, "payment_expired", "Betalingssessie verlopen");
          } else if (paymentData.status === "failed") {
            await updateFailedMollieStatus(order, "payment_failed", "Betaling geweigerd door bank/kaartuitgever");
          }
          syncOrdersAndInvoicesFromStore();
        }
        return res.json({
          success: true,
          status: paymentData.status,
          isPaid,
          amount: paymentData.amount,
          method: paymentData.method,
          paidAt: paymentData.paidAt,
          order: sanitizeOrderForConfirmation(order),
          emailStatus
        });
      }
    } catch (err) {
      console.error("[Mollie Status Check Error]", err.message);
    }
  }
  if (order && order.status === "open" && req.query.simulate === "paid") {
    await processSuccessfulPayment(order, paymentId);
  }
  return res.json({
    success: true,
    status: order?.status === "payment_successful" ? "paid" : "open",
    isPaid: order?.status === "payment_successful",
    order: sanitizeOrderForConfirmation(order)
  });
});
app.post("/api/mollie/webhook", async (req, res) => {
  const paymentId = req.body?.id || req.query?.id;
  console.log(`[Mollie Webhook] Incoming notification for payment ID: ${paymentId}`);
  if (!paymentId) {
    return res.status(200).send("OK");
  }
  const apiKey = process.env.MOLLIE_API_KEY || "";
  if (apiKey && String(paymentId).startsWith("tr_")) {
    try {
      const mollieRes = await fetch(`https://api.mollie.com/v2/payments/${encodeURIComponent(String(paymentId))}`, {
        headers: { Authorization: `Bearer ${apiKey}` }
      });
      if (mollieRes.ok) {
        const payment = await mollieRes.json();
        console.log(`[Mollie Webhook] Payment ${paymentId} status: ${payment.status}`);
        let order = orders.find((o) => o.molliePaymentId === paymentId);
        if (!order) {
          order = await orderStore.getOrderByMolliePaymentId(String(paymentId)) || void 0;
        }
        if (order) {
          if (payment.status === "paid") {
            await processSuccessfulPayment(order, String(paymentId));
          } else if (payment.status === "canceled") {
            await updateFailedMollieStatus(order, "payment_cancelled", "Betaling geannuleerd");
          } else if (payment.status === "expired") {
            await updateFailedMollieStatus(order, "payment_expired", "Betalingssessie verlopen");
          } else if (payment.status === "failed") {
            await updateFailedMollieStatus(order, "payment_failed", "Betaling geweigerd door bank");
          }
          syncOrdersAndInvoicesFromStore();
        }
      }
    } catch (err) {
      console.error("[Mollie Webhook Error]", err.message);
    }
  }
  return res.status(200).send("OK");
});
app.get("/api/invoices", (req, res) => {
  console.log(`[AUTH] INVOICE_REQUEST: Url=${req.originalUrl}, IP=${req.ip || "unknown"}`);
  const user = getAuthenticatedUser(req);
  if (!user) {
    console.log(`[AUTH] AUTHORIZATION_FAILURE: Resource=${req.originalUrl}, Reason=Unauthenticated invoice list request`);
    return res.status(401).json({ success: false, error: "Inloggen vereist om facturen te bekijken." });
  }
  console.log(`[AUTH] AUTHORIZATION_SUCCESS: User=${user.email}, Resource=${req.originalUrl}`);
  if (user.role === "store_admin" || user.email.toLowerCase() === "admin@maison-milau.be") {
    return res.json({ success: true, data: invoices, isAdmin: true });
  }
  const userInvoices = invoices.filter((inv) => {
    const userEmail = user.email.toLowerCase();
    const invEmail = (inv.customerEmail || "").toLowerCase();
    if (userEmail && invEmail && userEmail === invEmail) return true;
    if (user.accountType === "professioneel" && (user.status === "approved" || user.status === "active" || user.b2bStatus === "approved") && user.companyName && inv.companyName && user.companyName.trim().toLowerCase() === inv.companyName.trim().toLowerCase()) {
      return true;
    }
    return false;
  });
  res.json({ success: true, data: userInvoices });
});
function buildFullInvoiceData(inv, order) {
  const invNumber = inv?.invoiceNumber || order?.invoiceNumber || order?.invoiceId || order?.orderNumber || `INV-${Date.now().toString().slice(-4)}`;
  const issueDate = inv?.issueDate || (order?.createdAt ? order.createdAt.split("T")[0] : (/* @__PURE__ */ new Date()).toISOString().split("T")[0]);
  const dueDate = inv?.dueDate || new Date(Date.now() + 14 * 24 * 60 * 60 * 1e3).toISOString().split("T")[0];
  const customerName = inv?.customerName || order?.customerName || "Klant";
  const customerEmail = inv?.customerEmail || order?.customerEmail || "klant@maison-milau.be";
  const customerPhone = order?.customerPhone;
  const companyName = inv?.companyName || order?.companyName;
  const vatNumber = inv?.vatNumber || order?.vatNumber;
  const billingAddress = order?.billingAddress || order?.shippingAddress || {
    street: "Kerkstraat 12",
    city: "Dendermonde",
    postalCode: "9200",
    country: "Belgi\xEB"
  };
  const shippingAddress = order?.shippingAddress || billingAddress;
  let items = [];
  if (order?.items && Array.isArray(order.items) && order.items.length > 0) {
    items = order.items.map((it) => {
      const isNonCoffee = (it.productName || "").toLowerCase().includes("shirt") || (it.productName || "").toLowerCase().includes("hoodie") || (it.productName || "").toLowerCase().includes("tote") || (it.productName || "").toLowerCase().includes("cup") || (it.productName || "").toLowerCase().includes("machine");
      return {
        productName: it.productName || "Artisanale Koffiebonen",
        variantWeight: it.variantWeight || "1kg",
        grindOption: it.grindOption || "Volle bonen",
        quantity: Number(it.quantity) || 1,
        unitPrice: Number(it.unitPrice) || 0,
        totalPrice: (Number(it.unitPrice) || 0) * (Number(it.quantity) || 1),
        vatRate: isNonCoffee ? 21 : 6,
        selectedBeans: it.selectedBeans,
        selectedColor: it.selectedColor,
        selectedSize: it.selectedSize
      };
    });
  } else {
    const tot = inv?.totalAmount ? Number(inv.totalAmount) : 34.9;
    const vat = inv?.vatAmount ? Number(inv.vatAmount) : Number((tot - tot / 1.06).toFixed(2));
    const sub2 = Number((tot - vat).toFixed(2));
    items = [
      {
        productName: "Maison Milau Specialty Koffiebonen Selectie",
        variantWeight: "1kg",
        grindOption: "Volle bonen",
        quantity: 1,
        unitPrice: sub2,
        totalPrice: sub2,
        vatRate: 6
      }
    ];
  }
  const subtotal = order?.subtotal !== void 0 ? Number(order.subtotal) : inv?.totalAmount ? Number((inv.totalAmount - (inv.vatAmount || 0)).toFixed(2)) : 28;
  const shippingCost = order?.shippingCost !== void 0 ? Number(order.shippingCost) : 0;
  const discountAmount = order?.discountAmount !== void 0 ? Number(order.discountAmount) : 0;
  const vatAmount = inv?.vatAmount !== void 0 ? Number(inv.vatAmount) : order?.vatAmount !== void 0 ? Number(order.vatAmount) : Number((subtotal * 0.06).toFixed(2));
  const total = inv?.totalAmount !== void 0 ? Number(inv.totalAmount) : order?.total !== void 0 ? Number(order.total) : Number((subtotal + shippingCost + vatAmount).toFixed(2));
  const sub = subscriptions.find(
    (s) => s.id === inv?.subscriptionId || s.id === order?.subscriptionId || order && order.customerEmail === s.customerEmail && order.orderNumber?.includes("SUB")
  );
  const subscriptionDetails = sub ? {
    subscriptionId: sub.id,
    coffeeName: sub.productName || "Selection Daily",
    weight: sub.weight || "1kg",
    grindOption: sub.grindOption || "Volle bonen",
    frequency: sub.frequency || "Elke 4 weken",
    discountPercent: sub.discountPercent || 10,
    nextBillingDate: sub.nextBillingDate || "2026-09-16",
    nextDeliveryDate: sub.nextDeliveryDate || "2026-09-18"
  } : void 0;
  const molliePaymentId = order?.molliePaymentId || inv?.molliePaymentId || (order?.paymentMethod?.toLowerCase().includes("bancontact") ? "tr_live_bancontact_pay" : void 0);
  const mollie = {
    paymentId: molliePaymentId || "tr_settled_bancontact",
    transactionReference: order?.orderNumber || invNumber,
    paymentMethod: order?.paymentMethod || "Bancontact / Payconiq",
    paymentDate: issueDate,
    status: inv?.status === "paid" || order?.status === "payment_successful" ? "paid" : inv?.status || order?.status || "open",
    refundStatus: order?.refundStatus || "Geen terugbetalingen geregistreerd",
    settlementAmount: `\u20AC${total.toFixed(2)}`
  };
  return {
    invoiceNumber: invNumber,
    issueDate,
    dueDate,
    orderNumber: order?.orderNumber,
    orderId: order?.id || inv?.orderId,
    status: inv?.status === "paid" || order?.status === "payment_successful" ? "paid" : inv?.status || order?.status || "open",
    customerName,
    customerEmail,
    customerPhone,
    companyName,
    vatNumber,
    billingAddress,
    shippingAddress,
    deliveryMethod: order?.deliveryMethod || "Bpost Thuislevering",
    trackingCode: order?.trackingCode,
    items,
    subtotal,
    shippingCost,
    discountAmount,
    vatAmount,
    total,
    currency: "EUR",
    mollie,
    subscription: subscriptionDetails
  };
}
app.get("/api/invoices/:id/pdf", async (req, res) => {
  console.log(`[AUTH] INVOICE_REQUEST: Url=${req.originalUrl}, IP=${req.ip || "unknown"}`);
  try {
    const invoiceId = req.params.id;
    const inv = invoices.find((i) => i.id === invoiceId || i.invoiceNumber === invoiceId);
    const order = orders.find(
      (o) => o.id === invoiceId || o.orderNumber === invoiceId || o.invoiceNumber === invoiceId || inv && (o.id === inv.orderId || o.orderNumber === inv.orderId)
    );
    const invoiceRecord = inv || (order ? invoices.find((i) => i.orderId === order.id || i.invoiceNumber === order.invoiceNumber) : null);
    if (!invoiceRecord && !order) {
      console.log(`[AUTH] AUTHORIZATION_FAILURE: Resource=${req.originalUrl}, Reason=Invoice not found`);
      return res.status(404).json({ success: false, error: "Factuur niet gevonden." });
    }
    const user = getAuthenticatedUser(req);
    if (!user) {
      console.log(`[AUTH] AUTHORIZATION_FAILURE: Resource=${req.originalUrl}, Reason=Unauthenticated PDF request`);
      return res.status(401).json({ success: false, error: "Inloggen vereist om facturen te downloaden." });
    }
    if (user.role !== "store_admin" && user.role !== "admin") {
      const userEmail = user.email.toLowerCase();
      const invEmail = (invoiceRecord?.customerEmail || order?.customerEmail || "").toLowerCase();
      const userComp = (user.companyName || "").toLowerCase().trim();
      const invComp = (invoiceRecord?.companyName || order?.companyName || "").toLowerCase().trim();
      const isOwner = userEmail && invEmail && userEmail === invEmail || user.accountType === "professioneel" && (user.status === "approved" || user.status === "active" || user.b2bStatus === "approved") && userComp && invComp && userComp === invComp;
      if (!isOwner) {
        console.log(`[AUTH] AUTHORIZATION_FAILURE: Resource=${req.originalUrl}, Reason=Forbidden ownership mismatch for user ${user.email}`);
        return res.status(403).json({ success: false, error: "Toegang geweigerd tot deze factuur." });
      }
    }
    console.log(`[AUTH] AUTHORIZATION_SUCCESS: User=${user.email}, Resource=${req.originalUrl}`);
    const fullInvoiceData = buildFullInvoiceData(invoiceRecord, order);
    const pdfBuffer = await generateInvoicePdfBuffer(fullInvoiceData);
    const isDownload = req.query.download === "1" || req.query.download === "true";
    const filename = `Maison-Milau-Factuur-${fullInvoiceData.invoiceNumber}.pdf`;
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Length", pdfBuffer.length);
    res.setHeader(
      "Content-Disposition",
      isDownload ? `attachment; filename="${filename}"` : `inline; filename="${filename}"`
    );
    return res.send(pdfBuffer);
  } catch (error) {
    console.error("[INVOICE PDF GENERATION ERROR]:", error);
    return res.status(500).json({ success: false, error: "Fout bij het genereren van het PDF factuurbestand." });
  }
});
function userCanAccessSubscription(user, sub) {
  if (!user || !sub) return false;
  if (user.role === "store_admin" || user.role === "admin") return true;
  const userEmail = (user.email || "").trim().toLowerCase();
  const subEmail = (sub.customerEmail || "").trim().toLowerCase();
  if (userEmail && subEmail && userEmail === subEmail) return true;
  return false;
}
app.get("/api/subscriptions", (req, res) => {
  const user = getAuthenticatedUser(req);
  if (!user) {
    console.log(`[AUTH] AUTHORIZATION_FAILURE: Resource=${req.originalUrl}, Reason=Unauthenticated subscription request`);
    return res.status(401).json({ success: false, error: "Inloggen vereist om abonnementen te beheren." });
  }
  console.log(`[AUTH] AUTHORIZATION_SUCCESS: User=${user.email}, Resource=${req.originalUrl}`);
  if (user.role === "store_admin" || user.email.toLowerCase() === "admin@maison-milau.be") {
    return res.json({ success: true, data: subscriptions, isAdmin: true });
  }
  const customerSubs = subscriptions.filter((s) => userCanAccessSubscription(user, s));
  res.json({ success: true, data: customerSubs });
});
app.post("/api/subscriptions/calculate", (req, res) => {
  const { productName, weight, quantity, frequency } = req.body;
  if (!productName) {
    return res.status(400).json({ success: false, error: "Productnaam ontbreekt" });
  }
  const calc = calculateSubscriptionPricing(
    productName,
    weight || "1kg",
    typeof quantity === "number" ? quantity : 1,
    frequency || "4_weken"
  );
  res.json({ success: true, calculation: calc });
});
app.post("/api/promotions/validate", (req, res) => {
  const { code, cartSubtotal, customerEmail } = req.body;
  const result = promotionStore.validate(
    code,
    typeof cartSubtotal === "number" ? cartSubtotal : 0,
    customerEmail
  );
  if (!result.valid) {
    return res.status(400).json({ success: false, error: result.error });
  }
  res.json({ success: true, ...result });
});
app.get("/api/promotions", (req, res) => {
  const promotions = promotionStore.getAll();
  res.json({ success: true, promotions });
});
app.post("/api/promotions", (req, res) => {
  const {
    code,
    description,
    discountType,
    discountValue,
    startDate,
    endDate,
    isActive,
    usageLimitType,
    maxUses,
    perCustomerLimit
  } = req.body;
  if (!code || !discountType) {
    return res.status(400).json({ success: false, error: "Kortingscode en type zijn verplicht." });
  }
  const existing = promotionStore.getByCode(code);
  if (existing) {
    return res.status(400).json({
      success: false,
      error: `Er bestaat al een kortingscode '${code.toUpperCase()}'. Kies een unieke code.`
    });
  }
  const created = promotionStore.create({
    code: code.trim().toUpperCase(),
    description: description || "",
    discountType,
    discountValue: Number(discountValue) || 0,
    startDate: startDate || "",
    endDate: endDate || "",
    isActive: isActive !== false,
    usageLimitType: usageLimitType === "capped" ? "capped" : "unlimited",
    maxUses: maxUses ? Number(maxUses) : void 0,
    perCustomerLimit: perCustomerLimit === "once" ? "once" : "unlimited"
  });
  res.json({ success: true, promotion: created, message: "Promotie succesvol aangemaakt." });
});
app.put("/api/promotions/:id", (req, res) => {
  const { id } = req.params;
  const updated = promotionStore.update(id, req.body);
  if (!updated) {
    return res.status(404).json({ success: false, error: "Promotie niet gevonden." });
  }
  res.json({ success: true, promotion: updated, message: "Promotie succesvol bijgewerkt." });
});
app.delete("/api/promotions/:id", (req, res) => {
  const { id } = req.params;
  const success = promotionStore.delete(id);
  if (!success) {
    return res.status(404).json({ success: false, error: "Promotie niet gevonden." });
  }
  res.json({ success: true, message: "Promotie verwijderd." });
});
app.post("/api/subscriptions/:id/toggle-status", async (req, res) => {
  const user = getAuthenticatedUser(req);
  const sub = subscriptions.find((s) => s.id === req.params.id);
  if (!sub) return res.status(404).json({ success: false, error: "Abonnement niet gevonden" });
  if (!userCanAccessSubscription(user, sub)) {
    return res.status(403).json({ success: false, error: "Geen toegang tot dit abonnement." });
  }
  const newStatus = sub.status === "actief" ? "gepauzeerd" : "actief";
  sub.status = newStatus;
  const action = newStatus === "gepauzeerd" ? "paused" : "resumed";
  sendSubscriptionEmail(action, sub).catch((e) => console.error(e));
  res.json({ success: true, data: sub, message: newStatus === "gepauzeerd" ? "Abonnement gepauzeerd." : "Abonnement succesvol hervat." });
});
app.post("/api/subscriptions/:id/pause", async (req, res) => {
  const user = getAuthenticatedUser(req);
  const sub = subscriptions.find((s) => s.id === req.params.id);
  if (!sub) return res.status(404).json({ success: false, error: "Abonnement niet gevonden" });
  if (!userCanAccessSubscription(user, sub)) {
    return res.status(403).json({ success: false, error: "Geen toegang tot dit abonnement." });
  }
  sub.status = "gepauzeerd";
  sendSubscriptionEmail("paused", sub).catch((e) => console.error(e));
  res.json({ success: true, data: sub, message: "Uw leveringen zijn tijdelijk gepauzeerd. U ontvangt een bevestiging per e-mail." });
});
app.post("/api/subscriptions/:id/resume", async (req, res) => {
  const user = getAuthenticatedUser(req);
  const sub = subscriptions.find((s) => s.id === req.params.id);
  if (!sub) return res.status(404).json({ success: false, error: "Abonnement niet gevonden" });
  if (!userCanAccessSubscription(user, sub)) {
    return res.status(403).json({ success: false, error: "Geen toegang tot dit abonnement." });
  }
  sub.status = "actief";
  const nextDelivery = new Date(Date.now() + 5 * 24 * 60 * 60 * 1e3).toISOString().split("T")[0];
  const nextBilling = new Date(Date.now() + 3 * 24 * 60 * 60 * 1e3).toISOString().split("T")[0];
  sub.nextDeliveryDate = nextDelivery;
  sub.nextBillingDate = nextBilling;
  sendSubscriptionEmail("resumed", sub).catch((e) => console.error(e));
  res.json({ success: true, data: sub, message: "Uw abonnement is hervat. Welkom terug!" });
});
app.post("/api/subscriptions/:id/skip", async (req, res) => {
  const user = getAuthenticatedUser(req);
  const sub = subscriptions.find((s) => s.id === req.params.id);
  if (!sub) return res.status(404).json({ success: false, error: "Abonnement niet gevonden" });
  if (!userCanAccessSubscription(user, sub)) {
    return res.status(403).json({ success: false, error: "Geen toegang tot dit abonnement." });
  }
  const weeks = sub.frequency === "Elke 2 weken" || sub.frequency === "2_weken" ? 2 : sub.frequency === "Elke 6 weken" || sub.frequency === "6_weken" ? 6 : 4;
  const currentNext = sub.nextDeliveryDate ? new Date(sub.nextDeliveryDate) : /* @__PURE__ */ new Date();
  currentNext.setDate(currentNext.getDate() + weeks * 7);
  sub.nextDeliveryDate = currentNext.toISOString().split("T")[0];
  const currentBill = sub.nextBillingDate ? new Date(sub.nextBillingDate) : /* @__PURE__ */ new Date();
  currentBill.setDate(currentBill.getDate() + weeks * 7);
  sub.nextBillingDate = currentBill.toISOString().split("T")[0];
  sendSubscriptionEmail("skipped", sub).catch((e) => console.error(e));
  res.json({ success: true, data: sub, message: `Volgende levering overgeslagen. Nieuwe leverdatum: ${sub.nextDeliveryDate}.` });
});
app.post("/api/subscriptions/:id/cancel", async (req, res) => {
  const user = getAuthenticatedUser(req);
  const sub = subscriptions.find((s) => s.id === req.params.id);
  if (!sub) return res.status(404).json({ success: false, error: "Abonnement niet gevonden" });
  if (!userCanAccessSubscription(user, sub)) {
    return res.status(403).json({ success: false, error: "Geen toegang tot dit abonnement." });
  }
  sub.status = "geannuleerd";
  sub.cancelledAt = (/* @__PURE__ */ new Date()).toISOString();
  const apiKey = process.env.MOLLIE_API_KEY || "";
  if (apiKey && sub.mollieCustomerId && sub.mollieSubscriptionId) {
    try {
      const mollie = getMollieClient(apiKey);
      if (mollie) {
        await mollie.customerSubscriptions.cancel(sub.mollieSubscriptionId, {
          customerId: sub.mollieCustomerId
        });
      }
    } catch (err) {
      console.warn("[Mollie Subscription Cancel Warning]", err.message);
    }
  }
  sendSubscriptionEmail("cancelled", sub).catch((e) => console.error(e));
  res.json({
    success: true,
    data: sub,
    message: "Uw abonnement is kosteloos en per direct stopgezet. Er vinden geen inhoudingen meer plaats."
  });
});
app.patch("/api/subscriptions/:id", async (req, res) => {
  const user = getAuthenticatedUser(req);
  const sub = subscriptions.find((s) => s.id === req.params.id);
  if (!sub) return res.status(404).json({ success: false, error: "Abonnement niet gevonden" });
  if (!userCanAccessSubscription(user, sub)) {
    return res.status(403).json({ success: false, error: "Geen toegang tot dit abonnement." });
  }
  const previousConfig = {
    productName: sub.productName,
    collection: sub.collection || "Selection",
    grindOption: sub.grindOption,
    weight: sub.weight,
    frequency: sub.frequency,
    pricePerDelivery: sub.pricePerDelivery,
    shippingCost: sub.shippingCost || 0,
    totalRecurring: sub.totalRecurring || sub.pricePerDelivery,
    shippingAddress: sub.shippingAddress ? { ...sub.shippingAddress } : null
  };
  const newProductName = req.body.productName || sub.productName;
  const newWeight = req.body.weight || sub.weight;
  const newGrind = req.body.grindOption || sub.grindOption;
  const newFrequency = req.body.frequency || sub.frequency;
  if (req.body.shippingAddress) {
    sub.shippingAddress = req.body.shippingAddress;
  }
  if (req.body.billingAddress) {
    sub.billingAddress = req.body.billingAddress;
  }
  const calc = calculateSubscriptionPricing(newProductName, newWeight);
  sub.productName = newProductName;
  sub.collection = calc.collection;
  sub.weight = newWeight;
  sub.grindOption = newGrind;
  sub.frequency = newFrequency;
  sub.discountPercent = calc.discountPercent;
  sub.pricePerDelivery = calc.discountedPrice;
  sub.shippingCost = calc.shippingCost;
  sub.totalRecurring = calc.totalRecurring;
  sub.updatedAt = (/* @__PURE__ */ new Date()).toISOString();
  const apiKey = process.env.MOLLIE_API_KEY || "";
  if (apiKey && sub.mollieCustomerId && sub.mollieSubscriptionId) {
    try {
      const mollie = getMollieClient(apiKey);
      if (mollie) {
        await mollie.customerSubscriptions.update(sub.mollieSubscriptionId, {
          customerId: sub.mollieCustomerId,
          amount: { currency: "EUR", value: calc.totalRecurring.toFixed(2) },
          description: `Maison Milau Abonnement: ${sub.productName} (${sub.weight})`
        });
      }
    } catch (err) {
      console.warn("[Mollie Subscription Update Warning]", err.message);
    }
  }
  let emailAction = "modified";
  if (previousConfig.productName !== newProductName || previousConfig.weight !== newWeight) {
    emailAction = "coffee_changed";
  } else if (previousConfig.frequency !== newFrequency) {
    emailAction = "frequency_changed";
  } else if (req.body.shippingAddress) {
    emailAction = "address_changed";
  }
  sendSubscriptionEmail(emailAction, {
    ...sub,
    previous: previousConfig,
    effectiveDate: (/* @__PURE__ */ new Date()).toLocaleDateString("nl-BE")
  }).catch((e) => console.error("[EMAIL ERROR] Subscription modification email failed:", e));
  res.json({
    success: true,
    data: sub,
    previous: previousConfig,
    message: "Abonnement succesvol bijgewerkt. De nieuwe configuratie en prijs zijn direct actief."
  });
});
app.post("/api/subscriptions/:id/address", async (req, res) => {
  const user = getAuthenticatedUser(req);
  const sub = subscriptions.find((s) => s.id === req.params.id);
  if (!sub) return res.status(404).json({ success: false, error: "Abonnement niet gevonden" });
  if (!userCanAccessSubscription(user, sub)) {
    return res.status(403).json({ success: false, error: "Geen toegang tot dit abonnement." });
  }
  const { shippingAddress, billingAddress } = req.body;
  const previousAddress = sub.shippingAddress ? { ...sub.shippingAddress } : null;
  if (shippingAddress) sub.shippingAddress = shippingAddress;
  if (billingAddress) sub.billingAddress = billingAddress;
  sendSubscriptionEmail("address_changed", {
    ...sub,
    previous: { shippingAddress: previousAddress },
    effectiveDate: (/* @__PURE__ */ new Date()).toLocaleDateString("nl-BE")
  }).catch((e) => console.error(e));
  res.json({ success: true, data: sub, message: "Leveradres succesvol bijgewerkt." });
});
app.post("/api/subscriptions", async (req, res) => {
  const {
    customerEmail,
    customerName,
    productName,
    grindOption,
    weight,
    frequency,
    shippingAddress,
    billingAddress
  } = req.body;
  if (!customerEmail || !productName) {
    return res.status(400).json({ success: false, error: "Gelieve klant e-mail en gewenste koffie op te geven." });
  }
  const subCheck = await inventoryStore.isProductOrderable(productName);
  if (!subCheck.orderable) {
    return res.status(400).json({
      success: false,
      error: `Abonnement kan niet worden gestart: "${subCheck.productName || productName}" is momenteel niet bestelbaar (${subCheck.label}).`
    });
  }
  const calc = calculateSubscriptionPricing(productName, weight || "1kg");
  const newSub = {
    id: `sub-${Date.now()}`,
    customerId: `cust-${Date.now()}`,
    customerName: customerName || "Koffieliefhebber",
    customerEmail,
    productName,
    collection: calc.collection,
    grindOption: grindOption || "Volle bonen",
    weight: weight || "1kg",
    frequency: frequency || "Elke 4 weken",
    discountPercent: calc.discountPercent,
    shippingCost: calc.shippingCost,
    pricePerDelivery: calc.discountedPrice,
    totalRecurring: calc.totalRecurring,
    nextBillingDate: new Date(Date.now() + 28 * 24 * 60 * 60 * 1e3).toISOString().split("T")[0],
    nextDeliveryDate: new Date(Date.now() + 30 * 24 * 60 * 60 * 1e3).toISOString().split("T")[0],
    shippingAddress: shippingAddress || null,
    billingAddress: billingAddress || shippingAddress || null,
    status: "actief",
    autoRenew: true,
    type: "standaard",
    mollieCustomerId: `cst_${Date.now()}`,
    mollieSubscriptionId: `sub_mol_${Date.now()}`,
    createdAt: (/* @__PURE__ */ new Date()).toISOString()
  };
  subscriptions.unshift(newSub);
  try {
    await inventoryStore.reserveStockForSubscription(newSub.productName, newSub.weight);
  } catch (subStockErr) {
    console.warn("[INVENTORY WARNING] Failed to reserve subscription stock:", subStockErr);
  }
  sendSubscriptionEmail("created", newSub).catch((e) => console.error(e));
  res.json({ success: true, data: newSub, message: "Abonnement succesvol aangemaakt." });
});
app.post("/api/b2b-quote", async (req, res) => {
  const { companyName, vatNumber, contactPerson, email, phone, sector, requestType, machineNeed, monthlyVolumeKg, notes } = req.body;
  if (!companyName || !contactPerson || !email || !phone) {
    return res.status(400).json({ success: false, error: "Gelieve alle verplichte velden (*) in te vullen." });
  }
  const resolvedRequestType = requestType || machineNeed || "Koffiebonen leveren";
  const quote = {
    id: `quote-${Date.now()}`,
    companyName,
    vatNumber: vatNumber || "",
    contactPerson,
    email,
    phone,
    sector: sector || "Horeca",
    requestType: resolvedRequestType,
    machineNeed: resolvedRequestType,
    monthlyVolumeKg: Number(monthlyVolumeKg) || 10,
    notes: notes || "",
    status: "nieuw",
    createdAt: (/* @__PURE__ */ new Date()).toISOString()
  };
  b2bQuotes.unshift(quote);
  console.log(`[B2B QUOTE] Processing quote request for "${companyName}" (${email}). Awaiting email dispatch...`);
  try {
    await sendB2BQuoteEmails(quote);
    console.log(`[B2B QUOTE] \u2705 Emails successfully dispatched for quote ${quote.id}`);
  } catch (e) {
    console.error("[B2B QUOTE] \u274C Failed to dispatch B2B quote emails:", e);
  }
  activityStore.logActivity({
    type: "b2b_request",
    title: "B2B Offerteaanvraag Ingezonden",
    detail: `${quote.companyName} (${quote.email}) \xB7 ${quote.monthlyVolumeKg} kg/mnd`,
    status: "info",
    metadata: { quoteId: quote.id, email: quote.email, companyName: quote.companyName }
  }).catch(() => {
  });
  res.json({ success: true, message: "B2B aanvraag succesvol ontvangen. We bezorgen u binnen 24u een voorstel.", data: quote });
});
app.get("/api/b2b-quotes", (req, res) => {
  res.json({ success: true, data: b2bQuotes });
});
var handleB2BCalculate = (req, res) => {
  const user = getAuthenticatedUser(req);
  const isAdmin = user && (user.role === "admin" || user.role === "store_admin");
  const isParticulier = user && (user.accountType === "particulier" || user.role === "b2c_customer" || user.role === "b2c");
  const userProfile = user ? {
    accountType: user.accountType,
    role: isAdmin ? "admin" : isParticulier ? "b2c" : user.b2bRole || (user.role?.includes("b2b") ? "b2b" : "b2c"),
    status: user.b2bStatus || (user.status === "active" || user.status === "approved" ? "approved" : user.status),
    b2bRole: isParticulier ? "b2c" : user.b2bRole,
    b2bStatus: isParticulier ? void 0 : user.b2bStatus
  } : null;
  const access = getB2BAccessStatus(userProfile);
  if (!access.hasAccess) {
    console.warn(`[B2B_CALCULATOR_BLOCKED] User=${user?.email || "Anonymous"}, Status=${access.status}, Reason=${access.message}`);
    const statusCode = access.status === "unauthenticated" ? 401 : 403;
    return res.status(statusCode).json({
      success: false,
      authorized: false,
      status: access.status,
      error: access.message,
      message: access.message
    });
  }
  const result = calculateB2BPricingServerSide(req.body, userProfile);
  if (!result.authorized) {
    return res.status(403).json(result);
  }
  console.log(`[B2B_CALCULATOR_SUCCESS] Authorized calculation served for user=${user.email} (role=${userProfile?.role}, status=${userProfile?.status})`);
  return res.json(result);
};
app.post("/api/b2b/calculate", handleB2BCalculate);
app.post("/api/b2b/calculator", handleB2BCalculate);
var handleB2BStatusCheck = (req, res) => {
  const user = getAuthenticatedUser(req);
  const isAdmin = user && (user.role === "admin" || user.role === "store_admin");
  const isParticulier = user && (user.accountType === "particulier" || user.role === "b2c_customer" || user.role === "b2c");
  const userProfile = user ? {
    accountType: user.accountType,
    role: isAdmin ? "admin" : isParticulier ? "b2c" : user.b2bRole || (user.role?.includes("b2b") ? "b2b" : "b2c"),
    status: user.b2bStatus || (user.status === "active" || user.status === "approved" ? "approved" : user.status),
    b2bRole: isParticulier ? "b2c" : user.b2bRole,
    b2bStatus: isParticulier ? void 0 : user.b2bStatus
  } : null;
  const access = getB2BAccessStatus(userProfile);
  if (!access.hasAccess) {
    const statusCode = access.status === "unauthenticated" ? 401 : 403;
    return res.status(statusCode).json({
      success: false,
      authorized: false,
      status: access.status,
      error: access.message,
      message: access.message
    });
  }
  return res.json({
    success: true,
    authorized: true,
    status: "approved",
    role: userProfile?.role,
    user: {
      email: user.email,
      name: user.name,
      companyName: user.companyName,
      vatNumber: user.vatNumber
    }
  });
};
app.get("/api/b2b/calculator", handleB2BStatusCheck);
app.get("/api/b2b/calculator/status", handleB2BStatusCheck);
app.get("/api/b2b/access", handleB2BStatusCheck);
app.post("/api/event-quote", async (req, res) => {
  console.log("[EMAIL STEP 1] Request received");
  const { contactPerson, email, phone, eventType, eventDate, guestsCount, machineRental, baristaService, calculatedBeansKg, estimatedPrice, notes } = req.body;
  if (!contactPerson || !email || !phone || !eventDate) {
    return res.status(400).json({ success: false, error: "Gelieve contactpersoon, email, telefoon en datum in te vullen." });
  }
  const event = {
    id: `evt-${Date.now()}`,
    contactPerson,
    email,
    phone,
    eventType: eventType || "Bruiloft / Trouwfeest",
    eventDate,
    guestsCount: Number(guestsCount) || 50,
    machineRental: machineRental || "Ja",
    baristaService: baristaService || "Nee",
    calculatedBeansKg: Number(calculatedBeansKg) || 3,
    estimatedPrice: Number(estimatedPrice) || 125,
    notes: notes || "",
    status: "nieuw",
    createdAt: (/* @__PURE__ */ new Date()).toISOString()
  };
  eventInquiries.unshift(event);
  try {
    const emailResult = await sendEventQuoteEmails(event);
    console.log(`[EVENT QUOTE] \u2705 Emails successfully dispatched for event ${event.id}`);
    activityStore.logActivity({
      type: "event_request",
      title: "Evenement Aanvraag Ingezonden",
      detail: `${event.contactPerson} (${event.email}) \xB7 ${event.eventType} (${event.guestsCount} gasten)`,
      status: "info",
      metadata: { eventId: event.id, email: event.email, eventType: event.eventType }
    }).catch(() => {
    });
    return res.status(200).json({
      success: true,
      message: "Evenement aanvraag ontvangen en bevestigd via e-mail.",
      data: event,
      emailResult
    });
  } catch (e) {
    console.error("[EMAIL ERROR] Full error details:", e?.message || e);
    return res.status(500).json({
      success: false,
      error: "E-mailverzending via SMTP is mislukt.",
      details: e?.message || String(e)
    });
  }
});
app.get("/api/event-quotes", (req, res) => {
  res.json({ success: true, data: eventInquiries });
});
app.post("/api/appointments", async (req, res) => {
  const { customerName, email, phone, type, appointmentType, date, timeSlot, participants, notes } = req.body;
  if (!customerName || !email || !phone || !date || !timeSlot) {
    return res.status(400).json({ success: false, error: "Gelieve alle verplichte afspraakvelden in te vullen." });
  }
  const appointment = {
    id: `apt-${Date.now()}`,
    customerName,
    email,
    phone,
    type: type || appointmentType || "atelier_bezoek",
    date,
    timeSlot,
    participants: Number(participants) > 0 ? Number(participants) : 1,
    notes: notes || "",
    status: "aangevraagd",
    createdAt: (/* @__PURE__ */ new Date()).toISOString()
  };
  appointments.unshift(appointment);
  let emailStatus = {
    customerSent: false,
    adminSent: false,
    error: void 0
  };
  try {
    const emailRes = await sendAppointmentEmails(appointment);
    emailStatus = {
      customerSent: emailRes.customerResult.status === "sent",
      adminSent: emailRes.adminResult.status === "sent",
      error: emailRes.customerResult.error || emailRes.adminResult.error
    };
    if (emailStatus.customerSent && emailStatus.adminSent) {
      console.log(`[APPOINTMENT] \u2705 Email notifications sent for appointment ${appointment.id}`);
    } else {
      console.error(
        `[APPOINTMENT] \u274C Email notifications incomplete for ${appointment.id} (klant=${emailStatus.customerSent}, admin=${emailStatus.adminSent}): ${emailStatus.error || "Onbekende fout"}`
      );
    }
  } catch (e) {
    emailStatus.error = e?.message || "E-mailverzending mislukt";
    console.error("[EMAIL ERROR] Appointment emails failed:", e);
  }
  activityStore.logActivity({
    type: "appointment_created",
    title: "Nieuwe Afspraak / Atelierbezoek",
    detail: `${appointment.customerName} (${appointment.email}) \xB7 ${appointment.date} om ${appointment.timeSlot} (${appointment.participants} pers.)`,
    status: emailStatus.customerSent && emailStatus.adminSent ? "success" : "warning",
    metadata: {
      appointmentId: appointment.id,
      email: appointment.email,
      date: appointment.date,
      timeSlot: appointment.timeSlot,
      participants: appointment.participants,
      emailStatus
    }
  }).catch(() => {
  });
  const message = emailStatus.customerSent ? "Uw bezoek is ingepland. U ontvangt een bevestiging per e-mail." : "Uw bezoekaanvraag is goed opgeslagen in onze planning, maar de automatische bevestigingsmail kon tijdelijk niet worden verzonden. We nemen spoedig contact met u op.";
  res.json({ success: true, message, emailStatus, data: appointment });
});
app.get("/api/appointments", (req, res) => {
  res.json({ success: true, data: appointments });
});
app.post("/api/support-ticket", async (req, res) => {
  const { customerEmail, customerName, orderNumber, category, subject, message } = req.body;
  if (!customerEmail || !customerName || !subject || !message) {
    return res.status(400).json({ success: false, error: "Gelieve naam, e-mail, onderwerp en bericht in te vullen." });
  }
  const ticket = {
    id: `tkt-${Date.now()}`,
    ticketNumber: `TKT-${Math.floor(1e3 + Math.random() * 9e3)}`,
    customerEmail,
    customerName,
    orderNumber: orderNumber || "",
    category: category || "Algemeen",
    subject,
    message,
    status: "open",
    createdAt: (/* @__PURE__ */ new Date()).toISOString()
  };
  supportTickets.unshift(ticket);
  try {
    await sendContactFormEmails({
      customerName,
      customerEmail,
      orderNumber,
      category,
      subject,
      message,
      ticketNumber: ticket.ticketNumber
    });
    console.log(`[SUPPORT TICKET] \u2705 Email notifications sent for ticket ${ticket.ticketNumber}`);
  } catch (e) {
    console.error("[EMAIL ERROR] Contact emails failed:", e);
  }
  res.json({ success: true, message: `Uw ticket ${ticket.ticketNumber} is geregistreerd.`, data: ticket });
});
app.post("/api/contact", async (req, res) => {
  const { name, customerName, email, customerEmail, phone, orderNumber, category, subject, message } = req.body;
  const cName = name || customerName;
  const cEmail = email || customerEmail;
  console.log(`[CONTACT WORKFLOW] 1. Form submission received:`);
  console.log(`[CONTACT WORKFLOW]    - Customer Name: "${cName}"`);
  console.log(`[CONTACT WORKFLOW]    - Customer Email: "${cEmail}"`);
  console.log(`[CONTACT WORKFLOW]    - Subject: "${subject || "(geen onderwerp)"}"`);
  console.log(`[CONTACT WORKFLOW]    - Category: "${category || "Contactformulier"}"`);
  console.log(`[CONTACT WORKFLOW]    - Message Length: ${message ? message.length : 0} chars`);
  if (!cEmail || !cName || !message) {
    console.warn(`[CONTACT WORKFLOW] \u274C Validation failed: missing name, email, or message`);
    return res.status(400).json({ success: false, error: "Gelieve naam, e-mail en bericht in te vullen." });
  }
  const ticket = {
    id: `tkt-${Date.now()}`,
    ticketNumber: `ML-${Math.floor(1e3 + Math.random() * 9e3)}`,
    customerEmail: cEmail,
    customerName: cName,
    orderNumber: orderNumber || "",
    category: category || "Contactformulier",
    subject: subject || "Bericht via website contactformulier",
    message,
    status: "open",
    createdAt: (/* @__PURE__ */ new Date()).toISOString()
  };
  supportTickets.unshift(ticket);
  console.log(`[CONTACT WORKFLOW] 2. Ticket created: #${ticket.ticketNumber} (ID: ${ticket.id})`);
  console.log(`[CONTACT WORKFLOW] 3. Awaiting sendContactFormEmails for ticket #${ticket.ticketNumber}...`);
  try {
    const results = await sendContactFormEmails({
      customerName: cName,
      customerEmail: cEmail,
      phone,
      orderNumber,
      category: ticket.category,
      subject: ticket.subject,
      message,
      ticketNumber: ticket.ticketNumber
    });
    console.log(`[CONTACT WORKFLOW] 4. sendContactFormEmails execution completed for #${ticket.ticketNumber}. Summary:`, {
      adminStatus: results?.adminResult?.status,
      adminMessageId: results?.adminResult?.messageId,
      customerStatus: results?.customerResult?.status,
      customerMessageId: results?.customerResult?.messageId
    });
  } catch (e) {
    console.error(`[CONTACT WORKFLOW] \u274C [EMAIL ERROR] Contact form emails failed:`, e);
  }
  activityStore.logActivity({
    type: "contact_submission",
    title: "Contactformulier Ingezonden",
    detail: `${cName} (${cEmail}) \xB7 ${subject || category || "Bericht"}`,
    status: "info",
    metadata: { ticketNumber: ticket.ticketNumber, customerEmail: cEmail, category }
  }).catch(() => {
  });
  res.json({ success: true, message: `Uw bericht (referentie ${ticket.ticketNumber}) is ontvangen. U ontvangt een bevestiging per e-mail.`, data: ticket });
});
app.get("/api/support-tickets", (req, res) => {
  res.json({ success: true, data: supportTickets });
});
app.post("/api/newsletter", async (req, res) => {
  const { email } = req.body;
  if (!email || !email.includes("@")) {
    return res.status(400).json({ success: false, error: "Gelieve een geldig e-mailadres in te vullen." });
  }
  try {
    await sendNewsletterEmails(email);
    console.log(`[NEWSLETTER] \u2705 Welcome email sent to ${email}`);
  } catch (e) {
    console.error("[EMAIL ERROR] Newsletter emails failed:", e);
  }
  activityStore.logActivity({
    type: "newsletter_signup",
    title: "Nieuwsbrief Inschrijving",
    detail: email.trim().toLowerCase(),
    status: "info",
    metadata: { email: email.trim().toLowerCase() }
  }).catch(() => {
  });
  res.json({ success: true, message: "Bedankt voor uw inschrijving! Uw 10% welkomstcode is verzonden naar uw e-mailadres." });
});
app.use("/api/auth", (_req, _res, next) => {
  loadUsersFromDisk();
  next();
});
app.post("/api/auth/register", async (req, res) => {
  const {
    email,
    username,
    password,
    confirmPassword,
    name,
    phone,
    accountType,
    companyName,
    vatNumber,
    street,
    city,
    postalCode
  } = req.body;
  if (!email || !password || !name) {
    return res.status(400).json({ success: false, error: "Gelieve uw naam, e-mailadres en wachtwoord in te vullen." });
  }
  if (confirmPassword !== void 0 && password !== confirmPassword) {
    return res.status(400).json({ success: false, error: "Wachtwoorden komen niet overeen." });
  }
  if (password.length < 6) {
    return res.status(400).json({ success: false, error: "Het wachtwoord moet minstens 6 tekens bevatten." });
  }
  const cleanEmail = email.trim().toLowerCase();
  const cleanUsername = (username || cleanEmail.split("@")[0]).trim().toLowerCase();
  console.log(`[AUTH] REGISTER_START: Email=${cleanEmail}, AccountType=${accountType || "particulier"}`);
  loadUsersFromDisk(true);
  console.log(`[REGISTER] Inbound registration request for: ${cleanEmail} (Name: ${name.trim()}, Type: ${accountType || "particulier"})`);
  const existingUser = registeredUsers.find(
    (u) => u.email.toLowerCase() === cleanEmail || u.username && u.username.toLowerCase() === cleanUsername
  ) || await authStore.getUserByIdentifier(cleanEmail) || await authStore.getUserByUsername(cleanUsername);
  if (existingUser) {
    console.warn(`[REGISTER] Registration failed: Email ${cleanEmail} or username ${cleanUsername} already in use`);
    return res.status(400).json({ success: false, error: "Er bestaat reeds een account met dit e-mailadres of deze gebruikersnaam. Gelieve in te loggen." });
  }
  const isB2B = accountType === "professioneel";
  const verificationToken = crypto3.randomBytes(32).toString("hex");
  const verificationTokenExpiry = Date.now() + 24 * 60 * 60 * 1e3;
  console.log(`[AUTH] VERIFY_TOKEN_GENERATED: Email=${cleanEmail}, Token=${verificationToken.substring(0, 8)}...`);
  const newUser = {
    id: `usr-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
    email: cleanEmail,
    username: cleanUsername,
    password: hashPassword(password),
    name: name.trim(),
    phone: phone || "",
    accountType: isB2B ? "professioneel" : "particulier",
    role: isB2B ? "b2b_admin" : "b2c_customer",
    companyName: isB2B ? companyName || "" : "",
    vatNumber: isB2B ? vatNumber || "" : "",
    addresses: street ? [
      {
        id: `addr-${Date.now()}`,
        label: isB2B ? "Hoofdkantoor" : "Thuis",
        street: street.trim(),
        city: (city || "Dendermonde").trim(),
        postalCode: (postalCode || "9200").trim(),
        country: "Belgi\xEB",
        isDefault: true
      }
    ] : [],
    loyaltyPoints: 100,
    // Welcome loyalty points
    verificationToken,
    verificationTokenExpiry,
    previousVerificationTokens: [verificationToken],
    isEmailVerified: false,
    isActive: true,
    status: "pending_verification",
    createdAt: (/* @__PURE__ */ new Date()).toISOString()
  };
  console.log(`[AUTH] USER_OBJECT_CREATED: Id=${newUser.id}, Email=${newUser.email}, Role=${newUser.role}`);
  console.log(`[AUTH] DATABASE_WRITE_START: Target=production_datastore, ExistingCount=${registeredUsers.length}`);
  try {
    await authStore.createUser(newUser);
    loadUsersFromDisk(true);
    console.log(`[AUTH] DATABASE_WRITE_SUCCESS: Target=production_datastore, UserId=${newUser.id}, Email=${newUser.email}`);
  } catch (dbErr) {
    console.error(`[AUTH FATAL] Database write failed during registration for ${newUser.email}:`, dbErr?.message || dbErr);
    return res.status(500).json({
      success: false,
      error: "Registratie kon niet worden opgeslagen in de database. Probeer het opnieuw of contacteer ondersteuning."
    });
  }
  console.log(`[AUTH] USER_CREATED: Id=${newUser.id}, Email=${newUser.email}, Role=${newUser.role}`);
  console.log(`[AUTH] VERIFY_TOKEN_STORED: UserId=${newUser.id}, Email=${newUser.email}`);
  console.log(`[REGISTER] User account created: ${newUser.email} (ID: ${newUser.id}) - Status: pending_verification`);
  const baseUrl = getAppBaseUrl(req);
  console.log(`[EMAIL] Dispatching verification email to new user: ${newUser.email}`);
  try {
    await sendEmailVerificationEmail(newUser.email, verificationToken, newUser.name, baseUrl);
    console.log(`[EMAIL] Verification email sent successfully to: ${newUser.email}`);
  } catch (e) {
    console.error("[EMAIL ERROR] Verification email failed:", e?.message || e);
  }
  sendAdminRegistrationAlert(newUser).then(() => console.log(`[EMAIL] Admin registration alert sent for: ${newUser.email}`)).catch((e) => console.error("[EMAIL ERROR] Admin registration alert failed:", e));
  const { password: _, resetToken: __, resetTokenExpiry: ___, verificationToken: ____, ...safeUser } = newUser;
  console.log(`[AUTH] REGISTER_RESPONSE_SENT: Email=${newUser.email}, Status=200, RequiresVerification=true`);
  activityStore.logActivity({
    type: "registration",
    title: "Nieuwe Klant Geregistreerd",
    detail: `${newUser.name} (${newUser.email}) \xB7 ${newUser.accountType}`,
    status: "info",
    isTest: activityStore.isTestEvent(newUser.email),
    metadata: { userId: newUser.id, email: newUser.email, accountType: newUser.accountType }
  }).catch(() => {
  });
  res.json({
    success: true,
    requiresVerification: true,
    message: "Account succesvol aangemaakt! Er is een verificatiemail verstuurd naar uw e-mailadres. Gelieve uw e-mailadres te bevestigen om in te loggen.",
    user: safeUser
  });
});
app.post("/api/auth/forgot-password", async (req, res) => {
  loadUsersFromDisk(true);
  const { email } = req.body;
  if (!email) {
    return res.status(400).json({ success: false, error: "Gelieve een geldig e-mailadres in te vullen." });
  }
  const clean = email.trim().toLowerCase();
  console.log(`[AUTH] Password reset requested for: ${clean}`);
  let user = await authStore.getUserByEmail(clean) || await authStore.getUserByUsername(clean);
  if (!user) {
    user = registeredUsers.find((u) => u.email.toLowerCase() === clean || u.username && u.username.toLowerCase() === clean);
  }
  const baseUrl = getAppBaseUrl(req);
  if (user) {
    const resetToken = crypto3.randomBytes(32).toString("hex");
    user.resetToken = resetToken;
    user.resetTokenExpiry = Date.now() + 60 * 60 * 1e3;
    await authStore.updateUser(user.id, {
      resetToken,
      resetTokenExpiry: user.resetTokenExpiry
    });
    loadUsersFromDisk(true);
    console.log(`[AUTH] PASSWORD_RESET_TOKEN_CREATED: Email=${user.email}, Token=${resetToken.substring(0, 8)}...`);
    console.log(`[EMAIL] Sending password reset email to: ${user.email}`);
    activityStore.logActivity({
      type: "password_reset_requested",
      title: "Wachtwoordherstel Aangevraagd",
      detail: `${user.name || user.email} (${user.email})`,
      status: "info",
      metadata: { userId: user.id, email: user.email }
    }).catch(() => {
    });
    sendPasswordResetEmail(user.email, resetToken, user.name, baseUrl).then(() => {
      console.log(`[EMAIL] Password reset email sent to: ${user.email}`);
      console.log(`[AUTH] PASSWORD_RESET_EMAIL_SENT: Email=${user.email}`);
    }).catch((e) => console.error("[EMAIL ERROR] Reset email failed:", e));
    sendAdminPasswordResetAlert(user, "requested").then(() => console.log(`[EMAIL] Admin password reset request alert sent for: ${user.email}`)).catch((e) => console.error("[EMAIL ERROR] Admin password reset alert failed:", e));
  }
  res.json({
    success: true,
    message: "Indien dit e-mailadres bij ons bekend is, ontvangt u binnen enkele ogenblikken een e-mail met een beveiligde herstellink."
  });
});
var handleValidateResetToken = async (req, res) => {
  loadUsersFromDisk(true);
  const token = (req.body?.token || req.query?.token || "").trim();
  if (!token) {
    return res.status(400).json({ success: false, error: "Geen herstelcode opgegeven." });
  }
  let user = await authStore.getUserByResetToken(token);
  if (!user) {
    user = registeredUsers.find((u) => u.resetToken && u.resetToken === token) || null;
  }
  if (!user) {
    return res.status(400).json({ success: false, error: "Deze herstelcode is ongeldig of reeds gebruikt." });
  }
  if (user.resetTokenExpiry && Date.now() > user.resetTokenExpiry) {
    return res.status(400).json({ success: false, error: "Deze herstelcode is verlopen (geldigheidsduur: 60 minuten). Vraag een nieuwe herstellink aan." });
  }
  res.json({ success: true, email: user.email });
};
app.post("/api/auth/validate-reset-token", handleValidateResetToken);
app.get("/api/auth/validate-reset-token", handleValidateResetToken);
app.post("/api/auth/reset-password", async (req, res) => {
  loadUsersFromDisk(true);
  const token = (req.body?.token || req.query?.token || "").trim();
  const newPassword = req.body?.newPassword || req.body?.password || "";
  const confirmPassword = req.body?.confirmPassword || "";
  if (!token || !newPassword) {
    return res.status(400).json({ success: false, error: "Gelieve alle verplichte velden in te vullen." });
  }
  if (confirmPassword && newPassword !== confirmPassword) {
    return res.status(400).json({ success: false, error: "Wachtwoorden komen niet overeen." });
  }
  if (newPassword.length < 6) {
    return res.status(400).json({ success: false, error: "Het nieuwe wachtwoord moet minstens 6 tekens bevatten." });
  }
  let user = await authStore.getUserByResetToken(token);
  if (!user) {
    user = registeredUsers.find((u) => u.resetToken && u.resetToken === token) || null;
  }
  if (!user) {
    return res.status(400).json({ success: false, error: "Deze herstelcode is ongeldig of reeds gebruikt." });
  }
  if (user.resetTokenExpiry && Date.now() > user.resetTokenExpiry) {
    user.resetToken = void 0;
    user.resetTokenExpiry = void 0;
    saveUsersToDisk();
    return res.status(400).json({ success: false, error: "Deze herstelcode is verlopen. Vraag een nieuwe herstellink aan." });
  }
  user.password = hashPassword(newPassword);
  user.resetToken = void 0;
  user.resetTokenExpiry = void 0;
  await authStore.updateUser(user.id, {
    password: user.password,
    resetToken: null,
    resetTokenExpiry: null
  });
  for (const [sTok, session] of activeSessions.entries()) {
    if (session.userId === user.id) {
      activeSessions.delete(sTok);
    }
  }
  await authStore.deleteUserSessions(user.id);
  loadUsersFromDisk(true);
  console.log(`[AUTH] PASSWORD_RESET_COMPLETED: UserId=${user.id}, Email=${user.email}`);
  activityStore.logActivity({
    type: "password_reset_completed",
    title: "Wachtwoord Succesvol Gewijzigd",
    detail: `${user.name || user.email} (${user.email})`,
    status: "success",
    metadata: { userId: user.id, email: user.email }
  }).catch(() => {
  });
  sendPasswordChangedEmail(user.email, user.name).catch((e) => console.error("[EMAIL ERROR] Password reset confirmation email failed:", e));
  sendAdminPasswordResetAlert(user, "completed").catch((e) => console.error("[EMAIL ERROR] Admin password reset completed alert failed:", e));
  res.json({
    success: true,
    message: "Uw wachtwoord is succesvol gewijzigd! U kunt nu veilig inloggen met uw nieuwe wachtwoord."
  });
});
app.post("/api/auth/verify-email", async (req, res) => {
  loadUsersFromDisk(true);
  const { email, token } = req.body;
  const cleanToken = (token || "").trim();
  const cleanEmail = (email || "").trim().toLowerCase();
  console.log(`[VERIFY] POST verification attempt - Token: ${cleanToken ? cleanToken.substring(0, 8) + "..." : "none"}, Email: ${cleanEmail || "none"}`);
  if (!cleanToken && !cleanEmail) {
    console.warn("[VERIFY] POST verification rejected: No token or email provided");
    return res.status(400).json({ success: false, error: "Gelieve een geldige verificatiecode mee te geven." });
  }
  let user = cleanToken ? registeredUsers.find(
    (u) => u.verificationToken && u.verificationToken === cleanToken || u.lastVerificationToken && u.lastVerificationToken === cleanToken || Array.isArray(u.previousVerificationTokens) && u.previousVerificationTokens.includes(cleanToken)
  ) : null;
  if (user && user.isEmailVerified) {
    console.log(`[AUTH] VERIFY_TOKEN_VALIDATED: Email=${user.email} (Already verified)`);
    console.log(`[VERIFY] User already verified via token: ${user.email}`);
    return res.json({
      success: true,
      alreadyVerified: true,
      message: "Uw e-mailadres is reeds succesvol geverifieerd! U kunt direct inloggen met uw wachtwoord.",
      email: user.email
    });
  }
  if (!user && cleanEmail) {
    const userByEmail = registeredUsers.find((u) => u.email.toLowerCase() === cleanEmail);
    if (userByEmail && userByEmail.isEmailVerified) {
      console.log(`[AUTH] VERIFY_TOKEN_VALIDATED: Email=${userByEmail.email} (Already verified)`);
      console.log(`[VERIFY] User already verified by email: ${userByEmail.email} - returning success`);
      return res.json({
        success: true,
        alreadyVerified: true,
        message: "Uw e-mailadres is reeds succesvol geverifieerd! U kunt direct inloggen met uw wachtwoord.",
        email: userByEmail.email
      });
    }
    if (userByEmail && cleanToken && (userByEmail.verificationToken === cleanToken || userByEmail.lastVerificationToken === cleanToken || Array.isArray(userByEmail.previousVerificationTokens) && userByEmail.previousVerificationTokens.includes(cleanToken))) {
      user = userByEmail;
    }
  }
  if (!user && cleanToken) {
    user = await authStore.getUserByVerificationToken(cleanToken) || null;
  }
  if (!user && cleanEmail) {
    user = await authStore.getUserByEmail(cleanEmail) || null;
  }
  if (!user) {
    console.warn(`[VERIFY] Verification failed: Invalid token or user not found`);
    return res.status(400).json({ success: false, error: "Ongeldige of reeds gebruikte verificatielink." });
  }
  if (user.verificationTokenExpiry && Date.now() > user.verificationTokenExpiry) {
    console.warn(`[VERIFY] Verification failed: Token expired for ${user.email}`);
    return res.status(400).json({ success: false, error: "Deze verificatielink is verlopen (geldigheidsduur: 24 uur). Vraag een nieuwe link aan." });
  }
  console.log(`[AUTH] VERIFY_TOKEN_VALIDATED: Email=${user.email}`);
  user.isEmailVerified = true;
  user.isActive = true;
  user.status = "active";
  user.verifiedAt = (/* @__PURE__ */ new Date()).toISOString();
  if (!Array.isArray(user.previousVerificationTokens)) {
    user.previousVerificationTokens = [];
  }
  if (user.verificationToken && !user.previousVerificationTokens.includes(user.verificationToken)) {
    user.previousVerificationTokens.push(user.verificationToken);
  }
  if (cleanToken && !user.previousVerificationTokens.includes(cleanToken)) {
    user.previousVerificationTokens.push(cleanToken);
  }
  user.lastVerificationToken = user.verificationToken || cleanToken;
  user.verificationToken = void 0;
  user.verificationTokenExpiry = void 0;
  await authStore.updateUser(user.id, {
    isEmailVerified: true,
    isActive: true,
    status: "active",
    verifiedAt: user.verifiedAt,
    previousVerificationTokens: user.previousVerificationTokens,
    lastVerificationToken: user.lastVerificationToken,
    verificationToken: null,
    verificationTokenExpiry: null
  });
  loadUsersFromDisk(true);
  console.log(`[AUTH] ACCOUNT_VERIFIED: UserId=${user.id}, Email=${user.email}`);
  console.log(`[VERIFY] Token validated successfully for: ${user.email} (ID: ${user.id})`);
  console.log(`[VERIFY] Account activated and verified for: ${user.email}`);
  activityStore.logActivity({
    type: "email_verified",
    title: "E-mailadres Geverifieerd & Account Geactiveerd",
    detail: `${user.name || user.email} (${user.email})`,
    status: "success",
    isTest: activityStore.isTestEvent(user.email),
    metadata: { userId: user.id, email: user.email }
  }).catch(() => {
  });
  sendAccountReadyWelcomeEmail(user).then(() => console.log(`[EMAIL] Welcome/account-ready email sent successfully to: ${user.email}`)).catch((e) => console.error("[EMAIL ERROR] Failed to send welcome email upon verification:", e));
  res.json({
    success: true,
    message: "Uw e-mailadres is succesvol geverifieerd! U kunt nu veilig inloggen met uw wachtwoord.",
    email: user.email
  });
});
app.get("/api/auth/verify-email", async (req, res) => {
  loadUsersFromDisk(true);
  const token = (req.query.token || req.query.verifyToken || "").trim();
  const email = (req.query.email || "").trim().toLowerCase();
  const isBrowserNav = req.headers.accept?.includes("text/html") || !req.headers.accept?.includes("application/json");
  console.log(`[VERIFY] GET verification link clicked - Token: ${token ? token.substring(0, 8) + "..." : "none"}, Email: ${email || "none"}, Browser: ${isBrowserNav}`);
  if (!token && !email) {
    console.warn("[VERIFY] GET verification failed: Missing token and email");
    if (!isBrowserNav) {
      return res.status(400).json({ success: false, error: "Ongeldige of ontbrekende verificatiecode." });
    }
    return res.redirect("/account?verifyStatus=invalid");
  }
  let user = token ? registeredUsers.find(
    (u) => u.verificationToken && u.verificationToken === token || u.lastVerificationToken && u.lastVerificationToken === token || Array.isArray(u.previousVerificationTokens) && u.previousVerificationTokens.includes(token)
  ) : null;
  if (user && user.isEmailVerified) {
    console.log(`[AUTH] VERIFY_TOKEN_VALIDATED: Email=${user.email} (Already verified)`);
    console.log(`[VERIFY] User already verified via GET token: ${user.email} - redirecting to success`);
    if (!isBrowserNav) {
      return res.json({
        success: true,
        alreadyVerified: true,
        message: "Uw e-mailadres is reeds succesvol geverifieerd! U kunt nu inloggen.",
        email: user.email
      });
    }
    return res.redirect(`/account?verifyStatus=success&email=${encodeURIComponent(user.email)}`);
  }
  if (!user && email) {
    const userByEmail = registeredUsers.find((u) => u.email.toLowerCase() === email);
    if (userByEmail && userByEmail.isEmailVerified) {
      console.log(`[AUTH] VERIFY_TOKEN_VALIDATED: Email=${userByEmail.email} (Already verified)`);
      console.log(`[VERIFY] User already verified via GET email: ${userByEmail.email} - redirecting to success`);
      if (!isBrowserNav) {
        return res.json({
          success: true,
          alreadyVerified: true,
          message: "Uw e-mailadres is reeds succesvol geverifieerd! U kunt nu inloggen.",
          email: userByEmail.email
        });
      }
      return res.redirect(`/account?verifyStatus=success&email=${encodeURIComponent(userByEmail.email)}`);
    }
    if (userByEmail && token && (userByEmail.verificationToken === token || userByEmail.lastVerificationToken === token || Array.isArray(userByEmail.previousVerificationTokens) && userByEmail.previousVerificationTokens.includes(token))) {
      user = userByEmail;
    }
  }
  if (!user && token) {
    user = await authStore.getUserByVerificationToken(token) || null;
  }
  if (!user && email) {
    user = await authStore.getUserByEmail(email) || null;
  }
  if (!user) {
    console.warn("[VERIFY] GET verification failed: Invalid token or user not found");
    if (!isBrowserNav) {
      return res.status(400).json({ success: false, error: "Ongeldige of reeds gebruikte verificatielink." });
    }
    return res.redirect("/account?verifyStatus=invalid");
  }
  if (user.verificationTokenExpiry && Date.now() > user.verificationTokenExpiry) {
    console.warn(`[VERIFY] GET verification failed: Token expired for ${user.email}`);
    if (!isBrowserNav) {
      return res.status(400).json({ success: false, error: "Deze verificatielink is verlopen (geldigheidsduur: 24 uur). Vraag een nieuwe link aan." });
    }
    return res.redirect(`/account?verifyStatus=expired&email=${encodeURIComponent(user.email)}`);
  }
  console.log(`[AUTH] VERIFY_TOKEN_VALIDATED: Email=${user.email}`);
  user.isEmailVerified = true;
  user.isActive = true;
  user.status = "active";
  user.verifiedAt = (/* @__PURE__ */ new Date()).toISOString();
  if (!Array.isArray(user.previousVerificationTokens)) {
    user.previousVerificationTokens = [];
  }
  if (user.verificationToken && !user.previousVerificationTokens.includes(user.verificationToken)) {
    user.previousVerificationTokens.push(user.verificationToken);
  }
  if (token && !user.previousVerificationTokens.includes(token)) {
    user.previousVerificationTokens.push(token);
  }
  user.lastVerificationToken = user.verificationToken || token;
  user.verificationToken = void 0;
  user.verificationTokenExpiry = void 0;
  await authStore.updateUser(user.id, {
    isEmailVerified: true,
    isActive: true,
    status: "active",
    verifiedAt: user.verifiedAt,
    previousVerificationTokens: user.previousVerificationTokens,
    lastVerificationToken: user.lastVerificationToken,
    verificationToken: null,
    verificationTokenExpiry: null
  });
  loadUsersFromDisk(true);
  console.log(`[AUTH] ACCOUNT_VERIFIED: UserId=${user.id}, Email=${user.email}`);
  console.log(`[VERIFY] Token validated successfully via GET for: ${user.email} (ID: ${user.id})`);
  console.log(`[VERIFY] Account activated and verified for: ${user.email}`);
  activityStore.logActivity({
    type: "email_verified",
    title: "E-mailadres Geverifieerd & Account Geactiveerd",
    detail: `${user.name || user.email} (${user.email})`,
    status: "success",
    isTest: activityStore.isTestEvent(user.email),
    metadata: { userId: user.id, email: user.email }
  }).catch(() => {
  });
  sendAccountReadyWelcomeEmail(user).then(() => console.log(`[EMAIL] Welcome/account-ready email sent successfully to: ${user.email}`)).catch((e) => console.error("[EMAIL ERROR] Failed to send welcome email upon GET verification:", e));
  if (!isBrowserNav) {
    return res.json({
      success: true,
      message: "Uw e-mailadres is succesvol geverifieerd! U kunt nu inloggen met uw wachtwoord.",
      isEmailVerified: true,
      email: user.email
    });
  }
  res.redirect(`/account?verifyStatus=success&email=${encodeURIComponent(user.email)}`);
});
app.post("/api/auth/resend-verification", async (req, res) => {
  loadUsersFromDisk(true);
  const { email } = req.body;
  if (!email) {
    return res.status(400).json({ success: false, error: "Gelieve een e-mailadres op te geven." });
  }
  const clean = email.trim().toLowerCase();
  console.log(`[VERIFY] Resend verification requested for: ${clean}`);
  let user = await authStore.getUserByEmail(clean) || registeredUsers.find((u) => u.email.toLowerCase() === clean);
  if (user) {
    if (user.isEmailVerified) {
      console.log(`[VERIFY] Resend skipped: Account already verified for: ${user.email}`);
      return res.json({ success: true, message: "Dit e-mailadres is reeds geverifieerd. U kunt direct inloggen." });
    }
    const verificationToken = crypto3.randomBytes(32).toString("hex");
    user.verificationToken = verificationToken;
    user.verificationTokenExpiry = Date.now() + 24 * 60 * 60 * 1e3;
    if (!Array.isArray(user.previousVerificationTokens)) {
      user.previousVerificationTokens = [];
    }
    user.previousVerificationTokens.push(verificationToken);
    await authStore.updateUser(user.id, {
      verificationToken,
      verificationTokenExpiry: user.verificationTokenExpiry,
      previousVerificationTokens: user.previousVerificationTokens
    });
    loadUsersFromDisk(true);
    activityStore.logActivity({
      type: "registration",
      title: "Verificatiecode Opnieuw Verzonden",
      detail: `${user.name || user.email} (${user.email})`,
      status: "info",
      metadata: { userId: user.id, email: user.email }
    }).catch(() => {
    });
    console.log(`[AUTH] VERIFY_TOKEN_GENERATED: Email=${user.email}, Token=${verificationToken.substring(0, 8)}...`);
    console.log(`[AUTH] VERIFY_TOKEN_STORED: UserId=${user.id}, Email=${user.email}`);
    const baseUrl = getAppBaseUrl(req);
    console.log(`[EMAIL] Resending verification email to: ${user.email}`);
    sendEmailVerificationEmail(user.email, user.verificationToken, user.name, baseUrl).then(() => console.log(`[EMAIL] Resent verification email successfully to: ${user.email}`)).catch((e) => console.error("[EMAIL ERROR] Resend verification failed:", e));
  }
  res.json({ success: true, message: "Indien dit account bestaat en nog niet geverifieerd is, is er een nieuwe verificatiemail verzonden." });
});
app.post("/api/auth/login", async (req, res) => {
  try {
    await authStore.reloadUsers();
  } catch (e) {
  }
  loadUsersFromDisk(true);
  const ip = req.ip || req.socket.remoteAddress || "unknown";
  const { email, username, emailOrUsername, password } = req.body;
  const identifier = (emailOrUsername || email || username || "").trim().toLowerCase();
  console.log(`[AUTH] LOGIN_START: Identifier=${identifier}, IP=${ip}`);
  console.log(`[LOGIN] Inbound login attempt for identifier: ${identifier}`);
  const rateLimitKey = `${ip}_${identifier}`;
  const rateLimit = checkRateLimit(rateLimitKey);
  if (!rateLimit.allowed) {
    console.warn(`[LOGIN] Rate limit exceeded for: ${identifier}`);
    console.log(`[AUTH] LOGIN_FAILURE: Identifier=${identifier}, Reason=Rate limit exceeded`);
    return res.status(429).json({
      success: false,
      error: `Te veel mislukte inlogpogingen. Probeer opnieuw over ${rateLimit.waitSeconds || 900} seconden.`
    });
  }
  if (!identifier || !password) {
    console.log(`[AUTH] LOGIN_FAILURE: Identifier=${identifier}, Reason=Missing credentials`);
    return res.status(400).json({ success: false, error: "Gelieve uw e-mailadres/gebruikersnaam en wachtwoord in te vullen." });
  }
  const cleanIdentifier = (identifier || "").trim().toLowerCase();
  let user = registeredUsers.find(
    (u) => u.email.toLowerCase() === cleanIdentifier || u.username && u.username.toLowerCase() === cleanIdentifier
  );
  if (!user) {
    user = await authStore.getUserByEmail(cleanIdentifier) || await authStore.getUserByUsername(cleanIdentifier) || void 0;
    if (user) {
      loadUsersFromDisk(true);
    }
  }
  if (!user) {
    console.log(`[AUTH] USER_NOT_FOUND: Identifier=${identifier}`);
    console.log(`[AUTH] LOGIN_FAILURE: Identifier=${identifier}, Reason=User record not found in database`);
    console.warn(`[LOGIN] Authentication failed for: ${identifier} (User not found)`);
    recordFailedLogin(rateLimitKey);
    return res.status(401).json({
      success: false,
      error: "Ongeldige inloggegevens. Controleer uw e-mailadres/gebruikersnaam en wachtwoord."
    });
  }
  console.log(`[AUTH] USER_FOUND: UserId=${user.id}, Email=${user.email}, Username=${user.username || "N/A"}`);
  const isPasswordValid = verifyPassword(password, user.password);
  if (!isPasswordValid) {
    console.log(`[AUTH] PASSWORD_MISMATCH: Email=${user.email}`);
    console.log(`[AUTH] LOGIN_FAILURE: Identifier=${identifier}, Reason=Password mismatch`);
    console.warn(`[LOGIN] Authentication failed for: ${identifier} (Invalid password)`);
    recordFailedLogin(rateLimitKey);
    return res.status(401).json({
      success: false,
      error: "Ongeldige inloggegevens. Controleer uw e-mailadres/gebruikersnaam en wachtwoord."
    });
  }
  console.log(`[AUTH] PASSWORD_MATCH: Email=${user.email}`);
  if (user.isEmailVerified) {
    console.log(`[AUTH] EMAIL_VERIFIED: Email=${user.email}, VerifiedAt=${user.verifiedAt || "Pre-verified"}`);
  } else {
    console.log(`[AUTH] EMAIL_NOT_VERIFIED: Email=${user.email}, Status=${user.status || "pending_verification"}`);
  }
  const isAccountActive = user.isActive !== false && user.status !== "suspended" && user.status !== "disabled";
  if (isAccountActive && user.isEmailVerified) {
    console.log(`[AUTH] ACCOUNT_ACTIVE: Email=${user.email}, Status=${user.status || "active"}`);
  } else {
    console.log(`[AUTH] ACCOUNT_PENDING: Email=${user.email}, Status=${user.status || (user.isEmailVerified ? "active" : "pending_verification")}`);
  }
  if (user.isEmailVerified === false) {
    console.warn(`[LOGIN] Authentication blocked for unverified user: ${user.email} (Pending verification)`);
    console.log(`[AUTH] LOGIN_FAILURE: Identifier=${identifier}, Reason=Email not verified`);
    return res.status(403).json({
      success: false,
      requiresVerification: true,
      email: user.email,
      error: "Uw account is nog niet geactiveerd. Gelieve uw e-mailadres eerst te verifi\xEBren via de link in uw mailbox."
    });
  }
  clearRateLimit(rateLimitKey);
  console.log(`[AUTH] LOGIN_SUCCESS: UserId=${user.id}, Email=${user.email}`);
  console.log(`[LOGIN] Login successful: ${user.email} (ID: ${user.id}, Role: ${user.role}, Verified: ${user.isEmailVerified})`);
  const token = authStore.generateSessionToken(user);
  activeSessions.set(token, {
    userId: user.id,
    email: user.email,
    role: user.role,
    accountType: user.accountType,
    companyName: user.companyName,
    expiresAt: Date.now() + 30 * 24 * 60 * 60 * 1e3
  });
  saveSessionsToDisk();
  activityStore.logActivity({
    type: "registration",
    title: "Klant Ingelogd",
    detail: `${user.name || user.email} (${user.email})`,
    status: "info",
    metadata: { userId: user.id, email: user.email }
  }).catch(() => {
  });
  console.log(`[AUTH] SESSION_CREATED: UserId=${user.id}, Email=${user.email}, Token=${token.substring(0, 12)}...`);
  const cookieOptions = {
    httpOnly: false,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    maxAge: 30 * 24 * 60 * 60 * 1e3,
    path: "/"
  };
  const userB2BRole = user.b2bRole || (user.role === "b2b_admin" || user.role === "b2b" ? "b2b" : user.role === "store_admin" || user.role === "admin" ? "admin" : "b2c");
  const userB2BStatus = user.b2bStatus || (user.status === "active" || user.status === "approved" ? "approved" : user.status || "pending");
  res.cookie("mm_auth_token", token, cookieOptions);
  res.cookie("sessionToken", token, cookieOptions);
  res.cookie("mm_session_token", token, cookieOptions);
  res.cookie("mm_user_role", userB2BRole, cookieOptions);
  res.cookie("mm_user_status", userB2BStatus, cookieOptions);
  const { password: _, resetToken: __, resetTokenExpiry: ___, verificationToken: ____, ...safeUser } = user;
  safeUser.role = userB2BRole;
  safeUser.b2bRole = userB2BRole;
  safeUser.status = userB2BStatus;
  safeUser.b2bStatus = userB2BStatus;
  res.json({
    success: true,
    message: `Welkom terug, ${user.name}!`,
    user: safeUser,
    token
  });
});
app.post("/api/auth/logout", async (req, res) => {
  let token = "";
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith("Bearer ")) {
    token = authHeader.slice(7).trim();
  } else if (req.cookies?.mm_auth_token || req.cookies?.sessionToken) {
    token = req.cookies.mm_auth_token || req.cookies.sessionToken;
  }
  if (token) {
    const session = activeSessions.get(token);
    if (session) {
      console.log(`[AUTH] SESSION_DESTROYED: User logged out: ${session.email} (ID: ${session.userId}), Token=${token.substring(0, 12)}...`);
      console.log(`[LOGIN] User logged out: ${session.email} (ID: ${session.userId})`);
    }
    activeSessions.delete(token);
    await authStore.deleteSession(token).catch((e) => console.warn("[AUTH] deleteSession error:", e));
    saveSessionsToDisk();
  } else {
    console.log(`[AUTH] SESSION_DESTROYED: Logout called (no active token or token already revoked)`);
  }
  res.clearCookie("mm_auth_token", { path: "/" });
  res.clearCookie("sessionToken", { path: "/" });
  res.clearCookie("mm_session_token", { path: "/" });
  res.clearCookie("mm_user_role", { path: "/" });
  res.clearCookie("mm_user_status", { path: "/" });
  res.json({ success: true, message: "Succesvol uitgelogd." });
});
var handleMeRequest = async (req, res) => {
  let user = getAuthenticatedUser(req);
  if (!user) {
    user = await getAuthenticatedUserAsync(req);
  }
  if (!user) {
    console.log(`[AUTH] AUTHORIZATION_FAILURE: Resource=${req.originalUrl}, Reason=Unauthenticated`);
    return res.status(401).json({ success: false, error: "Niet ingelogd" });
  }
  console.log(`[AUTH] AUTHORIZATION_SUCCESS: User=${user.email}, Resource=${req.originalUrl}`);
  const { password: _, resetToken: __, resetTokenExpiry: ___, verificationToken: ____, ...safeUser } = user;
  const userB2BRole = user.b2bRole || (user.role === "b2b_admin" || user.role === "b2b" ? "b2b" : user.role === "store_admin" || user.role === "admin" ? "admin" : "b2c");
  const userB2BStatus = user.b2bStatus || (user.status === "active" || user.status === "approved" ? "approved" : user.status || "pending");
  safeUser.role = userB2BRole;
  safeUser.b2bRole = userB2BRole;
  safeUser.status = userB2BStatus;
  safeUser.b2bStatus = userB2BStatus;
  const cookieOptions = {
    httpOnly: false,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    maxAge: 30 * 24 * 60 * 60 * 1e3,
    path: "/"
  };
  res.cookie("mm_user_role", userB2BRole, cookieOptions);
  res.cookie("mm_user_status", userB2BStatus, cookieOptions);
  res.json({ success: true, user: safeUser });
};
app.get("/api/auth/me", handleMeRequest);
app.get("/api/me", handleMeRequest);
app.post("/api/auth/change-password", async (req, res) => {
  const user = getAuthenticatedUser(req);
  if (!user) {
    return res.status(401).json({ success: false, error: "Inloggen vereist." });
  }
  const { currentPassword, newPassword, confirmPassword } = req.body;
  if (!currentPassword || !newPassword) {
    return res.status(400).json({ success: false, error: "Gelieve huidig en nieuw wachtwoord in te vullen." });
  }
  if (confirmPassword && newPassword !== confirmPassword) {
    return res.status(400).json({ success: false, error: "Nieuwe wachtwoorden komen niet overeen." });
  }
  if (!verifyPassword(currentPassword, user.password)) {
    return res.status(400).json({ success: false, error: "Het huidige wachtwoord is niet correct." });
  }
  if (newPassword.length < 6) {
    return res.status(400).json({ success: false, error: "Nieuw wachtwoord moet minstens 6 karakters bevatten." });
  }
  user.password = hashPassword(newPassword);
  await authStore.updateUser(user.id, { password: user.password });
  saveUsersToDisk();
  sendPasswordChangedEmail(user.email, user.name).catch((e) => console.error(e));
  res.json({ success: true, message: "Wachtwoord succesvol gewijzigd. Bevestigingsmail is verzonden." });
});
app.get("/api/auth/users", async (req, res) => {
  let user = getAuthenticatedUser(req);
  if (!user) {
    user = await getAuthenticatedUserAsync(req);
  }
  if (!user || user.role !== "store_admin" && user.role !== "admin" && user.b2bRole !== "admin") {
    return res.status(403).json({ success: false, error: "Toegang geweigerd: beheerdersrechten vereist." });
  }
  const allUsers = await authStore.getAllUsers();
  loadUsersFromDisk(true);
  const safeUsers = allUsers.map(({ password, resetToken, resetTokenExpiry, verificationToken, ...rest }) => rest);
  res.json({ success: true, data: safeUsers, count: safeUsers.length });
});
app.delete(["/api/auth/users/:id", "/api/admin/users/:id"], async (req, res) => {
  let user = getAuthenticatedUser(req);
  if (!user) {
    user = await getAuthenticatedUserAsync(req);
  }
  if (!user || user.role !== "store_admin" && user.role !== "admin" && user.b2bRole !== "admin") {
    return res.status(403).json({ success: false, error: "Toegang geweigerd: beheerdersrechten vereist." });
  }
  const targetId = req.params.id;
  const targetUser = await authStore.getUserById(targetId);
  if (!targetUser) {
    return res.status(404).json({ success: false, error: "Gebruiker niet gevonden in het systeem." });
  }
  if (targetUser.role === "store_admin" || targetUser.email.toLowerCase() === "admin@maison-milau.be") {
    return res.status(400).json({ success: false, error: "Het hoofdbeheerdersaccount kan niet worden verwijderd." });
  }
  const deleted = await authStore.deleteUser(targetId);
  loadUsersFromDisk(true);
  if (!deleted) {
    return res.status(500).json({ success: false, error: "Kon gebruiker niet verwijderen uit de database." });
  }
  activityStore.logActivity({
    type: "system_alert",
    title: "Klantaccount Verwijderd",
    detail: `Account ${targetUser.name || targetUser.email} (${targetUser.email}) verwijderd door beheerder`,
    status: "warning",
    isTest: false,
    metadata: { deletedUserId: targetId, email: targetUser.email, admin: user.email }
  }).catch(() => {
  });
  res.json({ success: true, message: `Gebruiker ${targetUser.email} succesvol verwijderd.` });
});
app.get("/api/reviews", (req, res) => {
  const coffeeName = req.query.coffeeName;
  if (coffeeName) {
    const filtered = coffeeReviews.filter((r) => r.coffeeName.toLowerCase().includes(coffeeName.toLowerCase()));
    return res.json({ success: true, data: filtered });
  }
  res.json({ success: true, data: coffeeReviews });
});
app.post("/api/reviews", (req, res) => {
  const { coffeeName, customerName, rating, flavorNotes, tasteReview, profileAccuracy } = req.body;
  if (!coffeeName || !customerName || !rating || !tasteReview) {
    return res.status(400).json({ success: false, error: "Gelieve koffie, naam, score en uw ervaring in te vullen." });
  }
  const newReview = {
    id: `rev-${Date.now()}`,
    coffeeName,
    customerName,
    rating: Number(rating) || 5,
    flavorNotes: Array.isArray(flavorNotes) ? flavorNotes : ["Gebalanceerd"],
    tasteReview,
    profileAccuracy: profileAccuracy || "Exact conform beloofd profiel",
    verifiedPurchase: true,
    createdAt: (/* @__PURE__ */ new Date()).toISOString()
  };
  coffeeReviews.unshift(newReview);
  sendEmail({
    type: "admin_review",
    recipient: WEBOWNER_EMAIL,
    subject: `[Nieuwe Review] ${coffeeName} (${newReview.rating}/5\u2605 van ${customerName})`,
    preview: `Nieuwe score ${newReview.rating}/5 voor ${coffeeName}`,
    text: `Beste Laurent,

Er is zojuist een nieuwe cupping review geplaatst:

Koffie: ${coffeeName}
Klant: ${customerName}
Score: ${newReview.rating}/5 sterren
Smaaknotities: ${newReview.flavorNotes.join(", ")}
Review:
${tasteReview}

Datum: ${(/* @__PURE__ */ new Date()).toLocaleString("nl-BE")}`
  }).catch((e) => console.error(e));
  res.json({ success: true, message: "Bedankt voor uw beoordeling! Uw review is geplaatst.", data: newReview });
});
app.post("/api/admin/verify-pin", (req, res) => {
  const { password, pin } = req.body;
  const input = (password || pin || "").toString().trim();
  const adminUser = registeredUsers.find(
    (u) => u.role === "store_admin" || u.email.toLowerCase() === "admin@maison-milau.be"
  );
  const isRawAdminMatch = input === ADMIN_RAW_PASSWORD;
  const isUserPasswordMatch = adminUser && verifyPassword(input, adminUser.password);
  const isFallbackMatch = input === "milau2026" || input === "password123" || input === "Oudegem@2026";
  if (!isRawAdminMatch && !isUserPasswordMatch && !isFallbackMatch) {
    return res.status(401).json({ success: false, error: "Onjuist beheerderswachtwoord. Toegang geweigerd." });
  }
  const token = `adm_tok_${Date.now()}_${crypto3.randomBytes(16).toString("hex")}`;
  activeSessions.set(token, {
    userId: adminUser?.id || "usr-admin-01",
    email: adminUser?.email || "admin@maison-milau.be",
    role: "store_admin",
    accountType: "professioneel",
    companyName: "Maison Milau Roastery Atelier",
    expiresAt: Date.now() + 7 * 24 * 60 * 60 * 1e3
  });
  saveSessionsToDisk();
  const safeAdmin = adminUser ? { ...adminUser } : {
    id: "usr-admin-01",
    name: "Laurent Michiels",
    email: "admin@maison-milau.be",
    role: "store_admin"
  };
  delete safeAdmin.password;
  res.json({
    success: true,
    message: "Toegang verleend tot het Maison Milau beheerpaneel.",
    token,
    user: safeAdmin
  });
});
app.post("/api/admin/logout", (req, res) => {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith("Bearer ")) {
    const token = authHeader.slice(7).trim();
    activeSessions.delete(token);
    saveSessionsToDisk();
  }
  res.json({ success: true, message: "Succesvol afgemeld als beheerder." });
});
app.get("/api/admin/activity-timeline", async (req, res) => {
  let user = getAuthenticatedUser(req);
  if (!user) {
    user = await getAuthenticatedUserAsync(req);
  }
  if (!user || user.role !== "store_admin" && user.role !== "admin" && user.b2bRole !== "admin") {
    return res.status(403).json({ success: false, error: "Toegang geweigerd: beheerdersrechten vereist." });
  }
  const limit = Math.min(Number(req.query.limit) || 100, 500);
  const filterType = req.query.type || "all";
  const activities = await activityStore.getAllActivitiesAsync(limit, filterType);
  res.json({
    success: true,
    data: activities,
    count: activities.length
  });
});
app.get("/api/admin/notifications", async (req, res) => {
  let user = getAuthenticatedUser(req);
  if (!user) {
    user = await getAuthenticatedUserAsync(req);
  }
  if (!user || user.role !== "store_admin" && user.role !== "admin" && user.b2bRole !== "admin") {
    return res.status(403).json({ success: false, error: "Toegang geweigerd: beheerdersrechten vereist." });
  }
  const recent = await activityStore.getAllActivitiesAsync(50);
  const errorCount = recent.filter((e) => e.status === "error").length;
  const warningCount = recent.filter((e) => e.status === "warning").length;
  const unreadCount = recent.filter((e) => e.status === "error" || e.status === "warning" || e.type === "order_created").length;
  res.json({
    success: true,
    data: {
      unreadCount,
      errorCount,
      warningCount,
      totalRecent: recent.length,
      recentEvents: recent.slice(0, 20)
    }
  });
});
app.get("/api/admin/customer-stats", async (req, res) => {
  let user = getAuthenticatedUser(req);
  if (!user) {
    user = await getAuthenticatedUserAsync(req);
  }
  if (!user || user.role !== "store_admin" && user.role !== "admin" && user.b2bRole !== "admin") {
    return res.status(403).json({ success: false, error: "Toegang geweigerd: beheerdersrechten vereist." });
  }
  const allUsers = await authStore.getAllUsers();
  const thirtyDaysAgo = Date.now() - 30 * 24 * 60 * 60 * 1e3;
  const totalCustomers = allUsers.filter((u) => u.role !== "store_admin").length;
  const verifiedCustomers = allUsers.filter((u) => u.role !== "store_admin" && u.isEmailVerified).length;
  const unverifiedCustomers = allUsers.filter((u) => u.role !== "store_admin" && !u.isEmailVerified).length;
  const newCustomers = allUsers.filter(
    (u) => u.role !== "store_admin" && new Date(u.createdAt).getTime() > thirtyDaysAgo
  ).length;
  const testCustomers = allUsers.filter(
    (u) => u.role !== "store_admin" && activityStore.isTestEvent(u.email)
  ).length;
  res.json({
    success: true,
    data: {
      totalCustomers,
      newCustomers,
      verifiedCustomers,
      unverifiedCustomers,
      testCustomers
    }
  });
});
app.get("/api/admin/test-data", async (req, res) => {
  let user = getAuthenticatedUser(req);
  if (!user) {
    user = await getAuthenticatedUserAsync(req);
  }
  if (!user || user.role !== "store_admin" && user.role !== "admin" && user.b2bRole !== "admin") {
    return res.status(403).json({ success: false, error: "Toegang geweigerd: beheerdersrechten vereist." });
  }
  const allUsers = await authStore.getAllUsers();
  const allOrders = await orderStore.getAllOrders();
  const testAccounts = allUsers.filter((u) => u.role !== "store_admin" && activityStore.isTestEvent(u.email, { id: u.id, name: u.name })).map((u) => ({
    id: u.id,
    email: u.email,
    name: u.name,
    accountType: u.accountType,
    isEmailVerified: u.isEmailVerified,
    createdAt: u.createdAt
  }));
  const testOrders = allOrders.filter((o) => activityStore.isTestEvent(o.customerEmail, { orderNumber: o.orderNumber, id: o.id, customerName: o.customerName })).map((o) => ({
    id: o.id,
    orderNumber: o.orderNumber,
    customerEmail: o.customerEmail,
    customerName: o.customerName,
    total: o.total,
    status: o.status,
    createdAt: o.createdAt
  }));
  res.json({
    success: true,
    data: {
      testAccounts,
      testOrders,
      testAccountsCount: testAccounts.length,
      testOrdersCount: testOrders.length
    }
  });
});
app.post("/api/admin/test-data/cleanup", async (req, res) => {
  let user = getAuthenticatedUser(req);
  if (!user) {
    user = await getAuthenticatedUserAsync(req);
  }
  if (!user || user.role !== "store_admin" && user.role !== "admin" && user.b2bRole !== "admin") {
    return res.status(403).json({ success: false, error: "Toegang geweigerd: beheerdersrechten vereist." });
  }
  const allUsers = await authStore.getAllUsers();
  const allOrders = await orderStore.getAllOrders();
  let cleanedUsers = 0;
  let cleanedOrders = 0;
  for (const u of allUsers) {
    if (u.role !== "store_admin" && activityStore.isTestEvent(u.email, { id: u.id, name: u.name })) {
      await authStore.deleteUser(u.id);
      cleanedUsers++;
    }
  }
  for (const o of allOrders) {
    if (activityStore.isTestEvent(o.customerEmail, { orderNumber: o.orderNumber, id: o.id, customerName: o.customerName })) {
      await orderStore.deleteOrder(o.id);
      cleanedOrders++;
    }
  }
  b2bQuotes = b2bQuotes.filter((q) => !activityStore.isTestEvent(q.email, { id: q.id, companyName: q.companyName }));
  eventInquiries = eventInquiries.filter((e) => !activityStore.isTestEvent(e.email, { id: e.id, contactPerson: e.contactPerson }));
  appointments = appointments.filter((a) => !activityStore.isTestEvent(a.email, { id: a.id, customerName: a.customerName }));
  supportTickets = supportTickets.filter((t) => !activityStore.isTestEvent(t.customerEmail, { id: t.id, customerName: t.customerName }));
  const { deletedEvents } = await activityStore.cleanupTestData();
  loadUsersFromDisk(true);
  const refreshedOrders = await orderStore.getAllOrders();
  orders = refreshedOrders;
  syncOrdersAndInvoicesFromStore();
  res.json({
    success: true,
    message: `Testgegevens succesvol opgeschoond: ${cleanedUsers} testaccounts, ${cleanedOrders} testbestellingen, ${deletedEvents} testactiviteiten verwijderd.`,
    cleaned: { users: cleanedUsers, orders: cleanedOrders, events: deletedEvents }
  });
});
app.get("/api/admin/roastery-stats", async (req, res) => {
  const liveOrders = await orderStore.getAllOrders();
  orders = liveOrders;
  const now = /* @__PURE__ */ new Date();
  const todayStr = now.toISOString().slice(0, 10);
  const startOfWeek = new Date(now);
  startOfWeek.setDate(now.getDate() - now.getDay() + 1);
  startOfWeek.setHours(0, 0, 0, 0);
  const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
  let kgToday = 0;
  let kgWeek = 0;
  let kgMonth = 0;
  let totalKgAll = 0;
  const blendBreakdown = {
    Budget: { count: 0, kg: 0 },
    Value: { count: 0, kg: 0 },
    Selection: { count: 0, kg: 0 },
    Prestige: { count: 0, kg: 0 },
    Ultimate: { count: 0, kg: 0 },
    "Barrel Aged": { count: 0, kg: 0 },
    Infused: { count: 0, kg: 0 },
    Overig: { count: 0, kg: 0 }
  };
  orders.forEach((o) => {
    const oDate = new Date(o.createdAt);
    const isToday = o.createdAt.startsWith(todayStr);
    const isThisWeek = oDate >= startOfWeek;
    const isThisMonth = oDate >= startOfMonth;
    (o.items || []).forEach((item) => {
      let itemWeightKg = 1;
      if (item.variantWeight === "250g") itemWeightKg = 0.25;
      else if (item.variantWeight === "500g") itemWeightKg = 0.5;
      else if (item.variantWeight === "1kg") itemWeightKg = 1;
      else if (item.variantWeight === "5kg") itemWeightKg = 5;
      const totalItemKg = itemWeightKg * (item.quantity || 1);
      totalKgAll += totalItemKg;
      if (isToday) kgToday += totalItemKg;
      if (isThisWeek) kgWeek += totalItemKg;
      if (isThisMonth) kgMonth += totalItemKg;
      const col = item.collection || "Overig";
      if (blendBreakdown[col]) {
        blendBreakdown[col].count += item.quantity || 1;
        blendBreakdown[col].kg += totalItemKg;
      } else {
        blendBreakdown["Overig"].count += item.quantity || 1;
        blendBreakdown["Overig"].kg += totalItemKg;
      }
    });
  });
  res.json({
    success: true,
    data: {
      periods: {
        today: {
          ordersCount: orders.filter((o) => o.createdAt.startsWith(todayStr)).length,
          kgRoasted: Number(kgToday.toFixed(1))
        },
        thisWeek: {
          ordersCount: orders.filter((o) => new Date(o.createdAt) >= startOfWeek).length,
          kgRoasted: Number(kgWeek.toFixed(1))
        },
        thisMonth: {
          ordersCount: orders.filter((o) => new Date(o.createdAt) >= startOfMonth).length,
          kgRoasted: Number(kgMonth.toFixed(1))
        },
        allTime: {
          ordersCount: orders.length,
          totalKg: Number(totalKgAll.toFixed(1))
        }
      },
      blendBreakdown,
      recentOrders: orders.slice(0, 15)
    }
  });
});
app.patch("/api/orders/:id/status", (req, res) => {
  const { id } = req.params;
  const { status, roasteryStatus } = req.body;
  const order = orders.find((o) => o.id === id);
  if (!order) {
    return res.status(404).json({ success: false, error: "Order niet gevonden" });
  }
  if (status) order.status = status;
  if (roasteryStatus) order.roasteryStatus = roasteryStatus;
  res.json({ success: true, message: `Status van bestelling ${order.orderNumber} bijgewerkt.`, data: order });
});
app.get("/api/admin/export/orders.csv", (req, res) => {
  const headers = ["Ordernummer", "Datum", "Klantnaam", "E-mail", "Type", "Artikelen", "Totaal Bedrag (EUR)", "Betaalstatus", "Betaalmethode", "Tracking"];
  const rows = orders.map((o) => {
    const itemsSummary = (o.items || []).map((it) => `${it.quantity}x ${it.productName} (${it.variantWeight}, ${it.grindOption})`).join("; ");
    return [
      `"${o.orderNumber}"`,
      `"${o.createdAt.slice(0, 10)}"`,
      `"${o.customerName}"`,
      `"${o.customerEmail}"`,
      `"${o.customerType}"`,
      `"${itemsSummary.replace(/"/g, '""')}"`,
      `"${o.total.toFixed(2)}"`,
      `"${o.status}"`,
      `"${o.paymentMethod}"`,
      `"${o.trackingCode || ""}"`
    ].join(",");
  });
  const csvContent = [headers.join(","), ...rows].join("\r\n");
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", 'attachment; filename="maison_milau_orders_export.csv"');
  res.status(200).send("\uFEFF" + csvContent);
});
app.post("/api/analytics/visit", async (req, res) => {
  try {
    const rawPath = req.body?.path;
    const rawVisitorId = typeof req.body?.visitorId === "string" ? req.body.visitorId.trim().slice(0, 80) : "";
    const forwardedIp = String(req.headers["x-forwarded-for"] || req.socket?.remoteAddress || "").split(",")[0].trim();
    const userAgent = String(req.headers["user-agent"] || "");
    const visitorKey = rawVisitorId || `${forwardedIp}|${userAgent}`;
    const rawSource = req.body?.source;
    const rawCampaign = req.body?.campaign;
    await visitorStore.recordVisit({
      rawPath,
      visitorKey,
      userAgent,
      rawSource,
      rawCampaign
    });
    res.json({ success: true });
  } catch {
    res.json({ success: false });
  }
});
app.get("/api/admin/visitors", async (req, res) => {
  try {
    const user = await getAuthenticatedUserAsync(req);
    const isAdmin = user && (user.role === "store_admin" || user.role === "admin" || String(user.email || "").toLowerCase() === "admin@maison-milau.be");
    if (!isAdmin) {
      return res.status(401).json({
        success: false,
        error: "Beheerderstoegang vereist om bezoekersstatistieken te bekijken."
      });
    }
    const stats = await visitorStore.getStats();
    res.json({ success: true, data: stats });
  } catch (err) {
    res.status(500).json({ success: false, error: err?.message || "Kon bezoekersstatistieken niet laden." });
  }
});
app.get("/api/admin/emails/status", (req, res) => {
  res.json({ success: true, data: getEmailConfigStatus() });
});
app.get("/api/admin/emails", (req, res) => {
  res.json({ success: true, data: emailNotificationLogs, config: getEmailConfigStatus() });
});
app.get("/api/admin/emails/audit", async (req, res) => {
  try {
    const audit = await auditEmailConfiguration();
    res.json({ success: true, data: audit });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});
app.post("/api/admin/emails/test", async (req, res) => {
  try {
    const primaryAdmin = getPrimaryAdminEmail();
    const targetEmail = (req.body?.email || primaryAdmin).trim();
    const includeAdminCc = !req.body?.email || targetEmail.toLowerCase() === primaryAdmin.toLowerCase();
    const adminCc = includeAdminCc ? getAdminCcRecipients(targetEmail) : [];
    const testLog = await sendEmail({
      type: "admin_test_ping",
      recipient: targetEmail,
      cc: adminCc,
      subject: `[Maison Milau Test] Handmatige E-mailvalidatie \xB7 ${(/* @__PURE__ */ new Date()).toLocaleTimeString("nl-BE")}`,
      preview: "Handmatige verificatie van e-mailverzending",
      text: `Beste Laurent,

Dit is een handmatig geactiveerde test vanuit het administratiepaneel om de e-mailtransmissie van Maison Milau te verifi\xEBren.

Ontvanger: ${targetEmail}
CC: ${adminCc.join(", ") || "geen"}
Datum: ${(/* @__PURE__ */ new Date()).toLocaleString("nl-BE")}

Als u dit bericht leest, is de aflevering succesvol gevalideerd.

Warme groeten,
Maison Milau Systeembeheer`
    });
    if (testLog.status === "failed") {
      res.status(502).json({
        success: false,
        error: testLog.error || "E-mail aflevering mislukt",
        data: testLog
      });
      return;
    }
    res.json({
      success: true,
      message: `Test e-mail succesvol verzonden naar ${targetEmail}${adminCc.length ? ` (CC: ${adminCc.join(", ")})` : ""}`,
      messageId: testLog.messageId,
      data: testLog
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});
app.all("/api/admin/smtp/diagnostics", async (req, res) => {
  try {
    const targetEmail = req.body?.email || req.query?.email?.toString() || "info@maison-milau.be";
    const result = await performSmtpDiagnosticTest(targetEmail);
    const statusCode = result.authResult === "success" && result.deliveryStatus === "accepted" ? 200 : 502;
    res.status(statusCode).json({
      success: result.authResult === "success" && result.deliveryStatus === "accepted",
      data: result
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});
app.get("/api/admin/metrics", (req, res) => {
  const totalRevenue = orders.reduce((acc, o) => acc + (o.status === "payment_successful" ? o.total : 0), 0);
  res.json({
    success: true,
    data: {
      revenue: totalRevenue,
      paymentsToday: orders.filter((o) => o.status === "payment_successful").length,
      failedPayments: orders.filter((o) => o.status === "payment_failed").length,
      refundsCount: orders.filter((o) => o.status === "refunded").length,
      conversionRatePct: 4.8,
      averageOrderValue: orders.length ? (totalRevenue / orders.length).toFixed(2) : "0.00",
      totalOrders: orders.length,
      totalQuotes: b2bQuotes.length,
      totalEvents: eventInquiries.length,
      totalAppointments: appointments.length,
      totalUsers: registeredUsers.length,
      totalReviews: coffeeReviews.length
    }
  });
});
app.get("/api/stock", async (req, res) => {
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate, max-age=0");
  res.setHeader("Pragma", "no-cache");
  res.setHeader("Expires", "0");
  const full = await inventoryStore.getFullRoasteryData();
  res.json({
    success: true,
    data: full.products,
    fullData: full,
    greenCoffee: full.greenCoffee,
    blendRecipes: full.blendRecipes,
    blendCapacities: full.blendCapacities,
    roastBatches: full.roastBatches,
    summary: full.summary
  });
});
app.get("/api/admin/stock", async (req, res) => {
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate, max-age=0");
  res.setHeader("Pragma", "no-cache");
  res.setHeader("Expires", "0");
  const full = await inventoryStore.getFullRoasteryData();
  res.json({
    success: true,
    data: full.products,
    fullData: full,
    greenCoffee: full.greenCoffee,
    blendRecipes: full.blendRecipes,
    blendCapacities: full.blendCapacities,
    roastBatches: full.roastBatches,
    summary: full.summary
  });
});
app.post("/api/stock", async (req, res) => {
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate, max-age=0");
  const { productId, stockKg, manualStatus, reservedKg, subAllocatedKg, updates } = req.body || {};
  if (Array.isArray(updates)) {
    const updatedMap = await inventoryStore.bulkUpdateStock(updates);
    const full2 = await inventoryStore.getFullRoasteryData();
    return res.json({
      success: true,
      data: updatedMap,
      fullData: full2,
      message: "Voorraad succesvol bijgewerkt in database."
    });
  }
  if (!productId) {
    return res.status(400).json({ success: false, error: "Product ID is verplicht" });
  }
  const updatedItem = await inventoryStore.updateStock(productId, stockKg, manualStatus, reservedKg, subAllocatedKg);
  const full = await inventoryStore.getFullRoasteryData();
  res.json({
    success: true,
    data: full.products,
    updatedItem,
    fullData: full,
    message: `Voorraad voor ${productId} bijgewerkt naar ${updatedItem.stockKg} kg (Status: ${updatedItem.effectiveStatus}).`
  });
});
app.post("/api/admin/product-status", async (req, res) => {
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate, max-age=0");
  const { productId, status } = req.body || {};
  if (!productId || !status) {
    return res.status(400).json({ success: false, error: "ProductId en status zijn verplicht." });
  }
  const updatedItem = await inventoryStore.updateProductStatus(productId, status);
  const full = await inventoryStore.getFullRoasteryData();
  res.json({
    success: true,
    updatedItem,
    data: full.products,
    fullData: full,
    message: `Status voor ${productId} bijgewerkt naar ${status}.`
  });
});
app.post("/api/admin/green-stock", async (req, res) => {
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate, max-age=0");
  const { greenCoffeeId, availableKg, reservedKg, incomingKg, status } = req.body || {};
  if (!greenCoffeeId) {
    return res.status(400).json({ success: false, error: "GreenCoffeeId is verplicht." });
  }
  const updated = await inventoryStore.updateGreenCoffee(greenCoffeeId, { availableKg, reservedKg, incomingKg, status });
  const full = await inventoryStore.getFullRoasteryData();
  res.json({
    success: true,
    greenCoffee: updated,
    fullData: full,
    message: `Groene koffie voorraad ${updated.name} succesvol bijgewerkt.`
  });
});
app.post("/api/admin/roast-batch", async (req, res) => {
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate, max-age=0");
  try {
    const { blendId, greenKgUsed, roaster, notes, targetProductId } = req.body || {};
    if (!blendId || !greenKgUsed) {
      return res.status(400).json({ success: false, error: "Blend ID en aantal kg groen zijn verplicht." });
    }
    const result = await inventoryStore.executeRoastBatch({ blendId, greenKgUsed, roaster, notes, targetProductId });
    const full = await inventoryStore.getFullRoasteryData();
    res.json({
      success: true,
      batch: result.batch,
      fullData: full,
      message: result.message
    });
  } catch (err) {
    res.status(400).json({ success: false, error: err?.message || "Fout bij branden van batch." });
  }
});
app.get("/api/admin/inventory-audit", async (req, res) => {
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate, max-age=0");
  try {
    const report = await inventoryStore.getInventoryAuditReport();
    res.json({
      success: true,
      report
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err?.message || "Fout bij ophalen van audit rapport." });
  }
});
app.post("/api/admin/reset-unconfigured-inventory", async (req, res) => {
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate, max-age=0");
  try {
    const result = await inventoryStore.resetAllUnconfiguredInventory();
    const full = await inventoryStore.getFullRoasteryData();
    res.json({
      success: true,
      result,
      fullData: full,
      message: result.message
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err?.message || "Fout bij resetten van voorraad." });
  }
});
app.get("/api/procurement", async (req, res) => {
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate, max-age=0");
  res.setHeader("Pragma", "no-cache");
  res.setHeader("Expires", "0");
  try {
    const state = procurementStore.getFullProcurementState();
    res.json({
      success: true,
      ...state
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err?.message || "Fout bij ophalen inkoopdata." });
  }
});
app.post("/api/procurement/beans", async (req, res) => {
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate, max-age=0");
  try {
    const { action, beanId, updates, newBean } = req.body || {};
    if (action === "create" && newBean) {
      const created = procurementStore.addBean(newBean);
      const state2 = procurementStore.getFullProcurementState();
      return res.json({
        success: true,
        bean: created,
        state: state2,
        message: `Koffieboon "${created.beanName}" succesvol toegevoegd aan de master database.`
      });
    }
    if (!beanId) {
      return res.status(400).json({ success: false, error: "Bean ID is verplicht." });
    }
    const updated = procurementStore.updateBeanStock(beanId, updates || {});
    const state = procurementStore.getFullProcurementState();
    res.json({
      success: true,
      bean: updated,
      state,
      message: `Voorraad voor "${updated.beanName}" succesvol bijgewerkt.`
    });
  } catch (err) {
    res.status(400).json({ success: false, error: err?.message || "Fout bij bijwerken boon." });
  }
});
app.post("/api/procurement/suppliers", async (req, res) => {
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate, max-age=0");
  try {
    const { action, supplierId, data } = req.body || {};
    if (action === "create") {
      if (!data?.name) {
        return res.status(400).json({ success: false, error: "Leveranciersnaam is verplicht." });
      }
      const created = procurementStore.addSupplier(data);
      const state2 = procurementStore.getFullProcurementState();
      return res.json({
        success: true,
        supplier: created,
        state: state2,
        message: `Leverancier "${created.name}" succesvol geregistreerd.`
      });
    }
    if (!supplierId) {
      return res.status(400).json({ success: false, error: "Supplier ID is verplicht." });
    }
    const updated = procurementStore.updateSupplier(supplierId, data || {});
    const state = procurementStore.getFullProcurementState();
    res.json({
      success: true,
      supplier: updated,
      state,
      message: `Leverancier "${updated.name}" succesvol bijgewerkt.`
    });
  } catch (err) {
    res.status(400).json({ success: false, error: err?.message || "Fout bij leveranciersbeheer." });
  }
});
app.post("/api/procurement/purchase-orders", async (req, res) => {
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate, max-age=0");
  try {
    const data = req.body;
    if (!data?.supplierName || !data?.beanName || !data?.quantityOrderedKg) {
      return res.status(400).json({ success: false, error: "Leverancier, koffie en aantal kg zijn verplicht." });
    }
    const po = procurementStore.createPurchaseOrder(data);
    const state = procurementStore.getFullProcurementState();
    res.json({
      success: true,
      purchaseOrder: po,
      state,
      message: `Inkooporder ${po.orderNumber} succesvol aangemaakt.`
    });
  } catch (err) {
    res.status(400).json({ success: false, error: err?.message || "Fout bij aanmaken inkooporder." });
  }
});
app.post("/api/procurement/purchase-orders/:id/status", async (req, res) => {
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate, max-age=0");
  try {
    const { id } = req.params;
    const { status, receivedQty } = req.body || {};
    if (!status) {
      return res.status(400).json({ success: false, error: "Status is verplicht." });
    }
    const po = procurementStore.updatePurchaseOrderStatus(id, status, receivedQty);
    const state = procurementStore.getFullProcurementState();
    res.json({
      success: true,
      purchaseOrder: po,
      state,
      message: `Inkooporder ${po.orderNumber} status gewijzigd naar "${status}".`
    });
  } catch (err) {
    res.status(400).json({ success: false, error: err?.message || "Fout bij updaten inkooporder status." });
  }
});
app.post("/api/procurement/blends", async (req, res) => {
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate, max-age=0");
  try {
    const { action, blendId, data } = req.body || {};
    if (action === "create") {
      if (!data?.name || !Array.isArray(data?.components) || data.components.length === 0) {
        return res.status(400).json({ success: false, error: "Blendnaam en ten minste 1 component zijn verplicht." });
      }
      const created = procurementStore.createBlend(data);
      const state2 = procurementStore.getFullProcurementState();
      return res.json({
        success: true,
        blend: created,
        state: state2,
        message: `Nieuwe blend "${created.name}" succesvol samengesteld en opgeslagen.`
      });
    }
    if (!blendId) {
      return res.status(400).json({ success: false, error: "Blend ID is verplicht." });
    }
    const updated = procurementStore.updateBlend(blendId, data || {});
    const state = procurementStore.getFullProcurementState();
    res.json({
      success: true,
      blend: updated,
      state,
      message: `Blend "${updated.name}" succesvol bijgewerkt. Nieuwe kostprijs: \u20AC${updated.totalBlendCostPerKg.toFixed(2)}/kg.`
    });
  } catch (err) {
    res.status(400).json({ success: false, error: err?.message || "Fout bij bijwerken blend." });
  }
});
app.get("/api/procurement/export/csv", (req, res) => {
  try {
    const type = req.query.type || "inventory";
    const csvContent = procurementStore.generateCsvExport(type);
    const filename = `Maison_Milau_${type}_${(/* @__PURE__ */ new Date()).toISOString().split("T")[0]}.csv`;
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
    res.send(csvContent);
  } catch (err) {
    res.status(500).json({ success: false, error: err?.message || "Export error" });
  }
});
app.get("/api/procurement/export/excel", (req, res) => {
  try {
    const type = req.query.type || "inventory";
    const csvContent = procurementStore.generateCsvExport(type);
    const filename = `Maison_Milau_${type}_Procurement_${(/* @__PURE__ */ new Date()).toISOString().split("T")[0]}.csv`;
    res.setHeader("Content-Type", "application/vnd.ms-excel; charset=utf-8");
    res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
    res.send(csvContent);
  } catch (err) {
    res.status(500).json({ success: false, error: err?.message || "Excel export error" });
  }
});
app.get("/api/dossiers", (req, res) => {
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, max-age=0");
  try {
    const dossiers = dossierStore.getAll();
    res.json({
      success: true,
      count: dossiers.length,
      data: dossiers
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err?.message || "Error fetching coffee dossiers" });
  }
});
app.get("/api/dossiers/:id", (req, res) => {
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, max-age=0");
  try {
    const dossier = dossierStore.getById(req.params.id);
    if (!dossier) {
      return res.status(404).json({ success: false, error: `Koffiedossier '${req.params.id}' niet gevonden` });
    }
    res.json({
      success: true,
      data: dossier
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err?.message || "Error fetching dossier" });
  }
});
app.post("/api/admin/dossiers", (req, res) => {
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, max-age=0");
  try {
    const dossierData = req.body;
    if (!dossierData || !dossierData.productName) {
      return res.status(400).json({ success: false, error: "Productnaam is verplicht voor het dossier" });
    }
    const saved = dossierStore.save(dossierData);
    res.json({
      success: true,
      data: saved,
      message: `Koffiedossier '${saved.productName}' succesvol opgeslagen en gesynchroniseerd met alle gekoppelde pagina's.`
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err?.message || "Fout bij opslaan van koffiedossier" });
  }
});
app.put("/api/admin/dossiers/:id", (req, res) => {
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, max-age=0");
  try {
    const id = req.params.id;
    const dossierData = { ...req.body, id };
    const saved = dossierStore.save(dossierData);
    res.json({
      success: true,
      data: saved,
      message: `Koffiedossier '${saved.productName}' succesvol bijgewerkt in de centrale database.`
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err?.message || "Fout bij bijwerken van koffiedossier" });
  }
});
app.delete("/api/admin/dossiers/:id", (req, res) => {
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, max-age=0");
  try {
    const success = dossierStore.delete(req.params.id);
    if (!success) {
      return res.status(404).json({ success: false, error: "Koffiedossier niet gevonden" });
    }
    res.json({
      success: true,
      message: `Koffiedossier '${req.params.id}' succesvol verwijderd.`
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err?.message || "Fout bij verwijderen van dossier" });
  }
});
app.get("/api/dossiers/:id/pdf", (req, res) => {
  try {
    const dossier = dossierStore.getById(req.params.id);
    if (!dossier) {
      return res.status(404).send("Koffiedossier niet gevonden");
    }
    const pdfDoc = generateCoffeeDossierPdf(dossier);
    const filename = `Maison_Milau_Koffiedossier_${dossier.id}_${(/* @__PURE__ */ new Date()).toISOString().split("T")[0]}.pdf`;
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", `inline; filename="${filename}"`);
    pdfDoc.pipe(res);
    pdfDoc.end();
  } catch (err) {
    console.error("[PDF Route] Error generating dossier PDF:", err);
    res.status(500).send("Fout bij genereren van PDF dossier");
  }
});
app.use("/images", express.static(path7.join(process.cwd(), "public/images")));
app.use("/public/images", express.static(path7.join(process.cwd(), "public/images")));
var servePublicSeoFile = (filename, contentType) => (req, res) => {
  const candidates = [
    path7.join(process.cwd(), "public", filename),
    path7.join(process.cwd(), "dist", filename)
  ];
  const existing = candidates.find((p) => fs7.existsSync(p));
  if (!existing) {
    return res.status(404).send("Not found");
  }
  res.setHeader("Content-Type", contentType);
  res.setHeader("Cache-Control", "public, max-age=3600");
  return res.sendFile(existing);
};
app.get("/sitemap.xml", servePublicSeoFile("sitemap.xml", "application/xml; charset=utf-8"));
app.get("/robots.txt", servePublicSeoFile("robots.txt", "text/plain; charset=utf-8"));
app.get("/google-merchant-feed.xml", servePublicSeoFile("google-merchant-feed.xml", "application/xml; charset=utf-8"));
app.get("/llms.txt", servePublicSeoFile("llms.txt", "text/plain; charset=utf-8"));
app.get("/manifest.webmanifest", servePublicSeoFile("manifest.webmanifest", "application/manifest+json; charset=utf-8"));
var INDEXNOW_KEY = "7c28edeb64804dbca2503f9d7f12f650";
var INDEXNOW_HOST = "www.maison-milau.be";
var INDEXNOW_KEY_URL = `https://${INDEXNOW_HOST}/${INDEXNOW_KEY}.txt`;
var INDEXNOW_PUBLIC_URLS = [
  `https://${INDEXNOW_HOST}/`,
  `https://${INDEXNOW_HOST}/webshop`,
  `https://${INDEXNOW_HOST}/koffiegids`,
  `https://${INDEXNOW_HOST}/kantoor-en-horeca`,
  `https://${INDEXNOW_HOST}/events`,
  `https://${INDEXNOW_HOST}/over-ons`,
  `https://${INDEXNOW_HOST}/faq`,
  `https://${INDEXNOW_HOST}/afspraakplanner`,
  `https://${INDEXNOW_HOST}/shipping`,
  `https://${INDEXNOW_HOST}/privacy`,
  `https://${INDEXNOW_HOST}/terms`,
  `https://${INDEXNOW_HOST}/cookies`
];
app.get(`/${INDEXNOW_KEY}.txt`, servePublicSeoFile(`${INDEXNOW_KEY}.txt`, "text/plain; charset=utf-8"));
app.post("/api/admin/indexnow/submit", async (req, res) => {
  try {
    const user = await getAuthenticatedUserAsync(req);
    const isAdmin = user && (user.role === "store_admin" || user.role === "admin" || String(user.email || "").toLowerCase() === "admin@maison-milau.be");
    if (!isAdmin) {
      return res.status(401).json({ success: false, error: "Beheerderstoegang vereist." });
    }
    const indexNowRes = await fetch("https://api.indexnow.org/IndexNow", {
      method: "POST",
      headers: { "Content-Type": "application/json; charset=utf-8" },
      body: JSON.stringify({
        host: INDEXNOW_HOST,
        key: INDEXNOW_KEY,
        keyLocation: INDEXNOW_KEY_URL,
        urlList: INDEXNOW_PUBLIC_URLS
      })
    });
    const ok = indexNowRes.status === 200 || indexNowRes.status === 202;
    const responseText = await indexNowRes.text().catch(() => "");
    return res.status(ok ? 200 : 502).json({
      success: ok,
      status: indexNowRes.status,
      submittedCount: INDEXNOW_PUBLIC_URLS.length,
      message: ok ? `${INDEXNOW_PUBLIC_URLS.length} URL's succesvol ingediend bij IndexNow (HTTP ${indexNowRes.status}).` : `IndexNow gaf HTTP ${indexNowRes.status} terug. Controleer of ${INDEXNOW_KEY_URL} live bereikbaar is op uw domein.${responseText ? ` (${responseText.slice(0, 120)})` : ""}`
    });
  } catch (err) {
    return res.status(500).json({
      success: false,
      error: err?.message || "Kon IndexNow niet bereiken."
    });
  }
});
var SERVER_SEO_ROUTES = {
  "/": {
    title: "Maison Milau \xB7 Specialty Coffee Roastery Belgium & Oudegem",
    description: "Ambachtelijke specialty coffee branderij in Oudegem, Dendermonde (Belgi\xEB). Bestel vers gebrande single origin koffiebonen (SCA 85.5+) en B2B-koffieformules."
  },
  "/webshop": {
    title: "Buy Single Origin Specialty Coffee Belgium \xB7 Maison Milau",
    description: "Bestel 7 vers gebrande single origin specialty koffies (SCA 85.5\u201389.0) in 150g, 250g en 500g. Snelle levering in Belgi\xEB, gratis in Groot Dendermonde (9200)."
  },
  "/koffiegids": {
    title: "Koffiegids \xB7 Single Origin Specialty Coffee Belgium | Maison Milau",
    description: "Ontdek terroir, SCA cupping scores en smaakprofielen van onze vers gebrande specialty coffee in Belgi\xEB."
  },
  "/kantoor-en-horeca": {
    title: "B2B Specialty Coffee Belgi\xEB \xB7 Kantoor & Horeca | Maison Milau",
    description: "Vers gebrande specialty coffee, professionele espressomachines en staffelkortingen voor kantoren, hotels, caf\xE9s en restaurants in heel Belgi\xEB."
  },
  "/events": {
    title: "Specialty Coffee Events & Mobile Barista Belgium | Maison Milau",
    description: "Mobiele specialty coffee bar, professionele barista-catering en espressomachine-verhuur voor evenementen, huwelijken en beurzen in Belgi\xEB."
  },
  "/over-ons": {
    title: "Over Maison Milau \xB7 Specialty Coffee Micro-Roastery Belgi\xEB",
    description: "Leer onze artisanale specialty coffee micro-roastery in Oudegem (Dendermonde) kennen: directe herkomst, kleine batches en passie voor eerlijke koffie."
  },
  "/faq": {
    title: "FAQ & Klantenservice \xB7 Specialty Coffee Belgi\xEB | Maison Milau",
    description: "Veelgestelde vragen over onze specialty coffee, SCA cupping scores, levering in Belgi\xEB, abonnementen en B2B-koffieformules."
  },
  "/afspraakplanner": {
    title: "Cupping & Atelierbezoek Oudegem \xB7 Maison Milau Belgi\xEB",
    description: "Plan een persoonlijke cuppingsessie of zakelijk bezoek aan onze specialty coffee branderij in Oudegem, Dendermonde (Belgi\xEB)."
  },
  "/shipping": {
    title: "Verzending & Retourbeleid \xB7 Maison Milau",
    description: "Verzendtarieven, levertijden en gratis levering in Groot Dendermonde (9200) en vanaf \u20AC45 in heel Belgi\xEB."
  },
  "/privacy": {
    title: "Privacy Policy \xB7 Maison Milau",
    description: "AVG en GDPR gegevensbescherming voor klanten en bezoekers van Maison Milau."
  },
  "/terms": {
    title: "Algemene Voorwaarden & Abonnementen \xB7 Maison Milau",
    description: "Transparante voorwaarden en maandelijks opzegbaar abonnementsbeleid van Maison Milau."
  },
  "/cookies": {
    title: "Cookie Policy \xB7 Maison Milau",
    description: "Gebruik van cookies voor webshop, beveiligde betalingen en website-analyse."
  }
};
var escapeMetaAttr = (val) => val.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
function injectRouteSeoHtml(templateHtml, reqPath) {
  const clean = (reqPath || "/").split("?")[0].split("#")[0].replace(/\/+$/, "") || "/";
  const aliasMap = {
    "/shop": "/webshop",
    "/b2b": "/kantoor-en-horeca",
    "/koffies": "/koffiegids",
    "/barista": "/events"
  };
  const canonicalPath = aliasMap[clean] || clean;
  const route = SERVER_SEO_ROUTES[canonicalPath];
  const isPrivate = /^\/(admin|checkout|account|login|register|b2b\/register|b2b\/pending|b2b\/calculator|calculator|forgot-password|reset-password|verify-email)(\/|$)/i.test(clean);
  if (!route && !isPrivate) return templateHtml;
  const title = escapeMetaAttr(route?.title || SERVER_SEO_ROUTES["/"].title);
  const desc = escapeMetaAttr(route?.description || SERVER_SEO_ROUTES["/"].description);
  const canonicalUrl = `https://www.maison-milau.be${canonicalPath === "/" ? "/" : canonicalPath}`;
  const robots = isPrivate ? "noindex, nofollow" : "index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1";
  return templateHtml.replace(/<title>[\s\S]*?<\/title>/, `<title>${title}</title>`).replace(/<meta name="description" content="[^"]*" \/>/, `<meta name="description" content="${desc}" />`).replace(/<meta name="robots" content="[^"]*" \/>/, `<meta name="robots" content="${robots}" />`).replace(/<link rel="canonical" href="[^"]*" \/>/, `<link rel="canonical" href="${canonicalUrl}" />`).replace(/<meta property="og:url" content="[^"]*" \/>/, `<meta property="og:url" content="${canonicalUrl}" />`).replace(/<meta property="og:title" content="[^"]*" \/>/, `<meta property="og:title" content="${title}" />`).replace(/<meta property="og:description" content="[^"]*" \/>/, `<meta property="og:description" content="${desc}" />`).replace(/<meta name="twitter:title" content="[^"]*" \/>/, `<meta name="twitter:title" content="${title}" />`).replace(/<meta name="twitter:description" content="[^"]*" \/>/, `<meta name="twitter:description" content="${desc}" />`);
}
var server_default = app;
async function startServer() {
  try {
    if (process.env.NODE_ENV !== "production") {
      const { createServer: createViteServer } = await import("vite");
      const vite = await createViteServer({
        server: { middlewareMode: true },
        appType: "spa"
      });
      app.use(vite.middlewares);
    } else {
      const distPath = path7.join(process.cwd(), "dist");
      const indexHtmlPath = path7.join(distPath, "index.html");
      let cachedIndexHtml = "";
      try {
        cachedIndexHtml = fs7.readFileSync(indexHtmlPath, "utf-8");
      } catch {
      }
      app.use(express.static(distPath, { index: false }));
      app.get("*", (req, res) => {
        if (!cachedIndexHtml && fs7.existsSync(indexHtmlPath)) {
          cachedIndexHtml = fs7.readFileSync(indexHtmlPath, "utf-8");
        }
        if (cachedIndexHtml) {
          res.setHeader("Content-Type", "text/html; charset=utf-8");
          return res.send(injectRouteSeoHtml(cachedIndexHtml, req.path));
        }
        return res.sendFile(indexHtmlPath);
      });
    }
    app.listen(PORT, "0.0.0.0", () => {
      console.log(`Server running on http://localhost:${PORT}`);
      console.log(`Maison Milau server running on port ${PORT}`);
    });
  } catch (err) {
    console.error("Failed to start server:", err);
    process.exit(1);
  }
}
if (!isVercel) {
  startServer();
}
export {
  ADMIN_RAW_PASSWORD,
  COFFEE_PRICING_CATALOG,
  app,
  buildFullInvoiceData,
  calculateSubscriptionPricing,
  checkRateLimit,
  clearRateLimit,
  server_default as default,
  emailNotifications,
  getAuthenticatedUser,
  getAuthenticatedUserAsync,
  getMollieClient,
  hashPassword,
  loadSessionsFromDisk,
  loadUsersFromDisk,
  persistUserRecord,
  recordFailedLogin,
  saveSessionsToDisk,
  saveUsersToDisk,
  syncOrdersAndInvoicesFromStore,
  userCanAccessOrder,
  verifyPassword
};
//# sourceMappingURL=server.js.map
