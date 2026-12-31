// Lightweight GA4 (G-X8KS3MQK5V) & privacy-friendly campaign attribution utilities

export const GA_MEASUREMENT_ID = 'G-X8KS3MQK5V';

declare global {
  interface Window {
    gtag?: (...args: any[]) => void;
    dataLayer?: any[];
  }
}

export type TrafficSourceKey =
  | 'google_ads'
  | 'google_gbp'
  | 'google_organic'
  | 'social'
  | 'campaign'
  | 'referral'
  | 'direct';

export interface SessionAttribution {
  source: TrafficSourceKey;
  campaign: string;
  referrerHost: string;
}

const ATTRIBUTION_STORAGE_KEY = 'mm_session_attribution_v1';
const PURCHASE_DEDUP_PREFIX = 'mm_ga_purchase_sent_';

function safeGtag(...args: any[]): void {
  try {
    if (typeof window !== 'undefined' && typeof window.gtag === 'function') {
      window.gtag(...args);
    }
  } catch {
    // never let analytics break user flows
  }
}

function sanitizeCampaignLabel(raw: string | null): string {
  if (!raw) return '';
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9._\-\s/]/g, '')
    .replace(/\s+/g, '-')
    .slice(0, 64);
}

/**
 * Classifies the incoming session once and persists it in sessionStorage
 * so multi-page journeys stay attributed to the original Google Ad / GBP / Organic click.
 */
export function getSessionAttribution(): SessionAttribution {
  if (typeof window === 'undefined') {
    return { source: 'direct', campaign: '', referrerHost: '' };
  }

  try {
    const params = new URLSearchParams(window.location.search);
    const hasClickId = Boolean(
      params.get('gclid') || params.get('gbraid') || params.get('wbraid')
    );
    const utmSource = (params.get('utm_source') || '').trim().toLowerCase();
    const utmMedium = (params.get('utm_medium') || '').trim().toLowerCase();
    const utmCampaign = sanitizeCampaignLabel(params.get('utm_campaign'));
    const hasExplicitParams = Boolean(hasClickId || utmSource || utmMedium || utmCampaign);

    // Reuse existing attribution if visitor navigates internally without new UTM/gclid params
    if (!hasExplicitParams) {
      const existingRaw = sessionStorage.getItem(ATTRIBUTION_STORAGE_KEY);
      if (existingRaw) {
        const parsed = JSON.parse(existingRaw) as SessionAttribution;
        if (parsed && parsed.source) {
          return parsed;
        }
      }
    }

    let referrerHost = '';
    try {
      if (document.referrer) {
        const refUrl = new URL(document.referrer);
        if (refUrl.hostname && refUrl.hostname !== window.location.hostname) {
          referrerHost = refUrl.hostname.replace(/^www\./, '').toLowerCase();
        }
      }
    } catch {
      referrerHost = '';
    }

    let source: TrafficSourceKey = 'direct';
    let campaign = utmCampaign;

    const isPaidMedium = ['cpc', 'ppc', 'paid', 'paid_search', 'pmax', 'display', 'ads', 'ad'].includes(utmMedium);
    const isGbpMarker =
      utmCampaign.includes('gbp') ||
      utmCampaign.includes('business') ||
      utmCampaign.includes('bedrijfsprofiel') ||
      utmCampaign.includes('maps') ||
      utmSource === 'gbp' ||
      utmSource === 'google_maps' ||
      utmSource === 'google-business';

    if (hasClickId || (utmSource.includes('google') && isPaidMedium) || (isPaidMedium && !utmSource)) {
      source = 'google_ads';
      if (!campaign) campaign = 'google-ads';
    } else if (isGbpMarker || referrerHost.startsWith('maps.google.') || (referrerHost.includes('google.') && document.referrer.includes('/maps'))) {
      source = 'google_gbp';
      if (!campaign) campaign = 'google-bedrijfsprofiel';
    } else if (
      ['instagram', 'facebook', 'fb', 'ig', 'tiktok', 'linkedin', 'pinterest', 'meta'].some((s) =>
        utmSource.includes(s) || referrerHost.includes(s)
      )
    ) {
      source = 'social';
      if (!campaign && utmSource) campaign = sanitizeCampaignLabel(utmSource);
    } else if (referrerHost.includes('google.')) {
      source = 'google_organic';
    } else if (utmSource || utmCampaign) {
      source = 'campaign';
      if (!campaign && utmSource) campaign = sanitizeCampaignLabel(utmSource);
    } else if (referrerHost) {
      source = 'referral';
      if (!campaign) campaign = sanitizeCampaignLabel(referrerHost);
    } else {
      source = 'direct';
    }

    const attribution: SessionAttribution = { source, campaign, referrerHost };
    sessionStorage.setItem(ATTRIBUTION_STORAGE_KEY, JSON.stringify(attribution));
    return attribution;
  } catch {
    return { source: 'direct', campaign: '', referrerHost: '' };
  }
}

export function trackPageView(path: string, title?: string): void {
  if (!path || path.startsWith('/admin')) return;
  safeGtag('event', 'page_view', {
    send_to: GA_MEASUREMENT_ID,
    page_path: path,
    page_title: title || (typeof document !== 'undefined' ? document.title : ''),
    page_location: typeof window !== 'undefined' ? window.location.href : undefined,
  });
}

export function trackAddToCart(item: {
  productId: string;
  productName: string;
  variantWeight?: string;
  unitPrice: number;
  quantity: number;
  purchaseType?: string;
}): void {
  const value = Math.round(item.unitPrice * item.quantity * 100) / 100;
  safeGtag('event', 'add_to_cart', {
    currency: 'EUR',
    value,
    items: [
      {
        item_id: item.productId,
        item_name: item.productName,
        item_variant: item.variantWeight || undefined,
        item_category: item.purchaseType === 'abonnement' ? 'Subscription' : 'Specialty Coffee',
        price: item.unitPrice,
        quantity: item.quantity,
      },
    ],
  });
}

export function trackBeginCheckout(
  items: Array<{
    productId: string;
    productName: string;
    variantWeight?: string;
    unitPrice: number;
    quantity: number;
  }>,
  value: number,
  coupon?: string | null
): void {
  safeGtag('event', 'begin_checkout', {
    currency: 'EUR',
    value: Math.round(value * 100) / 100,
    coupon: coupon || undefined,
    items: items.map((item) => ({
      item_id: item.productId,
      item_name: item.productName,
      item_variant: item.variantWeight || undefined,
      price: item.unitPrice,
      quantity: item.quantity,
    })),
  });
}

export function trackPurchase(order: {
  id: string;
  total: number;
  shippingCost?: number;
  vatAmount?: number;
  discountCode?: string;
  items?: Array<{
    productId?: string;
    productName?: string;
    variantWeight?: string;
    unitPrice?: number;
    quantity?: number;
  }>;
}): void {
  if (!order?.id) return;
  try {
    const dedupKey = `${PURCHASE_DEDUP_PREFIX}${order.id}`;
    if (sessionStorage.getItem(dedupKey) === '1') return;
    sessionStorage.setItem(dedupKey, '1');
  } catch {
    // proceed even if storage unavailable
  }

  safeGtag('event', 'purchase', {
    transaction_id: order.id,
    currency: 'EUR',
    value: Math.round((Number(order.total) || 0) * 100) / 100,
    shipping: Math.round((Number(order.shippingCost) || 0) * 100) / 100,
    tax: Math.round((Number(order.vatAmount) || 0) * 100) / 100,
    coupon: order.discountCode || undefined,
    items: (order.items || []).map((item) => ({
      item_id: item.productId || 'unknown',
      item_name: item.productName || 'Specialty Coffee',
      item_variant: item.variantWeight || undefined,
      price: Number(item.unitPrice) || 0,
      quantity: Number(item.quantity) || 1,
    })),
  });
}

export function trackGenerateLead(
  leadType: 'b2b_quote' | 'event_quote' | 'appointment',
  details?: { value?: number; label?: string }
): void {
  safeGtag('event', 'generate_lead', {
    currency: 'EUR',
    value: details?.value ? Math.round(details.value * 100) / 100 : undefined,
    lead_type: leadType,
    lead_label: details?.label || undefined,
  });
}

export function trackContactClick(method: 'whatsapp' | 'phone' | 'email' | 'maps'): void {
  safeGtag('event', 'contact', {
    method,
    event_category: 'engagement',
  });
}
