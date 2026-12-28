export interface CoffeeDossierData {
  id: string;
  discoveryTag: string;
  secondaryTag?: string;
  story: string;
  originStory: string;
  varietyInfo: string;
  whySelected: string;
  idealCustomer: string[];
  lessSuitableFor: string[];
  brewingAdvice: {
    recommendedMethod: string;
    grind: string;
    ratio: string;
    temperature: string;
    bloomTime: string;
    tips: string;
  };
  signatureCharacteristics: string[];
  specialStory?: {
    title: string;
    badge: string;
    paragraphs: string[];
    calloutQuote?: string;
    sections?: { heading: string; body: string }[];
  };
}

export const COFFEE_DOSSIERS: Record<string, CoffeeDossierData> = {
  'so-rwanda-muyongwe': {
    id: 'so-rwanda-muyongwe',
    discoveryTag: 'Fully Washed A+',
    secondaryTag: 'SCA 86,5 – 87,5',
    story:
      'Een verfijnde en heldere Oost-Afrikaanse koffie van hoge berghellingen in het Gakenke-district. De volledige wassing zorgt voor een zuivere, sappige body met levendige zuren van rode bes en citrus, in balans gebracht door een zoete afdronk van honing en een vleugje zwarte thee. Ideaal voor zowel filter als een frisse espresso.',
    originStory: 'Rwanda, Gakenke district (Muyongwe washing station).',
    varietyInfo: 'Specialty Arabica — Fully Washed (A+)',
    whySelected: 'Geselecteerd om zijn heldere zuiverheid, rodebes-zuren en zachte honingbalans.',
    idealCustomer: ['Liefhebbers van heldere Oost-Afrikaanse koffies', 'Zowel filterdrinkers als fans van een frisse espresso'],
    lessSuitableFor: ['Wie uitsluitend zware, donkergebrande bitterheid zoekt'],
    brewingAdvice: {
      recommendedMethod: 'Filter (V60) of frisse Espresso',
      grind: 'Medium voor filter, fijn voor espresso',
      ratio: '1:16 voor filter · 1:2 voor espresso',
      temperature: '93°C',
      bloomTime: '35 seconden',
      tips: 'Laat de koffie even afkoelen zodat de honing en zwarte thee extra mooi naar voren komen.',
    },
    signatureCharacteristics: ['Rode bes', 'Sinaasappelzest', 'Zwarte thee', 'Honing'],
  },
  'so-ethiopia-sidamo-shentawene': {
    id: 'so-ethiopia-sidamo-shentawene',
    discoveryTag: 'Washed Grade 1',
    secondaryTag: 'SCA 87,5 – 88,5',
    story:
      'Een klassieke, florale topkoffie uit de bakermat van de koffie. Grade 1 staat voor de hoogste sortering met nagenoeg geen defecten. Verwacht een thee-achtige, elegante structuur waarin bloemige tonen van jasmijn en bergamot samenkomen met het zoete, sappige karakter van rijpe perzik.',
    originStory: 'Ethiopië, Sidamo (Shentawene, Bensa).',
    varietyInfo: 'Specialty Arabica — Washed (Grade 1)',
    whySelected: 'Hoogste Grade 1 sortering met uitzonderlijke florale precisie en helderheid.',
    idealCustomer: ['Filter- en pour-over liefhebbers', 'Fans van jasmijn, bergamot en thee-achtige koffies'],
    lessSuitableFor: ['Drinkers die volle, donkere melkkoffies verkiezen'],
    brewingAdvice: {
      recommendedMethod: 'V60 Pour-over of Chemex',
      grind: 'Medium',
      ratio: '1:16 (15g op 240g water)',
      temperature: '93°C',
      bloomTime: '40 seconden',
      tips: 'Schenk puur in en ervaar hoe de witte druif en perzik opengaan naarmate de koffie afkoelt.',
    },
    signatureCharacteristics: ['Jasmijn', 'Bergamot', 'Perzik', 'Witte druif'],
  },
  'so-thailand-khun-lao': {
    id: 'so-thailand-khun-lao',
    discoveryTag: 'Anaerobic Natural',
    secondaryTag: 'SCA 86,5 – 88,0',
    story:
      'Een avontuurlijke en zeldzame specialty uit Noord-Thailand, geproduceerd door Beanspire. Dankzij de anaerobe natuurlijke fermentatie (zuurstofarm in afgesloten tanks) krijgt deze boon een uitgesproken, exotisch karakter: intens fruitig met tonen van jammy aardbei en mango, afgerond met een warme, likeurachtige zoetheid.',
    originStory: 'Thailand, Chiang Rai (Khun Lao / Beanspire).',
    varietyInfo: 'Specialty Arabica — Anaerobic Natural',
    whySelected: 'Unieke oorsprong uit Noord-Thailand met uitgesproken, tropische anaerobe expressie.',
    idealCustomer: ['Avontuurlijke koffieliefhebbers', 'Fans van fruitige naturals en moderne fermentaties'],
    lessSuitableFor: ['Wie een traditionele, neutrale koffie zoekt'],
    brewingAdvice: {
      recommendedMethod: 'AeroPress, V60 of moderne Espresso',
      grind: 'Medium voor filter, fijn voor espresso',
      ratio: '1:15 voor filter · 1:2 voor espresso',
      temperature: '91–92°C',
      bloomTime: '35 seconden',
      tips: 'Iets lager zetten behoudt de verfijnde aardbei- en mangotonen zonder overextractie.',
    },
    signatureCharacteristics: ['Rijpe aardbei', 'Mango', 'Rum', 'Melkchocolade'],
  },
  'so-uganda-zombo-jukia': {
    id: 'so-uganda-zombo-jukia',
    discoveryTag: '72hr Fermented Natural',
    secondaryTag: 'SCA 86,0 – 87,0',
    story:
      'Karaktervolle micro-lot koffie uit het noordwesten van Oeganda. De 72 uur durende fermentatie tilt het natuurlijke proces naar een hoger niveau en geeft een volle, stroperige body. Denk aan diepe tonen van rijp donker fruit zoals kers en pruim, met een rijke, licht wijnachtige complexiteit en een chocolade-afdronk.',
    originStory: 'Oeganda, Zombo district (Jukia microstation).',
    varietyInfo: 'Specialty Arabica — 72-uur gefermenteerde Natural',
    whySelected: 'Indrukwekkende stroperige body met diep donker fruit en verfijnde fermentatie.',
    idealCustomer: ['Liefhebbers van volle, complexe espresso’s', 'Fans van wijnachtige, chocoladerijke naturals'],
    lessSuitableFor: ['Wie een vederlichte, zeer bloemige filterkoffie zoekt'],
    brewingAdvice: {
      recommendedMethod: 'Espresso, French Press of AeroPress',
      grind: 'Fijn voor espresso, grof voor French Press',
      ratio: '1:2 voor espresso · 1:15 voor filter',
      temperature: '92–93°C',
      bloomTime: '30 seconden',
      tips: 'Schitterend puur als espresso én met een scheutje melk voor romige kers-chocoladetonen.',
    },
    signatureCharacteristics: ['Donkere kers', 'Pruim', 'Cacaonibs', 'Rode wijn'],
  },
  'so-indonesia-frinsa': {
    id: 'so-indonesia-frinsa',
    discoveryTag: 'Wet-Hulled / Natural',
    secondaryTag: 'SCA 85,5 – 86,5',
    story:
      'Het Frinsa Collective uit West-Java staat bekend om moderne, schone Indonesische koffies die het klassieke aardse profiel combineren met moderne zoetheid. Een volle, romige kop met warme kruidigheid, diepe tonen van pure chocolade en bruine suiker, en een zachte, langdurige afdronk.',
    originStory: 'Indonesië, West-Java (Frinsa Collective).',
    varietyInfo: 'Specialty Arabica — Wet-Hulled / Natural',
    whySelected: 'Een schoolvoorbeeld van schoon, modern Indonesisch vakmanschap met romige diepte.',
    idealCustomer: ['Liefhebbers van chocolade, specerijen en volle body', 'Espresso- en melkkoffiedrinkers'],
    lessSuitableFor: ['Wie hoge citrusaciditeit verkiest'],
    brewingAdvice: {
      recommendedMethod: 'Espresso, Moka Pot of French Press',
      grind: 'Fijn voor espresso, medium-grof voor French Press',
      ratio: '1:2 voor espresso · 1:15 voor cafetière',
      temperature: '92°C',
      bloomTime: '30 seconden',
      tips: 'De warme kruidnagel en bruine suiker komen prachtig tot hun recht in een cappuccino.',
    },
    signatureCharacteristics: ['Kruidnagel', 'Donkere chocolade', 'Bruine suiker', 'Gedroogde vijg'],
  },
  'so-kenya-murue-kavutiri': {
    id: 'so-kenya-murue-kavutiri',
    discoveryTag: 'Washed (AB-sortering)',
    secondaryTag: 'SCA 87,0 – 88,0',
    story:
      'Een schoolvoorbeeld van Keniaanse precisie. De AB-sortering garandeert volle, gelijkmatige bonen met een enorme smaakintensiteit. Bereid je voor op een sprankelende, frisse aciditeit met de iconische Keniaanse tonen van zwarte bes en grapefruit, ondersteund door een volle zoetheid.',
    originStory: 'Kenia, Embu County (Kavutiri / Murue factory).',
    varietyInfo: 'Specialty Arabica — Washed (AB-sortering)',
    whySelected: 'Onmiskenbaar Keniaans cassisprofiel met briljante balans en sappigheid.',
    idealCustomer: ['Filterpuristen die sprankelende aciditeit waarderen', 'Liefhebbers van zwarte bes en citrus'],
    lessSuitableFor: ['Drinkers die lage aciditeit en donkere branding zoeken'],
    brewingAdvice: {
      recommendedMethod: 'V60 Pour-over, Chemex of Kalita Wave',
      grind: 'Medium',
      ratio: '1:16 (15g op 240g water)',
      temperature: '94°C',
      bloomTime: '40 seconden',
      tips: 'Drink bij voorkeur zonder melk om het cassis- en grapefruitkarakter puur te ervaren.',
    },
    signatureCharacteristics: ['Zwarte bes (cassis)', 'Grapefruit', 'Rabarber', 'Rietsuiker'],
  },
  'so-colombia-pink-bourbon': {
    id: 'so-colombia-pink-bourbon',
    discoveryTag: 'Natural Pink Bourbon',
    secondaryTag: 'SCA 88,0 – 89,0',
    story:
      'Pink Bourbon is een zeldzame en geliefde variëteit, bekend om zijn uitzonderlijke zoetheid en bloemige complexiteit. In deze natuurlijke verwerking van Pachamama Rituals barst de koffie van het tropisch fruit zoals passievrucht en framboos, met een zijdezachte textuur en een romige karamel-afdronk.',
    originStory: 'Colombia (Pachamama Rituals).',
    varietyInfo: 'Pink Bourbon — Natural',
    whySelected: 'Onze hoogst scorende Single Origin (88,0 – 89,0 SCA) met zeldzame Pink Bourbon complexiteit.',
    idealCustomer: ['Specialty connaisseurs en verzamelaars', 'Liefhebbers van tropisch fruit en zijdezachte zoetheid'],
    lessSuitableFor: ['Wie uitsluitend klassieke donkere espresso verwacht'],
    brewingAdvice: {
      recommendedMethod: 'V60, AeroPress of Specialty Espresso',
      grind: 'Medium voor filter, fijn voor espresso',
      ratio: '1:15,5 voor filter · 1:2,2 voor espresso',
      temperature: '93°C',
      bloomTime: '40 seconden',
      tips: 'Laat de koffie rusten tot circa 60°C om de volle romige karamel-afdronk te proeven.',
    },
    signatureCharacteristics: ['Passievrucht', 'Framboos', 'Rozenbottel', 'Karamel'],
  },
};
