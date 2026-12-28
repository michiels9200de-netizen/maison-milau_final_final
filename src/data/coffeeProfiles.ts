import { CoffeeOrigin, CharacterProfile } from '../types';

export interface CoffeeMeta {
  origins: CoffeeOrigin[];
  characterProfile: CharacterProfile;
  scaScore?: string;
}

export const COFFEE_METADATA: Record<string, CoffeeMeta> = {
  'so-rwanda-muyongwe': {
    origins: [
      { country: 'Rwanda', flag: '🇷🇼', region: 'Gakenke district (Muyongwe washing station)' },
    ],
    characterProfile: {
      description: 'Verfijnd en helder met rode bes, sinaasappelzest, zwarte thee en een honingzoete afdronk.',
      body: 3,
      acidity: 4,
      sweetness: 4,
    },
    scaScore: '86,5 – 87,5 (SCA)',
  },
  'so-ethiopia-sidamo-shentawene': {
    origins: [
      { country: 'Ethiopië', flag: '🇪🇹', region: 'Sidamo (Shentawene, Bensa)' },
    ],
    characterProfile: {
      description: 'Floraal en thee-achtig met jasmijn, bergamot, rijpe perzik en witte druif.',
      body: 2,
      acidity: 5,
      sweetness: 4,
    },
    scaScore: '87,5 – 88,5 (SCA)',
  },
  'so-thailand-khun-lao': {
    origins: [
      { country: 'Thailand', flag: '🇹🇭', region: 'Chiang Rai (Khun Lao / Beanspire)' },
    ],
    characterProfile: {
      description: 'Avontuurlijk en exotisch met jammy aardbei, mango, rum en melkchocolade.',
      body: 4,
      acidity: 3,
      sweetness: 5,
    },
    scaScore: '86,5 – 88,0 (SCA)',
  },
  'so-uganda-zombo-jukia': {
    origins: [
      { country: 'Oeganda', flag: '🇺🇬', region: 'Zombo district (Jukia microstation)' },
    ],
    characterProfile: {
      description: 'Vol en stroperig met donkere kers, pruim, cacaonibs en rode wijn.',
      body: 5,
      acidity: 3,
      sweetness: 4,
    },
    scaScore: '86,0 – 87,0 (SCA)',
  },
  'so-indonesia-frinsa': {
    origins: [
      { country: 'Indonesië', flag: '🇮🇩', region: 'West-Java (Frinsa Collective)' },
    ],
    characterProfile: {
      description: 'Vol en romig met kruidnagel, donkere chocolade, bruine suiker en gedroogde vijg.',
      body: 5,
      acidity: 2,
      sweetness: 4,
    },
    scaScore: '85,5 – 86,5 (SCA)',
  },
  'so-kenya-murue-kavutiri': {
    origins: [
      { country: 'Kenia', flag: '🇰🇪', region: 'Embu County (Kavutiri / Murue factory)' },
    ],
    characterProfile: {
      description: 'Sprankelend en intens met zwarte bes (cassis), grapefruit, rabarber en rietsuiker.',
      body: 3,
      acidity: 5,
      sweetness: 4,
    },
    scaScore: '87,0 – 88,0 (SCA)',
  },
  'so-colombia-pink-bourbon': {
    origins: [
      { country: 'Colombia', flag: '🇨🇴', region: 'Pachamama Rituals' },
    ],
    characterProfile: {
      description: 'Zijdezacht en tropisch met passievrucht, framboos, rozenbottel en romige karamel.',
      body: 3,
      acidity: 4,
      sweetness: 5,
    },
    scaScore: '88,0 – 89,0 (SCA)',
  },
};
