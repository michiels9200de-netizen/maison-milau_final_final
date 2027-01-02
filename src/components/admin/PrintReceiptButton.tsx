import React, { useState, useMemo, useEffect, useRef } from 'react';
import {
  Printer,
  X,
  Check,
  SlidersHorizontal,
  Eye,
  Copy,
  RefreshCw,
  Package,
  Coffee,
} from 'lucide-react';
import { Order, CartItem } from '../../types';
import {
  ReceiptLabelTemplate,
  ReceiptLabelFormat,
  ReceiptLabelData,
  ShippingLabelData,
  ShippingServiceLevel,
  resolveReceiptData,
  resolveShippingLabelData,
  generateCoffeeBagLabelHtml,
  generateMultipleCoffeeBagLabelsHtml,
  generateShippingLabelHtml,
  normalizeLabelFormat,
  printReceiptViaIframe,
} from './ReceiptLabelTemplate';

export interface PrintReceiptButtonProps {
  order: Partial<Order>;
  item?: Partial<CartItem>;
  buttonClassName?: string;
  variant?: 'compact' | 'standard' | 'icon-only';
  skipModal?: boolean;
  defaultFormat?: ReceiptLabelFormat;
}

export const PrintReceiptButton: React.FC<PrintReceiptButtonProps> = ({
  order,
  item: initialItem,
  buttonClassName = '',
  variant = 'compact',
  skipModal = false,
  defaultFormat = 'coffee_80x80mm',
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [selectedFormat, setSelectedFormat] = useState<'shipping_100x150mm' | 'coffee_80x80mm'>(
    normalizeLabelFormat(defaultFormat)
  );
  const [isPrinting, setIsPrinting] = useState(false);
  const [copiedNotification, setCopiedNotification] = useState(false);

  const isShipping = selectedFormat === 'shipping_100x150mm';

  // Items list from order
  const orderItems = useMemo(() => {
    if (initialItem) return [initialItem];
    if (order?.items && order.items.length > 0) return order.items;
    return [
      {
        productName: 'Maison Milau Specialty Roast',
        variantWeight: '250g',
        grindOption: 'Volle bonen',
        quantity: 1,
      } as CartItem,
    ];
  }, [order, initialItem]);

  const totalBagCount = useMemo(
    () => orderItems.reduce((sum, itm) => sum + Math.max(1, Number(itm.quantity) || 1), 0),
    [orderItems]
  );

  const [selectedItemIndex, setSelectedItemIndex] = useState(0);
  const activeItem = orderItems[selectedItemIndex] || orderItems[0];

  // Coffee bag (8x8 cm) editable states
  const initialCoffee = useMemo(
    () => resolveReceiptData(order, activeItem),
    [order, activeItem]
  );
  const [roastDate, setRoastDate] = useState(initialCoffee.roastDate);
  const [lotNumber, setLotNumber] = useState(initialCoffee.lotNumber);
  const [customerName, setCustomerName] = useState(initialCoffee.customerName);
  const [showDedication, setShowDedication] = useState(true);
  const [grindOption, setGrindOption] = useState(initialCoffee.grindOption);
  const [weight, setWeight] = useState(initialCoffee.weight);
  const [dossierSummary, setDossierSummary] = useState(initialCoffee.dossierSummary || '');
  const [flavourNotesText, setFlavourNotesText] = useState(
    (initialCoffee.flavourNotes || []).join(', ')
  );
  const [customNotes, setCustomNotes] = useState('');

  // Shipping box (100x150 mm) editable states
  const initialShipping = useMemo(() => resolveShippingLabelData(order), [order]);
  const [recipientName, setRecipientName] = useState(initialShipping.recipientName);
  const [recipientCompany, setRecipientCompany] = useState(initialShipping.recipientCompany || '');
  const [recipientStreet, setRecipientStreet] = useState(initialShipping.recipientStreet);
  const [recipientPostalCode, setRecipientPostalCode] = useState(
    initialShipping.recipientPostalCode
  );
  const [recipientCity, setRecipientCity] = useState(initialShipping.recipientCity);
  const [recipientCountry, setRecipientCountry] = useState(initialShipping.recipientCountry);
  const [recipientPhone, setRecipientPhone] = useState(initialShipping.recipientPhone || '');
  const [trackingCode, setTrackingCode] = useState(initialShipping.trackingCode || '');
  const [coliLabel, setColiLabel] = useState(initialShipping.coliLabel);
  const [grossWeightLabel, setGrossWeightLabel] = useState(initialShipping.grossWeightLabel);
  const [serviceLevel, setServiceLevel] = useState<ShippingServiceLevel>(
    initialShipping.serviceLevel
  );
  const [deliveryNote, setDeliveryNote] = useState('');

  // Keep fields synced whenever the modal opens or switches to a different order
  const lastSyncedKeyRef = useRef<string | null>(null);
  useEffect(() => {
    if (!isOpen) {
      lastSyncedKeyRef.current = null;
      return;
    }
    const orderKey = `${order?.id || ''}:${order?.orderNumber || ''}`;
    if (lastSyncedKeyRef.current === orderKey) return;
    lastSyncedKeyRef.current = orderKey;

    const freshCoffee = resolveReceiptData(order, activeItem);
    setRoastDate(freshCoffee.roastDate);
    setLotNumber(freshCoffee.lotNumber);
    setCustomerName(freshCoffee.customerName);
    setShowDedication(true);
    setGrindOption(freshCoffee.grindOption);
    setWeight(freshCoffee.weight);
    setDossierSummary(freshCoffee.dossierSummary || '');
    setFlavourNotesText((freshCoffee.flavourNotes || []).join(', '));

    const freshShip = resolveShippingLabelData(order);
    setRecipientName(freshShip.recipientName);
    setRecipientCompany(freshShip.recipientCompany || '');
    setRecipientStreet(freshShip.recipientStreet);
    setRecipientPostalCode(freshShip.recipientPostalCode);
    setRecipientCity(freshShip.recipientCity);
    setRecipientCountry(freshShip.recipientCountry);
    setRecipientPhone(freshShip.recipientPhone || '');
    setTrackingCode(freshShip.trackingCode || '');
    setColiLabel(freshShip.coliLabel);
    setGrossWeightLabel(freshShip.grossWeightLabel);
    setServiceLevel(freshShip.serviceLevel);
  }, [order?.id, order?.orderNumber, isOpen]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleSelectItem = (idx: number) => {
    setSelectedItemIndex(idx);
    const targetItem = orderItems[idx];
    const resolved = resolveReceiptData(order, targetItem);
    setRoastDate(resolved.roastDate);
    setLotNumber(resolved.lotNumber);
    setGrindOption(resolved.grindOption);
    setWeight(resolved.weight);
    setDossierSummary(resolved.dossierSummary || '');
    setFlavourNotesText((resolved.flavourNotes || []).join(', '));
  };

  const handleResetCoffeeDefaults = () => {
    const fresh = resolveReceiptData(order, activeItem);
    setRoastDate(fresh.roastDate);
    setLotNumber(fresh.lotNumber);
    setCustomerName(fresh.customerName);
    setShowDedication(true);
    setGrindOption(fresh.grindOption);
    setWeight(fresh.weight);
    setDossierSummary(fresh.dossierSummary || '');
    setFlavourNotesText((fresh.flavourNotes || []).join(', '));
    setCustomNotes('');
  };

  const handleResetShippingDefaults = () => {
    const fresh = resolveShippingLabelData(order);
    setRecipientName(fresh.recipientName);
    setRecipientCompany(fresh.recipientCompany || '');
    setRecipientStreet(fresh.recipientStreet);
    setRecipientPostalCode(fresh.recipientPostalCode);
    setRecipientCity(fresh.recipientCity);
    setRecipientCountry(fresh.recipientCountry);
    setRecipientPhone(fresh.recipientPhone || '');
    setTrackingCode(fresh.trackingCode || '');
    setColiLabel(fresh.coliLabel);
    setGrossWeightLabel(fresh.grossWeightLabel);
    setServiceLevel(fresh.serviceLevel);
    setDeliveryNote('');
  };

  const parsedFlavourNotes = useMemo(
    () =>
      flavourNotesText
        .split(/[,·]/)
        .map((s) => s.trim())
        .filter(Boolean)
        .slice(0, 4),
    [flavourNotesText]
  );

  const currentCoffeeData: ReceiptLabelData = useMemo(
    () =>
      resolveReceiptData(order, activeItem, {
        roastDate,
        lotNumber,
        customerName,
        showDedication,
        grindOption,
        weight,
        dossierSummary,
        flavourNotes: parsedFlavourNotes.length > 0 ? parsedFlavourNotes : undefined,
        customNotes,
      }),
    [
      order,
      activeItem,
      roastDate,
      lotNumber,
      customerName,
      showDedication,
      grindOption,
      weight,
      dossierSummary,
      parsedFlavourNotes,
      customNotes,
    ]
  );

  const currentShippingData: ShippingLabelData = useMemo(
    () =>
      resolveShippingLabelData(order, {
        recipientName,
        recipientCompany: recipientCompany.trim() || undefined,
        recipientStreet,
        recipientPostalCode,
        recipientCity,
        recipientCountry,
        recipientPhone: recipientPhone.trim() || undefined,
        trackingCode: trackingCode.trim() || undefined,
        coliLabel: coliLabel.trim() || '1/1',
        grossWeightLabel: grossWeightLabel.trim() || undefined,
        serviceLevel,
        deliveryNote: deliveryNote.trim() || undefined,
      }),
    [
      order,
      recipientName,
      recipientCompany,
      recipientStreet,
      recipientPostalCode,
      recipientCity,
      recipientCountry,
      recipientPhone,
      trackingCode,
      coliLabel,
      grossWeightLabel,
      serviceLevel,
      deliveryNote,
    ]
  );

  const triggerPrint = () => {
    setIsPrinting(true);
    try {
      const html = isShipping
        ? generateShippingLabelHtml(currentShippingData)
        : generateCoffeeBagLabelHtml(currentCoffeeData);
      printReceiptViaIframe(html);
    } catch (err) {
      console.error('[PrintReceiptButton] Error firing print:', err);
    } finally {
      setTimeout(() => setIsPrinting(false), 800);
    }
  };

  // Print all coffee bag labels (8x8 cm) in a single multi-page print job (1 label per physical bag)
  const triggerPrintAllCoffeeLabels = () => {
    setIsPrinting(true);
    try {
      const allLabels: ReceiptLabelData[] = [];
      let bagCounter = 0;
      const maxBatchLabels = 50;
      orderItems.forEach((itm, i) => {
        const qty = Math.max(1, Number(itm.quantity) || 1);
        for (let q = 0; q < qty && bagCounter < maxBatchLabels; q++) {
          bagCounter += 1;
          allLabels.push(
            resolveReceiptData(order, itm, {
              roastDate,
              lotNumber:
                orderItems.length > 1 || qty > 1 ? `${lotNumber}-${i + 1}` : lotNumber,
              customerName,
              showDedication,
              customNotes,
            })
          );
        }
      });
      const html = generateMultipleCoffeeBagLabelsHtml(allLabels);
      printReceiptViaIframe(html);
    } catch (err) {
      console.error('[PrintReceiptButton] Print all failed:', err);
    } finally {
      setTimeout(() => setIsPrinting(false), 900);
    }
  };

  const handleClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (skipModal || e.shiftKey) {
      triggerPrint();
    } else {
      setIsOpen(true);
    }
  };

  const handleCopyLot = () => {
    navigator.clipboard.writeText(lotNumber);
    setCopiedNotification(true);
    setTimeout(() => setCopiedNotification(false), 2000);
  };

  return (
    <>
      {/* 1. TRIGGER BUTTON */}
      {variant === 'icon-only' ? (
        <button
          type="button"
          onClick={handleClick}
          className={`p-1.5 text-stone-600 hover:text-amber-900 hover:bg-amber-50 rounded-lg transition-colors border border-stone-200 ${buttonClassName}`}
          title="Druk etiketten af: verzendetiket 100×150 of koffie-etiket 8×8"
          aria-label="Druk etiketten af"
        >
          <Printer className="w-4 h-4" />
        </button>
      ) : variant === 'standard' ? (
        <button
          type="button"
          onClick={handleClick}
          className={`inline-flex items-center gap-1.5 px-3 py-1.5 bg-stone-900 hover:bg-stone-800 text-white rounded-lg text-xs font-semibold shadow-2xs transition-all ${buttonClassName}`}
          title="Kies verzendetiket (100×150) of koffie-etiket (8×8)"
        >
          <Printer className="w-3.5 h-3.5 text-amber-300" />
          <span>Etiketten</span>
        </button>
      ) : (
        <button
          type="button"
          onClick={handleClick}
          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-semibold border border-stone-200 bg-white hover:bg-stone-100 text-stone-700 hover:text-stone-900 shadow-2xs transition-colors ${buttonClassName}`}
          title="Kies verzendetiket (100×150) of koffie-etiket (8×8)"
        >
          <Printer className="w-3.5 h-3.5 text-amber-800" />
          <span>Etiket</span>
        </button>
      )}

      {/* 2. LABEL CREATOR & PREVIEW MODAL */}
      {isOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/60 backdrop-blur-xs overflow-y-auto"
          onClick={() => setIsOpen(false)}
        >
          <div
            className="bg-white rounded-2xl max-w-4xl w-full max-h-[92vh] flex flex-col shadow-2xl border border-stone-200 overflow-hidden my-auto"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div className="flex items-center justify-between px-5 py-4 border-b border-stone-200 bg-stone-50/80">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-amber-100 text-amber-900 flex items-center justify-center font-bold">
                  <Printer className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm sm:text-base font-bold text-stone-900 flex items-center gap-2">
                    Etiketten Afdrukken
                    <span className="font-mono text-xs font-normal text-stone-500 bg-stone-200/80 px-2 py-0.5 rounded-sm">
                      #{order?.orderNumber || 'PREVIEW'}
                    </span>
                  </h3>
                  <p className="text-xs text-stone-500">
                    Kies tussen verzendetiket (100×150 mm) voor de doos of gepersonaliseerd koffie-etiket (8×8 cm)
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setIsOpen(false)}
                className="w-8 h-8 rounded-full bg-stone-100 hover:bg-stone-200 text-stone-600 flex items-center justify-center transition-colors"
                aria-label="Sluit afdrukdialoog"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Modal Body */}
            <div className="flex-1 overflow-y-auto p-4 sm:p-6 grid grid-cols-1 md:grid-cols-12 gap-6 bg-stone-100/50">
              {/* Left Column: Type Switcher + Context Fields */}
              <div className="md:col-span-6 space-y-4">
                {/* 2-TYPE LABEL SWITCHER */}
                <div className="bg-white p-3.5 rounded-xl border border-stone-200 shadow-2xs space-y-2">
                  <span className="text-xs font-bold text-stone-700 block uppercase tracking-wide">
                    Soort etiket
                  </span>
                  <div className="grid grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      onClick={() => setSelectedFormat('shipping_100x150mm')}
                      className={`p-3 rounded-xl border text-left transition-all flex items-start gap-2.5 ${
                        isShipping
                          ? 'border-amber-800 bg-amber-50 text-amber-950 shadow-2xs ring-1 ring-amber-800/30'
                          : 'border-stone-200 bg-white text-stone-700 hover:bg-stone-50'
                      }`}
                    >
                      <Package
                        className={`w-4 h-4 mt-0.5 shrink-0 ${
                          isShipping ? 'text-amber-900' : 'text-stone-400'
                        }`}
                      />
                      <div>
                        <div className="text-xs font-bold leading-tight">Verzendetiket</div>
                        <div className="text-[10px] font-semibold opacity-80 mt-0.5">
                          100 × 150 mm · Doos
                        </div>
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => setSelectedFormat('coffee_80x80mm')}
                      className={`p-3 rounded-xl border text-left transition-all flex items-start gap-2.5 ${
                        !isShipping
                          ? 'border-amber-800 bg-amber-50 text-amber-950 shadow-2xs ring-1 ring-amber-800/30'
                          : 'border-stone-200 bg-white text-stone-700 hover:bg-stone-50'
                      }`}
                    >
                      <Coffee
                        className={`w-4 h-4 mt-0.5 shrink-0 ${
                          !isShipping ? 'text-amber-900' : 'text-stone-400'
                        }`}
                      />
                      <div>
                        <div className="text-xs font-bold leading-tight">Koffieverpakking</div>
                        <div className="text-[10px] font-semibold opacity-80 mt-0.5">
                          8 × 8 cm · Gepersonaliseerd
                        </div>
                      </div>
                    </button>
                  </div>
                </div>

                {isShipping ? (
                  /* === SHIPPING LABEL (100x150 mm) CONTROLS === */
                  <div className="bg-white p-4 rounded-xl border border-stone-200 shadow-2xs space-y-3">
                    <div className="flex justify-between items-center border-b border-stone-100 pb-2">
                      <span className="text-xs font-bold text-stone-900 uppercase tracking-wide flex items-center gap-1.5">
                        <Package className="w-3.5 h-3.5 text-amber-800" />
                        Verzendgegevens (Doos 100×150)
                      </span>
                      <button
                        type="button"
                        onClick={handleResetShippingDefaults}
                        className="text-[11px] text-amber-900 hover:underline flex items-center gap-1 font-medium"
                      >
                        <RefreshCw className="w-3 h-3" />
                        Herstel
                      </button>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div>
                        <label className="text-xs font-semibold text-stone-700 block mb-1">
                          Naam ontvanger
                        </label>
                        <input
                          type="text"
                          value={recipientName}
                          onChange={(e) => setRecipientName(e.target.value)}
                          className="w-full px-3 py-1.5 text-xs rounded-lg border border-stone-300 focus:outline-none focus:ring-1 focus:ring-amber-900 bg-white"
                        />
                      </div>
                      <div>
                        <label className="text-xs font-semibold text-stone-700 block mb-1">
                          Bedrijfsnaam (optioneel)
                        </label>
                        <input
                          type="text"
                          value={recipientCompany}
                          onChange={(e) => setRecipientCompany(e.target.value)}
                          placeholder="bv. BV Koffiebar"
                          className="w-full px-3 py-1.5 text-xs rounded-lg border border-stone-300 focus:outline-none focus:ring-1 focus:ring-amber-900 bg-white"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="text-xs font-semibold text-stone-700 block mb-1">
                        Straat &amp; huisnummer
                      </label>
                      <input
                        type="text"
                        value={recipientStreet}
                        onChange={(e) => setRecipientStreet(e.target.value)}
                        className="w-full px-3 py-1.5 text-xs rounded-lg border border-stone-300 focus:outline-none focus:ring-1 focus:ring-amber-900 bg-white"
                      />
                    </div>

                    <div className="grid grid-cols-3 gap-2.5">
                      <div>
                        <label className="text-xs font-semibold text-stone-700 block mb-1">
                          Postcode
                        </label>
                        <input
                          type="text"
                          value={recipientPostalCode}
                          onChange={(e) => setRecipientPostalCode(e.target.value)}
                          className="w-full px-3 py-1.5 text-xs rounded-lg border border-stone-300 focus:outline-none focus:ring-1 focus:ring-amber-900 bg-white font-mono"
                        />
                      </div>
                      <div className="col-span-2">
                        <label className="text-xs font-semibold text-stone-700 block mb-1">
                          Gemeente / Stad
                        </label>
                        <input
                          type="text"
                          value={recipientCity}
                          onChange={(e) => setRecipientCity(e.target.value)}
                          className="w-full px-3 py-1.5 text-xs rounded-lg border border-stone-300 focus:outline-none focus:ring-1 focus:ring-amber-900 bg-white"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2.5">
                      <div>
                        <label className="text-xs font-semibold text-stone-700 block mb-1">
                          Land
                        </label>
                        <input
                          type="text"
                          value={recipientCountry}
                          onChange={(e) => setRecipientCountry(e.target.value)}
                          className="w-full px-3 py-1.5 text-xs rounded-lg border border-stone-300 focus:outline-none focus:ring-1 focus:ring-amber-900 bg-white"
                        />
                      </div>
                      <div>
                        <label className="text-xs font-semibold text-stone-700 block mb-1">
                          Telefoon (optioneel)
                        </label>
                        <input
                          type="text"
                          value={recipientPhone}
                          onChange={(e) => setRecipientPhone(e.target.value)}
                          placeholder="+32 ..."
                          className="w-full px-3 py-1.5 text-xs rounded-lg border border-stone-300 focus:outline-none focus:ring-1 focus:ring-amber-900 bg-white"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-3 gap-2.5">
                      <div>
                        <label className="text-xs font-semibold text-stone-700 block mb-1">
                          Service
                        </label>
                        <select
                          value={serviceLevel}
                          onChange={(e) => setServiceLevel(e.target.value as ShippingServiceLevel)}
                          className="w-full px-2 py-1.5 text-xs rounded-lg border border-stone-300 focus:outline-none focus:ring-1 focus:ring-amber-900 bg-white"
                        >
                          <option value="AUTO">Automatisch</option>
                          <option value="STANDARD">Standard</option>
                          <option value="PRIOR">Prior</option>
                          <option value="LOCAL">Lokaal (9200)</option>
                        </select>
                      </div>
                      <div>
                        <label className="text-xs font-semibold text-stone-700 block mb-1">
                          Colli
                        </label>
                        <input
                          type="text"
                          value={coliLabel}
                          onChange={(e) => setColiLabel(e.target.value)}
                          placeholder="1/1"
                          className="w-full px-3 py-1.5 text-xs font-mono rounded-lg border border-stone-300 focus:outline-none focus:ring-1 focus:ring-amber-900 bg-white"
                        />
                      </div>
                      <div>
                        <label className="text-xs font-semibold text-stone-700 block mb-1">
                          Brutogewicht
                        </label>
                        <input
                          type="text"
                          value={grossWeightLabel}
                          onChange={(e) => setGrossWeightLabel(e.target.value)}
                          placeholder="0,65 kg"
                          className="w-full px-3 py-1.5 text-xs font-mono rounded-lg border border-stone-300 focus:outline-none focus:ring-1 focus:ring-amber-900 bg-white"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="text-xs font-semibold text-stone-700 block mb-1">
                        Tracking / Barcode (optioneel)
                      </label>
                      <input
                        type="text"
                        value={trackingCode}
                        onChange={(e) => setTrackingCode(e.target.value)}
                        placeholder="bv. 32321234567890 (leeg = ordernr.)"
                        className="w-full px-3 py-1.5 text-xs font-mono rounded-lg border border-stone-300 focus:outline-none focus:ring-1 focus:ring-amber-900 bg-white"
                      />
                    </div>

                    <div>
                      <label className="text-xs font-semibold text-stone-700 block mb-1">
                        Leverinstructie / opmerking (optioneel)
                      </label>
                      <input
                        type="text"
                        value={deliveryNote}
                        onChange={(e) => setDeliveryNote(e.target.value)}
                        placeholder="bv. Aanbellen of neerzetten aan achterpoortje"
                        className="w-full px-3 py-1.5 text-xs rounded-lg border border-stone-300 focus:outline-none focus:ring-1 focus:ring-amber-900 bg-white"
                      />
                    </div>
                  </div>
                ) : (
                  /* === PERSONALIZED COFFEE BAG LABEL (8x8 cm) CONTROLS === */
                  <>
                    {orderItems.length > 1 && (
                      <div className="bg-white p-3.5 rounded-xl border border-stone-200 shadow-2xs space-y-2">
                        <label className="text-xs font-bold text-stone-700 block">
                          Selecteer artikel ({orderItems.length} in bestelling):
                        </label>
                        <div className="space-y-1.5 max-h-36 overflow-y-auto">
                          {orderItems.map((itm, i) => (
                            <button
                              key={i}
                              type="button"
                              onClick={() => handleSelectItem(i)}
                              className={`w-full text-left px-3 py-2 rounded-lg text-xs font-medium border transition-colors flex justify-between items-center ${
                                selectedItemIndex === i
                                  ? 'border-amber-800 bg-amber-50 text-amber-950 font-bold'
                                  : 'border-stone-200 hover:bg-stone-50 text-stone-700'
                              }`}
                            >
                              <span className="truncate max-w-[200px]">{itm.productName}</span>
                              <span className="text-[11px] opacity-70 shrink-0">
                                {itm.variantWeight || '250g'} · {itm.quantity}×
                              </span>
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    <div className="bg-white p-4 rounded-xl border border-stone-200 shadow-2xs space-y-3">
                      <div className="flex justify-between items-center border-b border-stone-100 pb-2">
                        <span className="text-xs font-bold text-stone-900 uppercase tracking-wide flex items-center gap-1.5">
                          <SlidersHorizontal className="w-3.5 h-3.5 text-amber-800" />
                          Koffie-etiket (8×8 cm)
                        </span>
                        <button
                          type="button"
                          onClick={handleResetCoffeeDefaults}
                          className="text-[11px] text-amber-900 hover:underline flex items-center gap-1 font-medium"
                        >
                          <RefreshCw className="w-3 h-3" />
                          Herstel defaults
                        </button>
                      </div>

                      <div>
                        <label className="text-xs font-semibold text-stone-700 block mb-1">
                          Branddatum (Roast Date)
                        </label>
                        <input
                          type="date"
                          value={roastDate}
                          onChange={(e) => setRoastDate(e.target.value)}
                          className="w-full px-3 py-1.5 text-xs rounded-lg border border-stone-300 focus:outline-none focus:ring-1 focus:ring-amber-900 bg-white"
                        />
                        <span className="text-[10px] text-stone-500 mt-0.5 block">
                          T.H.T. automatisch +6 maanden: {currentCoffeeData.bestBeforeDisplay}
                        </span>
                      </div>

                      <div>
                        <div className="flex justify-between items-center mb-1">
                          <label className="text-xs font-semibold text-stone-700 block">
                            Batch / Lotnummer
                          </label>
                          <button
                            type="button"
                            onClick={handleCopyLot}
                            className="text-[10px] text-stone-500 hover:text-stone-900 flex items-center gap-1"
                          >
                            {copiedNotification ? (
                              <Check className="w-3 h-3 text-emerald-600" />
                            ) : (
                              <Copy className="w-3 h-3" />
                            )}
                            <span>{copiedNotification ? 'Gekopieerd' : 'Kopieer'}</span>
                          </button>
                        </div>
                        <input
                          type="text"
                          value={lotNumber}
                          onChange={(e) => setLotNumber(e.target.value.toUpperCase())}
                          placeholder="LOT-20270101-CODE"
                          className="w-full px-3 py-1.5 text-xs font-mono rounded-lg border border-stone-300 focus:outline-none focus:ring-1 focus:ring-amber-900 bg-white uppercase"
                        />
                      </div>

                      <div>
                        <div className="flex items-center justify-between gap-2 mb-1">
                          <label
                            htmlFor="coffee-customer-name"
                            className="text-xs font-semibold text-stone-700"
                          >
                            Klantnaam (&ldquo;Speciaal gebrand voor&rdquo;)
                          </label>
                          <label
                            htmlFor="coffee-show-dedication"
                            className="inline-flex items-center gap-1.5 text-[11px] font-medium text-stone-600 cursor-pointer select-none"
                          >
                            <input
                              id="coffee-show-dedication"
                              type="checkbox"
                              checked={showDedication}
                              onChange={(e) => setShowDedication(e.target.checked)}
                              className="w-3.5 h-3.5 rounded border-stone-300 text-amber-900 focus:ring-amber-900 accent-amber-900"
                            />
                            <span>Tonen op etiket</span>
                          </label>
                        </div>
                        <input
                          id="coffee-customer-name"
                          name="coffeeCustomerName"
                          type="text"
                          value={customerName}
                          onChange={(e) => setCustomerName(e.target.value)}
                          disabled={!showDedication}
                          placeholder="bv. Naam op het koffiezakje"
                          autoComplete="off"
                          className={`w-full px-3 py-1.5 text-xs rounded-lg border border-stone-300 focus:outline-none focus:ring-1 focus:ring-amber-900 ${
                            showDedication
                              ? 'bg-white text-stone-900'
                              : 'bg-stone-100 text-stone-400 cursor-not-allowed'
                          }`}
                        />
                        {!showDedication && (
                          <span className="text-[10px] text-stone-500 mt-0.5 block">
                            &ldquo;Speciaal gebrand voor&rdquo; wordt weggelaten op het 8×8 etiket.
                          </span>
                        )}
                      </div>

                      <div className="grid grid-cols-2 gap-2.5">
                        <div>
                          <label className="text-xs font-semibold text-stone-700 block mb-1">
                            Maalgraad
                          </label>
                          <select
                            value={grindOption}
                            onChange={(e) => setGrindOption(e.target.value)}
                            className="w-full px-2 py-1.5 text-xs rounded-lg border border-stone-300 focus:outline-none focus:ring-1 focus:ring-amber-900 bg-white"
                          >
                            <option value="Volle bonen">Volle bonen</option>
                            <option value="Gemalen (Filter)">Gemalen (Filter)</option>
                            <option value="Espresso fijn">Espresso fijn</option>
                            <option value="Filter medium">Filter medium</option>
                            <option value="French Press grof">French Press grof</option>
                            <option value="Moka pot">Moka pot</option>
                            <option value="Capsule">Capsule</option>
                          </select>
                        </div>

                        <div>
                          <label className="text-xs font-semibold text-stone-700 block mb-1">
                            Netto Gewicht
                          </label>
                          <select
                            value={weight}
                            onChange={(e) => setWeight(e.target.value)}
                            className="w-full px-2 py-1.5 text-xs rounded-lg border border-stone-300 focus:outline-none focus:ring-1 focus:ring-amber-900 bg-white"
                          >
                            <option value="150g">150g</option>
                            <option value="250g">250g</option>
                            <option value="500g">500g</option>
                            <option value="1000g">1000g (1 kg)</option>
                            <option value="10x Caps">10x Capsules</option>
                          </select>
                        </div>
                      </div>

                      <div>
                        <label className="text-xs font-semibold text-stone-700 block mb-1">
                          Smaaknotities (worden enkel getoond indien niet in de beschrijving)
                        </label>
                        <input
                          type="text"
                          value={flavourNotesText}
                          onChange={(e) => setFlavourNotesText(e.target.value)}
                          placeholder="bv. Rode bes, Sinaasappelzest, Zwarte thee, Honing"
                          className="w-full px-3 py-1.5 text-xs rounded-lg border border-stone-300 focus:outline-none focus:ring-1 focus:ring-amber-900 bg-white"
                        />
                      </div>

                      <div>
                        <label className="text-xs font-semibold text-stone-700 block mb-1">
                          Uitgebreide beschrijving (uit koffiedossier)
                        </label>
                        <textarea
                          rows={4}
                          value={dossierSummary}
                          onChange={(e) => setDossierSummary(e.target.value)}
                          placeholder="Volledige beschrijving uit het koffiedossier (tot ~360 tekens)"
                          className="w-full px-3 py-1.5 text-xs rounded-lg border border-stone-300 focus:outline-none focus:ring-1 focus:ring-amber-900 bg-white resize-y"
                        />
                        <span className="text-[10px] text-stone-500 mt-0.5 block">
                          {dossierSummary.length}/360 tekens zichtbaar op het 8×8 etiket
                        </span>
                      </div>

                      <div>
                        <label className="text-xs font-semibold text-stone-700 block mb-1">
                          Optionele persoonlijke notitie
                        </label>
                        <input
                          type="text"
                          value={customNotes}
                          onChange={(e) => setCustomNotes(e.target.value)}
                          placeholder="bv. Vers gebrand op aanvraag — geniet ervan!"
                          className="w-full px-3 py-1.5 text-xs rounded-lg border border-stone-300 focus:outline-none focus:ring-1 focus:ring-amber-900 bg-white"
                        />
                      </div>
                    </div>
                  </>
                )}
              </div>

              {/* Right Column: True-to-Ratio Live Preview */}
              <div className="md:col-span-6 flex flex-col items-center justify-start">
                <div className="w-full flex items-center justify-between mb-2 px-1">
                  <span className="text-xs font-bold text-stone-700 flex items-center gap-1.5">
                    <Eye className="w-3.5 h-3.5 text-amber-800" />
                    Voorbeeld ({isShipping ? 'Doos 100×150 mm' : 'Verpakking 8×8 cm'})
                  </span>
                  <span className="text-[10px] text-stone-800 bg-stone-200 px-2 py-0.5 rounded-full font-mono">
                    {isShipping ? '100 × 150 mm · Zwart-wit' : '80 × 80 mm · Zwart-wit'}
                  </span>
                </div>

                <div className="w-full flex justify-center py-2 max-h-[540px] overflow-y-auto">
                  <ReceiptLabelTemplate
                    order={order}
                    item={activeItem}
                    resolvedData={currentCoffeeData}
                    resolvedShippingData={currentShippingData}
                    format={selectedFormat}
                    isInteractivePreview={true}
                  />
                </div>
              </div>
            </div>

            {/* Modal Footer */}
            <div className="flex flex-col sm:flex-row items-center justify-between gap-3 px-6 py-4 border-t border-stone-200 bg-stone-50">
              <div className="text-xs text-stone-500 text-center sm:text-left">
                {isShipping
                  ? 'Formaat 100 × 150 mm (geschikt voor pakket- / doosetiketprinter).'
                  : 'Formaat 80 × 80 mm (8 × 8 cm vierkant koffie-etiket).'}
              </div>

              <div className="flex items-center gap-2.5 w-full sm:w-auto">
                {!isShipping && totalBagCount > 1 && (
                  <button
                    type="button"
                    onClick={triggerPrintAllCoffeeLabels}
                    disabled={isPrinting}
                    className="w-full sm:w-auto px-3.5 py-2 text-xs font-bold rounded-xl border border-stone-300 bg-white hover:bg-stone-100 text-stone-700 transition-colors inline-flex items-center justify-center gap-1.5"
                    title={`Druk alle ${totalBagCount} koffie-etiketten (8×8 cm) in één printopdracht af`}
                  >
                    <Printer className="w-3.5 h-3.5 text-stone-500" />
                    <span>Alle ({Math.min(totalBagCount, 50)}) 8×8</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => setIsOpen(false)}
                  className="w-full sm:w-auto px-4 py-2 text-xs font-bold rounded-xl border border-stone-300 bg-white hover:bg-stone-100 text-stone-700 transition-colors"
                >
                  Annuleren
                </button>

                <button
                  type="button"
                  onClick={triggerPrint}
                  disabled={isPrinting}
                  className="w-full sm:w-auto px-5 py-2 text-xs font-bold rounded-xl bg-stone-900 hover:bg-stone-800 text-white shadow-sm transition-all inline-flex items-center justify-center gap-2"
                >
                  <Printer className="w-4 h-4 text-amber-300" />
                  <span>
                    {isPrinting
                      ? 'Afdrukken...'
                      : isShipping
                        ? 'Verzendetiket 100×150 Afdrukken'
                        : 'Koffie-etiket 8×8 Afdrukken'}
                  </span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
