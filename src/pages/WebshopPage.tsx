import React, { useState, useEffect, useMemo } from 'react';
import { ShoppingBag, Check, X, ArrowUpDown, Award, Coffee } from 'lucide-react';
import { SHOP_PRODUCTS } from '../data/shopData';
import { Product } from '../types';
import { useCart } from '../context/CartContext';
import { useStock } from '../context/StockContext';

interface WebshopPageProps {
  navigate: (path: string) => void;
  searchParams?: URLSearchParams;
}

type ProcessingFilter = 'alle' | 'washed' | 'natural';
type SortOption = 'default' | 'score_desc' | 'name_asc';

const WEIGHT_ORDER = ['150g', '250g', '500g'];

function formatEuro(amount: number): string {
  return `€${amount.toFixed(2).replace('.', ',')}`;
}

function getNumericCuppingScore(score?: string): number {
  if (!score) return 0;
  const normalized = score.replace(/,/g, '.');
  const matches = normalized.match(/\d+(\.\d+)?/g);
  if (!matches || matches.length === 0) return 0;
  const nums = matches.map(Number).filter((n) => !Number.isNaN(n));
  if (nums.length === 0) return 0;
  return nums.reduce((sum, n) => sum + n, 0) / nums.length;
}

function matchesProcessingFilter(product: Product, filter: ProcessingFilter): boolean {
  if (filter === 'alle') return true;
  const proc = (product.processingMethod || '').toLowerCase();
  if (filter === 'washed') {
    return proc.includes('washed') && !proc.includes('wet-hulled');
  }
  return proc.includes('natural') || proc.includes('ferment') || proc.includes('wet-hulled');
}

function getOriginShortLabel(originRegion?: string): string {
  if (!originRegion) return 'Single Origin';
  return originRegion.split(',')[0].split('(')[0].trim();
}

export const WebshopPage: React.FC<WebshopPageProps> = ({ searchParams }) => {
  const { addItem } = useCart();
  const { getAvailabilityInfo } = useStock();

  const [processingFilter, setProcessingFilter] = useState<ProcessingFilter>('alle');
  const [sortBy, setSortBy] = useState<SortOption>('default');
  const [selectedWeights, setSelectedWeights] = useState<Record<string, string>>(() => {
    const initial: Record<string, string> = {};
    SHOP_PRODUCTS.forEach((p) => {
      initial[p.id] = '250g';
    });
    return initial;
  });
  const [selectedGrinds, setSelectedGrinds] = useState<Record<string, string>>(() => {
    const initial: Record<string, string> = {};
    SHOP_PRODUCTS.forEach((p) => {
      initial[p.id] = p.defaultGrind || 'Volle bonen';
    });
    return initial;
  });
  const [recentlyAddedId, setRecentlyAddedId] = useState<string | null>(null);
  const [activeProduct, setActiveProduct] = useState<Product | null>(null);
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});

  useEffect(() => {
    const targetParam =
      searchParams?.get('product') ||
      searchParams?.get('id') ||
      searchParams?.get('highlight') ||
      (window.location.hash ? window.location.hash.replace('#', '') : '');
    if (!targetParam) return;
    const match = SHOP_PRODUCTS.find(
      (p) => p.id === targetParam || p.catalogSlug === targetParam || p.sku === targetParam
    );
    if (match) {
      setActiveProduct(match);
    }
  }, [searchParams]);

  useEffect(() => {
    if (!activeProduct) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setActiveProduct(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [activeProduct]);

  const filteredProducts = useMemo(() => {
    const base = SHOP_PRODUCTS.filter((p) => matchesProcessingFilter(p, processingFilter));
    if (sortBy === 'score_desc') {
      return [...base].sort(
        (a, b) =>
          getNumericCuppingScore(b.cuppingScore || b.scaScore) -
          getNumericCuppingScore(a.cuppingScore || a.scaScore)
      );
    }
    if (sortBy === 'name_asc') {
      return [...base].sort((a, b) => a.name.localeCompare(b.name, 'nl'));
    }
    return base;
  }, [processingFilter, sortBy]);

  const filterCounts = useMemo(
    () => ({
      alle: SHOP_PRODUCTS.length,
      washed: SHOP_PRODUCTS.filter((p) => matchesProcessingFilter(p, 'washed')).length,
      natural: SHOP_PRODUCTS.filter((p) => matchesProcessingFilter(p, 'natural')).length,
    }),
    []
  );

  const handleWeightChange = (productId: string, weight: string) => {
    setSelectedWeights((prev) => ({ ...prev, [productId]: weight }));
  };

  const handleGrindChange = (productId: string, grind: string) => {
    setSelectedGrinds((prev) => ({ ...prev, [productId]: grind }));
  };

  const handleAddToCart = (product: Product) => {
    const weight = selectedWeights[product.id] || '250g';
    const grind = selectedGrinds[product.id] || product.defaultGrind || 'Volle bonen';
    const variant =
      product.variants.find((v) => v.weight === weight) || product.variants[0];

    addItem({
      productId: product.id,
      productName: product.name,
      collection: product.collection,
      variantWeight: variant.weight,
      grindOption: grind,
      unitPrice: variant.price,
      quantity: 1,
      imageUrl: product.imageUrl,
      purchaseType: 'eenmalig',
    });

    setRecentlyAddedId(product.id);
    window.setTimeout(() => {
      setRecentlyAddedId((curr) => (curr === product.id ? null : curr));
    }, 1400);
  };

  const renderPackshot = (product: Product, className: string) => {
    const hasFailed = failedImages[product.id];
    if (hasFailed || !product.imageUrl) {
      return (
        <div
          className={`${className} flex flex-col items-center justify-center text-center px-6 bg-[#EAE7E1] text-stone-600`}
        >
          <Coffee className="w-8 h-8 text-stone-400 mb-3" strokeWidth={1.5} />
          <span className="font-serif text-lg font-semibold text-stone-800 leading-snug">
            {product.name}
          </span>
          <span className="text-xs text-stone-500 mt-1">
            {getOriginShortLabel(product.originRegion)}
          </span>
        </div>
      );
    }

    return (
      <img
        src={product.imageUrl}
        alt={product.name}
        referrerPolicy="no-referrer"
        onError={() =>
          setFailedImages((prev) => ({ ...prev, [product.id]: true }))
        }
        className={`${className} object-cover object-center`}
      />
    );
  };

  const renderProductCard = (product: Product) => {
    const activeWeight = selectedWeights[product.id] || '250g';
    const activeGrind = selectedGrinds[product.id] || product.defaultGrind || 'Volle bonen';
    const variants = [...product.variants].sort(
      (a, b) => WEIGHT_ORDER.indexOf(a.weight) - WEIGHT_ORDER.indexOf(b.weight)
    );
    const activeVariant =
      variants.find((v) => v.weight === activeWeight) || variants[0];
    const availability = getAvailabilityInfo(product);
    const isAdded = recentlyAddedId === product.id;
    const scoreText = (product.cuppingScore || product.scaScore || '').replace(/\s*\(SCA\)/i, '');
    const coreNotes = (product.tastingNotes || []).slice(0, 3);

    return (
      <article
        key={product.id}
        id={product.id}
        className="group flex flex-col h-full bg-[#FAF8F5] border border-stone-200/90 rounded-2xl overflow-hidden transition-all duration-300 hover:border-stone-300 hover:shadow-[0_12px_32px_-16px_rgba(28,25,23,0.18)]"
      >
        <div
          onClick={() => setActiveProduct(product)}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              setActiveProduct(product);
            }
          }}
          aria-label={`Bekijk details van ${product.name}`}
          className="relative aspect-[3/4] w-full bg-[#EAE9E6] overflow-hidden cursor-pointer focus:outline-hidden focus-visible:ring-2 focus-visible:ring-amber-900"
        >
          {renderPackshot(
            product,
            'w-full h-full transition-transform duration-500 ease-out group-hover:scale-[1.03]'
          )}

          {scoreText && (
            <span className="absolute top-3.5 left-3.5 inline-flex items-center gap-1.5 bg-[#FAF8F5]/95 backdrop-blur-xs text-stone-900 border border-stone-300/80 px-2.5 py-1 rounded-full text-[11px] font-semibold tracking-wide tabular-nums whitespace-nowrap shadow-2xs">
              <Award className="w-3 h-3 text-amber-800 shrink-0" strokeWidth={1.8} />
              SCA {scoreText}
            </span>
          )}
        </div>

        <div className="flex flex-col flex-1 p-5 sm:p-6">
          <div className="text-[11px] font-medium uppercase tracking-[0.12em] text-stone-500 mb-1.5">
            {getOriginShortLabel(product.originRegion)}
          </div>

          <h2
            onClick={() => setActiveProduct(product)}
            className="font-serif text-[23px] leading-[1.18] font-semibold text-stone-900 mb-2 cursor-pointer hover:text-amber-900 transition-colors"
          >
            {product.name}
          </h2>

          <p className="text-xs text-stone-600 leading-relaxed mb-1">
            <span className="text-stone-400">Herkomst:</span>{' '}
            {product.originRegion}
          </p>
          <p className="text-xs text-stone-600 leading-relaxed mb-3.5">
            <span className="text-stone-400">Verwerking:</span>{' '}
            {product.processingMethod}
          </p>

          {coreNotes.length > 0 && (
            <p className="text-[13px] font-medium text-amber-950/90 tracking-tight mb-5">
              {coreNotes.join(' · ')}
            </p>
          )}

          <div className="mt-auto pt-4 border-t border-stone-200/80 space-y-3.5">
            <div className="flex items-end justify-between gap-3">
              <div>
                <label
                  htmlFor={`weight-${product.id}`}
                  className="block text-[11px] font-medium uppercase tracking-[0.1em] text-stone-500 mb-1.5"
                >
                  Gewicht
                </label>
                <div className="inline-flex rounded-lg border border-stone-300/90 bg-white p-0.5">
                  {variants.map((variant) => {
                    const isSelected = variant.weight === activeVariant.weight;
                    return (
                      <button
                        key={variant.weight}
                        type="button"
                        onClick={() => handleWeightChange(product.id, variant.weight)}
                        className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap tabular-nums cursor-pointer ${
                          isSelected
                            ? 'bg-stone-900 text-[#FAF8F5]'
                            : 'text-stone-700 hover:bg-stone-100'
                        }`}
                      >
                        {variant.weight}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="text-right shrink-0">
                <div className="text-[11px] uppercase tracking-[0.1em] text-stone-400 mb-0.5">
                  Prijs
                </div>
                <div className="font-serif text-2xl font-semibold text-stone-900 leading-none tabular-nums">
                  {formatEuro(activeVariant.price)}
                </div>
              </div>
            </div>

            <div>
              <label
                htmlFor={`grind-${product.id}`}
                className="sr-only"
              >
                Maalgraad voor {product.name}
              </label>
              <select
                id={`grind-${product.id}`}
                value={activeGrind}
                onChange={(e) => handleGrindChange(product.id, e.target.value)}
                className="w-full h-9 px-3 text-xs font-medium text-stone-800 bg-white border border-stone-300/90 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-amber-900/20 focus:border-amber-900/50 cursor-pointer"
              >
                {(product.grindOptions || ['Volle bonen', 'Gemalen (Filter)']).map(
                  (option) => (
                    <option key={option} value={option}>
                      {option}
                    </option>
                  )
                )}
              </select>
            </div>

            <div className="flex items-center gap-2 pt-0.5">
              <button
                type="button"
                disabled={!availability.isPurchasable}
                onClick={() => handleAddToCart(product)}
                className={`flex-1 h-11 px-4 rounded-xl text-xs font-semibold tracking-wide transition-all flex items-center justify-center gap-2 whitespace-nowrap ${
                  !availability.isPurchasable
                    ? 'bg-stone-200 text-stone-500 cursor-not-allowed'
                    : isAdded
                    ? 'bg-emerald-800 text-white cursor-pointer'
                    : 'bg-stone-900 hover:bg-amber-950 text-[#FAF8F5] cursor-pointer'
                }`}
              >
                {!availability.isPurchasable ? (
                  <span>Niet beschikbaar</span>
                ) : isAdded ? (
                  <>
                    <Check className="w-4 h-4 shrink-0" strokeWidth={2} />
                    <span>Toegevoegd</span>
                  </>
                ) : (
                  <>
                    <ShoppingBag className="w-3.5 h-3.5 shrink-0" strokeWidth={1.8} />
                    <span className="tabular-nums">
                      In winkelwagen — {formatEuro(activeVariant.price)}
                    </span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={() => setActiveProduct(product)}
                className="h-11 px-3.5 rounded-xl border border-stone-300/90 bg-white hover:bg-stone-100 text-stone-700 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer"
              >
                Details
              </button>
            </div>
          </div>
        </div>
      </article>
    );
  };

  return (
    <div className="min-h-screen text-stone-900 pb-20 sm:pb-28">
      {/* Editorial Header */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-12 sm:pt-16 pb-10 sm:pb-12">
        <div className="max-w-2xl">
          <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-amber-900 mb-3">
            Maison Milau · Webshop
          </p>
          <h1 className="font-serif text-4xl sm:text-5xl lg:text-[56px] font-medium tracking-tight text-stone-900 leading-[1.06] mb-4">
            Single Origin Collectie
          </h1>
          <p className="text-sm sm:text-base text-stone-600 leading-relaxed max-w-xl">
            Zeven zorgvuldig geselecteerde micro-lots uit één specifieke herkomst,
            in kleine batches gebrand voor optimale helderheid en zoetheid.
            Beschikbaar in 150g, 250g en 500g — als volle boon of vers gemalen voor filter.
          </p>
        </div>

        <div className="mt-7 pt-6 border-t border-stone-200/90 flex flex-wrap items-center gap-x-6 gap-y-2 text-xs text-stone-600">
          <span className="tabular-nums font-medium text-stone-800">
            150g €5,00 · 250g €8,00 · 500g €15,00
          </span>
          <span className="text-stone-300" aria-hidden="true">
            |
          </span>
          <span>Specialty Grade: 85,5 – 89,0 SCA</span>
          <span className="text-stone-300" aria-hidden="true">
            |
          </span>
          <span>Gratis verzending vanaf €45</span>
        </div>
      </section>

      {/* Filter & Sort Controls */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 mb-8 sm:mb-10">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-stone-200/80">
          <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Filter op verwerking">
            {(
              [
                { key: 'alle', label: `Alle (${filterCounts.alle})` },
                { key: 'washed', label: `Washed (${filterCounts.washed})` },
                { key: 'natural', label: `Natural & Gefermenteerd (${filterCounts.natural})` },
              ] as const
            ).map((item) => {
              const active = processingFilter === item.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => setProcessingFilter(item.key)}
                  className={`h-9 px-3.5 rounded-full text-xs font-medium transition-colors whitespace-nowrap cursor-pointer border ${
                    active
                      ? 'bg-stone-900 text-[#FAF8F5] border-stone-900'
                      : 'bg-[#FAF8F5] text-stone-700 border-stone-300/80 hover:border-stone-400'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2 self-start sm:self-auto">
            <ArrowUpDown className="w-3.5 h-3.5 text-stone-400 shrink-0" strokeWidth={1.7} />
            <label htmlFor="sort-single-origins" className="sr-only">
              Sorteer koffies
            </label>
            <select
              id="sort-single-origins"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as SortOption)}
              className="h-9 pl-3 pr-8 rounded-full bg-[#FAF8F5] border border-stone-300/80 text-xs font-medium text-stone-800 focus:outline-hidden focus:ring-2 focus:ring-amber-900/20 cursor-pointer"
            >
              <option value="default">Standaard sortering</option>
              <option value="score_desc">Hoogste cupping score</option>
              <option value="name_asc">Naam (A–Z)</option>
            </select>
          </div>
        </div>
      </section>

      {/* Product Grid */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 lg:gap-8">
          {filteredProducts.map(renderProductCard)}
        </div>
      </section>

      {/* SCA Cupping Score Explanation */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 mt-16 sm:mt-20">
        <div className="bg-[#FAF8F5] border border-stone-200/90 rounded-2xl p-6 sm:p-10">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            <div className="lg:col-span-5 space-y-3">
              <div className="inline-flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.16em] text-amber-900">
                <Award className="w-3.5 h-3.5" strokeWidth={1.8} />
                Kwaliteitsstandaard
              </div>
              <h2 className="font-serif text-2xl sm:text-3xl font-medium text-stone-900 leading-snug">
                Wat betekent de SCA Cupping Score?
              </h2>
              <p className="text-sm text-stone-600 leading-relaxed">
                Elke koffie wordt blind beoordeeld op een schaal van 100 punten op geur,
                smaak, nasmaak, aciditeit, body, balans en zoetheid.
                <strong className="font-semibold text-stone-800">
                  {' '}Specialty Grade: 80+ punten volgens SCA-standaard.
                </strong>
              </p>
            </div>

            <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="border-t border-stone-300 pt-3.5">
                <div className="font-serif text-lg font-semibold text-stone-900 tabular-nums">
                  80 – 84,9
                </div>
                <div className="text-xs font-medium text-stone-800 mt-0.5 mb-1">
                  Zeer goed
                </div>
                <p className="text-xs text-stone-500 leading-relaxed">
                  Instap van Specialty Grade met zuivere bonen en herkenbare herkomsttonen.
                </p>
              </div>

              <div className="border-t border-amber-800/60 pt-3.5">
                <div className="font-serif text-lg font-semibold text-stone-900 tabular-nums">
                  85 – 87,9
                </div>
                <div className="text-xs font-medium text-stone-800 mt-0.5 mb-1">
                  Uitmuntend
                </div>
                <p className="text-xs text-stone-500 leading-relaxed">
                  Hoge complexiteit, verfijnde aciditeit en uitgesproken zoetheid in de afdronk.
                </p>
              </div>

              <div className="border-t border-stone-900 pt-3.5">
                <div className="font-serif text-lg font-semibold text-stone-900 tabular-nums">
                  88+
                </div>
                <div className="text-xs font-medium text-stone-800 mt-0.5 mb-1">
                  Uitzonderlijk
                </div>
                <p className="text-xs text-stone-500 leading-relaxed">
                  Zeldzame micro-lots met gelaagd, floraal of exotisch aromaprofiel.
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Product Detail Modal */}
      {activeProduct && (() => {
        const modalWeight = selectedWeights[activeProduct.id] || '250g';
        const modalGrind =
          selectedGrinds[activeProduct.id] || activeProduct.defaultGrind || 'Volle bonen';
        const modalVariants = [...activeProduct.variants].sort(
          (a, b) => WEIGHT_ORDER.indexOf(a.weight) - WEIGHT_ORDER.indexOf(b.weight)
        );
        const modalVariant =
          modalVariants.find((v) => v.weight === modalWeight) || modalVariants[0];
        const modalAvailability = getAvailabilityInfo(activeProduct);
        const isModalAdded = recentlyAddedId === activeProduct.id;
        const modalScore = (activeProduct.cuppingScore || activeProduct.scaScore || '').replace(
          /\s*\(SCA\)/i,
          ''
        );

        return (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 bg-stone-950/55 backdrop-blur-[2px]"
            onClick={() => setActiveProduct(null)}
            role="dialog"
            aria-modal="true"
            aria-labelledby="product-modal-title"
          >
            <div
              className="relative w-full max-w-4xl max-h-[90vh] overflow-y-auto bg-[#FAF8F5] rounded-2xl border border-stone-200 shadow-2xl grid grid-cols-1 md:grid-cols-12"
              onClick={(e) => e.stopPropagation()}
            >
              <button
                type="button"
                onClick={() => setActiveProduct(null)}
                aria-label="Sluit venster"
                className="absolute top-3.5 right-3.5 z-10 w-9 h-9 rounded-full bg-[#FAF8F5]/95 border border-stone-300/80 text-stone-700 hover:text-stone-950 hover:bg-white flex items-center justify-center transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" strokeWidth={1.8} />
              </button>

              <div className="md:col-span-5 bg-[#EAE9E6] flex items-center justify-center">
                {renderPackshot(
                  activeProduct,
                  'w-full h-72 sm:h-80 md:h-full object-cover object-center'
                )}
              </div>

              <div className="md:col-span-7 p-6 sm:p-8 flex flex-col">
                <div className="flex flex-wrap items-center gap-2.5 mb-3 pr-8">
                  <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-stone-500">
                    Single Origin
                  </span>
                  {modalScore && (
                    <span className="inline-flex items-center gap-1.5 bg-white border border-stone-300/80 text-stone-900 px-2.5 py-0.5 rounded-full text-[11px] font-semibold tabular-nums">
                      <Award className="w-3 h-3 text-amber-800" strokeWidth={1.8} />
                      {modalScore} (SCA)
                    </span>
                  )}
                </div>

                <h2
                  id="product-modal-title"
                  className="font-serif text-3xl sm:text-[34px] font-semibold text-stone-900 leading-tight mb-4"
                >
                  {activeProduct.name}
                </h2>

                <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-2.5 text-xs pb-5 mb-5 border-b border-stone-200/90">
                  <div>
                    <dt className="text-stone-400 uppercase tracking-[0.08em] text-[10px] mb-0.5">
                      Herkomst / Regio
                    </dt>
                    <dd className="text-stone-800 font-medium">
                      {activeProduct.originRegion}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-stone-400 uppercase tracking-[0.08em] text-[10px] mb-0.5">
                      Verwerkingsmethode
                    </dt>
                    <dd className="text-stone-800 font-medium">
                      {activeProduct.processingMethod}
                    </dd>
                  </div>
                  {activeProduct.variety && (
                    <div>
                      <dt className="text-stone-400 uppercase tracking-[0.08em] text-[10px] mb-0.5">
                        Variëteit
                      </dt>
                      <dd className="text-stone-800 font-medium">
                        {activeProduct.variety}
                      </dd>
                    </div>
                  )}
                  <div>
                    <dt className="text-stone-400 uppercase tracking-[0.08em] text-[10px] mb-0.5">
                      Smaaknotities
                    </dt>
                    <dd className="text-amber-950 font-medium">
                      {(activeProduct.tastingNotes || []).join(' · ')}
                    </dd>
                  </div>
                </dl>

                <p className="text-sm text-stone-700 leading-relaxed mb-6">
                  {activeProduct.description || activeProduct.shortDescription}
                </p>

                <div className="mt-auto space-y-4 pt-5 border-t border-stone-200/90">
                  <div className="flex flex-wrap items-end justify-between gap-4">
                    <div>
                      <span className="block text-[11px] font-medium uppercase tracking-[0.1em] text-stone-500 mb-1.5">
                        Kies gewicht
                      </span>
                      <div className="inline-flex rounded-lg border border-stone-300/90 bg-white p-0.5">
                        {modalVariants.map((v) => {
                          const selected = v.weight === modalVariant.weight;
                          return (
                            <button
                              key={v.weight}
                              type="button"
                              onClick={() => handleWeightChange(activeProduct.id, v.weight)}
                              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap tabular-nums cursor-pointer ${
                                selected
                                  ? 'bg-stone-900 text-[#FAF8F5]'
                                  : 'text-stone-700 hover:bg-stone-100'
                              }`}
                            >
                              {v.weight}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div className="text-right">
                      <div className="text-[11px] uppercase tracking-[0.1em] text-stone-400 mb-0.5">
                        Prijs
                      </div>
                      <div className="font-serif text-3xl font-semibold text-stone-900 leading-none tabular-nums">
                        {formatEuro(modalVariant.price)}
                      </div>
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor={`modal-grind-${activeProduct.id}`}
                      className="block text-[11px] font-medium uppercase tracking-[0.1em] text-stone-500 mb-1.5"
                    >
                      Maalgraad
                    </label>
                    <select
                      id={`modal-grind-${activeProduct.id}`}
                      value={modalGrind}
                      onChange={(e) => handleGrindChange(activeProduct.id, e.target.value)}
                      className="w-full h-10 px-3 text-xs font-medium text-stone-800 bg-white border border-stone-300/90 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-amber-900/20 cursor-pointer"
                    >
                      {(activeProduct.grindOptions || ['Volle bonen', 'Gemalen (Filter)']).map(
                        (option) => (
                          <option key={option} value={option}>
                            {option}
                          </option>
                        )
                      )}
                    </select>
                  </div>

                  <button
                    type="button"
                    disabled={!modalAvailability.isPurchasable}
                    onClick={() => handleAddToCart(activeProduct)}
                    className={`w-full h-12 px-5 rounded-xl text-sm font-semibold tracking-wide transition-all flex items-center justify-center gap-2 ${
                      !modalAvailability.isPurchasable
                        ? 'bg-stone-200 text-stone-500 cursor-not-allowed'
                        : isModalAdded
                        ? 'bg-emerald-800 text-white cursor-pointer'
                        : 'bg-stone-900 hover:bg-amber-950 text-[#FAF8F5] cursor-pointer'
                    }`}
                  >
                    {!modalAvailability.isPurchasable ? (
                      <span>Momenteel niet beschikbaar</span>
                    ) : isModalAdded ? (
                      <>
                        <Check className="w-4 h-4 shrink-0" strokeWidth={2} />
                        <span>Toegevoegd aan winkelwagen</span>
                      </>
                    ) : (
                      <>
                        <ShoppingBag className="w-4 h-4 shrink-0" strokeWidth={1.8} />
                        <span className="tabular-nums">
                          In winkelwagen — {formatEuro(modalVariant.price)}
                        </span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
};
