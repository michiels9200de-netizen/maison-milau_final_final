import { CoffeeCatalogItem, CoffeeDossier } from '../types';
import { COFFEE_DOSSIERS, CoffeeDossierData } from './coffeeDossiers';

export type RoastLevel = 'Light' | 'Medium' | 'Medium-Dark' | 'Dark';

export type BrewingMethod = 'Espresso' | 'Filter' | 'French Press' | 'AeroPress' | 'Moka Pot';

export type TasteProfileCategory =
  | 'krachtig_intens'
  | 'zacht_gebalanceerd'
  | 'fruitig_levendig'
  | 'zoet_chocolade';

export interface EnrichedCoffeeSpecs {
  roastLevel: RoastLevel;
  intensity: number; // 1 to 5
  acidity: number; // 1 to 5
  body: number; // 1 to 5
  sweetness: number; // 1 to 5
  brewingMethods: BrewingMethod[];
  primaryFlavourNotes: string[];
  tasteCategory: TasteProfileCategory;
  discoveryTag: string;
  secondaryTag?: string;
  shortIntro: string;
  whyMatchMap: Record<TasteProfileCategory, string>;
}

export const COFFEE_SPECS_LOOKUP: Record<string, EnrichedCoffeeSpecs> = {
  'so-rwanda-muyongwe': {
    roastLevel: 'Light',
    intensity: 3,
    acidity: 4,
    body: 3,
    sweetness: 4,
    brewingMethods: ['Filter', 'AeroPress', 'Espresso'],
    primaryFlavourNotes: ['Berry', 'Citrus', 'Floral'],
    tasteCategory: 'fruitig_levendig',
    discoveryTag: 'Washed Specialty',
    secondaryTag: 'Filter & Espresso',
    shortIntro: 'Verfijnde en heldere Oost-Afrikaanse koffie met rode bes, sinaasappelzest, zwarte thee en honing.',
    whyMatchMap: {
      krachtig_intens: 'Frisser en lichter dan klassieke donkere espresso.',
      zacht_gebalanceerd: 'Mooie balans tussen levendige fruitzuren en zoete honingafdronk.',
      fruitig_levendig: 'Sappige rode bes en sinaasappelzest met een elegante zwarte thee-structuur.',
      zoet_chocolade: 'Zachte honingzoetheid in de afdronk.',
    },
  },
  'so-ethiopia-sidamo-shentawene': {
    roastLevel: 'Light',
    intensity: 2,
    acidity: 5,
    body: 2,
    sweetness: 4,
    brewingMethods: ['Filter', 'AeroPress'],
    primaryFlavourNotes: ['Floral', 'Citrus', 'Berry'],
    tasteCategory: 'fruitig_levendig',
    discoveryTag: 'Grade 1 Classic',
    secondaryTag: 'Best for Filter',
    shortIntro: 'Klassieke, florale topkoffie uit Sidamo met jasmijn, bergamot, rijpe perzik en witte druif.',
    whyMatchMap: {
      krachtig_intens: 'Delicaat en thee-achtig; minder geschikt voor liefhebbers van zware crema.',
      zacht_gebalanceerd: 'Uitzonderlijk zuiver en elegant zonder enige bitterheid.',
      fruitig_levendig: 'Bloemige jasmijn en bergamot met het sappige karakter van rijpe perzik.',
      zoet_chocolade: 'Subtiele druiven- en perzikzoetheid.',
    },
  },
  'so-thailand-khun-lao': {
    roastLevel: 'Medium',
    intensity: 4,
    acidity: 3,
    body: 4,
    sweetness: 5,
    brewingMethods: ['Filter', 'AeroPress', 'Espresso'],
    primaryFlavourNotes: ['Berry', 'Chocolate', 'Caramel'],
    tasteCategory: 'zoet_chocolade',
    discoveryTag: 'Anaerobic Natural',
    secondaryTag: 'Zeldzame Specialty',
    shortIntro: 'Avontuurlijke specialty uit Noord-Thailand met rijpe aardbei, mango, rum en melkchocolade.',
    whyMatchMap: {
      krachtig_intens: 'Volle smaakintensiteit door anaerobe fermentatie.',
      zacht_gebalanceerd: 'Warme, ronde zoetheid die het exotische fruit omarmt.',
      fruitig_levendig: 'Intens fruitig met jammy aardbei en rijpe mango.',
      zoet_chocolade: 'Warme likeurachtige zoetheid en romige melkchocolade.',
    },
  },
  'so-uganda-zombo-jukia': {
    roastLevel: 'Medium',
    intensity: 4,
    acidity: 3,
    body: 5,
    sweetness: 4,
    brewingMethods: ['Espresso', 'French Press', 'AeroPress', 'Filter'],
    primaryFlavourNotes: ['Berry', 'Chocolate'],
    tasteCategory: 'krachtig_intens',
    discoveryTag: '72hr Fermented Natural',
    secondaryTag: 'Volle Body',
    shortIntro: 'Karaktervolle micro-lot met volle, stroperige body, donkere kers, pruim, cacaonibs en rode wijn.',
    whyMatchMap: {
      krachtig_intens: 'Stroperige body met diepe cacaonibs en licht wijnachtige complexiteit.',
      zacht_gebalanceerd: 'Rijk en rond met rijp donker steenfruit.',
      fruitig_levendig: 'Diepe kers- en pruimtonen met levendige fermentatie.',
      zoet_chocolade: 'Chocolade-afdronk met rijpe bessenzoetheid.',
    },
  },
  'so-indonesia-frinsa': {
    roastLevel: 'Medium',
    intensity: 4,
    acidity: 2,
    body: 5,
    sweetness: 4,
    brewingMethods: ['Espresso', 'French Press', 'Moka Pot', 'Filter'],
    primaryFlavourNotes: ['Chocolate', 'Caramel', 'Nutty'],
    tasteCategory: 'krachtig_intens',
    discoveryTag: 'West-Java Collective',
    secondaryTag: 'Romig & Kruidig',
    shortIntro: 'Volle, romige kop met kruidnagel, donkere chocolade, bruine suiker en gedroogde vijg.',
    whyMatchMap: {
      krachtig_intens: 'Volle, romige body met diepe pure chocolade en warme kruidigheid.',
      zacht_gebalanceerd: 'Schoon en modern Indonesisch profiel met zachte afdronk.',
      fruitig_levendig: 'Mildere aciditeit met focus op vijg en specerijen.',
      zoet_chocolade: 'Pure chocolade, bruine suiker en gedroogde vijg.',
    },
  },
  'so-kenya-murue-kavutiri': {
    roastLevel: 'Light',
    intensity: 3,
    acidity: 5,
    body: 3,
    sweetness: 4,
    brewingMethods: ['Filter', 'AeroPress'],
    primaryFlavourNotes: ['Berry', 'Citrus'],
    tasteCategory: 'fruitig_levendig',
    discoveryTag: 'AB-sortering',
    secondaryTag: 'Sprankelend & Fris',
    shortIntro: 'Schoolvoorbeeld van Keniaanse precisie met zwarte bes (cassis), grapefruit, rabarber en rietsuiker.',
    whyMatchMap: {
      krachtig_intens: 'Hoge smaakintensiteit met frisse aciditeit in plaats van bitterheid.',
      zacht_gebalanceerd: 'Ondersteund door een volle rietsuikerzoetheid.',
      fruitig_levendig: 'Iconische Keniaanse cassis en grapefruit met rabarberfrisheid.',
      zoet_chocolade: 'Helderrond en fruitzoet met rietsuikerbasis.',
    },
  },
  'so-colombia-pink-bourbon': {
    roastLevel: 'Light',
    intensity: 3,
    acidity: 4,
    body: 3,
    sweetness: 5,
    brewingMethods: ['Filter', 'AeroPress', 'Espresso'],
    primaryFlavourNotes: ['Berry', 'Floral', 'Caramel'],
    tasteCategory: 'fruitig_levendig',
    discoveryTag: 'Pink Bourbon Natural',
    secondaryTag: 'Hoogste SCA-score',
    shortIntro: 'Zeldzame Pink Bourbon met passievrucht, framboos, rozenbottel en romige karamel-afdronk.',
    whyMatchMap: {
      krachtig_intens: 'Uitzonderlijke aromatische intensiteit en zijdezachte textuur.',
      zacht_gebalanceerd: 'Bloemige complexiteit in harmonie met karamelzoetheid.',
      fruitig_levendig: 'Barst van tropisch fruit zoals passievrucht en framboos.',
      zoet_chocolade: 'Romige karamel-afdronk naast rijpe bessen.',
    },
  },
};

export function getEnrichedSpecs(coffee: CoffeeCatalogItem): EnrichedCoffeeSpecs {
  if (COFFEE_SPECS_LOOKUP[coffee.id]) {
    return COFFEE_SPECS_LOOKUP[coffee.id];
  }
  const isLight = coffee.roastProfile.toLowerCase().includes('light');
  const isDark = coffee.roastProfile.toLowerCase().includes('dark');
  const roastLevel: RoastLevel = isLight ? 'Light' : isDark ? 'Medium-Dark' : 'Medium';

  return {
    roastLevel,
    intensity: coffee.characterProfile?.body ?? 3,
    acidity: coffee.characterProfile?.acidity ?? 3,
    body: coffee.characterProfile?.body ?? 3,
    sweetness: coffee.characterProfile?.sweetness ?? 4,
    brewingMethods: ['Filter', 'Espresso'],
    primaryFlavourNotes: coffee.flavors.slice(0, 3),
    tasteCategory: isDark ? 'krachtig_intens' : isLight ? 'fruitig_levendig' : 'zacht_gebalanceerd',
    discoveryTag: 'Single Origin',
    shortIntro: coffee.character || 'Zorgvuldig geselecteerde Single Origin specialty koffie.',
    whyMatchMap: {
      krachtig_intens: 'Uitgesproken terroirkarakter.',
      zacht_gebalanceerd: 'Harmonieuze en zuivere structuur.',
      fruitig_levendig: 'Frisse en levendige fruittonen.',
      zoet_chocolade: 'Zachte, natuurlijke zoetheid.',
    },
  };
}

let liveDossiersCache: Record<string, CoffeeDossier> = {};

export function updateLiveDossiersCache(dossiers: CoffeeDossier[]) {
  const map: Record<string, CoffeeDossier> = {};
  for (const d of dossiers) {
    if (!d || !d.id) continue;
    map[d.id] = d;
    if (d.slug) map[d.slug] = d;
    if (d.webshopProductId) map[d.webshopProductId] = d;
    if (Array.isArray(d.aliases)) {
      for (const a of d.aliases) {
        map[a] = d;
      }
    }
  }
  liveDossiersCache = map;
}

export async function fetchLiveDossier(id: string): Promise<CoffeeDossier | null> {
  try {
    const res = await fetch(`/api/dossiers/${encodeURIComponent(id)}`);
    if (res.ok) {
      const json = await res.json();
      if (json.success && json.data) {
        const item: CoffeeDossier = json.data;
        liveDossiersCache[item.id] = item;
        if (item.slug) liveDossiersCache[item.slug] = item;
        if (item.webshopProductId) liveDossiersCache[item.webshopProductId] = item;
        return item;
      }
    }
  } catch (err) {
    console.warn('[coffeeDiscoveryHelpers] Error fetching dossier from API:', err);
  }
  return null;
}

export async function fetchAllDossiers(): Promise<CoffeeDossier[]> {
  try {
    const res = await fetch('/api/dossiers');
    if (res.ok) {
      const json = await res.json();
      if (json.success && Array.isArray(json.data)) {
        updateLiveDossiersCache(json.data);
        return json.data;
      }
    }
  } catch (err) {
    console.warn('[coffeeDiscoveryHelpers] Error fetching all dossiers from API:', err);
  }
  return [];
}

if (typeof window !== 'undefined') {
  fetchAllDossiers().catch(() => {});
}

export function getCoffeeDossier(coffeeId: string): CoffeeDossierData | undefined {
  const live = liveDossiersCache[coffeeId];
  if (live) {
    return {
      id: live.id,
      discoveryTag: live.discoveryTag || 'Single Origin Dossier',
      secondaryTag: live.secondaryTag,
      story: live.coffeeStory || '',
      originStory: `${live.origin || ''}${live.region ? ` - ${live.region}` : ''}${live.farmProducer ? ` (${live.farmProducer})` : ''}`,
      varietyInfo: live.varietal || 'Specialty Arabica',
      whySelected: live.traceabilityInfo || 'Geselecteerd door Maison Milau voor uitmuntende cupping score en herkomsttransparantie.',
      idealCustomer: live.idealFor || [],
      lessSuitableFor: live.lessSuitableFor || [],
      brewingAdvice: {
        recommendedMethod: live.recommendedBrewingMethod || live.brewingMethods?.[0] || 'Filter',
        grind: live.brewingParameters?.grindSize || 'Medium',
        ratio: live.brewingParameters?.ratio || '1:16 (Filter) / 1:2 (Espresso)',
        temperature: live.brewingParameters?.waterTemperature || '92-94°C',
        bloomTime: live.brewingParameters?.bloomTime || '35 sec',
        tips: live.brewingParameters?.extractionNotes || 'Gebruik gefilterd water voor optimale smaakhelderheid.',
      },
      signatureCharacteristics:
        live.signatureCharacteristics && live.signatureCharacteristics.length > 0
          ? live.signatureCharacteristics
          : live.flavourNotes || [],
      specialStory: live.specialStory,
    };
  }

  return COFFEE_DOSSIERS[coffeeId];
}
