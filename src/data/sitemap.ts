// Step 1: Complete Sitemap
// Step 2: All Page Routes
// Step 4: Navigation Menus & Validation Engine

export interface RouteDefinition {
  path: string;
  title: string;
  description: string;
  inNavigation: boolean;
  navLabel?: string;
  parentPath?: string;
  requireAuth?: boolean;
  role?: string;
}

export const SITEMAP: RouteDefinition[] = [
  {
    path: '/',
    title: 'Maison Milau · Specialty Coffee Roastery Belgium & Oudegem',
    description: 'Ambachtelijke specialty coffee branderij in Oudegem, Dendermonde (België). Bestel vers gebrande single origin koffiebonen (SCA 85.5+) en B2B-koffieformules.',
    inNavigation: true,
    navLabel: 'Home',
  },
  {
    path: '/koffies',
    title: 'Koffiegids · Single Origin Specialty Coffee Belgium | Maison Milau',
    description: 'Ontdek terroir, SCA cupping scores en smaakprofielen van onze vers gebrande specialty coffee in België.',
    inNavigation: false,
    navLabel: 'Koffiegids',
  },
  {
    path: '/koffiegids',
    title: 'Koffiegids · Single Origin Specialty Coffee Belgium | Maison Milau',
    description: 'Ontdek terroir, SCA cupping scores en smaakprofielen van onze vers gebrande specialty coffee in België.',
    inNavigation: false,
    navLabel: 'Koffiegids',
  },
  {
    path: '/webshop',
    title: 'Buy Single Origin Specialty Coffee Belgium · Maison Milau',
    description: 'Bestel 7 vers gebrande single origin specialty koffies (SCA 85.5–89.0) in 150g, 250g en 500g. Snelle levering in België, gratis in Groot Dendermonde (9200).',
    inNavigation: true,
    navLabel: 'Webshop',
  },
  {
    path: '/kantoor-en-horeca',
    title: 'B2B Specialty Coffee België · Kantoor & Horeca | Maison Milau',
    description: 'Vers gebrande specialty coffee, professionele espressomachines en staffelkortingen voor kantoren, hotels, cafés en restaurants in heel België.',
    inNavigation: true,
    navLabel: 'Kantoor en Horeca',
  },
  {
    path: '/events',
    title: 'Specialty Coffee Events & Mobile Barista Belgium | Maison Milau',
    description: 'Mobiele specialty coffee bar, professionele barista-catering en espressomachine-verhuur voor evenementen, huwelijken en beurzen in België.',
    inNavigation: true,
    navLabel: 'Events & Verhuur',
  },
  {
    path: '/over-ons',
    title: 'Over Maison Milau · Specialty Coffee Micro-Roastery België',
    description: 'Leer onze artisanale specialty coffee micro-roastery in Oudegem (Dendermonde) kennen: directe herkomst, kleine batches en passie voor eerlijke koffie.',
    inNavigation: true,
    navLabel: 'Over ons',
  },
  {
    path: '/faq',
    title: 'FAQ & Klantenservice · Specialty Coffee België | Maison Milau',
    description: 'Veelgestelde vragen over onze specialty coffee, SCA cupping scores, levering in België, abonnementen en B2B-koffieformules.',
    inNavigation: true,
    navLabel: 'FAQ & Klantenservice',
  },
  {
    path: '/afspraakplanner',
    title: 'Cupping & Atelierbezoek Oudegem · Maison Milau België',
    description: 'Plan een persoonlijke cuppingsessie of zakelijk bezoek aan onze specialty coffee branderij in Oudegem, Dendermonde (België).',
    inNavigation: false,
    navLabel: 'Afspraakplanner',
  },
  {
    path: '/account',
    title: 'Mijn Account · Klantenportaal & Mijn Bedrijf',
    description: 'Beheer bestellingen, facturen, abonnementen, offertes en leveringsadressen.',
    inNavigation: true,
    navLabel: 'Mijn Account',
  },
  {
    path: '/checkout',
    title: 'Afrekenen · Veilige Mollie Betaling',
    description: 'Voltooi uw bestelling veilig via Bancontact, iDEAL, Creditcard of Apple Pay.',
    inNavigation: false,
    navLabel: 'Afrekenen',
  },
  {
    path: '/checkout/success',
    title: 'Bestelling Bevestigd · Maison Milau',
    description: 'Uw betaling is ontvangen en uw order wordt vers gebrand en verwerkt.',
    inNavigation: false,
  },
  {
    path: '/checkout/cancel',
    title: 'Betaling Geannuleerd · Maison Milau',
    description: 'De betaling is geannuleerd. U kunt de betaling opnieuw proberen of de winkelmand wijzigen.',
    inNavigation: false,
  },
  {
    path: '/admin',
    title: 'Beheerder Dashboard · Maison Milau Roastery',
    description: 'Verkoopoverzicht, Mollie transacties, offertes en atelierafspraken.',
    inNavigation: false,
    requireAuth: true,
    role: 'store_admin',
  },
  {
    path: '/privacy',
    title: 'Privacy Policy · Maison Milau',
    description: 'AVG en GDPR gegevensbescherming voor klanten en bezoekers.',
    inNavigation: false,
    navLabel: 'Privacy Policy',
  },
  {
    path: '/cookies',
    title: 'Cookie Policy · Maison Milau',
    description: 'Gebruik van noodzakelijke cookies voor webshop en beveiligde betalingen.',
    inNavigation: false,
    navLabel: 'Cookie Policy',
  },
  {
    path: '/terms',
    title: 'Algemene Voorwaarden & Abonnementen · Maison Milau',
    description: 'Transparante voorwaarden en soepel maandelijks opzegbaar abonnementsbeleid.',
    inNavigation: false,
    navLabel: 'Algemene Voorwaarden',
  },
  {
    path: '/shipping',
    title: 'Verzending & Retourbeleid · Maison Milau',
    description: 'Verzendtarieven, levertijden en herroepingsvoorwaarden.',
    inNavigation: false,
    navLabel: 'Verzending & Retourbeleid',
  },
  {
    path: '/b2b',
    title: 'B2B Zakelijk · Kantoor, Horeca & Groothandel',
    description: 'B2B volumekortingen, zakelijke koffieformules en machinelease.',
    inNavigation: false,
    navLabel: 'B2B',
  },
  {
    path: '/b2b/calculator',
    title: 'B2B Calculator · Groothandelsprijzen & Staffelkorting',
    description: 'Beveiligde rekenmodule voor erkende zakelijke partners van Maison Milau.',
    inNavigation: false,
    navLabel: 'B2B Calculator',
  },
  {
    path: '/calculator',
    title: 'B2B Calculator · Groothandelsprijzen & Staffelkorting',
    description: 'Beveiligde rekenmodule voor erkende zakelijke partners van Maison Milau.',
    inNavigation: false,
    navLabel: 'Calculator',
  },
  {
    path: '/b2b/pending',
    title: 'B2B Aanvraag in Beoordeling · Maison Milau',
    description: 'Uw B2B-aanvraag wordt momenteel beoordeeld door ons team.',
    inNavigation: false,
    navLabel: 'B2B Status',
  },
];

// Webshop Subcategories (for expandable Hamburger Menu & Navigation)
export interface SubCategory {
  id: string;
  name: string;
  categoryFilter: string;
}

export const WEBSHOP_SUBCATEGORIES: SubCategory[] = [
  { id: 'single_origins', name: 'Single Origin Collectie', categoryFilter: 'single_origins' },
];

// Link Validation Rule: Validate every link before rendering!
const VALID_ROUTE_PATHS = new Set(SITEMAP.map((r) => r.path));

export function isValidRoute(path: string): boolean {
  if (!path) return false;
  // Handle paths with query params or hash
  const cleanPath = path.split('?')[0].split('#')[0];
  return VALID_ROUTE_PATHS.has(cleanPath);
}

export function getRouteDefinition(path: string): RouteDefinition | undefined {
  const cleanPath = path.split('?')[0].split('#')[0];
  return SITEMAP.find((r) => r.path === cleanPath);
}
