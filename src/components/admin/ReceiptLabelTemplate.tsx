import React from 'react';
import { Order, CartItem, Product } from '../../types';
import { getCoffeeDossier } from '../../data/coffeeDiscoveryHelpers';
import { SHOP_PRODUCTS } from '../../data/shopData';
import { CONFIG } from '../../config';
import { buildCode128BSvg } from '../../utils/barcode128';

export type ReceiptLabelFormat =
  | 'shipping_100x150mm'
  | 'coffee_80x80mm'
  // Legacy aliases retained for backwards compatibility
  | 'label_100x150mm'
  | 'thermal_80mm';

export type CanonicalLabelFormat = 'shipping_100x150mm' | 'coffee_80x80mm';

export type ShippingServiceLevel = 'AUTO' | 'STANDARD' | 'PRIOR' | 'LOCAL';

export function normalizeLabelFormat(format?: ReceiptLabelFormat | string): CanonicalLabelFormat {
  if (format === 'shipping_100x150mm' || format === 'label_100x150mm') {
    return 'shipping_100x150mm';
  }
  return 'coffee_80x80mm';
}

const ROASTERY_PHONE_DISPLAY = '+32 467 77 37 66';
const ROASTERY_STREET = CONFIG.atelierAddress.street; // Jef Scheirsstraat 29
const ROASTERY_CITY = CONFIG.atelierAddress.city; // 9200 Oudegem (Dendermonde)
const ROASTERY_COUNTRY = CONFIG.atelierAddress.country; // België
const ROASTERY_ADDRESS_LINE = `${ROASTERY_STREET}, ${ROASTERY_CITY}, ${ROASTERY_COUNTRY}`;
const ROASTERY_VAT = `BTW ${CONFIG.vatNumber}`; // BTW BE 1041.542.844
const ROASTERY_EMAIL = CONFIG.supportEmail; // info@maison-milau.be
const ROASTERY_WEBSITE = 'www.maison-milau.be';

const EU_COUNTRY_CODES = new Set([
  'AT', 'BE', 'BG', 'CY', 'CZ', 'DE', 'DK', 'EE', 'ES', 'FI', 'FR', 'GR', 'HR',
  'HU', 'IE', 'IT', 'LT', 'LU', 'LV', 'MT', 'NL', 'PL', 'PT', 'RO', 'SE', 'SI', 'SK',
]);

interface CountryMeta {
  iso: string;
  intlLabel: string;
}

function resolveCountryMeta(countryInput?: string): CountryMeta {
  const raw = (countryInput || 'België').trim();
  const c = raw.toLowerCase();

  if (c === 'be' || c.includes('belg')) return { iso: 'BE', intlLabel: 'BELGIUM / BELGIË' };
  if (c === 'nl' || c.includes('nederl') || c.includes('netherl') || c.includes('holland'))
    return { iso: 'NL', intlLabel: 'NETHERLANDS / NEDERLAND' };
  if (c === 'fr' || c.includes('frank') || c.includes('franc'))
    return { iso: 'FR', intlLabel: 'FRANCE' };
  if (c === 'de' || c.includes('duits') || c.includes('german') || c.includes('deutsch'))
    return { iso: 'DE', intlLabel: 'GERMANY / DUITSLAND' };
  if (c === 'lu' || c.includes('luxem')) return { iso: 'LU', intlLabel: 'LUXEMBOURG' };
  if (c === 'gb' || c === 'uk' || c.includes('verenigd konink') || c.includes('united king') || c.includes('engeland'))
    return { iso: 'GB', intlLabel: 'UNITED KINGDOM' };
  if (c === 'es' || c.includes('span') || c.includes('spain')) return { iso: 'ES', intlLabel: 'SPAIN / SPANJE' };
  if (c === 'it' || c.includes('ital')) return { iso: 'IT', intlLabel: 'ITALY / ITALIË' };
  if (c === 'pt' || c.includes('portug')) return { iso: 'PT', intlLabel: 'PORTUGAL' };
  if (c === 'at' || c.includes('oostenr') || c.includes('austr')) return { iso: 'AT', intlLabel: 'AUSTRIA / OOSTENRIJK' };
  if (c === 'ch' || c.includes('zwits') || c.includes('switz') || c.includes('schweiz'))
    return { iso: 'CH', intlLabel: 'SWITZERLAND / ZWITSERLAND' };
  if (c === 'dk' || c.includes('denem') || c.includes('denm')) return { iso: 'DK', intlLabel: 'DENMARK' };
  if (c === 'se' || c.includes('zwed') || c.includes('swed')) return { iso: 'SE', intlLabel: 'SWEDEN' };
  if (c === 'no' || c.includes('noor') || c.includes('norw')) return { iso: 'NO', intlLabel: 'NORWAY' };
  if (c === 'ie' || c.includes('ierl') || c.includes('irel')) return { iso: 'IE', intlLabel: 'IRELAND' };
  if (c === 'pl' || c.includes('polen') || c.includes('polan')) return { iso: 'PL', intlLabel: 'POLAND' };
  if (c === 'us' || c === 'usa' || c.includes('verenigde staten') || c.includes('united states'))
    return { iso: 'US', intlLabel: 'UNITED STATES' };
  if (c === 'ca' || c.includes('canad')) return { iso: 'CA', intlLabel: 'CANADA' };

  const letters = raw.replace(/[^a-zA-Z]/g, '').toUpperCase();
  const iso = letters.length === 2 ? letters : letters.slice(0, 2) || 'BE';
  return { iso, intlLabel: raw.toUpperCase() };
}

export interface ReceiptLabelData {
  orderNumber: string;
  orderDate: string;
  customerName: string;
  showDedication?: boolean;
  customerEmail?: string;
  productName: string;
  dossierSummary?: string;
  origin?: string;
  varietal?: string;
  processingMethod?: string;
  roastLevel?: string;
  brewAdvice?: string;
  legalProductName: string;
  ingredientsText: string;
  allergensText: string;
  storageText: string;
  grindOption: string;
  weight: string;
  weightDisplay: string;
  roastDate: string;
  roastDateDisplay: string;
  lotNumber: string;
  bestBefore: string;
  bestBeforeDisplay: string;
  flavourNotes?: string[];
  scaScore?: string;
  invoiceNumber?: string;
  qrUrl?: string;
  roasteryName: string;
  roasteryAddress: string;
  roasteryVat: string;
  roasteryPhone?: string;
  roasteryEmail?: string;
  roasteryWebsite?: string;
  customNotes?: string;
}

export interface ShippingLabelItemSummary {
  productName: string;
  weight: string;
  grindOption: string;
  quantity: number;
}

export interface ShippingLabelData {
  orderNumber: string;
  invoiceNumber: string;
  orderDateShort: string;
  trackingCode?: string;
  barcodeValue: string;
  // Sender (Maison Milau)
  senderName: string;
  senderStreet: string;
  senderPostalCode: string;
  senderCity: string;
  senderCountry: string;
  senderCountryIso: string;
  senderPhone: string;
  senderEmail: string;
  senderVat: string;
  senderWebsite: string;
  // Recipient (UPU international standard)
  recipientName: string;
  recipientCompany?: string;
  recipientStreet: string;
  recipientPostalCode: string;
  recipientCity: string;
  recipientCountry: string;
  recipientCountryIso: string;
  recipientCountryIntl: string;
  recipientPhone?: string;
  recipientEmail?: string;
  // Service & Parcel info
  serviceLevel: ShippingServiceLevel;
  serviceBadge: string;
  routingBanner: string;
  isLocalFreeDelivery: boolean;
  isInternational: boolean;
  isNonEu: boolean;
  coliLabel: string;
  totalItemsCount: number;
  netWeightLabel: string;
  grossWeightLabel: string;
  items: ShippingLabelItemSummary[];
  deliveryNote?: string;
  qrUrl: string;
}

function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function getLogoAbsoluteUrl(): string {
  const origin =
    typeof window !== 'undefined' ? window.location.origin : 'https://www.maison-milau.be';
  return `${origin}/images/logo-header.png`;
}

function formatDateBE(isoDate?: string): string {
  if (!isoDate) return '';
  const match = isoDate.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (match) {
    return `${match[3]}/${match[2]}/${match[1]}`;
  }
  const d = new Date(isoDate);
  if (!isNaN(d.getTime())) {
    const dd = String(d.getDate()).padStart(2, '0');
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const yyyy = d.getFullYear();
    return `${dd}/${mm}/${yyyy}`;
  }
  return isoDate;
}

function parseWeightToGrams(weightLabel?: string): number {
  if (!weightLabel) return 250;
  const raw = weightLabel.toLowerCase().replace(',', '.').trim();
  if (raw.includes('cap')) return 60;
  const kgMatch = raw.match(/(\d+(?:\.\d+)?)\s*kg/);
  if (kgMatch) return Math.round(parseFloat(kgMatch[1]) * 1000);
  const gMatch = raw.match(/(\d+(?:\.\d+)?)\s*g/);
  if (gMatch) return Math.round(parseFloat(gMatch[1]));
  const num = parseFloat(raw);
  return Number.isFinite(num) && num > 0 ? Math.round(num) : 250;
}

function formatLegalWeight(weightLabel?: string): string {
  const raw = (weightLabel || '250g').trim();
  if (raw.toLowerCase().includes('cap')) return raw;
  const gMatch = raw.match(/^(\d+(?:[.,]\d+)?)\s*g$/i);
  if (gMatch) return `${gMatch[1]} g ℮`;
  const kgMatch = raw.match(/^(\d+(?:[.,]\d+)?)\s*kg$/i);
  if (kgMatch) return `${kgMatch[1]} kg ℮`;
  return `${raw} ℮`;
}

function formatWeightKgOrG(grams: number): string {
  if (grams >= 1000) {
    const kg = grams / 1000;
    return `${kg.toFixed(kg % 1 === 0 ? 1 : 2).replace('.', ',')} kg`;
  }
  return `${grams} g`;
}

function buildInvoiceQrUrl(invoiceNumber: string): string {
  const originUrl =
    typeof window !== 'undefined' ? window.location.origin : 'https://www.maison-milau.be';
  return `${originUrl}/api/invoices/${encodeURIComponent(invoiceNumber)}/pdf`;
}

// Strict pure monochrome black & white QR code for thermal printers
function buildQrImgUrl(url: string, size = 180): string {
  const encoded = encodeURIComponent(url);
  return `https://api.qrserver.com/v1/create-qr-code/?size=${size}x${size}&data=${encoded}&bgcolor=FFFFFF&color=000000&margin=0&format=svg`;
}

function formatOrderNumber(order: Partial<Order>): string {
  return (
    order?.orderNumber ||
    (order?.id ? `ORD-${order.id.slice(0, 8).toUpperCase()}` : 'ORD-2027-PREVIEW')
  );
}

function formatInvoiceNumber(order: Partial<Order>, orderNumber: string): string {
  return (
    order?.invoiceId ||
    (order as { invoiceNumber?: string })?.invoiceNumber ||
    `INV-${orderNumber.replace(/[^0-9]/g, '') || '2027'}`
  );
}

function findMatchingShopProduct(item?: Partial<CartItem> | null): Product | undefined {
  if (!item) return undefined;
  const rawId = (item.productId || '').trim();
  const cleanId = rawId.replace(/^prod-/, '');
  const byId = SHOP_PRODUCTS.find(
    (p) => p.id === rawId || p.id === cleanId || p.catalogSlug === rawId || p.catalogSlug === cleanId
  );
  if (byId) return byId;

  const nameLower = (item.productName || '').toLowerCase();
  if (!nameLower) return undefined;

  const bySku = SHOP_PRODUCTS.find((p) => nameLower.includes(p.sku.toLowerCase()));
  if (bySku) return bySku;

  const originKeywords = [
    { key: 'rwanda', id: 'so-rwanda-muyongwe' },
    { key: 'muyongwe', id: 'so-rwanda-muyongwe' },
    { key: 'ethiopi', id: 'so-ethiopia-sidamo-shentawene' },
    { key: 'sidamo', id: 'so-ethiopia-sidamo-shentawene' },
    { key: 'shentawene', id: 'so-ethiopia-sidamo-shentawene' },
    { key: 'thailand', id: 'so-thailand-khun-lao' },
    { key: 'khun lao', id: 'so-thailand-khun-lao' },
    { key: 'uganda', id: 'so-uganda-zombo-jukia' },
    { key: 'oeganda', id: 'so-uganda-zombo-jukia' },
    { key: 'zombo', id: 'so-uganda-zombo-jukia' },
    { key: 'indonesi', id: 'so-indonesia-frinsa' },
    { key: 'frinsa', id: 'so-indonesia-frinsa' },
    { key: 'kenya', id: 'so-kenya-murue-kavutiri' },
    { key: 'kenia', id: 'so-kenya-murue-kavutiri' },
    { key: 'kavutiri', id: 'so-kenya-murue-kavutiri' },
    { key: 'colombia', id: 'so-colombia-pink-bourbon' },
    { key: 'pink bourbon', id: 'so-colombia-pink-bourbon' },
  ];

  const match = originKeywords.find((k) => nameLower.includes(k.key));
  if (match) {
    return SHOP_PRODUCTS.find((p) => p.id === match.id);
  }
  return undefined;
}

function getLegalProductName(grindOption: string): string {
  const g = grindOption.toLowerCase();
  if (g.includes('cap')) return 'Gebrande en gemalen koffie in capsules';
  if (g.includes('bonen')) return 'Gebrande koffiebonen';
  return 'Gemalen gebrande koffie';
}

function shortenText(text: string | undefined, maxChars: number): string {
  if (!text) return '';
  const cleaned = text.replace(/\s+/g, ' ').trim();
  if (cleaned.length <= maxChars) return cleaned;
  const cut = cleaned.slice(0, maxChars);
  const lastSpace = cut.lastIndexOf(' ');
  return `${(lastSpace > maxChars * 0.6 ? cut.slice(0, lastSpace) : cut).replace(/[,;:.–-]+$/, '')}…`;
}

function cleanScaDisplay(score?: string): string {
  if (!score) return '';
  return score.replace(/\(SCA\)/gi, '').replace(/PTS/gi, '').trim();
}

/**
 * Resolves personalized 80x80 mm (8x8 cm) coffee bag label data with FULL dossier description,
 * origin/processing/varietal metadata, HACCP traceability, and EU 1169/2011 / FAVV compliance.
 */
export function resolveReceiptData(
  order: Partial<Order>,
  item?: Partial<CartItem>,
  overrides?: Partial<ReceiptLabelData>
): ReceiptLabelData {
  const today = new Date();
  const todayIso = today.toISOString().slice(0, 10);
  const todayDigits = todayIso.replace(/-/g, '');

  const orderNumber = formatOrderNumber(order);
  const orderDate = order?.createdAt
    ? new Date(order.createdAt).toLocaleDateString('nl-BE', {
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
      })
    : new Date().toLocaleDateString('nl-BE', {
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
      });

  const customerName =
    overrides?.customerName !== undefined
      ? overrides.customerName
      : order?.customerName || 'Koffieliefhebber';
  const customerEmail = overrides?.customerEmail ?? order?.customerEmail;
  const invoiceNumber = formatInvoiceNumber(order, orderNumber);

  const fallbackItem = order?.items && order.items.length > 0 ? order.items[0] : null;
  const effectiveItem = item || fallbackItem;

  const productName =
    overrides?.productName !== undefined
      ? overrides.productName
      : effectiveItem?.productName || 'Maison Milau Specialty Roast';
  const weight = overrides?.weight || effectiveItem?.variantWeight || '250g';
  const grindOption = overrides?.grindOption || effectiveItem?.grindOption || 'Volle bonen';

  const matchedProduct = findMatchingShopProduct(effectiveItem);
  const productId = effectiveItem?.productId || matchedProduct?.id || '';
  const cleanId = productId.replace(/^prod-/, '');
  const dossier =
    getCoffeeDossier(cleanId) ||
    getCoffeeDossier(productId) ||
    (matchedProduct?.catalogSlug ? getCoffeeDossier(matchedProduct.catalogSlug) : undefined);

  const coffeeCode =
    (matchedProduct?.sku?.split('-').pop() ||
      productName
        .replace(/^(milau|maison milau)\s*/i, '')
        .slice(0, 4)
        .toUpperCase()
        .replace(/[^A-Z0-9]/g, '')) ||
    'MLU';

  const orderAny = order as Record<string, unknown>;
  const itemAny = (effectiveItem || {}) as Record<string, unknown>;

  const resolvedRoastDate =
    overrides?.roastDate ||
    (itemAny.roast_date as string) ||
    (itemAny.roastDate as string) ||
    (orderAny?.roast_date as string) ||
    (orderAny?.roastDate as string) ||
    todayIso;

  const resolvedLotNumber =
    overrides?.lotNumber !== undefined
      ? overrides.lotNumber
      : (itemAny.lot_number as string) ||
        (itemAny.lotNumber as string) ||
        (orderAny?.lot_number as string) ||
        (orderAny?.lotNumber as string) ||
        (orderAny?.batchNumber as string) ||
        `LOT-${todayDigits}-${coffeeCode}`;

  // Best before: 6 months after roast date (EU 1169/2011)
  let bestBefore = '';
  try {
    const rDate = new Date(resolvedRoastDate);
    if (!isNaN(rDate.getTime())) {
      rDate.setMonth(rDate.getMonth() + 6);
      bestBefore = rDate.toISOString().slice(0, 10);
    } else {
      bestBefore = 'Zie branddatum (+6M)';
    }
  } catch {
    bestBefore = '6 maanden na branddatum';
  }

  const origin =
    overrides?.origin ||
    matchedProduct?.originRegion ||
    dossier?.originStory ||
    'Single Origin Specialty Arabica';

  const varietal =
    overrides?.varietal ||
    matchedProduct?.variety ||
    dossier?.varietyInfo ||
    '100% Arabica';

  const processingMethod =
    overrides?.processingMethod ||
    matchedProduct?.processingMethod ||
    'Ambachtelijk gebrand';

  // Full rich description from product dossier instead of tiny teaser
  const rawDossierSummary =
    overrides?.dossierSummary !== undefined
      ? overrides.dossierSummary
      : matchedProduct?.description ||
        dossier?.story ||
        matchedProduct?.shortDescription ||
        'Zorgvuldig geselecteerde specialty koffie van hoge kwaliteit, met aandacht voor herkomst, terroir en smaakbalans. In kleine batches vers gebrand in ons atelier te Oudegem.';

  const rawNotes =
    overrides?.flavourNotes && overrides.flavourNotes.length > 0
      ? overrides.flavourNotes
      : matchedProduct?.tastingNotes && matchedProduct.tastingNotes.length > 0
        ? matchedProduct.tastingNotes
        : dossier?.signatureCharacteristics && dossier.signatureCharacteristics.length > 0
          ? dossier.signatureCharacteristics
          : ['Chocolade', 'Karamel', 'Geroosterde noot'];

  const scaRaw =
    overrides?.scaScore ||
    matchedProduct?.scaScore ||
    matchedProduct?.cuppingScore ||
    (dossier as { scaScore?: string })?.scaScore ||
    '';
  const scaScore = cleanScaDisplay(scaRaw);

  const brewAdvice =
    overrides?.brewAdvice ||
    (dossier?.brewingAdvice
      ? `${dossier.brewingAdvice.recommendedMethod} · ${dossier.brewingAdvice.temperature} · ${dossier.brewingAdvice.ratio.split('/')[0].trim()}`
      : 'Filter / Espresso · 92–94 °C');

  const isInfusedWithAlmond = productName.toLowerCase().includes('amandel');
  const allergensText = isInfusedWithAlmond
    ? 'Bevat sporen van noten (amandel).'
    : 'Geen allergenen.';

  const ingredientsText = isInfusedWithAlmond
    ? 'Ingred.: koffie (Coffea arabica), natuurlijk amandelaroma.'
    : 'Ingred.: 100% arabica.';

  const storageText = 'Koel, droog & donker; sluit na opening.';

  const legalProductName = getLegalProductName(grindOption);
  const roastLevel = overrides?.roastLevel || 'Ambachtelijke Branding';
  const qrUrl = overrides?.qrUrl || buildInvoiceQrUrl(invoiceNumber);

  return {
    orderNumber,
    orderDate,
    customerName,
    showDedication: overrides?.showDedication !== undefined ? overrides.showDedication : true,
    customerEmail,
    productName,
    dossierSummary: rawDossierSummary,
    origin,
    varietal,
    processingMethod,
    roastLevel,
    brewAdvice,
    legalProductName,
    ingredientsText,
    allergensText,
    storageText,
    grindOption,
    weight,
    weightDisplay: formatLegalWeight(weight),
    roastDate: resolvedRoastDate,
    roastDateDisplay: formatDateBE(resolvedRoastDate),
    lotNumber: resolvedLotNumber,
    bestBefore,
    bestBeforeDisplay: formatDateBE(bestBefore),
    flavourNotes: rawNotes.slice(0, 4),
    scaScore,
    invoiceNumber,
    qrUrl,
    roasteryName: 'MAISON MILAU',
    roasteryAddress: ROASTERY_ADDRESS_LINE,
    roasteryVat: ROASTERY_VAT,
    roasteryPhone: ROASTERY_PHONE_DISPLAY,
    roasteryEmail: ROASTERY_EMAIL,
    roasteryWebsite: ROASTERY_WEBSITE,
    customNotes: overrides?.customNotes,
  };
}

/**
 * Resolves international-standard shipping box label data (100x150 mm / 4x6 in).
 */
export function resolveShippingLabelData(
  order: Partial<Order>,
  overrides?: Partial<ShippingLabelData>
): ShippingLabelData {
  const orderNumber = formatOrderNumber(order);
  const invoiceNumber = formatInvoiceNumber(order, orderNumber);
  const orderDateShort = order?.createdAt
    ? new Date(order.createdAt).toLocaleDateString('nl-BE', {
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      })
    : new Date().toLocaleDateString('nl-BE', {
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      });

  const addr = order?.shippingAddress || order?.billingAddress;
  const addrAny = (addr || {}) as Record<string, unknown>;
  const orderAny = (order || {}) as Record<string, unknown>;

  const rawStreet = (addr?.street || '').trim();
  const houseNumber = String(addrAny.houseNumber || addrAny.number || '').trim();
  const recipientStreet =
    overrides?.recipientStreet ??
    ([rawStreet, houseNumber].filter(Boolean).join(' ').trim() || 'Adres nog aan te vullen');

  const recipientPostalCode = (overrides?.recipientPostalCode ?? (addr?.postalCode || '')).trim();
  const recipientCity = (overrides?.recipientCity ?? (addr?.city || '')).trim();
  const recipientCountry = (overrides?.recipientCountry ?? (addr?.country || 'België')).trim();
  const countryMeta = resolveCountryMeta(recipientCountry);

  const recipientPhone =
    overrides?.recipientPhone ??
    String(orderAny.customerPhone || orderAny.phone || addrAny.phone || '').trim();

  const isLocalFreeDelivery =
    countryMeta.iso === 'BE' &&
    (recipientPostalCode.startsWith('9200') ||
      recipientCity.toLowerCase().includes('dendermonde') ||
      recipientCity.toLowerCase().includes('oudegem'));

  const isInternational = countryMeta.iso !== 'BE';
  const isNonEu = !EU_COUNTRY_CODES.has(countryMeta.iso);

  const serviceLevel: ShippingServiceLevel = overrides?.serviceLevel || 'AUTO';
  const serviceBadge =
    serviceLevel === 'PRIOR'
      ? 'PRIOR'
      : serviceLevel === 'LOCAL'
        ? 'LOCAL'
        : serviceLevel === 'STANDARD'
          ? 'STANDARD'
          : isLocalFreeDelivery
            ? 'LOCAL'
            : isInternational
              ? isNonEu
                ? 'INTL / CUSTOMS'
                : 'INTL EU'
              : 'DOMESTIC';

  const routingBanner =
    overrides?.routingBanner ||
    (isLocalFreeDelivery
      ? 'GRATIS LOKALE LEVERING · GROOT DENDERMONDE (9200)'
      : isNonEu
        ? `INTL PARCEL · NON-EU (${countryMeta.iso}) · CN22/HS 0901.21`
        : isInternational
          ? `INTERNATIONAL PARCEL · EU (${countryMeta.iso})`
          : order?.shippingCost === 0
            ? 'DOMESTIC PARCEL · BE · FREE SHIPPING'
            : 'DOMESTIC PARCEL · BE · STANDARD');

  const items: ShippingLabelItemSummary[] =
    overrides?.items ||
    (order?.items && order.items.length > 0
      ? order.items.map((itm) => ({
          productName: itm.productName || 'Maison Milau Koffie',
          weight: itm.variantWeight || '250g',
          grindOption: itm.grindOption || 'Volle bonen',
          quantity: Math.max(1, Number(itm.quantity) || 1),
        }))
      : [
          {
            productName: 'Maison Milau Specialty Roast',
            weight: '250g',
            grindOption: 'Volle bonen',
            quantity: 1,
          },
        ]);

  const totalItemsCount = items.reduce((sum, itm) => sum + itm.quantity, 0);
  const netGrams = items.reduce(
    (sum, itm) => sum + parseWeightToGrams(itm.weight) * itm.quantity,
    0
  );
  // Standard corrugated shipping box tare weight estimate (~150g small box + buffer)
  const tareGrams = totalItemsCount >= 4 ? 250 : 150;
  const grossGrams = netGrams + tareGrams;

  const trackingCode = (overrides?.trackingCode ?? order?.trackingCode ?? '').trim() || undefined;
  const barcodeValue = trackingCode || orderNumber;

  return {
    orderNumber,
    invoiceNumber,
    orderDateShort,
    trackingCode,
    barcodeValue,
    senderName: 'MAISON MILAU',
    senderStreet: ROASTERY_STREET,
    senderPostalCode: '9200',
    senderCity: 'Oudegem (Dendermonde)',
    senderCountry: ROASTERY_COUNTRY,
    senderCountryIso: 'BE',
    senderPhone: ROASTERY_PHONE_DISPLAY,
    senderEmail: ROASTERY_EMAIL,
    senderVat: ROASTERY_VAT,
    senderWebsite: ROASTERY_WEBSITE,
    recipientName: overrides?.recipientName ?? (order?.customerName || 'Klant'),
    recipientCompany: overrides?.recipientCompany ?? order?.companyName,
    recipientStreet,
    recipientPostalCode,
    recipientCity,
    recipientCountry,
    recipientCountryIso: countryMeta.iso,
    recipientCountryIntl: countryMeta.intlLabel,
    recipientPhone: recipientPhone || undefined,
    recipientEmail: overrides?.recipientEmail ?? order?.customerEmail,
    serviceLevel,
    serviceBadge,
    routingBanner,
    isLocalFreeDelivery,
    isInternational,
    isNonEu,
    coliLabel: overrides?.coliLabel || '1/1',
    totalItemsCount,
    netWeightLabel: formatWeightKgOrG(netGrams),
    grossWeightLabel: overrides?.grossWeightLabel || formatWeightKgOrG(grossGrams),
    items,
    deliveryNote: overrides?.deliveryNote,
    qrUrl: overrides?.qrUrl || buildInvoiceQrUrl(invoiceNumber),
  };
}

/**
 * ISO 780 standard monochrome vector handling symbols (pure #000000 strokes).
 */
const ISO_HANDLING_ICONS_HTML = `
  <div class="ship-icons" title="ISO 780 behandelingspictogrammen">
    <!-- Keep Dry (Umbrella) -->
    <svg viewBox="0 0 24 24" class="ship-ico" fill="none" stroke="#000000" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
      <path d="M12 3v1.5"/>
      <path d="M4 12a8 8 0 0 1 16 0Z"/>
      <path d="M12 12v6.5a2 2 0 0 1-4 0"/>
    </svg>
    <!-- This Way Up (Double Arrows) -->
    <svg viewBox="0 0 24 24" class="ship-ico" fill="none" stroke="#000000" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
      <path d="M8 17V6m0 0-3 3m3-3 3 3"/>
      <path d="M16 17V6m0 0-3 3m3-3 3 3"/>
      <path d="M4 20h16"/>
    </svg>
    <!-- Fragile / Handle With Care -->
    <svg viewBox="0 0 24 24" class="ship-ico" fill="none" stroke="#000000" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
      <path d="M7 4h10l-1 6a4 4 0 0 1-8 0L7 4Z"/>
      <path d="M12 14v6"/>
      <path d="M8.5 20h7"/>
    </svg>
  </div>`;

function normalizeForMatch(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/ethiopie/g, 'ethiopia')
    .replace(/kenia/g, 'kenya')
    .replace(/oeganda/g, 'uganda')
    .replace(/indonesie/g, 'indonesia')
    .replace(/colombie/g, 'colombia');
}

function phraseCoveredInText(phrase: string, haystackNorm: string): boolean {
  const norm = normalizeForMatch(phrase).replace(/\([^)]*\)/g, '').trim();
  if (!norm) return true;
  if (haystackNorm.includes(norm)) return true;
  // Also match core word (e.g. "zwarte bes (cassis)" -> "zwarte bes", "rijpe aardbei" -> "aardbei")
  const tokens = norm
    .split(/[\s,;/–-]+/)
    .filter((t) => t.length >= 4 && !['rijpe', 'donkere', 'witte', 'zwarte', 'zoete', 'frisse', 'district', 'county', 'washing', 'station', 'factory', 'microstation', 'collective', 'rituals'].includes(t));
  if (tokens.length === 0) return false;
  return tokens.every((t) => haystackNorm.includes(t));
}

/**
 * Eliminates duplicated words/facts across title, tasting notes, dossier description,
 * origin, processing method, and varietal so every inch of the 8x8 cm label carries unique value.
 */
function deduplicateCoffeeLabelDetails(data: ReceiptLabelData): {
  notesLine: string;
  extraMetaLine: string;
  storyText: string;
} {
  const storyText = shortenText(data.dossierSummary, 360);
  const titleNorm = normalizeForMatch(data.productName);
  const storyNorm = normalizeForMatch(storyText);
  const combinedNorm = `${titleNorm} ${storyNorm}`;

  // 1. Flavour notes: omit the separate notes line when the description already covers the taste profile
  const notes = (data.flavourNotes || []).map((n) => n.trim()).filter(Boolean);
  const uncoveredNotes = notes.filter((n) => !phraseCoveredInText(n, combinedNorm));
  const coveredCount = notes.length - uncoveredNotes.length;
  const notesLine =
    notes.length === 0
      ? ''
      : coveredCount >= Math.min(2, notes.length)
        ? ''
        : uncoveredNotes.slice(0, 4).join(' · ');

  // 2. Origin, Processing & Varietal: keep ONLY facts not already mentioned in title or story
  const metaParts: string[] = [];

  // Origin sub-segments (e.g. "Bensa", "Chiang Rai", "Embu County")
  if (data.origin) {
    const rawSegments = data.origin
      .split(/[,()]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    const uniqueOriginSegments = rawSegments.filter((seg) => {
      const sNorm = normalizeForMatch(seg);
      if (['single origin', 'specialty', 'arabica', '100% arabica'].some((g) => sNorm === g)) {
        return false;
      }
      // Skip if every meaningful token of this origin segment is already in title or description
      const meaningfulTokens = sNorm
        .split(/[\s/–-]+/)
        .filter(
          (t) =>
            t.length >= 3 &&
            ![
              'district',
              'county',
              'washing',
              'station',
              'microstation',
              'factory',
              'the',
              'and',
              'van',
            ].includes(t)
        );
      if (meaningfulTokens.length === 0) return false;
      return !meaningfulTokens.every((tok) => combinedNorm.includes(tok));
    });
    if (uniqueOriginSegments.length > 0) {
      metaParts.push(shortenText(uniqueOriginSegments.slice(0, 2).join(', '), 34));
    }
  }

  // Processing method: skip if already named in title or description
  if (data.processingMethod) {
    const procClean = data.processingMethod
      .replace(/\s*\([^)]*vari[eë]teit[^)]*\)/gi, '')
      .trim();
    const procNorm = normalizeForMatch(procClean);
    const procKeywords = procNorm
      .split(/[\s/–-]+/)
      .filter((t) => t.length >= 5 && !['fully', 'sortering', 'grade', 'ambachtelijk', 'gebrand'].includes(t));
    const alreadyCovered =
      procNorm.includes('ambachtelijk gebrand') ||
      (procKeywords.length > 0 && procKeywords.every((kw) => combinedNorm.includes(kw)));
    if (!alreadyCovered && procClean) {
      metaParts.push(shortenText(procClean, 28));
    }
  }

  // Varietal: skip generic Arabica (already in EU ingredients) or if already in title/story
  if (data.varietal) {
    const varNorm = normalizeForMatch(data.varietal);
    const isGenericArabica =
      varNorm === 'arabica' ||
      varNorm === '100% arabica' ||
      varNorm === 'specialty arabica' ||
      varNorm === 'coffea arabica';
    if (!isGenericArabica && !combinedNorm.includes(varNorm)) {
      metaParts.push(shortenText(data.varietal, 24));
    }
  }

  return {
    notesLine,
    extraMetaLine: metaParts.join(' · '),
    storyText,
  };
}

/**
 * Inner HTML markup for a single PURE BLACK & WHITE 80x80 mm (8x8 cm) coffee packaging label.
 * Features zero duplicate facts across title, story, specs, and EU/FAVV/HACCP legal lines.
 */
function buildCoffee80x80BodyHtml(data: ReceiptLabelData): string {
  const logoSrc = getLogoAbsoluteUrl();
  const qrImgSrc = buildQrImgUrl(
    data.qrUrl || `https://www.maison-milau.be/order/${encodeURIComponent(data.orderNumber)}`,
    150
  );
  const { notesLine, extraMetaLine, storyText } = deduplicateCoffeeLabelDetails(data);

  return `
  <div class="mm-bag-label">
    <div class="mm-frame">
      <!-- TOP: PURE B&W MAISON MILAU LOGO & DEDICATION -->
      <div class="mm-top">
        <div class="mm-logo-wrap">
          <img class="mm-logo" src="${escapeHtml(logoSrc)}" alt="Maison Milau" />
        </div>
        ${
          data.showDedication !== false
            ? `<div class="mm-dedication">
          <span class="mm-rule"></span>
          <span class="mm-ded-text">${
            data.customerName.trim()
              ? `Speciaal gebrand voor <strong>${escapeHtml(data.customerName)}</strong>`
              : `Vers gebrand op aanvraag`
          }</span>
          <span class="mm-rule"></span>
        </div>`
            : ''
        }
      </div>

      <!-- MIDDLE: UNIQUE TITLE, FULL STORY, NON-DUPLICATED META & HACCP -->
      <div class="mm-body">
        <div class="mm-coffee-title">${escapeHtml(data.productName)}</div>

        ${notesLine ? `<div class="mm-notes">${escapeHtml(notesLine)}</div>` : ''}

        ${storyText ? `<div class="mm-story">${escapeHtml(storyText)}</div>` : ''}

        ${extraMetaLine ? `<div class="mm-extra-meta">${escapeHtml(extraMetaLine)}</div>` : ''}

        <div class="mm-pill-row">
          <span class="mm-net-weight">${escapeHtml(data.weightDisplay)}</span>
          <span class="mm-sep">|</span>
          <span>${escapeHtml(data.grindOption)}</span>
          ${data.scaScore ? `<span class="mm-sep">|</span><span>SCA ${escapeHtml(data.scaScore)}</span>` : ''}
        </div>

        <!-- HACCP TRACEABILITY (PURE B&W) -->
        <div class="mm-haccp">
          <div class="mm-haccp-cell">
            <div class="mm-haccp-lbl">Branddatum</div>
            <div class="mm-haccp-val">${escapeHtml(data.roastDateDisplay)}</div>
          </div>
          <div class="mm-haccp-cell">
            <div class="mm-haccp-lbl">T.H.T. (best before)</div>
            <div class="mm-haccp-val">${escapeHtml(data.bestBeforeDisplay)}</div>
          </div>
          <div class="mm-haccp-cell mm-haccp-lot">
            <div class="mm-haccp-lbl">Lot / Batch (HACCP)</div>
            <div class="mm-haccp-val">${escapeHtml(data.lotNumber)}</div>
          </div>
        </div>

        ${data.customNotes ? `<div class="mm-custom-note">“${escapeHtml(shortenText(data.customNotes, 72))}”</div>` : ''}
      </div>

      <!-- FOOTER: QR & COMPACT EU 1169/2011 / FAVV INFO -->
      <div class="mm-footer">
        <div class="mm-qr-col">
          <img class="mm-qr" src="${escapeHtml(qrImgSrc)}" alt="QR Koffiedossier & Factuur" />
          <div class="mm-qr-lbl">Dossier &amp; factuur</div>
        </div>
        <div class="mm-legal">
          <div><strong>${escapeHtml(data.legalProductName)}</strong> · ${escapeHtml(data.ingredientsText)} (${escapeHtml(data.allergensText)})</div>
          <div><strong>Bewaar:</strong> ${escapeHtml(data.storageText)}${data.brewAdvice ? ` · <strong>Zet:</strong> ${escapeHtml(data.brewAdvice)}` : ''}</div>
          <div class="mm-fbo">
            <strong>Maison Milau</strong> · ${escapeHtml(ROASTERY_STREET)}, 9200 Oudegem (BE) · ${escapeHtml(ROASTERY_VAT)} · ${escapeHtml(ROASTERY_PHONE_DISPLAY)} · #${escapeHtml(data.orderNumber)}
          </div>
        </div>
      </div>
    </div>
  </div>`;
}

// Strict 100% pure black & white CSS — zero gray fills, zero cream/color tints
const COFFEE_80X80_STYLES = `
  @page {
    size: 80mm 80mm;
    margin: 0;
  }
  * {
    box-sizing: border-box;
    margin: 0;
    padding: 0;
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }
  html, body {
    width: 80mm;
    background: #FFFFFF;
    color: #000000;
    font-family: Arial, Helvetica, sans-serif;
    margin: 0;
    padding: 0;
  }
  .mm-bag-label {
    width: 80mm;
    height: 80mm;
    padding: 1.8mm;
    background: #FFFFFF;
    overflow: hidden;
    page-break-after: always;
    break-after: page;
  }
  .mm-bag-label:last-child {
    page-break-after: auto;
    break-after: auto;
  }
  .mm-frame {
    width: 100%;
    height: 100%;
    border: 0.45mm solid #000000;
    outline: 0.18mm solid #000000;
    outline-offset: -0.95mm;
    padding: 2mm 2.5mm 1.9mm 2.5mm;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    overflow: hidden;
    background: #FFFFFF;
  }
  .mm-top {
    text-align: center;
  }
  .mm-logo-wrap {
    display: flex;
    justify-content: center;
    align-items: center;
    margin-bottom: 0.7mm;
  }
  .mm-logo {
    height: 8.2mm;
    width: auto;
    max-width: 38mm;
    object-fit: contain;
    display: block;
    filter: grayscale(100%) brightness(0);
  }
  .mm-dedication {
    display: flex;
    align-items: center;
    gap: 1.4mm;
    margin-bottom: 0.5mm;
  }
  .mm-rule {
    flex: 1;
    height: 0.22mm;
    background: #000000;
  }
  .mm-ded-text {
    font-family: Georgia, 'Times New Roman', serif;
    font-size: 6.2pt;
    font-style: italic;
    color: #000000;
    white-space: nowrap;
    max-width: 58mm;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .mm-ded-text strong {
    font-style: normal;
    font-weight: 700;
  }
  .mm-body {
    flex: 1;
    display: flex;
    flex-direction: column;
    justify-content: center;
    gap: 0.85mm;
    min-height: 0;
  }
  .mm-coffee-title {
    font-family: Georgia, 'Times New Roman', serif;
    font-size: 9.6pt;
    font-weight: 700;
    text-align: center;
    line-height: 1.08;
    color: #000000;
    max-height: 7.4mm;
    overflow: hidden;
    display: -webkit-box;
    -webkit-line-clamp: 2;
    -webkit-box-orient: vertical;
  }
  .mm-notes {
    font-size: 5.4pt;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.35px;
    color: #000000;
    text-align: center;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .mm-story {
    font-family: Georgia, 'Times New Roman', serif;
    font-size: 6.25pt;
    font-style: italic;
    line-height: 1.24;
    text-align: center;
    color: #000000;
    border-top: 0.2mm solid #000000;
    border-bottom: 0.2mm solid #000000;
    padding: 1.2mm 0.9mm;
    max-height: 19.5mm;
    overflow: hidden;
    display: -webkit-box;
    -webkit-line-clamp: 7;
    -webkit-box-orient: vertical;
  }
  .mm-extra-meta {
    font-size: 5.3pt;
    font-weight: 700;
    text-align: center;
    color: #000000;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    letter-spacing: 0.15px;
  }
  .mm-pill-row {
    display: flex;
    justify-content: center;
    align-items: center;
    gap: 1.4mm;
    font-size: 5.9pt;
    font-weight: 700;
    color: #000000;
    white-space: nowrap;
    overflow: hidden;
  }
  .mm-net-weight {
    font-weight: 900;
    font-size: 6.6pt;
  }
  .mm-sep {
    font-size: 5.2pt;
  }
  .mm-haccp {
    display: grid;
    grid-template-columns: 0.95fr 1.1fr 1.35fr;
    border: 0.3mm solid #000000;
    background: #FFFFFF;
  }
  .mm-haccp-cell {
    padding: 0.65mm 0.85mm;
    border-right: 0.2mm solid #000000;
    text-align: center;
    min-width: 0;
  }
  .mm-haccp-cell:last-child {
    border-right: none;
  }
  .mm-haccp-lbl {
    font-size: 4.1pt;
    text-transform: uppercase;
    letter-spacing: 0.25px;
    color: #000000;
    font-weight: 700;
    line-height: 1.05;
  }
  .mm-haccp-val {
    font-size: 5.8pt;
    font-weight: 900;
    color: #000000;
    margin-top: 0.25mm;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    font-variant-numeric: tabular-nums;
  }
  .mm-haccp-lot .mm-haccp-val {
    font-size: 5.1pt;
    font-family: 'Courier New', monospace;
  }
  .mm-custom-note {
    font-family: Georgia, 'Times New Roman', serif;
    font-size: 5.8pt;
    font-style: italic;
    text-align: center;
    color: #000000;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .mm-footer {
    border-top: 0.3mm solid #000000;
    padding-top: 1.2mm;
    display: flex;
    align-items: center;
    gap: 1.9mm;
  }
  .mm-qr-col {
    display: flex;
    flex-direction: column;
    align-items: center;
    flex-shrink: 0;
  }
  .mm-qr {
    width: 11.8mm;
    height: 11.8mm;
    border: 0.2mm solid #000000;
    padding: 0.35mm;
    background: #FFFFFF;
    image-rendering: pixelated;
    display: block;
  }
  .mm-qr-lbl {
    font-size: 3.7pt;
    text-transform: uppercase;
    font-weight: 700;
    color: #000000;
    margin-top: 0.3mm;
    white-space: nowrap;
  }
  .mm-legal {
    flex: 1;
    min-width: 0;
    font-size: 4.6pt;
    line-height: 1.26;
    color: #000000;
  }
  .mm-fbo {
    margin-top: 0.4mm;
    padding-top: 0.4mm;
    border-top: 0.16mm dashed #000000;
    font-size: 4.05pt;
    line-height: 1.18;
    font-weight: 600;
  }
`;

/**
 * Generates standalone pure B&W HTML for one personalized 80x80 mm (8x8 cm) coffee bag label.
 */
export function generateCoffeeBagLabelHtml(data: ReceiptLabelData): string {
  return `<!DOCTYPE html>
<html lang="nl">
<head>
  <meta charset="utf-8">
  <title>Koffie-etiket 8x8 #${escapeHtml(data.orderNumber)} - ${escapeHtml(data.productName)}</title>
  <style>${COFFEE_80X80_STYLES}</style>
</head>
<body>${buildCoffee80x80BodyHtml(data)}</body>
</html>`;
}

/**
 * Generates ONE multi-page pure B&W standalone HTML document containing all 80x80 mm coffee bag labels.
 */
export function generateMultipleCoffeeBagLabelsHtml(items: ReceiptLabelData[]): string {
  const titleNum = items[0]?.orderNumber || 'BATCH';
  return `<!DOCTYPE html>
<html lang="nl">
<head>
  <meta charset="utf-8">
  <title>Koffie-etiketten 8x8 (${items.length}) - #${escapeHtml(titleNum)}</title>
  <style>${COFFEE_80X80_STYLES}</style>
</head>
<body>${items.map((d) => buildCoffee80x80BodyHtml(d)).join('\n')}</body>
</html>`;
}

/**
 * Generates standalone pure B&W 100x150 mm (4x6 in) international postal parcel label.
 * Conforms to UPU / bpost / PostNL / DPD / DHL layout conventions with:
 * - Return / Sender block (full address + ISO code + VAT)
 * - Inverted ISO destination badge & Service tier
 * - UPU-formatted recipient block (ISO-POSTCODE CITY uppercase)
 * - 4-column parcel meta (Order, Date, Coli, Gross Weight)
 * - Real offline ISO/IEC 15417 Code 128B vector barcode
 * - Packing list + automatic CN22/HS 0901.21 notice for non-EU destinations
 * - Pure B&W QR code + ISO 780 handling symbols
 */
export function generateShippingLabelHtml(data: ShippingLabelData): string {
  const logoSrc = getLogoAbsoluteUrl();
  const qrImgSrc = buildQrImgUrl(
    data.qrUrl || `https://www.maison-milau.be/order/${encodeURIComponent(data.orderNumber)}`,
    160
  );
  const barcode = buildCode128BSvg(data.barcodeValue, 58);

  const maxVisibleItems = 6;
  const visibleItems = data.items.slice(0, maxVisibleItems);
  const extraItemsCount = Math.max(0, data.items.length - maxVisibleItems);

  const itemsHtml = visibleItems
    .map(
      (itm) => `
      <div class="ship-item-row">
        <span class="ship-item-qty">${escapeHtml(itm.quantity)}×</span>
        <span class="ship-item-name">${escapeHtml(itm.productName)}</span>
        <span class="ship-item-spec">${escapeHtml(itm.weight)} · ${escapeHtml(itm.grindOption)}</span>
      </div>`
    )
    .join('');

  return `<!DOCTYPE html>
<html lang="nl">
<head>
  <meta charset="utf-8">
  <title>Verzendetiket 100x150 #${escapeHtml(data.orderNumber)}</title>
  <style>
    @page {
      size: 100mm 150mm;
      margin: 0;
    }
    * {
      box-sizing: border-box;
      margin: 0;
      padding: 0;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    html, body {
      width: 100mm;
      height: 150mm;
      background: #FFFFFF;
      color: #000000;
      font-family: Arial, Helvetica, sans-serif;
      overflow: hidden;
    }
    .ship-label {
      width: 100mm;
      height: 150mm;
      padding: 3.5mm 4mm 3.2mm 4mm;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      border: 0.45mm solid #000000;
      background: #FFFFFF;
    }
    .ship-top {
      display: flex;
      align-items: stretch;
      justify-content: space-between;
      border-bottom: 0.6mm solid #000000;
      padding-bottom: 2.2mm;
      gap: 2.5mm;
    }
    .ship-sender-col {
      flex: 1;
      min-width: 0;
    }
    .ship-logo {
      height: 8.2mm;
      width: auto;
      max-width: 34mm;
      object-fit: contain;
      display: block;
      margin-bottom: 0.9mm;
      filter: grayscale(100%) brightness(0);
    }
    .ship-sender {
      font-size: 6.4pt;
      line-height: 1.28;
      color: #000000;
    }
    .ship-iso-box {
      width: 21mm;
      border: 0.5mm solid #000000;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      text-align: center;
      flex-shrink: 0;
    }
    .ship-iso-code {
      background: #000000;
      color: #FFFFFF;
      font-size: 20pt;
      font-weight: 900;
      line-height: 1.05;
      padding: 1.2mm 0;
      letter-spacing: 0.5px;
    }
    .ship-service {
      font-size: 5.3pt;
      font-weight: 900;
      text-transform: uppercase;
      padding: 0.8mm 0.5mm;
      letter-spacing: 0.3px;
      background: #FFFFFF;
      color: #000000;
    }
    .ship-routing-bar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      border-bottom: 0.5mm solid #000000;
      padding: 1.4mm 0;
      gap: 2mm;
    }
    .ship-routing-text {
      font-size: 6.8pt;
      font-weight: 900;
      letter-spacing: 0.4px;
      text-transform: uppercase;
    }
    .ship-zip-zone {
      font-family: 'Courier New', monospace;
      font-size: 12pt;
      font-weight: 900;
      border: 0.45mm solid #000000;
      padding: 0.3mm 1.8mm;
      line-height: 1;
      white-space: nowrap;
    }
    .ship-recipient {
      border: 0.5mm solid #000000;
      padding: 2.8mm 3.4mm;
      margin: 2.2mm 0;
      background: #FFFFFF;
    }
    .ship-recipient-label {
      font-size: 6.2pt;
      font-weight: 900;
      letter-spacing: 0.8px;
      text-transform: uppercase;
      margin-bottom: 1mm;
    }
    .ship-recipient-company {
      font-size: 9pt;
      font-weight: 700;
      margin-bottom: 0.3mm;
    }
    .ship-recipient-name {
      font-size: 13pt;
      font-weight: 900;
      line-height: 1.12;
      margin-bottom: 1mm;
    }
    .ship-recipient-street {
      font-size: 10.5pt;
      font-weight: 700;
      line-height: 1.22;
    }
    .ship-recipient-city {
      font-size: 13.5pt;
      font-weight: 900;
      letter-spacing: 0.3px;
      line-height: 1.18;
      margin-top: 0.7mm;
      text-transform: uppercase;
    }
    .ship-recipient-country {
      font-size: 9pt;
      font-weight: 900;
      text-transform: uppercase;
      letter-spacing: 0.7px;
      margin-top: 0.6mm;
    }
    .ship-recipient-contact {
      border-top: 0.25mm dashed #000000;
      margin-top: 1.8mm;
      padding-top: 1.2mm;
      font-size: 6.8pt;
      display: flex;
      justify-content: space-between;
      gap: 2mm;
      flex-wrap: wrap;
    }
    .ship-meta-grid {
      display: grid;
      grid-template-columns: 1.25fr 0.9fr 0.6fr 0.85fr;
      border: 0.38mm solid #000000;
      margin-bottom: 2.2mm;
    }
    .ship-meta-cell {
      padding: 1.2mm 1.5mm;
      border-right: 0.25mm solid #000000;
      min-width: 0;
    }
    .ship-meta-cell:last-child {
      border-right: none;
    }
    .ship-meta-key {
      font-size: 5pt;
      font-weight: 900;
      letter-spacing: 0.4px;
      text-transform: uppercase;
    }
    .ship-meta-val {
      font-family: 'Courier New', monospace;
      font-size: 7.4pt;
      font-weight: 900;
      margin-top: 0.35mm;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .ship-barcode-box {
      border: 0.4mm solid #000000;
      padding: 1.8mm 2.8mm 1.2mm 2.8mm;
      margin-bottom: 2mm;
      text-align: center;
      background: #FFFFFF;
    }
    .ship-barcode-box svg {
      width: 100%;
      height: 15.5mm;
      display: block;
    }
    .ship-barcode-text {
      font-family: 'Courier New', monospace;
      font-size: 8.6pt;
      font-weight: 900;
      letter-spacing: 1.6px;
      margin-top: 0.8mm;
    }
    .ship-note {
      border: 0.3mm dashed #000000;
      padding: 1.1mm 2mm;
      font-size: 6.5pt;
      font-weight: 700;
      margin-bottom: 1.6mm;
    }
    .ship-items {
      border-top: 0.35mm solid #000000;
      padding-top: 1.2mm;
      flex: 1;
      overflow: hidden;
    }
    .ship-items-title {
      font-size: 5.8pt;
      font-weight: 900;
      letter-spacing: 0.5px;
      text-transform: uppercase;
      margin-bottom: 0.8mm;
    }
    .ship-item-row {
      display: flex;
      align-items: baseline;
      gap: 1.2mm;
      font-size: 6.2pt;
      line-height: 1.28;
      border-bottom: 0.2mm dotted #000000;
      padding: 0.35mm 0;
    }
    .ship-item-qty {
      font-weight: 900;
      min-width: 5.2mm;
      font-family: 'Courier New', monospace;
    }
    .ship-item-name {
      flex: 1;
      font-weight: 700;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .ship-item-spec {
      font-size: 5.7pt;
      white-space: nowrap;
    }
    .ship-customs {
      margin-top: 0.9mm;
      border: 0.25mm solid #000000;
      padding: 0.7mm 1.2mm;
      font-size: 5.5pt;
      font-weight: 700;
    }
    .ship-extra {
      font-size: 5.8pt;
      font-style: italic;
      margin-top: 0.6mm;
    }
    .ship-footer {
      border-top: 0.55mm solid #000000;
      padding-top: 1.8mm;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 2.5mm;
    }
    .ship-qr {
      width: 15.5mm;
      height: 15.5mm;
      flex-shrink: 0;
      image-rendering: pixelated;
      border: 0.25mm solid #000000;
      padding: 0.5mm;
      background: #FFFFFF;
    }
    .ship-footer-center {
      flex: 1;
      min-width: 0;
      font-size: 6pt;
      line-height: 1.28;
    }
    .ship-icons {
      display: flex;
      align-items: center;
      gap: 1.5mm;
      margin-top: 1mm;
    }
    .ship-ico {
      width: 6.2mm;
      height: 6.2mm;
      border: 0.25mm solid #000000;
      padding: 0.6mm;
    }
    .ship-ref-big {
      font-family: 'Courier New', monospace;
      font-size: 9.5pt;
      font-weight: 900;
      letter-spacing: 0.4px;
    }
  </style>
</head>
<body>
  <div class="ship-label">
    <div>
      <!-- ZONE A: SENDER / RETURN + ISO COUNTRY DESTINATION BOX -->
      <div class="ship-top">
        <div class="ship-sender-col">
          <img class="ship-logo" src="${escapeHtml(logoSrc)}" alt="Maison Milau" />
          <div class="ship-sender">
            <strong>AFZENDER / RETURN:</strong><br>
            ${escapeHtml(data.senderStreet)}, ${escapeHtml(data.senderCountryIso)}-${escapeHtml(data.senderPostalCode)} ${escapeHtml(data.senderCity)}<br>
            Tel: ${escapeHtml(data.senderPhone)} · ${escapeHtml(data.senderEmail)} · ${escapeHtml(data.senderVat)}
          </div>
        </div>
        <div class="ship-iso-box">
          <div class="ship-iso-code">${escapeHtml(data.recipientCountryIso)}</div>
          <div class="ship-service">${escapeHtml(data.serviceBadge)}</div>
        </div>
      </div>

      <!-- ZONE B: ROUTING & POSTAL ZONE -->
      <div class="ship-routing-bar">
        <div class="ship-routing-text">${escapeHtml(data.routingBanner)}</div>
        <div class="ship-zip-zone">${escapeHtml(data.recipientPostalCode || '----')}</div>
      </div>

      <!-- ZONE C: UPU INTERNATIONAL RECIPIENT BLOCK -->
      <div class="ship-recipient">
        <div class="ship-recipient-label">AAN / DELIVER TO:</div>
        ${data.recipientCompany ? `<div class="ship-recipient-company">${escapeHtml(data.recipientCompany)}</div>` : ''}
        <div class="ship-recipient-name">${escapeHtml(data.recipientName)}</div>
        <div class="ship-recipient-street">${escapeHtml(data.recipientStreet)}</div>
        <div class="ship-recipient-city">${escapeHtml(data.recipientCountryIso)}-${escapeHtml(data.recipientPostalCode)} ${escapeHtml(data.recipientCity.toUpperCase())}</div>
        <div class="ship-recipient-country">${escapeHtml(data.recipientCountryIntl)}</div>
        ${
          data.recipientPhone || data.recipientEmail
            ? `<div class="ship-recipient-contact">
                ${data.recipientPhone ? `<span><strong>TEL:</strong> ${escapeHtml(data.recipientPhone)}</span>` : ''}
                ${data.recipientEmail ? `<span>${escapeHtml(data.recipientEmail)}</span>` : ''}
              </div>`
            : ''
        }
      </div>

      <!-- ZONE D: PARCEL META (ORDER / DATE / COLI / GROSS WEIGHT) -->
      <div class="ship-meta-grid">
        <div class="ship-meta-cell">
          <div class="ship-meta-key">Order / Ref</div>
          <div class="ship-meta-val">#${escapeHtml(data.orderNumber)}</div>
        </div>
        <div class="ship-meta-cell">
          <div class="ship-meta-key">Date / Datum</div>
          <div class="ship-meta-val">${escapeHtml(data.orderDateShort)}</div>
        </div>
        <div class="ship-meta-cell">
          <div class="ship-meta-key">Colli</div>
          <div class="ship-meta-val">${escapeHtml(data.coliLabel)}</div>
        </div>
        <div class="ship-meta-cell">
          <div class="ship-meta-key">Gross Wt</div>
          <div class="ship-meta-val">${escapeHtml(data.grossWeightLabel)}</div>
        </div>
      </div>

      <!-- ZONE E: ISO/IEC 15417 CODE 128B LINEAR BARCODE -->
      <div class="ship-barcode-box">
        ${barcode.svgMarkup}
        <div class="ship-barcode-text">${escapeHtml(barcode.value)}</div>
      </div>

      ${data.deliveryNote ? `<div class="ship-note">INSTRUCTIE / NOTE: ${escapeHtml(data.deliveryNote)}</div>` : ''}
    </div>

    <!-- ZONE F: PACKING LIST / CONTENTS & CUSTOMS NOTICE -->
    <div class="ship-items">
      <div class="ship-items-title">Inhoud / Contents (${escapeHtml(data.totalItemsCount)} st. · Netto ${escapeHtml(data.netWeightLabel)}):</div>
      ${itemsHtml}
      ${extraItemsCount > 0 ? `<div class="ship-extra">+ ${extraItemsCount} overig(e) artikel(en) — zie factuur</div>` : ''}
      ${
        data.isNonEu
          ? `<div class="ship-customs">CUSTOMS / DOUANE: HS 0901.21 — Gebrande koffie / Roasted coffee (non-decaf) · Origin: BE roasted</div>`
          : ''
      }
    </div>

    <!-- ZONE G: QR & ISO 780 HANDLING SYMBOLS -->
    <div class="ship-footer">
      <img class="ship-qr" src="${escapeHtml(qrImgSrc)}" alt="QR Order & Factuur" />
      <div class="ship-footer-center">
        <div class="ship-ref-big">#${escapeHtml(data.orderNumber)}</div>
        <div>Factuur: #${escapeHtml(data.invoiceNumber)} · ${escapeHtml(data.senderWebsite)}</div>
        <div><strong>VERS GEBRANDE KOFFIE / ROASTED COFFEE</strong></div>
        ${ISO_HANDLING_ICONS_HTML}
      </div>
    </div>
  </div>
</body>
</html>`;
}

/**
 * Dispatches cleanly to either 100x150 mm shipping label or 80x80 mm personalized coffee label.
 */
export function generateReceiptHtml(
  data: ReceiptLabelData,
  format: ReceiptLabelFormat = 'coffee_80x80mm',
  shippingData?: ShippingLabelData
): string {
  const canonical = normalizeLabelFormat(format);
  if (canonical === 'shipping_100x150mm' && shippingData) {
    return generateShippingLabelHtml(shippingData);
  }
  return generateCoffeeBagLabelHtml(data);
}

/**
 * Triggers printing using a sandboxed, hidden iframe.
 * Waits for logo & QR images to load before printing (with safe fallback timeout).
 */
export function printReceiptViaIframe(receiptHtml: string) {
  if (typeof window === 'undefined') return;

  const iframe = document.createElement('iframe');
  iframe.setAttribute(
    'style',
    'position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden;'
  );
  document.body.appendChild(iframe);

  const doc = iframe.contentWindow?.document;
  if (!doc) {
    console.error('[ReceiptPrinter] Failed to access iframe document');
    return;
  }

  doc.open();
  doc.write(receiptHtml);
  doc.close();

  const triggerPrintNow = (() => {
    let fired = false;
    return () => {
      if (fired) return;
      fired = true;
      try {
        iframe.contentWindow?.focus();
        iframe.contentWindow?.print();
      } catch (e) {
        console.error('[ReceiptPrinter] Print execution error:', e);
      } finally {
        setTimeout(() => {
          if (document.body.contains(iframe)) {
            document.body.removeChild(iframe);
          }
        }, 1500);
      }
    };
  })();

  const imgs = Array.from(doc.querySelectorAll('img'));
  if (imgs.length === 0) {
    setTimeout(triggerPrintNow, 150);
    return;
  }

  Promise.all(
    imgs.map(
      (img) =>
        new Promise<void>((resolve) => {
          if (img.complete) return resolve();
          img.addEventListener('load', () => resolve(), { once: true });
          img.addEventListener('error', () => resolve(), { once: true });
        })
    )
  ).then(() => {
    setTimeout(triggerPrintNow, 120);
  });

  // Safety fallback if external QR service is slow/offline
  setTimeout(triggerPrintNow, 1800);
}

interface ReceiptLabelTemplateProps {
  order: Partial<Order>;
  item?: Partial<CartItem>;
  overrides?: Partial<ReceiptLabelData>;
  shippingOverrides?: Partial<ShippingLabelData>;
  resolvedData?: ReceiptLabelData;
  resolvedShippingData?: ShippingLabelData;
  format?: ReceiptLabelFormat;
  className?: string;
  isInteractivePreview?: boolean;
}

/**
 * Pure Black & White Visual Preview Component matching exact physical proportions:
 * - 100×150 mm (2:3 portrait) international-standard parcel shipping label
 * - 80×80 mm (1:1 square) specialty coffee packaging label with solid-black logo,
 *   expanded dossier description, HACCP traceability, and EU 1169/2011 / FAVV compliance.
 */
export const ReceiptLabelTemplate: React.FC<ReceiptLabelTemplateProps> = ({
  order,
  item,
  overrides,
  shippingOverrides,
  resolvedData,
  resolvedShippingData,
  format = 'coffee_80x80mm',
  className = '',
  isInteractivePreview = false,
}) => {
  const canonical = normalizeLabelFormat(format);

  if (canonical === 'shipping_100x150mm') {
    const ship = resolvedShippingData || resolveShippingLabelData(order, shippingOverrides);
    const qrImgSrc = buildQrImgUrl(ship.qrUrl, 160);
    const barcode = buildCode128BSvg(ship.barcodeValue, 58);
    const visibleItems = ship.items.slice(0, 6);
    const extraCount = Math.max(0, ship.items.length - 6);

    return (
      <div className={`receipt-label-wrapper ${className}`}>
        <div
          className="relative bg-white text-black border-2 border-black mx-auto w-[330px] sm:w-[356px] aspect-[100/150] p-3 flex flex-col justify-between overflow-hidden"
          style={{
            fontFamily: 'Arial, Helvetica, sans-serif',
            boxShadow: isInteractivePreview ? '0 8px 20px -6px rgba(0,0,0,0.2)' : 'none',
          }}
        >
          <div>
            {/* Zone A: Sender / Return + ISO Country Box */}
            <div className="flex items-stretch justify-between border-b-2 border-black pb-1.5 gap-2">
              <div className="flex-1 min-w-0">
                <img
                  src="/images/logo-header.png"
                  alt="Maison Milau"
                  className="h-7 w-auto object-contain mb-0.5"
                  style={{ filter: 'grayscale(100%) brightness(0)' }}
                />
                <div className="text-[6.2px] leading-tight text-black">
                  <strong>AFZENDER / RETURN:</strong>
                  <br />
                  {ship.senderStreet}, {ship.senderCountryIso}-{ship.senderPostalCode}{' '}
                  {ship.senderCity}
                  <br />
                  Tel: {ship.senderPhone} · {ship.senderEmail} · {ship.senderVat}
                </div>
              </div>
              <div className="w-[70px] border-2 border-black flex flex-col justify-between text-center shrink-0">
                <div className="bg-black text-white text-[22px] font-black leading-none py-1.5">
                  {ship.recipientCountryIso}
                </div>
                <div className="text-[5.5px] font-black uppercase py-0.5 bg-white text-black">
                  {ship.serviceBadge}
                </div>
              </div>
            </div>

            {/* Zone B: Routing bar + Postal Zone */}
            <div className="flex items-center justify-between border-b-2 border-black py-1 gap-2">
              <div className="text-[6.8px] font-black uppercase leading-tight">
                {ship.routingBanner}
              </div>
              <div className="font-mono text-[13px] font-black border border-black px-1.5 leading-tight shrink-0">
                {ship.recipientPostalCode || '----'}
              </div>
            </div>

            {/* Zone C: UPU Recipient Address */}
            <div className="border-2 border-black p-2 my-1.5 bg-white">
              <div className="text-[6px] font-black uppercase tracking-wider mb-0.5">
                Aan / Deliver To:
              </div>
              {ship.recipientCompany && (
                <div className="text-[8.5px] font-bold leading-tight">{ship.recipientCompany}</div>
              )}
              <div className="text-[12.5px] font-black leading-tight">{ship.recipientName}</div>
              <div className="text-[10px] font-bold leading-snug mt-0.5">
                {ship.recipientStreet}
              </div>
              <div className="text-[13px] font-black uppercase leading-tight mt-0.5">
                {ship.recipientCountryIso}-{ship.recipientPostalCode}{' '}
                {ship.recipientCity.toUpperCase()}
              </div>
              <div className="text-[8.5px] font-black uppercase tracking-wide mt-0.5">
                {ship.recipientCountryIntl}
              </div>
              {(ship.recipientPhone || ship.recipientEmail) && (
                <div className="border-t border-dashed border-black mt-1 pt-0.5 text-[6.8px] flex justify-between flex-wrap gap-1">
                  {ship.recipientPhone && (
                    <span>
                      <strong>TEL:</strong> {ship.recipientPhone}
                    </span>
                  )}
                  {ship.recipientEmail && <span className="truncate">{ship.recipientEmail}</span>}
                </div>
              )}
            </div>

            {/* Zone D: 4-col Parcel Meta */}
            <div className="grid grid-cols-[1.25fr_0.9fr_0.6fr_0.85fr] border border-black mb-1.5 text-[6.5px]">
              <div className="p-1 border-r border-black min-w-0">
                <div className="text-[5px] font-black uppercase">Order / Ref</div>
                <div className="font-mono font-black text-[7px] truncate">#{ship.orderNumber}</div>
              </div>
              <div className="p-1 border-r border-black min-w-0">
                <div className="text-[5px] font-black uppercase">Date / Datum</div>
                <div className="font-mono font-black text-[7px]">{ship.orderDateShort}</div>
              </div>
              <div className="p-1 border-r border-black min-w-0">
                <div className="text-[5px] font-black uppercase">Colli</div>
                <div className="font-mono font-black text-[7px]">{ship.coliLabel}</div>
              </div>
              <div className="p-1 min-w-0">
                <div className="text-[5px] font-black uppercase">Gross Wt</div>
                <div className="font-mono font-black text-[7px] truncate">
                  {ship.grossWeightLabel}
                </div>
              </div>
            </div>

            {/* Zone E: Real Scannable Code 128B Barcode */}
            <div className="border border-black px-2 py-1.5 mb-1.5 bg-white text-center">
              <svg
                viewBox={`0 0 ${barcode.viewBoxWidth} 58`}
                preserveAspectRatio="none"
                shapeRendering="crispEdges"
                className="w-full h-11 block"
                role="img"
                aria-label={`Barcode ${barcode.value}`}
                dangerouslySetInnerHTML={{ __html: barcode.svgInner }}
              />
              <div className="font-mono text-[8.5px] font-black tracking-[0.14em] mt-0.5">
                {barcode.value}
              </div>
            </div>

            {ship.deliveryNote && (
              <div className="border border-dashed border-black px-1.5 py-0.5 text-[6.3px] font-bold mb-1">
                INSTRUCTIE / NOTE: {ship.deliveryNote}
              </div>
            )}
          </div>

          {/* Zone F: Packing List & Customs Notice */}
          <div className="border-t border-black pt-1 flex-1 overflow-hidden">
            <div className="text-[5.8px] font-black uppercase tracking-wide mb-0.5">
              Inhoud / Contents ({ship.totalItemsCount} st. · Netto {ship.netWeightLabel}):
            </div>
            <div className="divide-y divide-dotted divide-black">
              {visibleItems.map((itm, idx) => (
                <div
                  key={idx}
                  className="flex items-baseline gap-1 py-0.5 text-[6.2px] leading-tight"
                >
                  <span className="font-mono font-black shrink-0">{itm.quantity}×</span>
                  <span className="font-bold truncate flex-1">{itm.productName}</span>
                  <span className="text-[5.6px] shrink-0">
                    {itm.weight} · {itm.grindOption}
                  </span>
                </div>
              ))}
            </div>
            {extraCount > 0 && (
              <div className="text-[5.8px] italic mt-0.5">
                + {extraCount} overig(e) artikel(en) — zie factuur
              </div>
            )}
            {ship.isNonEu && (
              <div className="mt-1 border border-black px-1 py-0.5 text-[5.4px] font-bold">
                CUSTOMS / DOUANE: HS 0901.21 — Gebrande koffie / Roasted coffee (non-decaf) · Origin:
                BE roasted
              </div>
            )}
          </div>

          {/* Zone G: QR + ISO 780 Handling Symbols */}
          <div className="border-t-2 border-black pt-1.5 mt-1 flex items-center gap-2">
            <img
              src={qrImgSrc}
              alt="Order & Factuur QR"
              className="w-12 h-12 border border-black p-0.5 bg-white shrink-0"
              style={{ imageRendering: 'pixelated' }}
            />
            <div className="flex-1 min-w-0 leading-tight text-[6px]">
              <div className="font-mono text-[9.5px] font-black truncate">#{ship.orderNumber}</div>
              <div className="truncate">
                Factuur: #{ship.invoiceNumber} · {ship.senderWebsite}
              </div>
              <div className="font-black uppercase text-[5.8px]">
                Vers gebrande koffie / Roasted coffee
              </div>
              <div className="flex items-center gap-1.5 mt-1">
                <svg
                  viewBox="0 0 24 24"
                  className="w-5 h-5 border border-black p-0.5"
                  fill="none"
                  stroke="#000000"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M12 3v1.5" />
                  <path d="M4 12a8 8 0 0 1 16 0Z" />
                  <path d="M12 12v6.5a2 2 0 0 1-4 0" />
                </svg>
                <svg
                  viewBox="0 0 24 24"
                  className="w-5 h-5 border border-black p-0.5"
                  fill="none"
                  stroke="#000000"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M8 17V6m0 0-3 3m3-3 3 3" />
                  <path d="M16 17V6m0 0-3 3m3-3 3 3" />
                  <path d="M4 20h16" />
                </svg>
                <svg
                  viewBox="0 0 24 24"
                  className="w-5 h-5 border border-black p-0.5"
                  fill="none"
                  stroke="#000000"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M7 4h10l-1 6a4 4 0 0 1-8 0L7 4Z" />
                  <path d="M12 14v6" />
                  <path d="M8.5 20h7" />
                </svg>
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // Default: Pure Black & White 80×80 mm (8×8 cm) coffee packaging label
  const data = resolvedData || resolveReceiptData(order, item, overrides);
  const qrImgSrc = buildQrImgUrl(
    data.qrUrl || `https://www.maison-milau.be/order/${encodeURIComponent(data.orderNumber)}`,
    150
  );
  const { notesLine, extraMetaLine, storyText } = deduplicateCoffeeLabelDetails(data);

  return (
    <div className={`receipt-label-wrapper ${className}`}>
      <div
        className="relative bg-white text-black mx-auto w-[346px] sm:w-[388px] aspect-square p-2 overflow-hidden"
        style={{
          fontFamily: 'Arial, Helvetica, sans-serif',
          boxShadow: isInteractivePreview ? '0 8px 20px -6px rgba(0,0,0,0.2)' : 'none',
        }}
      >
        {/* Pure B&W double fine-line frame */}
        <div
          className="w-full h-full border-[1.8px] border-black p-[10px] flex flex-col justify-between overflow-hidden bg-white"
          style={{
            outline: '1px solid #000000',
            outlineOffset: '-4px',
          }}
        >
          {/* Top: Solid black Maison Milau logo + personalized dedication */}
          <div className="text-center">
            <div className="flex justify-center items-center mb-1">
              <img
                src="/images/logo-header.png"
                alt="Maison Milau"
                className="h-[38px] w-auto max-w-[180px] object-contain"
                style={{ filter: 'grayscale(100%) brightness(0)' }}
              />
            </div>

            {data.showDedication !== false && (
              <div className="flex items-center gap-1.5 mb-0.5">
                <span className="flex-1 h-px bg-black" />
                <span
                  className="text-[9.5px] italic text-black truncate max-w-[265px]"
                  style={{ fontFamily: "Georgia, 'Times New Roman', serif" }}
                >
                  Speciaal gebrand voor <strong className="not-italic">{data.customerName}</strong>
                </span>
                <span className="flex-1 h-px bg-black" />
              </div>
            )}
          </div>

          {/* Middle: Unique Title, Full Story, Non-Duplicated Meta & HACCP */}
          <div className="flex-1 flex flex-col justify-center gap-1.5 min-h-0">
            <div
              className="text-center text-[14.5px] font-bold leading-[1.08] text-black line-clamp-2"
              style={{ fontFamily: "Georgia, 'Times New Roman', serif" }}
            >
              {data.productName}
            </div>

            {notesLine && (
              <div className="text-center text-[8px] font-bold uppercase tracking-[0.06em] text-black truncate">
                {notesLine}
              </div>
            )}

            {storyText && (
              <div
                className="text-center text-[9.6px] italic leading-[1.28] text-black border-y border-black py-1.5 px-1.5 line-clamp-7"
                style={{ fontFamily: "Georgia, 'Times New Roman', serif" }}
              >
                {storyText}
              </div>
            )}

            {extraMetaLine && (
              <div className="text-center text-[8px] font-bold text-black truncate">
                {extraMetaLine}
              </div>
            )}

            {/* Net weight, grind & SCA score */}
            <div className="flex items-center justify-center gap-1.5 text-[9.2px] font-bold text-black whitespace-nowrap">
              <span className="font-black text-[10.2px]">{data.weightDisplay}</span>
              <span>|</span>
              <span>{data.grindOption}</span>
              {data.scaScore && (
                <>
                  <span>|</span>
                  <span>SCA {data.scaScore}</span>
                </>
              )}
            </div>

            {/* HACCP Traceability bar (pure B&W) */}
            <div className="grid grid-cols-[0.95fr_1.1fr_1.35fr] border border-black bg-white">
              <div className="px-1 py-1 border-r border-black text-center min-w-0">
                <div className="text-[5.8px] font-bold uppercase text-black">Branddatum</div>
                <div className="text-[8.8px] font-black text-black tabular-nums truncate">
                  {data.roastDateDisplay}
                </div>
              </div>
              <div className="px-1 py-1 border-r border-black text-center min-w-0">
                <div className="text-[5.8px] font-bold uppercase text-black">
                  T.H.T. (best before)
                </div>
                <div className="text-[8.8px] font-black text-black tabular-nums truncate">
                  {data.bestBeforeDisplay}
                </div>
              </div>
              <div className="px-1 py-1 text-center min-w-0">
                <div className="text-[5.8px] font-bold uppercase text-black">
                  Lot / Batch (HACCP)
                </div>
                <div className="text-[7.6px] font-black font-mono text-black truncate">
                  {data.lotNumber}
                </div>
              </div>
            </div>

            {data.customNotes && (
              <div
                className="text-center text-[8.8px] italic text-black truncate"
                style={{ fontFamily: "Georgia, 'Times New Roman', serif" }}
              >
                “{shortenText(data.customNotes, 72)}”
              </div>
            )}
          </div>

          {/* Footer: Pure B&W QR + Compact EU 1169/2011 / FAVV Info */}
          <div className="border-t border-black pt-1.5 flex items-center gap-2">
            <div className="flex flex-col items-center shrink-0">
              <img
                src={qrImgSrc}
                alt="QR Koffiedossier & Factuur"
                className="w-[52px] h-[52px] border border-black p-0.5 bg-white"
                style={{ imageRendering: 'pixelated' }}
              />
              <span className="text-[5.2px] font-bold uppercase tracking-tight text-black mt-0.5 whitespace-nowrap">
                Dossier &amp; factuur
              </span>
            </div>

            <div className="flex-1 min-w-0 text-[6.8px] leading-[1.28] text-black space-y-0.5">
              <div>
                <strong>{data.legalProductName}</strong> · {data.ingredientsText} (
                {data.allergensText})
              </div>
              <div>
                <strong>Bewaar:</strong> {data.storageText}
                {data.brewAdvice && (
                  <>
                    {' '}
                    · <strong>Zet:</strong> {data.brewAdvice}
                  </>
                )}
              </div>
              <div className="pt-0.5 border-t border-dashed border-black text-[6.2px] font-semibold leading-[1.22]">
                <strong>Maison Milau</strong> · {ROASTERY_STREET}, 9200 Oudegem (BE) ·{' '}
                {ROASTERY_VAT} · {ROASTERY_PHONE_DISPLAY} · #{data.orderNumber}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
