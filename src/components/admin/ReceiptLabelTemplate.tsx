import React from 'react';
import { Order, CartItem } from '../../types';
import { getCoffeeDossier } from '../../data/coffeeDiscoveryHelpers';
import { CONFIG } from '../../config';

export type ReceiptLabelFormat =
  | 'shipping_100x150mm'
  | 'coffee_80x80mm'
  // Legacy aliases retained for backwards compatibility
  | 'label_100x150mm'
  | 'thermal_80mm';

export type CanonicalLabelFormat = 'shipping_100x150mm' | 'coffee_80x80mm';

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

export interface ReceiptLabelData {
  orderNumber: string;
  orderDate: string;
  customerName: string;
  customerEmail?: string;
  productName: string;
  origin?: string;
  varietal?: string;
  processingMethod?: string;
  roastLevel?: string;
  grindOption: string;
  weight: string;
  roastDate: string;
  lotNumber: string;
  bestBefore: string;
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
  // Sender (Maison Milau)
  senderName: string;
  senderStreet: string;
  senderCity: string;
  senderCountry: string;
  senderPhone: string;
  senderEmail: string;
  senderVat: string;
  senderWebsite: string;
  // Recipient
  recipientName: string;
  recipientCompany?: string;
  recipientStreet: string;
  recipientPostalCode: string;
  recipientCity: string;
  recipientCountry: string;
  recipientPhone?: string;
  recipientEmail?: string;
  // Delivery & package info
  deliveryBadge: string;
  isLocalFreeDelivery: boolean;
  totalItemsCount: number;
  totalWeightLabel: string;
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

function parseWeightToGrams(weightLabel?: string): number {
  if (!weightLabel) return 250;
  const raw = weightLabel.toLowerCase().replace(',', '.').trim();
  if (raw.includes('cap')) return 60; // ~10 capsules box
  const kgMatch = raw.match(/(\d+(?:\.\d+)?)\s*kg/);
  if (kgMatch) return Math.round(parseFloat(kgMatch[1]) * 1000);
  const gMatch = raw.match(/(\d+(?:\.\d+)?)\s*g/);
  if (gMatch) return Math.round(parseFloat(gMatch[1]));
  const num = parseFloat(raw);
  return Number.isFinite(num) && num > 0 ? Math.round(num) : 250;
}

function formatTotalWeight(grams: number): string {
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

/**
 * Intelligent helper to resolve personalized 8x8 cm coffee bag label data
 * from Order & CartItem (pre-existing roast/lot data or smart defaults)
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

  const customerName = order?.customerName || 'Koffieliefhebber';
  const customerEmail = order?.customerEmail;
  const invoiceNumber = formatInvoiceNumber(order, orderNumber);

  const fallbackItem = order?.items && order.items.length > 0 ? order.items[0] : null;
  const effectiveItem = item || fallbackItem;

  const productName = effectiveItem?.productName || 'Maison Milau Specialty Roast';
  const weight = effectiveItem?.variantWeight || '250g';
  const grindOption = effectiveItem?.grindOption || 'Volle bonen';

  const productId = effectiveItem?.productId || '';
  const cleanId = productId.replace(/^prod-/, '');
  const dossier = getCoffeeDossier(cleanId) || getCoffeeDossier(productId);

  const coffeeCode =
    productName
      .replace(/^(milau|maison milau)\s*/i, '')
      .slice(0, 4)
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, '') || 'MLU';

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
    overrides?.lotNumber ||
    (itemAny.lot_number as string) ||
    (itemAny.lotNumber as string) ||
    (orderAny?.lot_number as string) ||
    (orderAny?.lotNumber as string) ||
    (orderAny?.batchNumber as string) ||
    `LOT-${todayDigits}-${coffeeCode}`;

  let bestBefore = '';
  try {
    const rDate = new Date(resolvedRoastDate);
    if (!isNaN(rDate.getTime())) {
      rDate.setMonth(rDate.getMonth() + 6);
      bestBefore = rDate.toISOString().slice(0, 10);
    } else {
      bestBefore = 'Zie verpakking (+6M)';
    }
  } catch {
    bestBefore = '6 maanden na branddatum';
  }

  const origin =
    overrides?.origin ||
    dossier?.originStory?.slice(0, 58) ||
    'Specialty Arabica Selectie';
  const varietal = overrides?.varietal || dossier?.varietyInfo || '100% Arabica';
  const processingMethod =
    overrides?.processingMethod || 'Handgeplukt · Ambachtelijk gebrand';
  const roastLevel = overrides?.roastLevel || 'Medium Branding';
  const scaScore =
    overrides?.scaScore || (dossier as { scaScore?: string })?.scaScore || '';
  const flavourNotes =
    overrides?.flavourNotes ||
    dossier?.signatureCharacteristics?.slice(0, 3) ||
    ['Chocolade', 'Karamel', 'Noten'];

  const qrUrl = overrides?.qrUrl || buildInvoiceQrUrl(invoiceNumber);

  return {
    orderNumber,
    orderDate,
    customerName,
    customerEmail,
    productName,
    origin,
    varietal,
    processingMethod,
    roastLevel,
    grindOption,
    weight,
    roastDate: resolvedRoastDate,
    lotNumber: resolvedLotNumber,
    bestBefore,
    flavourNotes,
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
    ...overrides,
  };
}

/**
 * Resolves shipping box label data (100x150mm) from an Order and optional overrides.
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

  const recipientPhone =
    overrides?.recipientPhone ??
    String(
      orderAny.customerPhone ||
        orderAny.phone ||
        addrAny.phone ||
        ''
    ).trim();

  const isLocalFreeDelivery =
    recipientPostalCode.startsWith('9200') ||
    recipientCity.toLowerCase().includes('dendermonde') ||
    recipientCity.toLowerCase().includes('oudegem');

  const deliveryBadge =
    overrides?.deliveryBadge ||
    (isLocalFreeDelivery
      ? 'GRATIS LOKALE LEVERING · GROOT DENDERMONDE (9200)'
      : order?.shippingCost === 0
        ? `GRATIS VERZENDING · ${recipientCountry.toUpperCase()}`
        : `PAKKETVERZENDING · ${recipientCountry.toUpperCase()}`);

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
  const totalGrams = items.reduce(
    (sum, itm) => sum + parseWeightToGrams(itm.weight) * itm.quantity,
    0
  );

  return {
    orderNumber,
    invoiceNumber,
    orderDateShort,
    trackingCode: overrides?.trackingCode ?? order?.trackingCode,
    senderName: 'MAISON MILAU',
    senderStreet: ROASTERY_STREET,
    senderCity: ROASTERY_CITY,
    senderCountry: ROASTERY_COUNTRY,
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
    recipientPhone: recipientPhone || undefined,
    recipientEmail: overrides?.recipientEmail ?? order?.customerEmail,
    deliveryBadge,
    isLocalFreeDelivery,
    totalItemsCount,
    totalWeightLabel: formatTotalWeight(totalGrams),
    items,
    deliveryNote: overrides?.deliveryNote,
    qrUrl: overrides?.qrUrl || buildInvoiceQrUrl(invoiceNumber),
  };
}

/**
 * Inner HTML markup for a single 80x80 mm personalized coffee packaging label.
 */
function buildCoffee80x80BodyHtml(data: ReceiptLabelData): string {
  const qrImgSrc = buildQrImgUrl(
    data.qrUrl || `https://www.maison-milau.be/order/${encodeURIComponent(data.orderNumber)}`,
    140
  );
  const notesText =
    data.flavourNotes && data.flavourNotes.length > 0
      ? data.flavourNotes.slice(0, 3).join(' · ')
      : '';

  return `
  <div class="bag-label">
    <div>
      <!-- HEADER -->
      <div class="bag-header">
        <div class="bag-brand-row">
          <span class="bag-brand">${escapeHtml(data.roasteryName)}</span>
          <span class="bag-order">#${escapeHtml(data.orderNumber)}</span>
        </div>
        <div class="bag-sub">Ambachtelijke Koffiebranderij · Oudegem</div>
      </div>

      <!-- PERSONALIZED CALLOUT -->
      <div class="bag-personal">
        ★ SPECIAAL GEBRAND VOOR ${escapeHtml(data.customerName.toUpperCase())} ★
      </div>

      <!-- COFFEE TITLE & KEY SPECS -->
      <div class="bag-title">${escapeHtml(data.productName)}</div>

      <div class="bag-specs-bar">
        <span>${escapeHtml(data.weight.toUpperCase())}</span>
        <span>·</span>
        <span>${escapeHtml(data.grindOption.toUpperCase())}</span>
        ${data.scaScore ? `<span>·</span><span>SCA ${escapeHtml(data.scaScore)}</span>` : ''}
      </div>

      <div class="bag-meta">
        <div class="bag-meta-line"><strong>Origine:</strong> ${escapeHtml(data.origin)}</div>
        ${notesText ? `<div class="bag-meta-line"><strong>Smaak:</strong> ${escapeHtml(notesText)}</div>` : ''}
      </div>

      <!-- TRACEABILITY BOX -->
      <div class="bag-trace">
        <div class="bag-trace-row">
          <span>BRANDDATUM:</span>
          <span class="bag-date-pill">${escapeHtml(data.roastDate)}</span>
        </div>
        <div class="bag-trace-row">
          <span>LOT / BATCH:</span>
          <span class="font-bold">${escapeHtml(data.lotNumber)}</span>
        </div>
        <div class="bag-trace-row bag-tht">
          <span>T.H.T. (+6M):</span>
          <span class="font-bold">${escapeHtml(data.bestBefore)}</span>
        </div>
      </div>

      ${data.customNotes ? `<div class="bag-note">"${escapeHtml(data.customNotes)}"</div>` : ''}
    </div>

    <!-- FOOTER WITH QR & FAVV LEGAL INFO -->
    <div class="bag-footer">
      <img class="bag-qr" src="${escapeHtml(qrImgSrc)}" alt="QR Factuur & Dossier" />
      <div class="bag-legal">
        <div class="bag-qr-head">SCAN: FACTUUR &amp; DOSSIER</div>
        <div>Ref: #${escapeHtml(data.invoiceNumber)}</div>
        <div class="bag-legal-small">
          100% ambachtelijk gebrande koffie.<br>
          Koel, droog &amp; donker bewaren.<br>
          ${escapeHtml(data.roasteryVat)} · ${escapeHtml(data.roasteryPhone || ROASTERY_PHONE_DISPLAY)}
        </div>
      </div>
    </div>
  </div>`;
}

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
    background: #ffffff;
    color: #000000;
    font-family: 'Space Mono', 'Courier New', Courier, monospace;
    width: 80mm;
    margin: 0;
    padding: 0;
  }
  .bag-label {
    width: 80mm;
    height: 80mm;
    padding: 3.2mm 3.5mm 3mm 3.5mm;
    overflow: hidden;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    background: #ffffff;
    page-break-after: always;
    break-after: page;
  }
  .bag-label:last-child {
    page-break-after: auto;
    break-after: auto;
  }
  .font-bold { font-weight: bold; }
  .bag-header {
    border-bottom: 1.5px solid #000000;
    padding-bottom: 1.4mm;
    margin-bottom: 1.6mm;
  }
  .bag-brand-row {
    display: flex;
    justify-content: space-between;
    align-items: baseline;
  }
  .bag-brand {
    font-size: 11px;
    font-weight: 900;
    letter-spacing: 1.4px;
  }
  .bag-order {
    font-size: 7.5px;
    font-weight: bold;
  }
  .bag-sub {
    font-size: 6.5px;
    letter-spacing: 0.4px;
    text-transform: uppercase;
    margin-top: 0.3mm;
  }
  .bag-personal {
    border: 1px solid #000000;
    text-align: center;
    padding: 1mm 1.5mm;
    font-size: 6.8px;
    font-weight: 900;
    letter-spacing: 0.3px;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    margin-bottom: 1.8mm;
  }
  .bag-title {
    font-size: 11px;
    font-weight: 900;
    text-align: center;
    text-transform: uppercase;
    line-height: 1.15;
    max-height: 8.5mm;
    overflow: hidden;
    margin-bottom: 1.4mm;
  }
  .bag-specs-bar {
    display: flex;
    justify-content: center;
    gap: 1.6mm;
    font-size: 7.2px;
    font-weight: 900;
    border-top: 1px dashed #000000;
    border-bottom: 1px dashed #000000;
    padding: 1mm 0;
    margin-bottom: 1.4mm;
    white-space: nowrap;
    overflow: hidden;
  }
  .bag-meta {
    font-size: 6.6px;
    line-height: 1.28;
    margin-bottom: 1.6mm;
  }
  .bag-meta-line {
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .bag-trace {
    border: 1px solid #000000;
    background: #f5f5f5;
    padding: 1.3mm 2mm;
    font-size: 7.2px;
    line-height: 1.35;
  }
  .bag-trace-row {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 2mm;
    white-space: nowrap;
  }
  .bag-date-pill {
    background: #000000;
    color: #ffffff;
    font-weight: 900;
    padding: 0.2mm 1.4mm;
    font-size: 7px;
    letter-spacing: 0.4px;
  }
  .bag-tht {
    font-size: 6.7px;
    margin-top: 0.3mm;
  }
  .bag-note {
    font-size: 6.4px;
    font-style: italic;
    text-align: center;
    margin-top: 1.2mm;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .bag-footer {
    border-top: 1px dashed #000000;
    padding-top: 1.8mm;
    display: flex;
    align-items: center;
    gap: 2.5mm;
  }
  .bag-qr {
    width: 15.5mm;
    height: 15.5mm;
    flex-shrink: 0;
    image-rendering: pixelated;
    border: 0.5px solid #000000;
    padding: 0.5mm;
    background: #ffffff;
  }
  .bag-legal {
    font-size: 6px;
    line-height: 1.25;
    overflow: hidden;
  }
  .bag-qr-head {
    font-size: 6.6px;
    font-weight: 900;
    letter-spacing: 0.2px;
  }
  .bag-legal-small {
    margin-top: 0.6mm;
    font-size: 5.7px;
    line-height: 1.22;
  }
`;

/**
 * Generates standalone HTML for one personalized 80x80 mm (8x8 cm) coffee bag label.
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
 * Generates ONE multi-page standalone HTML document containing all 80x80 mm coffee bag labels
 * so the browser opens a single print dialog instead of blocking popups.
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
 * Generates standalone HTML for a 100x150 mm shipping box label.
 */
export function generateShippingLabelHtml(data: ShippingLabelData): string {
  const qrImgSrc = buildQrImgUrl(
    data.qrUrl || `https://www.maison-milau.be/order/${encodeURIComponent(data.orderNumber)}`,
    180
  );
  const maxVisibleItems = 8;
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
      background: #ffffff;
      color: #000000;
      font-family: Arial, Helvetica, sans-serif;
      overflow: hidden;
    }
    .ship-label {
      width: 100mm;
      height: 150mm;
      padding: 4.5mm 5mm 4mm 5mm;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      border: 0.4mm solid #000000;
      background: #ffffff;
    }
    .ship-top {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      border-bottom: 2.2px solid #000000;
      padding-bottom: 2.8mm;
      gap: 3mm;
    }
    .ship-brand {
      font-size: 15px;
      font-weight: 900;
      letter-spacing: 1.5px;
      line-height: 1.05;
    }
    .ship-brand-sub {
      font-size: 7.5px;
      text-transform: uppercase;
      letter-spacing: 0.6px;
      margin-top: 0.6mm;
      font-weight: 700;
    }
    .ship-sender {
      text-align: right;
      font-size: 7px;
      line-height: 1.3;
    }
    .ship-sender-label {
      font-weight: 900;
      text-transform: uppercase;
      letter-spacing: 0.5px;
      font-size: 6.5px;
    }
    .ship-banner {
      background: #000000;
      color: #ffffff;
      text-align: center;
      font-size: 8.5px;
      font-weight: 900;
      letter-spacing: 0.8px;
      padding: 1.8mm 2mm;
      margin: 2.8mm 0;
      text-transform: uppercase;
    }
    .ship-recipient {
      border: 1.5px solid #000000;
      padding: 3.5mm 4mm;
      margin-bottom: 2.8mm;
    }
    .ship-recipient-label {
      font-size: 7px;
      font-weight: 900;
      letter-spacing: 1px;
      text-transform: uppercase;
      margin-bottom: 1.4mm;
      color: #222222;
    }
    .ship-recipient-company {
      font-size: 10px;
      font-weight: 700;
      margin-bottom: 0.5mm;
    }
    .ship-recipient-name {
      font-size: 15px;
      font-weight: 900;
      line-height: 1.15;
      margin-bottom: 1.4mm;
    }
    .ship-recipient-street {
      font-size: 11.5px;
      font-weight: 700;
      line-height: 1.25;
    }
    .ship-recipient-city {
      font-size: 16px;
      font-weight: 900;
      letter-spacing: 0.3px;
      line-height: 1.2;
      margin-top: 0.8mm;
    }
    .ship-recipient-country {
      font-size: 10.5px;
      font-weight: 800;
      text-transform: uppercase;
      letter-spacing: 0.8px;
      margin-top: 0.8mm;
    }
    .ship-recipient-contact {
      border-top: 1px dashed #666666;
      margin-top: 2.2mm;
      padding-top: 1.5mm;
      font-size: 8px;
      display: flex;
      justify-content: space-between;
      gap: 2mm;
      flex-wrap: wrap;
    }
    .ship-meta-grid {
      display: flex;
      border: 1px solid #000000;
      margin-bottom: 2.8mm;
    }
    .ship-meta-cell {
      flex: 1;
      padding: 1.8mm 2.2mm;
      border-right: 1px solid #000000;
    }
    .ship-meta-cell:last-child {
      border-right: none;
    }
    .ship-meta-key {
      font-size: 6px;
      font-weight: 900;
      letter-spacing: 0.5px;
      text-transform: uppercase;
      color: #333333;
    }
    .ship-meta-val {
      font-family: 'Courier New', monospace;
      font-size: 9px;
      font-weight: 900;
      margin-top: 0.5mm;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .ship-note {
      border: 1px dashed #000000;
      padding: 1.6mm 2.5mm;
      font-size: 7.8px;
      font-weight: 700;
      margin-bottom: 2.8mm;
    }
    .ship-items {
      border-top: 1.5px solid #000000;
      padding-top: 2mm;
      flex: 1;
      overflow: hidden;
    }
    .ship-items-title {
      font-size: 7px;
      font-weight: 900;
      letter-spacing: 0.7px;
      text-transform: uppercase;
      margin-bottom: 1.2mm;
    }
    .ship-item-row {
      display: flex;
      align-items: baseline;
      gap: 1.6mm;
      font-size: 7.6px;
      line-height: 1.35;
      border-bottom: 0.5px dotted #999999;
      padding: 0.5mm 0;
    }
    .ship-item-qty {
      font-weight: 900;
      min-width: 6mm;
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
      font-size: 6.8px;
      white-space: nowrap;
      color: #222222;
    }
    .ship-extra {
      font-size: 7px;
      font-style: italic;
      margin-top: 1mm;
    }
    .ship-footer {
      border-top: 2px solid #000000;
      padding-top: 2.4mm;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 3mm;
    }
    .ship-qr {
      width: 20mm;
      height: 20mm;
      flex-shrink: 0;
      image-rendering: pixelated;
      border: 0.6px solid #000000;
      padding: 0.8mm;
    }
    .ship-footer-center {
      flex: 1;
      font-size: 7.4px;
      line-height: 1.35;
    }
    .ship-ref-big {
      font-family: 'Courier New', monospace;
      font-size: 12px;
      font-weight: 900;
      letter-spacing: 0.5px;
    }
    .ship-tracking {
      font-family: 'Courier New', monospace;
      font-size: 7.5px;
      font-weight: 700;
      margin-top: 0.5mm;
    }
    .ship-handling {
      margin-top: 1.2mm;
      font-size: 6.8px;
      font-weight: 900;
      letter-spacing: 0.3px;
      text-transform: uppercase;
      border: 1px solid #000000;
      display: inline-block;
      padding: 0.5mm 1.4mm;
    }
  </style>
</head>
<body>
  <div class="ship-label">
    <div>
      <!-- TOP SENDER HEADER -->
      <div class="ship-top">
        <div>
          <div class="ship-brand">${escapeHtml(data.senderName)}</div>
          <div class="ship-brand-sub">Ambachtelijke Koffiebranderij</div>
        </div>
        <div class="ship-sender">
          <div class="ship-sender-label">Afzender:</div>
          <div>${escapeHtml(data.senderStreet)}, ${escapeHtml(data.senderCity)}</div>
          <div>${escapeHtml(data.senderPhone)} · ${escapeHtml(data.senderEmail)}</div>
          <div>${escapeHtml(data.senderVat)}</div>
        </div>
      </div>

      <!-- DELIVERY BANNER -->
      <div class="ship-banner">${escapeHtml(data.deliveryBadge)}</div>

      <!-- RECIPIENT BLOCK -->
      <div class="ship-recipient">
        <div class="ship-recipient-label">Aan / Ontvanger:</div>
        ${data.recipientCompany ? `<div class="ship-recipient-company">${escapeHtml(data.recipientCompany)}</div>` : ''}
        <div class="ship-recipient-name">${escapeHtml(data.recipientName)}</div>
        <div class="ship-recipient-street">${escapeHtml(data.recipientStreet)}</div>
        <div class="ship-recipient-city">${escapeHtml(data.recipientPostalCode)} ${escapeHtml(data.recipientCity)}</div>
        <div class="ship-recipient-country">${escapeHtml(data.recipientCountry)}</div>
        ${
          data.recipientPhone || data.recipientEmail
            ? `<div class="ship-recipient-contact">
                ${data.recipientPhone ? `<span><strong>Tel:</strong> ${escapeHtml(data.recipientPhone)}</span>` : ''}
                ${data.recipientEmail ? `<span>${escapeHtml(data.recipientEmail)}</span>` : ''}
              </div>`
            : ''
        }
      </div>

      <!-- ORDER / PACKAGE META GRID -->
      <div class="ship-meta-grid">
        <div class="ship-meta-cell">
          <div class="ship-meta-key">Bestelling</div>
          <div class="ship-meta-val">#${escapeHtml(data.orderNumber)}</div>
        </div>
        <div class="ship-meta-cell">
          <div class="ship-meta-key">Datum</div>
          <div class="ship-meta-val">${escapeHtml(data.orderDateShort)}</div>
        </div>
        <div class="ship-meta-cell">
          <div class="ship-meta-key">Pakket</div>
          <div class="ship-meta-val">${escapeHtml(data.totalItemsCount)} st. · ${escapeHtml(data.totalWeightLabel)}</div>
        </div>
      </div>

      ${data.deliveryNote ? `<div class="ship-note">LEVERINSTRUCTIE: ${escapeHtml(data.deliveryNote)}</div>` : ''}
    </div>

    <!-- PACKING LIST -->
    <div class="ship-items">
      <div class="ship-items-title">Inhoud van de doos (${escapeHtml(data.totalItemsCount)} artikelen):</div>
      ${itemsHtml}
      ${extraItemsCount > 0 ? `<div class="ship-extra">+ ${extraItemsCount} bijkomend(e) artikel(en) — zie factuur</div>` : ''}
    </div>

    <!-- FOOTER QR & HANDLING NOTICE -->
    <div class="ship-footer">
      <img class="ship-qr" src="${escapeHtml(qrImgSrc)}" alt="QR Order & Factuur" />
      <div class="ship-footer-center">
        <div style="font-size: 6.5px; font-weight: 900; text-transform: uppercase;">Orderreferentie</div>
        <div class="ship-ref-big">#${escapeHtml(data.orderNumber)}</div>
        ${data.trackingCode ? `<div class="ship-tracking">Track: ${escapeHtml(data.trackingCode)}</div>` : `<div style="font-size: 6.6px;">Factuur: #${escapeHtml(data.invoiceNumber)} · ${escapeHtml(data.senderWebsite)}</div>`}
        <div class="ship-handling">Vers gebrande koffie · Droog &amp; koel bewaren</div>
      </div>
    </div>
  </div>
</body>
</html>`;
}

/**
 * Generates an ultra-crisp standalone HTML string for isolated iframe printing.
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
 * Guarantees zero interference with parent application styles.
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
    setTimeout(triggerPrintNow, 200);
    return;
  }

  let pending = imgs.length;
  const doneOne = () => {
    pending -= 1;
    if (pending <= 0) {
      setTimeout(triggerPrintNow, 120);
    }
  };

  imgs.forEach((img) => {
    if (img.complete) {
      doneOne();
    } else {
      img.addEventListener('load', doneOne, { once: true });
      img.addEventListener('error', doneOne, { once: true });
    }
  });

  // Safety fallback if external QR service is slow/offline
  setTimeout(triggerPrintNow, 1500);
}

interface ReceiptLabelTemplateProps {
  order: Partial<Order>;
  item?: Partial<CartItem>;
  overrides?: Partial<ReceiptLabelData>;
  shippingOverrides?: Partial<ShippingLabelData>;
  format?: ReceiptLabelFormat;
  className?: string;
  isInteractivePreview?: boolean;
}

/**
 * Visual Preview Component matching exact physical proportions:
 * - 100×150 mm (2:3 portrait) shipping box label
 * - 80×80 mm (1:1 square) personalized coffee packaging label
 */
export const ReceiptLabelTemplate: React.FC<ReceiptLabelTemplateProps> = ({
  order,
  item,
  overrides,
  shippingOverrides,
  format = 'coffee_80x80mm',
  className = '',
  isInteractivePreview = false,
}) => {
  const canonical = normalizeLabelFormat(format);

  if (canonical === 'shipping_100x150mm') {
    const ship = resolveShippingLabelData(order, shippingOverrides);
    const qrImgSrc = buildQrImgUrl(ship.qrUrl, 160);
    const visibleItems = ship.items.slice(0, 8);
    const extraCount = Math.max(0, ship.items.length - 8);

    return (
      <div className={`receipt-label-wrapper ${className}`}>
        <div
          className="relative bg-white text-black border border-stone-900 mx-auto w-[320px] sm:w-[340px] aspect-[100/150] p-4 flex flex-col justify-between overflow-hidden"
          style={{
            fontFamily: 'Arial, Helvetica, sans-serif',
            boxShadow: isInteractivePreview
              ? '0 10px 25px -5px rgba(0,0,0,0.12), 0 8px 10px -6px rgba(0,0,0,0.08)'
              : 'none',
          }}
        >
          <div>
            {/* Sender header */}
            <div className="flex justify-between items-start border-b-2 border-black pb-2 gap-2">
              <div>
                <div className="text-[13px] font-black tracking-wider leading-none">
                  {ship.senderName}
                </div>
                <div className="text-[7px] font-bold uppercase tracking-wide mt-0.5 text-stone-800">
                  Ambachtelijke Koffiebranderij
                </div>
              </div>
              <div className="text-right text-[6.5px] leading-tight text-stone-800">
                <div className="font-black uppercase">Afzender:</div>
                <div>
                  {ship.senderStreet}, {ship.senderCity}
                </div>
                <div>
                  {ship.senderPhone} · {ship.senderEmail}
                </div>
                <div>{ship.senderVat}</div>
              </div>
            </div>

            {/* Delivery Banner */}
            <div className="bg-black text-white text-center text-[7.5px] font-black tracking-wide uppercase py-1 px-2 my-2">
              {ship.deliveryBadge}
            </div>

            {/* Recipient Box */}
            <div className="border-[1.5px] border-black p-2.5 mb-2">
              <div className="text-[6.5px] font-black uppercase tracking-wider text-stone-700 mb-1">
                Aan / Ontvanger:
              </div>
              {ship.recipientCompany && (
                <div className="text-[9px] font-bold leading-tight">{ship.recipientCompany}</div>
              )}
              <div className="text-[13px] font-black leading-tight">{ship.recipientName}</div>
              <div className="text-[10px] font-bold leading-snug mt-0.5">
                {ship.recipientStreet}
              </div>
              <div className="text-[14px] font-black leading-tight mt-0.5">
                {ship.recipientPostalCode} {ship.recipientCity}
              </div>
              <div className="text-[9px] font-extrabold uppercase tracking-wide mt-0.5">
                {ship.recipientCountry}
              </div>
              {(ship.recipientPhone || ship.recipientEmail) && (
                <div className="border-t border-dashed border-stone-500 mt-1.5 pt-1 text-[7.5px] flex justify-between flex-wrap gap-1">
                  {ship.recipientPhone && (
                    <span>
                      <strong>Tel:</strong> {ship.recipientPhone}
                    </span>
                  )}
                  {ship.recipientEmail && <span className="truncate">{ship.recipientEmail}</span>}
                </div>
              )}
            </div>

            {/* Meta Grid */}
            <div className="grid grid-cols-3 border border-black mb-2 text-[7px]">
              <div className="p-1.5 border-r border-black">
                <div className="text-[5.5px] font-black uppercase text-stone-600">Bestelling</div>
                <div className="font-mono font-black text-[8px] truncate">#{ship.orderNumber}</div>
              </div>
              <div className="p-1.5 border-r border-black">
                <div className="text-[5.5px] font-black uppercase text-stone-600">Datum</div>
                <div className="font-mono font-black text-[8px]">{ship.orderDateShort}</div>
              </div>
              <div className="p-1.5">
                <div className="text-[5.5px] font-black uppercase text-stone-600">Pakket</div>
                <div className="font-mono font-black text-[8px] truncate">
                  {ship.totalItemsCount} st. · {ship.totalWeightLabel}
                </div>
              </div>
            </div>

            {ship.deliveryNote && (
              <div className="border border-dashed border-black px-2 py-1 text-[7px] font-bold mb-2">
                LEVERINSTRUCTIE: {ship.deliveryNote}
              </div>
            )}
          </div>

          {/* Packing list */}
          <div className="border-t-[1.5px] border-black pt-1.5 flex-1 overflow-hidden">
            <div className="text-[6.5px] font-black uppercase tracking-wide mb-1">
              Inhoud van de doos ({ship.totalItemsCount} artikelen):
            </div>
            <div className="divide-y divide-dotted divide-stone-400">
              {visibleItems.map((itm, idx) => (
                <div
                  key={idx}
                  className="flex items-baseline gap-1.5 py-0.5 text-[7px] leading-tight"
                >
                  <span className="font-mono font-black shrink-0">{itm.quantity}×</span>
                  <span className="font-bold truncate flex-1">{itm.productName}</span>
                  <span className="text-[6px] text-stone-700 shrink-0">
                    {itm.weight} · {itm.grindOption}
                  </span>
                </div>
              ))}
            </div>
            {extraCount > 0 && (
              <div className="text-[6.5px] italic mt-1">
                + {extraCount} bijkomend(e) artikel(en) — zie factuur
              </div>
            )}
          </div>

          {/* Bottom QR & Order ref */}
          <div className="border-t-2 border-black pt-2 mt-1 flex items-center gap-2.5">
            <img
              src={qrImgSrc}
              alt="Order & Factuur QR"
              className="w-14 h-14 border border-black p-0.5 bg-white shrink-0"
              style={{ imageRendering: 'pixelated' }}
            />
            <div className="flex-1 min-w-0 leading-tight">
              <div className="text-[6px] font-black uppercase text-stone-700">Orderreferentie</div>
              <div className="font-mono text-[11px] font-black truncate">#{ship.orderNumber}</div>
              {ship.trackingCode ? (
                <div className="font-mono text-[7px] font-bold">Track: {ship.trackingCode}</div>
              ) : (
                <div className="text-[6px] text-stone-700 truncate">
                  Factuur: #{ship.invoiceNumber} · {ship.senderWebsite}
                </div>
              )}
              <div className="mt-1 inline-block border border-black px-1.5 py-0.5 text-[6px] font-black uppercase">
                Vers gebrande koffie · Droog &amp; koel bewaren
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // Default: 80×80 mm (8×8 cm) personalized coffee packaging label
  const data = resolveReceiptData(order, item, overrides);
  const qrImgSrc = buildQrImgUrl(
    data.qrUrl || `https://www.maison-milau.be/order/${encodeURIComponent(data.orderNumber)}`,
    140
  );
  const notesText =
    data.flavourNotes && data.flavourNotes.length > 0
      ? data.flavourNotes.slice(0, 3).join(' · ')
      : '';

  return (
    <div
      className={`receipt-label-wrapper ${className}`}
      style={{
        fontFamily: "'Space Mono', 'Courier New', Courier, monospace",
      }}
    >
      <div
        className="relative bg-white text-black border border-stone-900 mx-auto w-[300px] sm:w-[320px] aspect-square p-3.5 flex flex-col justify-between overflow-hidden"
        style={{
          boxShadow: isInteractivePreview
            ? '0 10px 25px -5px rgba(0,0,0,0.12), 0 8px 10px -6px rgba(0,0,0,0.08)'
            : 'none',
        }}
      >
        <div>
          {/* Header */}
          <div className="border-b-[1.5px] border-black pb-1 mb-1.5">
            <div className="flex justify-between items-baseline">
              <span className="text-[12px] font-black tracking-widest leading-none">
                {data.roasteryName}
              </span>
              <span className="text-[8px] font-bold">#{data.orderNumber}</span>
            </div>
            <div className="text-[6.5px] font-bold tracking-wider uppercase text-stone-700 mt-0.5">
              Ambachtelijke Koffiebranderij · Oudegem
            </div>
          </div>

          {/* Personalized Callout */}
          <div className="border border-black bg-stone-50 text-center py-0.5 px-1.5 mb-1.5 truncate">
            <span className="text-[7px] font-black tracking-wide uppercase">
              ★ Speciaal gebrand voor {data.customerName} ★
            </span>
          </div>

          {/* Coffee Title */}
          <div className="text-center text-[11px] font-black uppercase leading-tight line-clamp-2 mb-1">
            {data.productName}
          </div>

          {/* Key Specs Bar */}
          <div className="flex items-center justify-center gap-1.5 border-y border-dashed border-black py-1 mb-1.5 text-[7.5px] font-black uppercase whitespace-nowrap overflow-hidden">
            <span>{data.weight}</span>
            <span>·</span>
            <span>{data.grindOption}</span>
            {data.scaScore && (
              <>
                <span>·</span>
                <span>SCA {data.scaScore}</span>
              </>
            )}
          </div>

          {/* Origin & Flavour notes */}
          <div className="text-[7px] leading-snug mb-1.5 space-y-0.5">
            <div className="truncate">
              <strong>Origine:</strong> {data.origin}
            </div>
            {notesText && (
              <div className="truncate">
                <strong>Smaak:</strong> {notesText}
              </div>
            )}
          </div>

          {/* Traceability Box */}
          <div className="border border-black bg-stone-50 px-2 py-1 space-y-0.5 text-[7.5px]">
            <div className="flex justify-between items-center">
              <span className="font-bold">BRANDDATUM:</span>
              <span className="bg-black text-white font-black px-1.5 py-px text-[7px] tracking-wider">
                {data.roastDate}
              </span>
            </div>
            <div className="flex justify-between items-center gap-2">
              <span className="font-bold shrink-0">LOT / BATCH:</span>
              <span className="font-black truncate">{data.lotNumber}</span>
            </div>
            <div className="flex justify-between items-center text-[7px]">
              <span className="font-bold">T.H.T. (+6M):</span>
              <span className="font-bold">{data.bestBefore}</span>
            </div>
          </div>

          {data.customNotes && (
            <div className="text-[6.5px] italic text-center mt-1 truncate text-stone-800">
              "{data.customNotes}"
            </div>
          )}
        </div>

        {/* Footer with QR & Legal notice */}
        <div className="border-t border-dashed border-black pt-1.5 flex items-center gap-2">
          <img
            src={qrImgSrc}
            alt="Factuur & Dossier QR"
            className="w-14 h-14 border border-black p-0.5 bg-white shrink-0"
            style={{ imageRendering: 'pixelated' }}
          />
          <div className="text-[6px] leading-tight min-w-0">
            <div className="text-[7px] font-black tracking-wide">SCAN: FACTUUR &amp; DOSSIER</div>
            <div className="font-mono text-stone-700 truncate">Ref: #{data.invoiceNumber}</div>
            <div className="mt-1 text-[5.8px] text-stone-800 leading-tight">
              100% ambachtelijk gebrande koffie.
              <br />
              Koel, droog &amp; donker bewaren.
              <br />
              {data.roasteryVat} · {data.roasteryPhone}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
