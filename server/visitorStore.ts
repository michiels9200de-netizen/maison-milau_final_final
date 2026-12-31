import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import pg from 'pg';

const { Pool } = pg;

export interface VisitorPeriodStats {
  views: number;
  uniqueVisitors: number;
}

export interface DailyVisitorPoint {
  date: string; // YYYY-MM-DD
  label: string; // dd/mm
  views: number;
  uniqueVisitors: number;
}

export interface TopPageStat {
  path: string;
  views: number;
  share: number; // 0..100
}

export interface TrafficSourceStat {
  source: string;
  label: string;
  visits: number;
  share: number; // 0..100
}

export interface CampaignStat {
  campaign: string;
  source: string;
  label: string;
  visits: number;
}

export interface VisitorStatsSummary {
  today: VisitorPeriodStats;
  last7Days: VisitorPeriodStats;
  last30Days: VisitorPeriodStats;
  allTime: VisitorPeriodStats;
  dailyTrend: DailyVisitorPoint[];
  topPages: TopPageStat[];
  trafficSources: TrafficSourceStat[];
  topCampaigns: CampaignStat[];
  trackingSince: string | null;
}

const VALID_TRAFFIC_SOURCES = new Set([
  'google_ads',
  'google_gbp',
  'google_organic',
  'social',
  'campaign',
  'referral',
  'direct',
]);

const TRAFFIC_SOURCE_LABELS: Record<string, string> = {
  google_ads: 'Google Ads',
  google_gbp: 'Google Bedrijfsprofiel',
  google_organic: 'Google Zoeken (Organisch)',
  social: 'Social media',
  campaign: 'Overige campagnes',
  referral: 'Verwijzingen',
  direct: 'Direct bezoek',
};

function normalizeSource(raw: unknown): string {
  if (typeof raw !== 'string') return 'direct';
  const clean = raw.trim().toLowerCase();
  return VALID_TRAFFIC_SOURCES.has(clean) ? clean : 'direct';
}

function normalizeCampaign(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9._\-\/]/g, '')
    .slice(0, 64);
}

const isVercelRuntime = Boolean(
  process.env.VERCEL ||
  process.env.VERCEL === '1' ||
  process.env.NOW_REGION ||
  process.env.AWS_LAMBDA_FUNCTION_NAME ||
  process.env.LAMBDA_TASK_ROOT ||
  (process.env.NEXT_RUNTIME === 'nodejs' && process.env.NODE_ENV === 'production')
);

const BOT_UA_PATTERN = /bot|crawl|spider|slurp|mediapartners|bingpreview|lighthouse|headless|uptime|curl|wget|python-requests/i;
const TRACKING_SALT = process.env.SESSION_SECRET || process.env.ADMIN_PASSWORD || 'maison-milau-analytics-salt-v1';

function getBrusselsDateKey(date = new Date()): string {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Europe/Brussels',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(date);
  } catch {
    return date.toISOString().slice(0, 10);
  }
}

function getDateKeysBack(days: number): string[] {
  const keys: string[] = [];
  const now = new Date();
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(now.getTime() - i * 86400000);
    keys.push(getBrusselsDateKey(d));
  }
  return keys;
}

function formatDayLabel(dateKey: string): string {
  const parts = dateKey.split('-');
  if (parts.length !== 3) return dateKey;
  return `${parts[2]}/${parts[1]}`;
}

function normalizePath(rawPath: unknown): string | null {
  if (typeof rawPath !== 'string') return null;
  let clean = rawPath.split('?')[0].split('#')[0].trim().toLowerCase();
  if (!clean.startsWith('/')) clean = `/${clean}`;
  if (clean.length > 1 && clean.endsWith('/')) clean = clean.slice(0, -1);
  if (clean.length > 120) clean = clean.slice(0, 120);
  if (
    clean.startsWith('/admin') ||
    clean.startsWith('/api') ||
    clean.startsWith('/assets') ||
    clean.startsWith('/images') ||
    /\.(png|jpg|jpeg|webp|svg|ico|css|js|map|json|xml|txt)$/i.test(clean)
  ) {
    return null;
  }
  return clean || '/';
}

export function hashVisitorIdentifier(rawIdentifier: string, scopeKey = 'all'): string {
  return crypto
    .createHash('sha256')
    .update(`${TRACKING_SALT}:${scopeKey}:${rawIdentifier}`)
    .digest('hex')
    .slice(0, 32);
}

export class VisitorStore {
  private mode: 'postgres' | 'sqlite' = 'sqlite';
  private pgPool: pg.Pool | null = null;
  private sqliteDb: DatabaseSync | null = null;
  private initialized = false;
  private initPromise: Promise<void> | null = null;

  constructor() {
    const dbUrl = process.env.DATABASE_URL || process.env.POSTGRES_URL;
    if (dbUrl && (dbUrl.startsWith('postgres://') || dbUrl.startsWith('postgresql://'))) {
      try {
        let cleanDbUrl = dbUrl;
        try {
          const parsedUrl = new URL(dbUrl);
          parsedUrl.searchParams.delete('sslmode');
          parsedUrl.searchParams.delete('ssl');
          cleanDbUrl = parsedUrl.toString();
        } catch {}

        this.pgPool = new Pool({
          connectionString: cleanDbUrl,
          ssl: cleanDbUrl.includes('localhost') ? false : { rejectUnauthorized: false },
          max: 3,
          idleTimeoutMillis: 30000,
          connectionTimeoutMillis: 10000,
        });
        this.mode = 'postgres';
      } catch (err: any) {
        console.warn('[VISITOR_STORE] PostgreSQL init failed, using SQLite:', err?.message || err);
        this.initSqlite();
      }
    } else {
      this.initSqlite();
    }
  }

  private initSqlite(): void {
    this.mode = 'sqlite';
    const dbPath = isVercelRuntime
      ? path.join('/tmp', 'maison_milau_visitors.sqlite')
      : path.join(process.cwd(), 'data', 'maison_milau_visitors.sqlite');

    const dir = path.dirname(dbPath);
    if (!fs.existsSync(dir)) {
      try {
        fs.mkdirSync(dir, { recursive: true });
      } catch {}
    }

    this.sqliteDb = new DatabaseSync(dbPath);
    this.sqliteDb.exec('PRAGMA journal_mode = WAL;');
    this.sqliteDb.exec('PRAGMA synchronous = NORMAL;');
  }

  public async init(): Promise<void> {
    if (this.initialized) return;
    if (this.initPromise) return this.initPromise;

    this.initPromise = (async () => {
      try {
        if (this.mode === 'postgres' && this.pgPool) {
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
      } catch (err: any) {
        console.error('[VISITOR_STORE] Initialization error:', err?.message || err);
        if (this.mode === 'postgres') {
          this.pgPool = null;
          this.initSqlite();
          this.initPromise = null;
          return this.init();
        }
      }
    })();

    return this.initPromise;
  }

  public async recordVisit(options: {
    rawPath: unknown;
    visitorKey: string;
    userAgent?: string;
    rawSource?: unknown;
    rawCampaign?: unknown;
  }): Promise<boolean> {
    const cleanPath = normalizePath(options.rawPath);
    if (!cleanPath) return false;
    if (options.userAgent && BOT_UA_PATTERN.test(options.userAgent)) return false;

    await this.init();

    const dateKey = getBrusselsDateKey();
    const dailyHash = hashVisitorIdentifier(options.visitorKey, dateKey);
    const allTimeHash = hashVisitorIdentifier(options.visitorKey, 'global');
    const cleanSource = normalizeSource(options.rawSource);
    const cleanCampaign = normalizeCampaign(options.rawCampaign);

    try {
      if (this.mode === 'postgres' && this.pgPool) {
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
          'INSERT OR IGNORE INTO visitor_daily_uniques (date_key, visitor_hash) VALUES (?, ?)'
        );
        const res = insertUnique.run(dateKey, dailyHash);
        const isNewDailyUnique = Number(res.changes || 0) > 0;

        this.sqliteDb
          .prepare('INSERT OR IGNORE INTO visitor_all_time_uniques (visitor_hash, first_seen) VALUES (?, ?)')
          .run(allTimeHash, dateKey);

        this.sqliteDb
          .prepare(
            `INSERT INTO visitor_daily (date_key, views, unique_visitors)
             VALUES (?, 1, ?)
             ON CONFLICT(date_key) DO UPDATE SET
               views = views + 1,
               unique_visitors = unique_visitors + excluded.unique_visitors`
          )
          .run(dateKey, isNewDailyUnique ? 1 : 0);

        this.sqliteDb
          .prepare(
            `INSERT INTO visitor_pages (path, views)
             VALUES (?, 1)
             ON CONFLICT(path) DO UPDATE SET views = views + 1`
          )
          .run(cleanPath);

        if (isNewDailyUnique) {
          this.sqliteDb
            .prepare(
              `INSERT INTO visitor_sources (source, visits)
               VALUES (?, 1)
               ON CONFLICT(source) DO UPDATE SET visits = visits + 1`
            )
            .run(cleanSource);
          if (cleanCampaign) {
            this.sqliteDb
              .prepare(
                `INSERT INTO visitor_campaigns (campaign, source, visits)
                 VALUES (?, ?, 1)
                 ON CONFLICT(campaign, source) DO UPDATE SET visits = visits + 1`
              )
              .run(cleanCampaign, cleanSource);
          }
        }
        return true;
      }
    } catch (err: any) {
      console.error('[VISITOR_STORE] Failed to record visit:', err?.message || err);
    }

    return false;
  }

  public async getStats(): Promise<VisitorStatsSummary> {
    await this.init();

    const todayKey = getBrusselsDateKey();
    const last7Keys = new Set(getDateKeysBack(7));
    const last30Keys = new Set(getDateKeysBack(30));
    const trendKeys = getDateKeysBack(14);

    let dailyRows: Array<{ date_key: string; views: number; unique_visitors: number }> = [];
    let pageRows: Array<{ path: string; views: number }> = [];
    let sourceRows: Array<{ source: string; visits: number }> = [];
    let campaignRows: Array<{ campaign: string; source: string; visits: number }> = [];
    let allTimeUniqueCount = 0;

    try {
      if (this.mode === 'postgres' && this.pgPool) {
        const [dRes, pRes, uRes, sRes, cRes] = await Promise.all([
          this.pgPool.query('SELECT date_key, views, unique_visitors FROM public.visitor_daily ORDER BY date_key ASC'),
          this.pgPool.query('SELECT path, views FROM public.visitor_pages ORDER BY views DESC LIMIT 8'),
          this.pgPool.query('SELECT COUNT(*)::int AS cnt FROM public.visitor_all_time_uniques'),
          this.pgPool.query('SELECT source, visits FROM public.visitor_sources ORDER BY visits DESC LIMIT 10'),
          this.pgPool.query('SELECT campaign, source, visits FROM public.visitor_campaigns ORDER BY visits DESC LIMIT 8'),
        ]);
        dailyRows = dRes.rows.map((r: any) => ({
          date_key: String(r.date_key),
          views: Number(r.views) || 0,
          unique_visitors: Number(r.unique_visitors) || 0,
        }));
        pageRows = pRes.rows.map((r: any) => ({
          path: String(r.path),
          views: Number(r.views) || 0,
        }));
        sourceRows = sRes.rows.map((r: any) => ({
          source: String(r.source),
          visits: Number(r.visits) || 0,
        }));
        campaignRows = cRes.rows.map((r: any) => ({
          campaign: String(r.campaign),
          source: String(r.source),
          visits: Number(r.visits) || 0,
        }));
        allTimeUniqueCount = Number(uRes.rows[0]?.cnt) || 0;
      } else if (this.sqliteDb) {
        dailyRows = (
          this.sqliteDb
            .prepare('SELECT date_key, views, unique_visitors FROM visitor_daily ORDER BY date_key ASC')
            .all() as any[]
        ).map((r) => ({
          date_key: String(r.date_key),
          views: Number(r.views) || 0,
          unique_visitors: Number(r.unique_visitors) || 0,
        }));
        pageRows = (
          this.sqliteDb
            .prepare('SELECT path, views FROM visitor_pages ORDER BY views DESC LIMIT 8')
            .all() as any[]
        ).map((r) => ({
          path: String(r.path),
          views: Number(r.views) || 0,
        }));
        sourceRows = (
          this.sqliteDb
            .prepare('SELECT source, visits FROM visitor_sources ORDER BY visits DESC LIMIT 10')
            .all() as any[]
        ).map((r) => ({
          source: String(r.source),
          visits: Number(r.visits) || 0,
        }));
        campaignRows = (
          this.sqliteDb
            .prepare('SELECT campaign, source, visits FROM visitor_campaigns ORDER BY visits DESC LIMIT 8')
            .all() as any[]
        ).map((r) => ({
          campaign: String(r.campaign),
          source: String(r.source),
          visits: Number(r.visits) || 0,
        }));
        const uRow = this.sqliteDb.prepare('SELECT COUNT(*) AS cnt FROM visitor_all_time_uniques').get() as any;
        allTimeUniqueCount = Number(uRow?.cnt) || 0;
      }
    } catch (err: any) {
      console.error('[VISITOR_STORE] Failed to read stats:', err?.message || err);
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

    const dailyTrend: DailyVisitorPoint[] = trendKeys.map((key) => {
      const r = dailyMap.get(key);
      return {
        date: key,
        label: formatDayLabel(key),
        views: r?.views || 0,
        uniqueVisitors: r?.unique_visitors || 0,
      };
    });

    const totalPageViewsForShare = pageRows.reduce((acc, r) => acc + r.views, 0) || 1;
    const topPages: TopPageStat[] = pageRows.map((r) => ({
      path: r.path,
      views: r.views,
      share: Math.round((r.views / totalPageViewsForShare) * 100),
    }));

    const totalSourceVisits = sourceRows.reduce((acc, r) => acc + r.visits, 0) || 1;
    const trafficSources: TrafficSourceStat[] = sourceRows.map((r) => ({
      source: r.source,
      label: TRAFFIC_SOURCE_LABELS[r.source] || r.source,
      visits: r.visits,
      share: Math.round((r.visits / totalSourceVisits) * 100),
    }));

    const topCampaigns: CampaignStat[] = campaignRows.map((r) => ({
      campaign: r.campaign,
      source: r.source,
      label: TRAFFIC_SOURCE_LABELS[r.source] || r.source,
      visits: r.visits,
    }));

    return {
      today: {
        views: todayRow?.views || 0,
        uniqueVisitors: todayRow?.unique_visitors || 0,
      },
      last7Days: {
        views: last7Views,
        uniqueVisitors: last7Uniques,
      },
      last30Days: {
        views: last30Views,
        uniqueVisitors: last30Uniques,
      },
      allTime: {
        views: allTimeViews,
        uniqueVisitors: allTimeUniqueCount,
      },
      dailyTrend,
      topPages,
      trafficSources,
      topCampaigns,
      trackingSince: dailyRows.length > 0 ? dailyRows[0].date_key : null,
    };
  }
}

export const visitorStore = new VisitorStore();
