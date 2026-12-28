// Maison Milau Webshop Products — Exclusively 7 Single Origin Coffees
import { Product } from '../types';
import { COFFEE_METADATA } from './coffeeProfiles';

import rwandaImg from '../assets/images/single_origin_rwanda_1798497050211.jpg';
import thailandImg from '../assets/images/single_origin_thailand_1798497050949.jpg';
import ugandaImg from '../assets/images/single_origin_uganda_1798497050914.jpg';
import indonesiaImg from '../assets/images/single_origin_indonesia_1798497052108.jpg';
import kenyaImg from '../assets/images/single_origin_kenya_1798497052240.jpg';

const ethiopiaImg = encodeURI('/images/single origin ethiopia website.png');
const colombiaImg = encodeURI('/images/single origin Colombia.png');

export const SINGLE_ORIGIN_VARIANTS = [
  { weight: '150g', price: 5.0, inStock: true },
  { weight: '250g', price: 8.0, inStock: true },
  { weight: '500g', price: 15.0, inStock: true },
];

const RAW_SHOP_PRODUCTS: Product[] = [
  {
    id: 'so-rwanda-muyongwe',
    sku: 'MM-SO-RWA',
    name: 'Rwanda Muyongwe – Gakenke (Fully Washed A+)',
    collection: 'Single Origins',
    category: 'single_origins',
    shortDescription: 'Verfijnde, heldere Oost-Afrikaanse koffie met rode bes, sinaasappelzest en zwarte thee.',
    description:
      'Een verfijnde en heldere Oost-Afrikaanse koffie van hoge berghellingen in het Gakenke-district. De volledige wassing zorgt voor een zuivere, sappige body met levendige zuren van rode bes en citrus, in balans gebracht door een zoete afdronk van honing en een vleugje zwarte thee. Ideaal voor zowel filter als een frisse espresso.',
    originRegion: 'Rwanda, Gakenke district (Muyongwe washing station)',
    processingMethod: 'Fully Washed (A+)',
    cuppingScore: '86,5 – 87,5 (SCA)',
    scaScore: '86,5 – 87,5 (SCA)',
    tastingNotes: ['Rode bes', 'Sinaasappelzest', 'Zwarte thee', 'Honing'],
    variants: SINGLE_ORIGIN_VARIANTS.map((v) => ({ ...v })),
    grindOptions: ['Volle bonen', 'Gemalen (Filter)'],
    defaultGrind: 'Volle bonen',
    inStock: true,
    batchStatus: 'op_voorraad',
    catalogSlug: 'so-rwanda-muyongwe',
    imagePlaceholderText: 'Rwanda Muyongwe – Gakenke',
    imageUrl: rwandaImg,
  },
  {
    id: 'so-ethiopia-sidamo-shentawene',
    sku: 'MM-SO-ETH',
    name: 'Ethiopia Washed Sidamo Shentawene G1',
    collection: 'Single Origins',
    category: 'single_origins',
    shortDescription: 'Klassieke, florale topkoffie met jasmijn, bergamot en sappige perzik.',
    description:
      'Een klassieke, florale topkoffie uit de bakermat van de koffie. Grade 1 staat voor de hoogste sortering met nagenoeg geen defecten. Verwacht een thee-achtige, elegante structuur waarin bloemige tonen van jasmijn en bergamot samenkomen met het zoete, sappige karakter van rijpe perzik.',
    originRegion: 'Ethiopië, Sidamo (Shentawene, Bensa)',
    processingMethod: 'Washed (Grade 1)',
    cuppingScore: '87,5 – 88,5 (SCA)',
    scaScore: '87,5 – 88,5 (SCA)',
    tastingNotes: ['Jasmijn', 'Bergamot', 'Perzik', 'Witte druif'],
    variants: SINGLE_ORIGIN_VARIANTS.map((v) => ({ ...v })),
    grindOptions: ['Volle bonen', 'Gemalen (Filter)'],
    defaultGrind: 'Volle bonen',
    inStock: true,
    batchStatus: 'op_voorraad',
    catalogSlug: 'so-ethiopia-sidamo-shentawene',
    imagePlaceholderText: 'Ethiopia Washed Sidamo Shentawene G1',
    imageUrl: ethiopiaImg,
  },
  {
    id: 'so-thailand-khun-lao',
    sku: 'MM-SO-THA',
    name: 'Thailand – Beanspire – Khun Lao (Anaerobic Natural)',
    collection: 'Single Origins',
    category: 'single_origins',
    shortDescription: 'Avontuurlijke, zeldzame specialty met rijpe aardbei, mango en rum.',
    description:
      'Een avontuurlijke en zeldzame specialty uit Noord-Thailand, geproduceerd door Beanspire. Dankzij de anaerobe natuurlijke fermentatie (zuurstofarm in afgesloten tanks) krijgt deze boon een uitgesproken, exotisch karakter: intens fruitig met tonen van jammy aardbei en mango, afgerond met een warme, likeurachtige zoetheid.',
    originRegion: 'Thailand, Chiang Rai (Khun Lao / Beanspire)',
    processingMethod: 'Anaerobic Natural',
    cuppingScore: '86,5 – 88,0 (SCA)',
    scaScore: '86,5 – 88,0 (SCA)',
    tastingNotes: ['Rijpe aardbei', 'Mango', 'Rum', 'Melkchocolade'],
    variants: SINGLE_ORIGIN_VARIANTS.map((v) => ({ ...v })),
    grindOptions: ['Volle bonen', 'Gemalen (Filter)'],
    defaultGrind: 'Volle bonen',
    inStock: true,
    batchStatus: 'op_voorraad',
    catalogSlug: 'so-thailand-khun-lao',
    imagePlaceholderText: 'Thailand – Beanspire – Khun Lao',
    imageUrl: thailandImg,
  },
  {
    id: 'so-uganda-zombo-jukia',
    sku: 'MM-SO-UGA',
    name: 'Uganda Zombo – Jukia Microstation (72hr Fermented Natural)',
    collection: 'Single Origins',
    category: 'single_origins',
    shortDescription: 'Karaktervolle micro-lot met donkere kers, pruim en cacaonibs.',
    description:
      'Karaktervolle micro-lot koffie uit het noordwesten van Oeganda. De 72 uur durende fermentatie tilt het natuurlijke proces naar een hoger niveau en geeft een volle, stroperige body. Denk aan diepe tonen van rijp donker fruit zoals kers en pruim, met een rijke, licht wijnachtige complexiteit en een chocolade-afdronk.',
    originRegion: 'Oeganda, Zombo district (Jukia microstation)',
    processingMethod: '72-uur gefermenteerde Natural',
    cuppingScore: '86,0 – 87,0 (SCA)',
    scaScore: '86,0 – 87,0 (SCA)',
    tastingNotes: ['Donkere kers', 'Pruim', 'Cacaonibs', 'Rode wijn'],
    variants: SINGLE_ORIGIN_VARIANTS.map((v) => ({ ...v })),
    grindOptions: ['Volle bonen', 'Gemalen (Filter)'],
    defaultGrind: 'Volle bonen',
    inStock: true,
    batchStatus: 'op_voorraad',
    catalogSlug: 'so-uganda-zombo-jukia',
    imagePlaceholderText: 'Uganda Zombo – Jukia Microstation',
    imageUrl: ugandaImg,
  },
  {
    id: 'so-indonesia-frinsa',
    sku: 'MM-SO-IDN',
    name: 'Indonesië – Frinsa Collective',
    collection: 'Single Origins',
    category: 'single_origins',
    shortDescription: 'Volle, romige kop met kruidnagel, donkere chocolade en bruine suiker.',
    description:
      'Het Frinsa Collective uit West-Java staat bekend om moderne, schone Indonesische koffies die het klassieke aardse profiel combineren met moderne zoetheid. Een volle, romige kop met warme kruidigheid, diepe tonen van pure chocolade en bruine suiker, en een zachte, langdurige afdronk.',
    originRegion: 'Indonesië, West-Java (Frinsa Collective)',
    processingMethod: 'Wet-Hulled / Natural',
    cuppingScore: '85,5 – 86,5 (SCA)',
    scaScore: '85,5 – 86,5 (SCA)',
    tastingNotes: ['Kruidnagel', 'Donkere chocolade', 'Bruine suiker', 'Gedroogde vijg'],
    variants: SINGLE_ORIGIN_VARIANTS.map((v) => ({ ...v })),
    grindOptions: ['Volle bonen', 'Gemalen (Filter)'],
    defaultGrind: 'Volle bonen',
    inStock: true,
    batchStatus: 'op_voorraad',
    catalogSlug: 'so-indonesia-frinsa',
    imagePlaceholderText: 'Indonesië – Frinsa Collective',
    imageUrl: indonesiaImg,
  },
  {
    id: 'so-kenya-murue-kavutiri',
    sku: 'MM-SO-KEN',
    name: 'Kenya AB Murue Kavutiri',
    collection: 'Single Origins',
    category: 'single_origins',
    shortDescription: 'Sprankelende Keniaanse precisie met zwarte bes, grapefruit en rabarber.',
    description:
      'Een schoolvoorbeeld van Keniaanse precisie. De AB-sortering garandeert volle, gelijkmatige bonen met een enorme smaakintensiteit. Bereid je voor op een sprankelende, frisse aciditeit met de iconische Keniaanse tonen van zwarte bes en grapefruit, ondersteund door een volle zoetheid.',
    originRegion: 'Kenia, Embu County (Kavutiri / Murue factory)',
    processingMethod: 'Washed (AB-sortering)',
    cuppingScore: '87,0 – 88,0 (SCA)',
    scaScore: '87,0 – 88,0 (SCA)',
    tastingNotes: ['Zwarte bes (cassis)', 'Grapefruit', 'Rabarber', 'Rietsuiker'],
    variants: SINGLE_ORIGIN_VARIANTS.map((v) => ({ ...v })),
    grindOptions: ['Volle bonen', 'Gemalen (Filter)'],
    defaultGrind: 'Volle bonen',
    inStock: true,
    batchStatus: 'op_voorraad',
    catalogSlug: 'so-kenya-murue-kavutiri',
    imagePlaceholderText: 'Kenya AB Murue Kavutiri',
    imageUrl: kenyaImg,
  },
  {
    id: 'so-colombia-pink-bourbon',
    sku: 'MM-SO-COL',
    name: 'Colombia Pink Bourbon Natural – Pachamama Rituals',
    collection: 'Single Origins',
    category: 'single_origins',
    shortDescription: 'Zeldzame Pink Bourbon met passievrucht, framboos en rozenbottel.',
    description:
      'Pink Bourbon is een zeldzame en geliefde variëteit, bekend om zijn uitzonderlijke zoetheid en bloemige complexiteit. In deze natuurlijke verwerking van Pachamama Rituals barst de koffie van het tropisch fruit zoals passievrucht en framboos, met een zijdezachte textuur en een romige karamel-afdronk.',
    originRegion: 'Colombia (Pachamama Rituals)',
    processingMethod: 'Natural (Pink Bourbon variëteit)',
    cuppingScore: '88,0 – 89,0 (SCA)',
    scaScore: '88,0 – 89,0 (SCA)',
    variety: 'Pink Bourbon',
    tastingNotes: ['Passievrucht', 'Framboos', 'Rozenbottel', 'Karamel'],
    variants: SINGLE_ORIGIN_VARIANTS.map((v) => ({ ...v })),
    grindOptions: ['Volle bonen', 'Gemalen (Filter)'],
    defaultGrind: 'Volle bonen',
    inStock: true,
    batchStatus: 'op_voorraad',
    catalogSlug: 'so-colombia-pink-bourbon',
    imagePlaceholderText: 'Colombia Pink Bourbon Natural – Pachamama Rituals',
    imageUrl: colombiaImg,
  },
];

export const SHOP_PRODUCTS: Product[] = RAW_SHOP_PRODUCTS.map((p) => {
  const meta = COFFEE_METADATA[p.catalogSlug || p.id];
  if (meta) {
    return {
      ...p,
      origins: meta.origins,
      characterProfile: meta.characterProfile,
      scaScore: meta.scaScore || p.scaScore,
    };
  }
  return p;
});

export const SINGLE_ORIGIN_PRODUCTS = SHOP_PRODUCTS;
