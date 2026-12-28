// Maison Milau Product Information System (PIS) & Catalog Data
// Exclusively the 7 Single Origin Specialty Coffees
import { CoffeeCatalogItem } from '../types';
import { COFFEE_METADATA } from './coffeeProfiles';
import { SHOP_PRODUCTS } from './shopData';

const RAW_CATALOG_ITEMS: CoffeeCatalogItem[] = [
  {
    id: 'so-rwanda-muyongwe',
    slug: 'so-rwanda-muyongwe',
    name: 'Rwanda Muyongwe – Gakenke (Fully Washed A+)',
    collection: 'Single Origins',
    type: 'Specialty',
    scaScore: '86,5 – 87,5 (SCA)',
    beanSelection: 'Rwanda, Gakenke district (Muyongwe washing station) — Fully Washed (A+)',
    roastProfile: 'Light-medium specialty roast voor heldere zuren en honingzoete balans',
    flavors: ['Rode bes', 'Sinaasappelzest', 'Zwarte thee', 'Honing'],
    character:
      'Een verfijnde en heldere Oost-Afrikaanse koffie van hoge berghellingen in het Gakenke-district. De volledige wassing zorgt voor een zuivere, sappige body met levendige zuren van rode bes en citrus, in balans gebracht door een zoete afdronk van honing en een vleugje zwarte thee. Ideaal voor zowel filter als een frisse espresso.',
    brewRecommendations: ['Filter (V60)', 'Chemex', 'AeroPress', 'Frisse Espresso'],
    retailPriceGuide: '€5,00 (150g) · €8,00 (250g) · €15,00 (500g)',
    webshopProductId: 'so-rwanda-muyongwe',
  },
  {
    id: 'so-ethiopia-sidamo-shentawene',
    slug: 'so-ethiopia-sidamo-shentawene',
    name: 'Ethiopia Washed Sidamo Shentawene G1',
    collection: 'Single Origins',
    type: 'Specialty',
    scaScore: '87,5 – 88,5 (SCA)',
    beanSelection: 'Ethiopië, Sidamo (Shentawene, Bensa) — Washed (Grade 1)',
    roastProfile: 'Light roast om florale jasmijn- en bergamotaroma’s maximaal te bewaren',
    flavors: ['Jasmijn', 'Bergamot', 'Perzik', 'Witte druif'],
    character:
      'Een klassieke, florale topkoffie uit de bakermat van de koffie. Grade 1 staat voor de hoogste sortering met nagenoeg geen defecten. Verwacht een thee-achtige, elegante structuur waarin bloemige tonen van jasmijn en bergamot samenkomen met het zoete, sappige karakter van rijpe perzik.',
    brewRecommendations: ['V60 Pour-over', 'Chemex', 'Origami Dripper', 'Cold Brew'],
    retailPriceGuide: '€5,00 (150g) · €8,00 (250g) · €15,00 (500g)',
    webshopProductId: 'so-ethiopia-sidamo-shentawene',
  },
  {
    id: 'so-thailand-khun-lao',
    slug: 'so-thailand-khun-lao',
    name: 'Thailand – Beanspire – Khun Lao (Anaerobic Natural)',
    collection: 'Single Origins',
    type: 'Specialty',
    scaScore: '86,5 – 88,0 (SCA)',
    beanSelection: 'Thailand, Chiang Rai (Khun Lao / Beanspire) — Anaerobic Natural',
    roastProfile: 'Medium-light roast voor exotische fruitintensiteit en ronde zoetheid',
    flavors: ['Rijpe aardbei', 'Mango', 'Rum', 'Melkchocolade'],
    character:
      'Een avontuurlijke en zeldzame specialty uit Noord-Thailand, geproduceerd door Beanspire. Dankzij de anaerobe natuurlijke fermentatie (zuurstofarm in afgesloten tanks) krijgt deze boon een uitgesproken, exotisch karakter: intens fruitig met tonen van jammy aardbei en mango, afgerond met een warme, likeurachtige zoetheid.',
    brewRecommendations: ['V60', 'AeroPress', 'Kalita Wave', 'Modern Espresso'],
    retailPriceGuide: '€5,00 (150g) · €8,00 (250g) · €15,00 (500g)',
    webshopProductId: 'so-thailand-khun-lao',
  },
  {
    id: 'so-uganda-zombo-jukia',
    slug: 'so-uganda-zombo-jukia',
    name: 'Uganda Zombo – Jukia Microstation (72hr Fermented Natural)',
    collection: 'Single Origins',
    type: 'Specialty',
    scaScore: '86,0 – 87,0 (SCA)',
    beanSelection: 'Oeganda, Zombo district (Jukia microstation) — 72-uur gefermenteerde Natural',
    roastProfile: 'Medium specialty roast met nadruk op volle body en donker fruit',
    flavors: ['Donkere kers', 'Pruim', 'Cacaonibs', 'Rode wijn'],
    character:
      'Karaktervolle micro-lot koffie uit het noordwesten van Oeganda. De 72 uur durende fermentatie tilt het natuurlijke proces naar een hoger niveau en geeft een volle, stroperige body. Denk aan diepe tonen van rijp donker fruit zoals kers en pruim, met een rijke, licht wijnachtige complexiteit en een chocolade-afdronk.',
    brewRecommendations: ['Specialty Espresso', 'French Press', 'AeroPress', 'Filter'],
    retailPriceGuide: '€5,00 (150g) · €8,00 (250g) · €15,00 (500g)',
    webshopProductId: 'so-uganda-zombo-jukia',
  },
  {
    id: 'so-indonesia-frinsa',
    slug: 'so-indonesia-frinsa',
    name: 'Indonesië – Frinsa Collective',
    collection: 'Single Origins',
    type: 'Specialty',
    scaScore: '85,5 – 86,5 (SCA)',
    beanSelection: 'Indonesië, West-Java (Frinsa Collective) — Wet-Hulled / Natural',
    roastProfile: 'Medium roast met warme kruidigheid en diepe chocoladezoetheid',
    flavors: ['Kruidnagel', 'Donkere chocolade', 'Bruine suiker', 'Gedroogde vijg'],
    character:
      'Het Frinsa Collective uit West-Java staat bekend om moderne, schone Indonesische koffies die het klassieke aardse profiel combineren met moderne zoetheid. Een volle, romige kop met warme kruidigheid, diepe tonen van pure chocolade en bruine suiker, en een zachte, langdurige afdronk.',
    brewRecommendations: ['Espresso', 'French Press', 'Moka Pot', 'Filter'],
    retailPriceGuide: '€5,00 (150g) · €8,00 (250g) · €15,00 (500g)',
    webshopProductId: 'so-indonesia-frinsa',
  },
  {
    id: 'so-kenya-murue-kavutiri',
    slug: 'so-kenya-murue-kavutiri',
    name: 'Kenya AB Murue Kavutiri',
    collection: 'Single Origins',
    type: 'Specialty',
    scaScore: '87,0 – 88,0 (SCA)',
    beanSelection: 'Kenia, Embu County (Kavutiri / Murue factory) — Washed (AB-sortering)',
    roastProfile: 'Light-medium roast met sprankelende bessen- en citrusaciditeit',
    flavors: ['Zwarte bes (cassis)', 'Grapefruit', 'Rabarber', 'Rietsuiker'],
    character:
      'Een schoolvoorbeeld van Keniaanse precisie. De AB-sortering garandeert volle, gelijkmatige bonen met een enorme smaakintensiteit. Bereid je voor op een sprankelende, frisse aciditeit met de iconische Keniaanse tonen van zwarte bes en grapefruit, ondersteund door een volle zoetheid.',
    brewRecommendations: ['V60 Pour-over', 'Chemex', 'Kalita Wave', 'Iced Filter'],
    retailPriceGuide: '€5,00 (150g) · €8,00 (250g) · €15,00 (500g)',
    webshopProductId: 'so-kenya-murue-kavutiri',
  },
  {
    id: 'so-colombia-pink-bourbon',
    slug: 'so-colombia-pink-bourbon',
    name: 'Colombia Pink Bourbon Natural – Pachamama Rituals',
    collection: 'Single Origins',
    type: 'Specialty',
    scaScore: '88,0 – 89,0 (SCA)',
    beanSelection: 'Colombia (Pachamama Rituals) — Natural (Pink Bourbon variëteit)',
    roastProfile: 'Light-medium micro-lot roast voor maximale tropische zoetheid',
    flavors: ['Passievrucht', 'Framboos', 'Rozenbottel', 'Karamel'],
    character:
      'Pink Bourbon is een zeldzame en geliefde variëteit, bekend om zijn uitzonderlijke zoetheid en bloemige complexiteit. In deze natuurlijke verwerking van Pachamama Rituals barst de koffie van het tropisch fruit zoals passievrucht en framboos, met een zijdezachte textuur en een romige karamel-afdronk.',
    brewRecommendations: ['V60', 'AeroPress', 'Chemex', 'Specialty Espresso'],
    retailPriceGuide: '€5,00 (150g) · €8,00 (250g) · €15,00 (500g)',
    webshopProductId: 'so-colombia-pink-bourbon',
  },
];

export const CATALOG_ITEMS: CoffeeCatalogItem[] = RAW_CATALOG_ITEMS.map((item) => {
  const meta = COFFEE_METADATA[item.slug];
  const shopProduct = SHOP_PRODUCTS.find((p) => p.id === item.webshopProductId);
  return {
    ...item,
    imageUrl: shopProduct?.imageUrl,
    origins: meta?.origins ?? item.origins,
    characterProfile: meta?.characterProfile ?? item.characterProfile,
  };
});
