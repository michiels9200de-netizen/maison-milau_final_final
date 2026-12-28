import React from 'react';
import {
  Flame,
  Mountain,
  Droplets,
  Clock,
  ArrowRight,
} from 'lucide-react';
import { CoffeeCatalogItem } from '../../types';
import { CATALOG_ITEMS } from '../../data/catalogData';

interface CoffeeStorytellingProps {
  onOpenDossier?: (coffee: CoffeeCatalogItem) => void;
  navigate?: (path: string) => void;
}

export const CoffeeStorytelling: React.FC<CoffeeStorytellingProps> = ({
  onOpenDossier,
  navigate,
}) => {
  const brewingGuides = [
    {
      name: 'Espresso & Volautomaat',
      grind: 'Fijn (kristalsuiker tot poeder)',
      ratio: '1:2 (bijv. 18g koffie voor 36g espresso)',
      temp: '92°C - 94°C',
      time: '25 - 30 seconden',
      notes: 'Zorgt voor een dikke, hazelnootkleurige crema, hoge concentratie en een romige textuur.',
    },
    {
      name: 'Filter / Pour-Over (V60 & Chemex)',
      grind: 'Medium-fijn (zeezout textuur)',
      ratio: '1:16 (bijv. 15g koffie voor 240g water)',
      temp: '92°C - 95°C',
      time: '3:00 - 3:30 minuten',
      notes: 'Benadrukt de heldere, fruitige en florale tonen met een zuivere afdronk en een theekopperig mondgevoel.',
    },
    {
      name: 'French Press (Cafetière)',
      grind: 'Grof (grof steenzout)',
      ratio: '1:15 (bijv. 30g koffie voor 450g water)',
      temp: '94°C - 96°C',
      time: '4:00 minuten trekken',
      notes: 'Volledige onderdompeling geeft maximale body, ronde chocolade en een vol mondgevoel.',
    },
    {
      name: 'AeroPress',
      grind: 'Medium (tafelzout)',
      ratio: '1:14 (bijv. 16g koffie voor 220g water)',
      temp: '88°C - 92°C',
      time: '1:30 - 2:00 minuten',
      notes: 'Snel, veelzijdig en zuiver. Prachtig voor fruitige single origins en micro-lots.',
    },
    {
      name: 'Moka Pot (Bialetti)',
      grind: 'Medium-fijn',
      ratio: 'Vul filtermandje losjes (1:10 waterreservoir)',
      temp: 'Middellaag vuur met warm water gestart',
      time: '2 - 3 minuten',
      notes: 'Klassieke Italiaanse intensiteit, ideaal voor donkerdere brandingen en melkkoffies.',
    },
  ];

  const getCoffee = (id: string) => CATALOG_ITEMS.find((c) => c.id === id);

  return (
    <div className="space-y-14 mb-16">
      {/* 1. SINGLE ORIGIN & SPECIALTY PROCESS OVERVIEW */}
      <section className="bg-[#FAF7F2] rounded-3xl p-8 sm:p-12 border border-stone-200/90 shadow-xs">
        <div className="max-w-4xl space-y-6">
          <div className="text-xs font-semibold uppercase tracking-widest text-amber-900">
            Single Origin · Verwerking & Terroir
          </div>

          <h2 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-stone-900 font-serif">
            Drie Verwerkingsmethoden in Onze Collectie
          </h2>

          <p className="text-stone-700 text-base sm:text-lg leading-relaxed font-serif">
            Onze zeven Single Origins laten niet alleen de kracht van hun land en hoogte zien, maar ook hoe het droog- en wasproces na de pluk het uiteindelijke smaakprofiel vormt.
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5 pt-2">
            <div className="bg-white p-5 rounded-2xl border border-stone-200/80 shadow-2xs">
              <div className="text-xs font-semibold uppercase tracking-wider text-amber-900 mb-1.5">
                Washed
              </div>
              <p className="text-xs text-stone-600 leading-relaxed">
                Door het vruchtvlees vóór het drogen volledig weg te wassen ontstaan uiterst zuivere, bloemige en frisse koffies — zoals onze Rwanda, Ethiopia en Kenya.
              </p>
            </div>

            <div className="bg-white p-5 rounded-2xl border border-stone-200/80 shadow-2xs">
              <div className="text-xs font-semibold uppercase tracking-wider text-amber-900 mb-1.5">
                Natural & Gefermenteerd
              </div>
              <p className="text-xs text-stone-600 leading-relaxed">
                De boon droogt in de hele bes of fermenteert gecontroleerd (zoals 72 uur of anaeroob). Dit levert uitgesproken fruitigheid, zoetheid en body in Thailand, Uganda en Colombia.
              </p>
            </div>

            <div className="bg-white p-5 rounded-2xl border border-stone-200/80 shadow-2xs">
              <div className="text-xs font-semibold uppercase tracking-wider text-amber-900 mb-1.5">
                Wet-Hulled / Natural
              </div>
              <p className="text-xs text-stone-600 leading-relaxed">
                Typisch voor West-Java: een schone Indonesische verwerking met warme kruidigheid, pure chocolade en een volle, romige afdronk in onze Frinsa Collective.
              </p>
            </div>
          </div>

          <div className="pt-6 border-t border-stone-200/80 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <div className="text-sm font-semibold text-stone-900">
                Colombia Pink Bourbon Natural – Pachamama Rituals (SCA 88,0 – 89,0)
              </div>
              <p className="text-xs text-stone-500 mt-0.5">
                Zeldzame variëteit met passievrucht, framboos, rozenbottel en een romige karamel-afdronk.
              </p>
            </div>
            <button
              onClick={() => {
                const c = getCoffee('so-colombia-pink-bourbon');
                if (c && onOpenDossier) onOpenDossier(c);
              }}
              className="text-xs font-medium text-amber-900 hover:text-amber-700 underline flex items-center gap-1 whitespace-nowrap cursor-pointer"
            >
              <span>Bekijk Pink Bourbon dossier</span>
              <ArrowRight className="w-3 h-3" />
            </button>
          </div>
        </div>
      </section>

      {/* 4. ROASTERY CRAFT & TERROIR */}
      <section className="bg-gradient-to-br from-stone-900 via-stone-850 to-amber-950 text-amber-50 rounded-3xl p-8 sm:p-12 relative overflow-hidden border border-stone-800 shadow-lg">
        <div className="relative z-10 max-w-4xl">
          <div className="text-xs font-semibold uppercase tracking-widest text-amber-400 mb-4">
            Het Ambacht van Maison Milau
          </div>

          <h2 className="text-3xl sm:text-4xl font-bold tracking-tight text-white mb-6 font-serif">
            Van terroir tot het perfecte kopje.
          </h2>

          <p className="text-base sm:text-lg text-stone-300 leading-relaxed font-serif mb-8">
            In onze artisanale branderij te Oudegem (Dendermonde) branden wij uitsluitend in kleine micro-batches.
            Hierdoor kunnen we de brandcurve millimeter voor millimeter afstemmen op de unieke dichtheid, vochtigheid en celstructuur van elke oogst.
          </p>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 pt-6 border-t border-stone-800/80">
            <div>
              <div className="w-10 h-10 rounded-xl bg-stone-800 border border-stone-700 flex items-center justify-center text-stone-300 mb-3">
                <Mountain className="w-5 h-5" />
              </div>
              <h3 className="text-base font-bold text-white mb-1.5">Hoogte & Terroir</h3>
              <p className="text-xs text-stone-400 leading-relaxed">
                Onze bonen groeien op 1.200 tot 2.200 meter hoogte. Koude bergnachten vertragen de rijping, waardoor de koffiebes meer complexe suikers en aromatische oliën ontwikkelt.
              </p>
            </div>

            <div>
              <div className="w-10 h-10 rounded-xl bg-stone-800 border border-stone-700 flex items-center justify-center text-stone-300 mb-3">
                <Flame className="w-5 h-5" />
              </div>
              <h3 className="text-base font-bold text-white mb-1.5">Slow Drum Roasting</h3>
              <p className="text-xs text-stone-400 leading-relaxed">
                In tegenstelling tot industriële flitsbranding behouden wij 12 tot 16 minuten de tijd per charge. Dit ontwikkelt zoetheid en breekt ongewenste zuren af zonder de boon te verbranden.
              </p>
            </div>

            <div>
              <div className="w-10 h-10 rounded-xl bg-stone-800 border border-stone-700 flex items-center justify-center text-stone-300 mb-3">
                <Droplets className="w-5 h-5" />
              </div>
              <h3 className="text-base font-bold text-white mb-1.5">Eerlijke Oorsprong</h3>
              <p className="text-xs text-stone-400 leading-relaxed">
                Directe samenwerking met plantages en gerenommeerde importeurs garandeert transparante prijzen ruim boven de wereldmarktprijs en verantwoorde ecologische teelt.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* 5. MASTER BREWING GUIDE */}
      <section className="bg-white rounded-3xl border border-stone-200/90 p-8 sm:p-10 shadow-xs">
        <div className="max-w-3xl mb-8">
          <div className="text-xs font-semibold uppercase tracking-widest text-stone-500 mb-2">
            Barista Richtlijnen
          </div>
          <h3 className="text-2xl sm:text-3xl font-bold text-stone-900 tracking-tight font-serif">
            Zetadvies van de Brander
          </h3>
          <p className="text-stone-600 text-sm mt-1">
            Haal het beste uit uw Maison Milau bonen met de aanbevolen verhoudingen, watertemperatuur en maalgraad.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {brewingGuides.map((guide, idx) => (
            <div key={idx} className="p-5 rounded-2xl bg-stone-50/70 border border-stone-200/80">
              <h4 className="text-base font-bold text-stone-900 mb-3">{guide.name}</h4>
              <ul className="space-y-2 text-xs text-stone-700 mb-3">
                <li className="flex items-center justify-between border-b border-stone-200/60 pb-1">
                  <span className="text-stone-500 font-medium">Maalgraad:</span>
                  <span className="font-semibold text-right text-stone-900">{guide.grind}</span>
                </li>
                <li className="flex items-center justify-between border-b border-stone-200/60 pb-1">
                  <span className="text-stone-500 font-medium">Brew Ratio:</span>
                  <span className="font-semibold text-stone-900">{guide.ratio}</span>
                </li>
                <li className="flex items-center justify-between border-b border-stone-200/60 pb-1">
                  <span className="text-stone-500 font-medium">Watertemperatuur:</span>
                  <span className="font-semibold text-stone-900">{guide.temp}</span>
                </li>
                <li className="flex items-center justify-between border-b border-stone-200/60 pb-1">
                  <span className="text-stone-500 font-medium flex items-center gap-1">
                    <Clock className="w-3 h-3 text-stone-400" />
                    <span>Extractietijd:</span>
                  </span>
                  <span className="font-semibold text-stone-900">{guide.time}</span>
                </li>
              </ul>
              <p className="text-[11px] text-stone-500 italic leading-relaxed">
                "{guide.notes}"
              </p>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
};
