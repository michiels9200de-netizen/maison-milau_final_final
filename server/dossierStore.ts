import { CoffeeDossier } from '../src/types';

// Master seed list containing all Maison Milau products with complete dossier specifications
export const INITIAL_DOSSIERS: CoffeeDossier[] = [
  {
    id: 'so-rwanda-muyongwe',
    slug: 'so-rwanda-muyongwe',
    productName: 'Rwanda Muyongwe – Gakenke (Fully Washed A+)',
    shortIntro: 'Verfijnde en heldere Oost-Afrikaanse koffie met rode bes, sinaasappelzest, zwarte thee en honing.',
    coffeeStory: 'Een verfijnde en heldere Oost-Afrikaanse koffie van hoge berghellingen in het Gakenke-district. De volledige wassing zorgt voor een zuivere, sappige body met levendige zuren van rode bes en citrus, in balans gebracht door een zoete afdronk van honing en een vleugje zwarte thee. Ideaal voor zowel filter als een frisse espresso.',
    origin: 'Rwanda',
    region: 'Gakenke district (Muyongwe washing station)',
    farmProducer: 'Muyongwe washing station',
    varietal: 'Specialty Arabica',
    processingMethod: 'Fully Washed (A+)',
    roastProfile: 'Light-medium specialty roast',
    flavourNotes: ['Rode bes', 'Sinaasappelzest', 'Zwarte thee', 'Honing'],
    body: 3,
    bodyDescription: 'Zuiver en sappig',
    acidity: 4,
    acidityDescription: 'Levendige zuren van rode bes en citrus',
    sweetness: 4,
    sweetnessDescription: 'Zoete afdronk van honing',
    brewingMethods: ['Filter (V60)', 'Chemex', 'AeroPress', 'Frisse Espresso'],
    foodPairings: 'Fruitige patisserie, citroentaart en honingkoekjes.',
    traceabilityInfo: 'Volledig traceerbaar micro-lot uit het Gakenke-district (Muyongwe washing station).',
    sustainabilityInfo: 'Eerlijke vergoeding voor kleinschalige koffieboeren in Rwanda.',
    additionalNotes: 'Beschikbaar in 150g (€5,00), 250g (€8,00) en 500g (€15,00).',
    internalNotes: 'Single Origin kernassortiment.',
    collection: 'Single Origins',
    type: 'Specialty',
    scaScore: '86,5 – 87,5 (SCA)',
    webshopProductId: 'so-rwanda-muyongwe',
    aliases: ['so-rwanda-muyongwe'],
    updatedAt: new Date().toISOString(),
  },
  {
    id: 'so-ethiopia-sidamo-shentawene',
    slug: 'so-ethiopia-sidamo-shentawene',
    productName: 'Ethiopia Washed Sidamo Shentawene G1',
    shortIntro: 'Klassieke, florale topkoffie uit de bakermat van de koffie met jasmijn, bergamot en perzik.',
    coffeeStory: 'Een klassieke, florale topkoffie uit de bakermat van de koffie. Grade 1 staat voor de hoogste sortering met nagenoeg geen defecten. Verwacht een thee-achtige, elegante structuur waarin bloemige tonen van jasmijn en bergamot samenkomen met het zoete, sappige karakter van rijpe perzik.',
    origin: 'Ethiopië',
    region: 'Sidamo (Shentawene, Bensa)',
    farmProducer: 'Shentawene washing station, Bensa',
    varietal: 'Ethiopian Heirloom',
    processingMethod: 'Washed (Grade 1)',
    roastProfile: 'Light roast',
    flavourNotes: ['Jasmijn', 'Bergamot', 'Perzik', 'Witte druif'],
    body: 2,
    bodyDescription: 'Thee-achtig en elegant',
    acidity: 5,
    acidityDescription: 'Heldere florale bergamotzuren',
    sweetness: 4,
    sweetnessDescription: 'Sappige rijpe perzik en witte druif',
    brewingMethods: ['V60 Pour-over', 'Chemex', 'Origami Dripper'],
    foodPairings: 'Delicate macarons, witte chocolade en perziktaart.',
    traceabilityInfo: 'Grade 1 sortering uit Shentawene, Bensa (Sidamo).',
    sustainabilityInfo: 'Directe samenwerking met lokale washing stations.',
    additionalNotes: 'Beschikbaar in 150g (€5,00), 250g (€8,00) en 500g (€15,00).',
    internalNotes: 'Single Origin kernassortiment.',
    collection: 'Single Origins',
    type: 'Specialty',
    scaScore: '87,5 – 88,5 (SCA)',
    webshopProductId: 'so-ethiopia-sidamo-shentawene',
    aliases: ['so-ethiopia-sidamo-shentawene'],
    updatedAt: new Date().toISOString(),
  },
  {
    id: 'so-thailand-khun-lao',
    slug: 'so-thailand-khun-lao',
    productName: 'Thailand – Beanspire – Khun Lao (Anaerobic Natural)',
    shortIntro: 'Avontuurlijke, zeldzame specialty uit Noord-Thailand met rijpe aardbei, mango en rum.',
    coffeeStory: 'Een avontuurlijke en zeldzame specialty uit Noord-Thailand, geproduceerd door Beanspire. Dankzij de anaerobe natuurlijke fermentatie (zuurstofarm in afgesloten tanks) krijgt deze boon een uitgesproken, exotisch karakter: intens fruitig met tonen van jammy aardbei en mango, afgerond met een warme, likeurachtige zoetheid.',
    origin: 'Thailand',
    region: 'Chiang Rai (Khun Lao / Beanspire)',
    farmProducer: 'Beanspire — Khun Lao',
    varietal: 'Specialty Arabica',
    processingMethod: 'Anaerobic Natural',
    roastProfile: 'Medium-light specialty roast',
    flavourNotes: ['Rijpe aardbei', 'Mango', 'Rum', 'Melkchocolade'],
    body: 4,
    bodyDescription: 'Vol en jammy',
    acidity: 3,
    acidityDescription: 'Zacht exotisch fruit',
    sweetness: 5,
    sweetnessDescription: 'Warme, likeurachtige zoetheid',
    brewingMethods: ['V60', 'AeroPress', 'Kalita Wave', 'Modern Espresso'],
    foodPairings: 'Aardbeientaart, melkchocolade en tropische desserts.',
    traceabilityInfo: 'Zeldzame micro-lot uit Chiang Rai, geproduceerd door Beanspire.',
    sustainabilityInfo: 'Innovatieve, kleinschalige specialty teelt in Noord-Thailand.',
    additionalNotes: 'Beschikbaar in 150g (€5,00), 250g (€8,00) en 500g (€15,00).',
    internalNotes: 'Single Origin kernassortiment.',
    collection: 'Single Origins',
    type: 'Specialty',
    scaScore: '86,5 – 88,0 (SCA)',
    webshopProductId: 'so-thailand-khun-lao',
    aliases: ['so-thailand-khun-lao'],
    updatedAt: new Date().toISOString(),
  },
  {
    id: 'so-uganda-zombo-jukia',
    slug: 'so-uganda-zombo-jukia',
    productName: 'Uganda Zombo – Jukia Microstation (72hr Fermented Natural)',
    shortIntro: 'Karaktervolle micro-lot met volle, stroperige body, donkere kers, pruim en cacaonibs.',
    coffeeStory: 'Karaktervolle micro-lot koffie uit het noordwesten van Oeganda. De 72 uur durende fermentatie tilt het natuurlijke proces naar een hoger niveau en geeft een volle, stroperige body. Denk aan diepe tonen van rijp donker fruit zoals kers en pruim, met een rijke, licht wijnachtige complexiteit en een chocolade-afdronk.',
    origin: 'Oeganda',
    region: 'Zombo district (Jukia microstation)',
    farmProducer: 'Jukia microstation',
    varietal: 'Specialty Arabica',
    processingMethod: '72-uur gefermenteerde Natural',
    roastProfile: 'Medium specialty roast',
    flavourNotes: ['Donkere kers', 'Pruim', 'Cacaonibs', 'Rode wijn'],
    body: 5,
    bodyDescription: 'Vol en stroperig',
    acidity: 3,
    acidityDescription: 'Licht wijnachtige complexiteit',
    sweetness: 4,
    sweetnessDescription: 'Rijp donker fruit en cacao',
    brewingMethods: ['Specialty Espresso', 'French Press', 'AeroPress', 'Filter'],
    foodPairings: 'Pure chocolade, kersentaart en tiramisu.',
    traceabilityInfo: 'Micro-lot uit het Zombo-district, noordwest-Oeganda.',
    sustainabilityInfo: 'Directe steun aan kleinschalige producenten via Jukia microstation.',
    additionalNotes: 'Beschikbaar in 150g (€5,00), 250g (€8,00) en 500g (€15,00).',
    internalNotes: 'Single Origin kernassortiment.',
    collection: 'Single Origins',
    type: 'Specialty',
    scaScore: '86,0 – 87,0 (SCA)',
    webshopProductId: 'so-uganda-zombo-jukia',
    aliases: ['so-uganda-zombo-jukia'],
    updatedAt: new Date().toISOString(),
  },
  {
    id: 'so-indonesia-frinsa',
    slug: 'so-indonesia-frinsa',
    productName: 'Indonesië – Frinsa Collective',
    shortIntro: 'Volle, romige kop met kruidnagel, donkere chocolade, bruine suiker en gedroogde vijg.',
    coffeeStory: 'Het Frinsa Collective uit West-Java staat bekend om moderne, schone Indonesische koffies die het klassieke aardse profiel combineren met moderne zoetheid. Een volle, romige kop met warme kruidigheid, diepe tonen van pure chocolade en bruine suiker, en een zachte, langdurige afdronk.',
    origin: 'Indonesië',
    region: 'West-Java (Frinsa Collective)',
    farmProducer: 'Frinsa Collective',
    varietal: 'Specialty Arabica',
    processingMethod: 'Wet-Hulled / Natural',
    roastProfile: 'Medium roast',
    flavourNotes: ['Kruidnagel', 'Donkere chocolade', 'Bruine suiker', 'Gedroogde vijg'],
    body: 5,
    bodyDescription: 'Vol en romig',
    acidity: 2,
    acidityDescription: 'Zacht en rond',
    sweetness: 4,
    sweetnessDescription: 'Bruine suiker en gedroogde vijg',
    brewingMethods: ['Espresso', 'French Press', 'Moka Pot', 'Filter'],
    foodPairings: 'Speculaas, pure chocolade en vijgentaart.',
    traceabilityInfo: 'West-Java, Frinsa Collective.',
    sustainabilityInfo: 'Moderne, duurzame Indonesische koffiebouw.',
    additionalNotes: 'Beschikbaar in 150g (€5,00), 250g (€8,00) en 500g (€15,00).',
    internalNotes: 'Single Origin kernassortiment.',
    collection: 'Single Origins',
    type: 'Specialty',
    scaScore: '85,5 – 86,5 (SCA)',
    webshopProductId: 'so-indonesia-frinsa',
    aliases: ['so-indonesia-frinsa'],
    updatedAt: new Date().toISOString(),
  },
  {
    id: 'so-kenya-murue-kavutiri',
    slug: 'so-kenya-murue-kavutiri',
    productName: 'Kenya AB Murue Kavutiri',
    shortIntro: 'Sprankelende Keniaanse precisie met zwarte bes (cassis), grapefruit, rabarber en rietsuiker.',
    coffeeStory: 'Een schoolvoorbeeld van Keniaanse precisie. De AB-sortering garandeert volle, gelijkmatige bonen met een enorme smaakintensiteit. Bereid je voor op een sprankelende, frisse aciditeit met de iconische Keniaanse tonen van zwarte bes en grapefruit, ondersteund door een volle zoetheid.',
    origin: 'Kenia',
    region: 'Embu County (Kavutiri / Murue factory)',
    farmProducer: 'Murue factory, Kavutiri',
    varietal: 'SL28 / SL34',
    processingMethod: 'Washed (AB-sortering)',
    roastProfile: 'Light-medium roast',
    flavourNotes: ['Zwarte bes (cassis)', 'Grapefruit', 'Rabarber', 'Rietsuiker'],
    body: 3,
    bodyDescription: 'Sappig en intens',
    acidity: 5,
    acidityDescription: 'Sprankelende cassis- en grapefruitzuren',
    sweetness: 4,
    sweetnessDescription: 'Volle rietsuikerzoetheid',
    brewingMethods: ['V60 Pour-over', 'Chemex', 'Kalita Wave'],
    foodPairings: 'Rabarbertaart, bosbessenmuffin en citrusgebak.',
    traceabilityInfo: 'Embu County, Kavutiri / Murue factory (AB-sortering).',
    sustainabilityInfo: 'Transparante coöperatieve verwerking in Kenia.',
    additionalNotes: 'Beschikbaar in 150g (€5,00), 250g (€8,00) en 500g (€15,00).',
    internalNotes: 'Single Origin kernassortiment.',
    collection: 'Single Origins',
    type: 'Specialty',
    scaScore: '87,0 – 88,0 (SCA)',
    webshopProductId: 'so-kenya-murue-kavutiri',
    aliases: ['so-kenya-murue-kavutiri'],
    updatedAt: new Date().toISOString(),
  },
  {
    id: 'so-colombia-pink-bourbon',
    slug: 'so-colombia-pink-bourbon',
    productName: 'Colombia Pink Bourbon Natural – Pachamama Rituals',
    shortIntro: 'Zeldzame Pink Bourbon met passievrucht, framboos, rozenbottel en romige karamel.',
    coffeeStory: 'Pink Bourbon is een zeldzame en geliefde variëteit, bekend om zijn uitzonderlijke zoetheid en bloemige complexiteit. In deze natuurlijke verwerking van Pachamama Rituals barst de koffie van het tropisch fruit zoals passievrucht en framboos, met een zijdezachte textuur en een romige karamel-afdronk.',
    origin: 'Colombia',
    region: 'Pachamama Rituals',
    farmProducer: 'Pachamama Rituals',
    varietal: 'Pink Bourbon',
    processingMethod: 'Natural (Pink Bourbon variëteit)',
    roastProfile: 'Light-medium micro-lot roast',
    flavourNotes: ['Passievrucht', 'Framboos', 'Rozenbottel', 'Karamel'],
    body: 3,
    bodyDescription: 'Zijdezacht en romig',
    acidity: 4,
    acidityDescription: 'Levendig tropisch fruit',
    sweetness: 5,
    sweetnessDescription: 'Romige karamel-afdronk',
    brewingMethods: ['V60', 'AeroPress', 'Chemex', 'Specialty Espresso'],
    foodPairings: 'Passievruchtentaart, frambozengebak en karamel.',
    traceabilityInfo: 'Zeldzame Pink Bourbon micro-lot van Pachamama Rituals.',
    sustainabilityInfo: 'Eerlijke micro-lot selectie met focus op biodiversiteit.',
    additionalNotes: 'Beschikbaar in 150g (€5,00), 250g (€8,00) en 500g (€15,00).',
    internalNotes: 'Single Origin kernassortiment.',
    collection: 'Single Origins',
    type: 'Specialty',
    scaScore: '88,0 – 89,0 (SCA)',
    webshopProductId: 'so-colombia-pink-bourbon',
    aliases: ['so-colombia-pink-bourbon'],
    updatedAt: new Date().toISOString(),
  },
];

class DossierStore {
  private inMemoryDossiers: Map<string, CoffeeDossier> = new Map();
  private aliasMap: Map<string, string> = new Map();
  private isInitialized = false;

  constructor() {
    this.ensureInitialized();
  }

  private ensureInitialized() {
    if (this.isInitialized) return;

    this.loadIntoMemory(INITIAL_DOSSIERS);
    this.isInitialized = true;
  }

  private loadIntoMemory(items: CoffeeDossier[]) {
    this.inMemoryDossiers.clear();
    this.aliasMap.clear();

    for (const item of items) {
      this.inMemoryDossiers.set(item.id, item);

      // Index aliases and slugs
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

  private persistToFile() {
    // In-memory runtime state maintained; disk writes eliminated for Vercel read-only filesystem
  }

  public getAll(): CoffeeDossier[] {
    this.ensureInitialized();
    return Array.from(this.inMemoryDossiers.values());
  }

  public getById(idOrSlug: string): CoffeeDossier | undefined {
    this.ensureInitialized();
    if (!idOrSlug) return undefined;

    const normalized = idOrSlug.trim().toLowerCase();

    // Direct match
    if (this.inMemoryDossiers.has(normalized)) {
      return this.inMemoryDossiers.get(normalized);
    }

    // Direct id match case-sensitive
    for (const [key, dossier] of this.inMemoryDossiers.entries()) {
      if (key.toLowerCase() === normalized || dossier.id.toLowerCase() === normalized) {
        return dossier;
      }
    }

    // Alias / slug match
    if (this.aliasMap.has(normalized)) {
      const targetId = this.aliasMap.get(normalized)!;
      return this.inMemoryDossiers.get(targetId);
    }

    // Fuzzy clean match (e.g. stripping 'prod-' or '-espresso')
    const stripped = normalized.replace(/^prod-/, '');
    if (this.inMemoryDossiers.has(stripped)) {
      return this.inMemoryDossiers.get(stripped);
    }
    if (this.aliasMap.has(stripped)) {
      const targetId = this.aliasMap.get(stripped)!;
      return this.inMemoryDossiers.get(targetId);
    }

    return undefined;
  }

  public save(dossier: CoffeeDossier): CoffeeDossier {
    this.ensureInitialized();
    if (!dossier.id) {
      dossier.id = dossier.productName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '') || `coffee-${Date.now()}`;
    }

    const updated: CoffeeDossier = {
      ...dossier,
      updatedAt: new Date().toISOString(),
    };

    this.inMemoryDossiers.set(updated.id, updated);

    // Update alias map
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

  public delete(id: string): boolean {
    this.ensureInitialized();
    const existing = this.getById(id);
    if (!existing) return false;

    const result = this.inMemoryDossiers.delete(existing.id);
    this.persistToFile();
    return result;
  }
}

export const dossierStore = new DossierStore();
