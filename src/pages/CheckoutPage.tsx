import React, { useState, useEffect, useRef } from 'react';
import { useCart } from '../context/CartContext';
import { trackBeginCheckout, trackPurchase } from '../utils/analytics';
import { useAuth } from '../context/AuthContext';
import { ShieldCheck, Truck, ArrowLeft, CheckCircle2, Lock, CreditCard, Info, AlertCircle, ExternalLink, RefreshCw } from 'lucide-react';
import { CONFIG } from '../config';
import { formatGrindSetting } from '../utils/cartAndRoastHelpers';
import { CouponInput } from '../components/CouponInput';

interface CheckoutPageProps {
  navigate: (path: string) => void;
}

interface MollieStatus {
  configured: boolean;
  mode: 'live' | 'test' | 'simulation';
  isKeyValidFormat: boolean;
  profileIdConfigured: boolean;
  maskedKey: string | null;
  message: string;
  supportedMethods: Array<{ id: string; name: string; country: string; status: string }>;
}

interface EmailDispatchStatus {
  customerSent?: boolean;
  adminSent?: boolean;
  provider?: string;
  error?: string;
}

const PENDING_CHECKOUT_STORAGE_KEY = 'mm_pending_checkout';

export const CheckoutPage: React.FC<CheckoutPageProps> = ({ navigate }) => {
  const {
    items,
    subtotal,
    shippingCost,
    total,
    discountAmount,
    appliedCoupon,
    discountCode,
    clearCart,
    hasUnavailableItems,
    unavailableItems,
    getItemAvailability,
  } = useCart();
  const { currentUser, accountType } = useAuth();
  const isB2B = accountType === 'professioneel' || currentUser?.accountType === 'professioneel';

  const [deliveryMethod, setDeliveryMethod] = useState<'bpost' | 'dendermonde' | 'atelier'>('bpost');
  const [formData, setFormData] = useState({
    name: currentUser?.name || '',
    email: currentUser?.email || '',
    phone: currentUser?.phone || '',
    street: currentUser?.addresses?.[0]?.street || '',
    houseNumber: '1',
    postalCode: currentUser?.addresses?.[0]?.postalCode || '',
    city: currentUser?.addresses?.[0]?.city || '',
    paymentMethod: 'mollie',
  });

  useEffect(() => {
    // Always force scroll position to top on mount; never restore old scroll positions
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' as ScrollBehavior });
    document.documentElement.scrollTop = 0;
    document.body.scrollTop = 0;

    const rafId = requestAnimationFrame(() => {
      window.scrollTo(0, 0);
      document.documentElement.scrollTop = 0;
      document.body.scrollTop = 0;
    });

    const timeoutId = setTimeout(() => {
      window.scrollTo(0, 0);
      document.documentElement.scrollTop = 0;
      document.body.scrollTop = 0;
    }, 60);

    return () => {
      cancelAnimationFrame(rafId);
      clearTimeout(timeoutId);
    };
  }, []);

  useEffect(() => {
    if (currentUser) {
      setFormData((prev) => ({
        ...prev,
        name: currentUser.name || prev.name,
        email: currentUser.email || prev.email,
        phone: currentUser.phone || prev.phone,
        street: currentUser.addresses?.[0]?.street || prev.street,
        postalCode: currentUser.addresses?.[0]?.postalCode || prev.postalCode,
        city: currentUser.addresses?.[0]?.city || prev.city,
      }));
    }
  }, [currentUser]);

  const [isProcessing, setIsProcessing] = useState(false);
  const [isVerifyingPayment, setIsVerifyingPayment] = useState(false);
  const [orderComplete, setOrderComplete] = useState<any>(null);
  const [emailStatus, setEmailStatus] = useState<EmailDispatchStatus | null>(null);
  const [paymentStatusBanner, setPaymentStatusBanner] = useState<{
    type: 'cancelled' | 'failed' | 'expired';
    message: string;
  } | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [pendingVerification, setPendingVerification] = useState<{
    orderId: string;
    token?: string;
    attempts: number;
  } | null>(null);
  const [checkingStatus, setCheckingStatus] = useState(false);
  const [mollieStatus, setMollieStatus] = useState<MollieStatus | null>(null);
  const verifyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const renderedReviewOrderIdRef = useRef<string | null>(null);
  const isMountedRef = useRef(true);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      if (verifyTimerRef.current) {
        clearTimeout(verifyTimerRef.current);
      }
    };
  }, []);

  // Google Klantenreviews (Google Customer Reviews) survey opt-in on confirmed paid order
  useEffect(() => {
    const orderId = orderComplete?.id;
    const customerEmail = orderComplete?.customerEmail;
    if (!orderId || !customerEmail) return;
    if (renderedReviewOrderIdRef.current === orderId) return;
    renderedReviewOrderIdRef.current = orderId;

    const rawCountry = String(orderComplete?.shippingAddress?.country || 'BE').trim().toLowerCase();
    const countryMap: Record<string, string> = {
      be: 'BE',
      belgië: 'BE',
      belgie: 'BE',
      belgium: 'BE',
      belgique: 'BE',
      nl: 'NL',
      nederland: 'NL',
      netherlands: 'NL',
      fr: 'FR',
      frankrijk: 'FR',
      france: 'FR',
      de: 'DE',
      duitsland: 'DE',
      germany: 'DE',
      lu: 'LU',
      luxemburg: 'LU',
      luxembourg: 'LU',
    };
    const deliveryCountry = countryMap[rawCountry] || 'BE';

    const estimatedDateObj = new Date(Date.now() + 5 * 86400000);
    let estimatedDeliveryDate = estimatedDateObj.toISOString().slice(0, 10);
    try {
      estimatedDeliveryDate = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Europe/Brussels',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      }).format(estimatedDateObj);
    } catch {
      // keep ISO fallback
    }

    const win = window as any;
    win.renderOptIn = function () {
      try {
        if (!win.gapi || typeof win.gapi.load !== 'function') return;
        win.gapi.load('surveyoptin', function () {
          try {
            win.gapi.surveyoptin.render({
              merchant_id: 5949441237,
              order_id: String(orderId),
              email: String(customerEmail),
              delivery_country: deliveryCountry,
              estimated_delivery_date: estimatedDeliveryDate,
            });
          } catch {
            // never block order confirmation screen
          }
        });
      } catch {
        // never block order confirmation screen
      }
    };

    if (win.gapi && typeof win.gapi.load === 'function') {
      win.renderOptIn();
      return;
    }

    const existingScript = document.querySelector<HTMLScriptElement>(
      'script[src^="https://apis.google.com/js/platform.js"]'
    );
    if (!existingScript) {
      const script = document.createElement('script');
      script.src = 'https://apis.google.com/js/platform.js?onload=renderOptIn';
      script.async = true;
      script.defer = true;
      document.body.appendChild(script);
    }
  }, [orderComplete]);

  const readStoredPendingCheckout = (): { orderId?: string; paymentId?: string; token?: string } | null => {
    try {
      const raw = sessionStorage.getItem(PENDING_CHECKOUT_STORAGE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' ? parsed : null;
    } catch {
      return null;
    }
  };

  const clearStoredPendingCheckout = () => {
    try {
      sessionStorage.removeItem(PENDING_CHECKOUT_STORAGE_KEY);
    } catch {
      // ignore storage errors
    }
  };

  const verifyOrderConfirmation = async (
    orderId: string,
    token?: string,
    attempt = 0,
    isManual = false
  ) => {
    if (!orderId) return;
    if (verifyTimerRef.current) {
      clearTimeout(verifyTimerRef.current);
      verifyTimerRef.current = null;
    }

    if (isManual) {
      setCheckingStatus(true);
    } else if (attempt === 0) {
      setIsVerifyingPayment(true);
    }
    setErrorMessage(null);

    try {
      const authToken = localStorage.getItem('mm_auth_token');
      const query = token ? `?token=${encodeURIComponent(token)}` : '';
      const res = await fetch(
        `/api/checkout/order-confirmation/${encodeURIComponent(orderId)}${query}`,
        {
          headers: authToken ? { Authorization: `Bearer ${authToken}` } : undefined,
        }
      );
      const data = await res.json();
      if (!isMountedRef.current) return;

      if (!res.ok || !data.success) {
        setIsVerifyingPayment(false);
        setPendingVerification(null);
        setErrorMessage(
          data.error ||
            'We konden uw betalingsstatus niet automatisch ophalen. Neem gerust contact op als het bedrag werd afgeschreven.'
        );
        return;
      }

      if (data.paymentState === 'paid' && data.order) {
        clearStoredPendingCheckout();
        setPendingVerification(null);
        setPaymentStatusBanner(null);
        setEmailStatus(data.emailStatus || null);
        setOrderComplete(data.order);
        trackPurchase({
          id: data.order.id,
          total: data.order.total,
          shippingCost: data.order.shippingCost,
          vatAmount: data.order.vatAmount,
          discountCode: data.order.discountCode,
          items: data.order.items,
        });
        clearCart();
        setIsVerifyingPayment(false);
        window.scrollTo({ top: 0, left: 0, behavior: 'smooth' });
        return;
      }

      if (data.paymentState === 'cancelled') {
        clearStoredPendingCheckout();
        setPendingVerification(null);
        setIsVerifyingPayment(false);
        setPaymentStatusBanner({
          type: 'cancelled',
          message:
            'Uw betaling via Mollie werd geannuleerd. Uw winkelmand is bewaard zodat u het eenvoudig opnieuw kunt proberen.',
        });
        return;
      }

      if (data.paymentState === 'expired') {
        clearStoredPendingCheckout();
        setPendingVerification(null);
        setIsVerifyingPayment(false);
        setPaymentStatusBanner({
          type: 'expired',
          message:
            'De betaalsessie bij Mollie is verlopen. Uw winkelmand is bewaard zodat u opnieuw kunt afrekenen.',
        });
        return;
      }

      if (data.paymentState === 'failed') {
        clearStoredPendingCheckout();
        setPendingVerification(null);
        setIsVerifyingPayment(false);
        setPaymentStatusBanner({
          type: 'failed',
          message:
            'De betaling kon niet worden voltooid door uw bank of kaartuitgever. Uw winkelmand is bewaard zodat u het opnieuw kunt proberen.',
        });
        return;
      }

      // Still pending / open
      setIsVerifyingPayment(false);
      const nextAttempt = attempt + 1;
      setPendingVerification({ orderId, token, attempts: nextAttempt });
      if (nextAttempt <= 10) {
        verifyTimerRef.current = setTimeout(() => {
          verifyOrderConfirmation(orderId, token, nextAttempt, false);
        }, 2500);
      }
    } catch (err) {
      console.error('Fout bij verifiëren betaalstatus:', err);
      if (!isMountedRef.current) return;
      setIsVerifyingPayment(false);
      setErrorMessage(
        'Kon momenteel geen verbinding maken met de server om uw betaling te controleren.'
      );
    } finally {
      if (isMountedRef.current && isManual) {
        setCheckingStatus(false);
      }
    }
  };

  useEffect(() => {
    fetch('/api/mollie/status')
      .then((res) => res.json())
      .then((data: MollieStatus) => {
        if (isMountedRef.current) setMollieStatus(data);
      })
      .catch((err) => console.error('Fout bij controleren van Mollie status:', err));

    const params = new URLSearchParams(window.location.search);
    const urlOrderId = params.get('orderId');
    const urlToken = params.get('token') || undefined;
    const statusParam = params.get('status');
    const isCancelledParam =
      statusParam === 'cancelled' ||
      statusParam === 'canceled' ||
      params.get('canceled') === 'true';

    const stored = readStoredPendingCheckout();

    if (isCancelledParam) {
      clearStoredPendingCheckout();
      setPaymentStatusBanner({
        type: 'cancelled',
        message:
          'Uw betaling via Mollie werd geannuleerd of niet voltooid. Uw winkelmand is bewaard zodat u het opnieuw kunt proberen.',
      });
      const cancelOrderId = urlOrderId || stored?.orderId;
      const cancelToken = urlToken || stored?.token;
      if (cancelOrderId && cancelToken) {
        const authToken = localStorage.getItem('mm_auth_token');
        fetch(
          `/api/checkout/order-confirmation/${encodeURIComponent(cancelOrderId)}?token=${encodeURIComponent(cancelToken)}`,
          {
            headers: authToken ? { Authorization: `Bearer ${authToken}` } : undefined,
          }
        ).catch(() => {});
      }
      return;
    }

    const resolvedOrderId = urlOrderId || (statusParam === 'success' || stored?.orderId ? stored?.orderId : undefined);
    const resolvedToken = urlToken || (resolvedOrderId === stored?.orderId ? stored?.token : undefined);

    if (resolvedOrderId) {
      verifyOrderConfirmation(resolvedOrderId, resolvedToken, 0, false);
    } else if (statusParam === 'success') {
      setErrorMessage(
        'We hebben geen bestelreferentie ontvangen bij het terugkeren van Mollie. Controleer uw bestelgeschiedenis in Mijn Account.'
      );
    } else if (items.length > 0) {
      trackBeginCheckout(items, subtotal - discountAmount + shippingCost, discountCode);
    }
  }, []);

  const handleManualCheckStatus = async () => {
    if (!pendingVerification) return;
    await verifyOrderConfirmation(
      pendingVerification.orderId,
      pendingVerification.token,
      pendingVerification.attempts,
      true
    );
  };

  const isDendermonde9200 = formData.postalCode.trim() === '9200';
  const effectiveShipping =
    deliveryMethod === 'atelier' || deliveryMethod === 'dendermonde' || isDendermonde9200
      ? 0
      : shippingCost;
  const grandTotal = Math.max(0, subtotal - discountAmount) + effectiveShipping;

  const getDeliveryLabel = (method: string, postalCode?: string) => {
    if (method === 'dendermonde') return 'Gratis levering Groot Dendermonde (9200)';
    if (method === 'atelier') return 'Gratis afhalen in Atelier Maison Milau (Oudegem)';
    if (postalCode && postalCode.trim() === '9200') {
      return 'Gratis levering Groot Dendermonde (9200)';
    }
    return method === 'bpost' ? 'bpost Thuislevering' : method;
  };

  const handleProcessOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (items.length === 0) return;

    if (hasUnavailableItems) {
      setErrorMessage(
        'Uw bestelling bevat artikelen die momenteel niet beschikbaar zijn of binnenkort worden verwacht. Verwijder deze artikelen om door te gaan.'
      );
      return;
    }

    if (deliveryMethod === 'dendermonde' && !isDendermonde9200) {
      setErrorMessage(
        'Gratis levering Groot Dendermonde is enkel beschikbaar voor postcode 9200. Vul postcode 9200 in of kies bpost Thuislevering.'
      );
      return;
    }

    setIsProcessing(true);
    setErrorMessage(null);
    setPaymentStatusBanner(null);

    try {
      const orderPayload = {
        userId: currentUser?.id || 'guest',
        customerName: formData.name,
        customerEmail: formData.email,
        customerPhone: formData.phone,
        items,
        deliveryMethod,
        shippingAddress: {
          street: formData.street,
          houseNumber: formData.houseNumber,
          city: formData.city,
          postalCode: formData.postalCode,
          country: 'België',
        },
        billingAddress: {
          street: formData.street,
          houseNumber: formData.houseNumber,
          city: formData.city,
          postalCode: formData.postalCode,
          country: 'België',
        },
        paymentMethod: formData.paymentMethod,
        subtotal,
        discountCode: discountCode || undefined,
        discountAmount: discountAmount || 0,
        shippingCost: effectiveShipping,
        total: grandTotal,
        redirectUrl: `${window.location.origin}/checkout?status=success`,
        cancelUrl: `${window.location.origin}/checkout?status=cancelled`,
      };

      const authToken = localStorage.getItem('mm_auth_token');
      const res = await fetch('/api/create-payment', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
        },
        body: JSON.stringify(orderPayload),
      });

      const data = await res.json();

      if (!res.ok || (!data.success && !data.checkoutUrl)) {
        setErrorMessage(
          data.error || 'Er is een fout opgetreden bij het starten van de Mollie betaling.'
        );
        return;
      }

      if (data.orderId) {
        try {
          sessionStorage.setItem(
            PENDING_CHECKOUT_STORAGE_KEY,
            JSON.stringify({
              orderId: data.orderId,
              paymentId: data.paymentId,
              token: data.confirmationToken,
            })
          );
        } catch {
          // ignore storage errors
        }
      }

      if (data.checkoutUrl) {
        window.location.href = data.checkoutUrl;
      } else if (data.data) {
        clearStoredPendingCheckout();
        setEmailStatus(data.emailStatus || null);
        setOrderComplete(data.data);
        trackPurchase({
          id: data.data.id,
          total: data.data.total,
          shippingCost: data.data.shippingCost,
          vatAmount: data.data.vatAmount,
          discountCode: data.data.discountCode,
          items: data.data.items,
        });
        clearCart();
      }
    } catch (err: any) {
      console.error('Betalingsfout:', err);
      setErrorMessage(err.message || 'Kon geen verbinding maken met de betaalserver.');
    } finally {
      setIsProcessing(false);
    }
  };

  if (isVerifyingPayment) {
    return (
      <div className="bg-stone-50 min-h-screen py-20 px-4">
        <div className="max-w-lg mx-auto bg-white rounded-2xl border border-stone-200 p-8 sm:p-10 shadow-sm text-center">
          <div className="w-16 h-16 bg-amber-50 text-amber-900 rounded-full flex items-center justify-center mx-auto mb-5 border border-amber-200">
            <RefreshCw className="w-8 h-8 animate-spin" />
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-stone-900 mb-2">
            Betaling controleren...
          </h1>
          <p className="text-sm text-stone-600 leading-relaxed">
            Een ogenblik geduld terwijl wij uw betaling bij Mollie bevestigen en uw besteloverzicht klaarmaken.
          </p>
        </div>
      </div>
    );
  }

  if (pendingVerification) {
    return (
      <div className="bg-stone-50 min-h-screen py-16 px-4">
        <div className="max-w-xl mx-auto bg-white rounded-2xl border border-stone-200 p-8 shadow-sm text-center">
          <div className="w-16 h-16 bg-amber-100 text-amber-900 rounded-full flex items-center justify-center mx-auto mb-4">
            <CreditCard className="w-8 h-8" />
          </div>
          <span className="text-xs uppercase font-bold tracking-wider text-amber-900 bg-amber-50 px-3 py-1 rounded-full border border-amber-200">
            Bevestiging in verwerking
          </span>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-stone-900 mt-4 mb-2">
            Betaling wordt bevestigd...
          </h1>
          <p className="text-sm text-stone-600 font-normal leading-relaxed mb-6">
            Wij wachten nog heel even op de definitieve bevestiging van uw betaling door Mollie. Zodra deze binnen is, verschijnt hier meteen uw bevestiging en ontvangt u uw e-mail.
          </p>

          <div className="bg-stone-50 p-4 rounded-xl border border-stone-200 text-left text-xs space-y-2 mb-6">
            <div className="flex justify-between">
              <span className="text-stone-500">Orderreferentie:</span>
              <span className="font-mono font-bold text-stone-900">{pendingVerification.orderId}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-stone-500">Status:</span>
              <span className="inline-flex items-center gap-1.5 text-amber-800 font-medium">
                <RefreshCw className={`w-3 h-3 ${pendingVerification.attempts <= 10 ? 'animate-spin' : ''}`} />
                {pendingVerification.attempts <= 10
                  ? 'Automatisch controleren...'
                  : 'Klik op opnieuw controleren'}
              </span>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row gap-3 justify-center">
            <button
              type="button"
              onClick={handleManualCheckStatus}
              disabled={checkingStatus}
              className="bg-amber-900 hover:bg-amber-800 disabled:bg-stone-400 text-white px-5 py-2.5 rounded-xl text-xs font-semibold uppercase tracking-wider flex items-center justify-center gap-2 transition-colors"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${checkingStatus ? 'animate-spin' : ''}`} />
              <span>Opnieuw controleren</span>
            </button>
            <button
              type="button"
              onClick={() => {
                if (verifyTimerRef.current) clearTimeout(verifyTimerRef.current);
                setPendingVerification(null);
              }}
              className="bg-stone-100 hover:bg-stone-200 text-stone-800 border border-stone-200 px-5 py-2.5 rounded-xl text-xs font-semibold uppercase tracking-wider transition-colors"
            >
              Terug naar afrekenen
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (orderComplete) {
    const emailConfirmed =
      emailStatus?.customerSent === true ||
      (!emailStatus && Boolean(orderComplete.confirmationEmailSent));
    const emailDelayed = emailStatus && emailStatus.customerSent === false;

    return (
      <div className="bg-stone-50 min-h-screen py-14 sm:py-16 px-4">
        <div className="max-w-xl mx-auto bg-white rounded-2xl border border-stone-200 p-7 sm:p-9 shadow-sm text-center">
          <div className="w-16 h-16 bg-emerald-100 text-emerald-800 rounded-full flex items-center justify-center mx-auto mb-4">
            <CheckCircle2 className="w-9 h-9" />
          </div>
          <span className="text-xs uppercase font-bold tracking-wider text-emerald-800 bg-emerald-50 px-3.5 py-1 rounded-full border border-emerald-200">
            Betaling geslaagd
          </span>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-stone-900 mt-4 mb-3 leading-tight">
            Betaling gelukt! Uw bestelling is goed ontvangen.
          </h1>
          <p className="text-sm sm:text-base text-stone-600 font-normal leading-relaxed mb-4">
            Bedankt voor uw bestelling bij Maison Milau. Wij hebben uw bestelling goed ontvangen en gaan meteen aan de slag in onze branderij te Oudegem om ze met zorg klaar te maken.
          </p>

          {emailConfirmed ? (
            <div className="mb-6 rounded-xl border border-emerald-200 bg-emerald-50/80 px-4 py-3 text-xs text-emerald-900 text-left flex items-start gap-2.5">
              <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
              <span>
                Een bevestigingsmail met uw factuur (PDF) is verzonden naar{' '}
                <strong className="font-semibold">{orderComplete.customerEmail}</strong>. Controleer eventueel ook uw map Ongewenste e-mail.
              </span>
            </div>
          ) : emailDelayed ? (
            <div className="mb-6 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900 text-left flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
              <span>
                Uw bestelling en betaling zijn veilig geregistreerd, maar het verzenden van de bevestigingsmail naar{' '}
                <strong className="font-semibold">{orderComplete.customerEmail}</strong> liep tijdelijk vertraging op. Noteer uw ordernummer of mail ons gerust via{' '}
                <strong className="font-semibold">info@maison-milau.be</strong>.
              </span>
            </div>
          ) : (
            <div className="mb-6 rounded-xl border border-stone-200 bg-stone-50 px-4 py-3 text-xs text-stone-700 text-left flex items-start gap-2.5">
              <Info className="w-4 h-4 text-amber-800 shrink-0 mt-0.5" />
              <span>
                Een bevestigingsmail met uw factuur wordt verzonden naar{' '}
                <strong className="font-semibold">{orderComplete.customerEmail}</strong>.
              </span>
            </div>
          )}

          <div className="bg-stone-50 p-5 sm:p-6 rounded-xl border border-stone-200 text-left text-xs space-y-2 mb-6">
            <div className="flex justify-between gap-3">
              <span className="text-stone-500">Ordernummer:</span>
              <span className="font-mono font-bold text-stone-900">{orderComplete.orderNumber}</span>
            </div>
            <div className="flex justify-between gap-3">
              <span className="text-stone-500">Factuurnummer:</span>
              <span className="font-mono text-stone-900">{orderComplete.invoiceNumber}</span>
            </div>
            <div className="flex justify-between gap-3">
              <span className="text-stone-500">Betaalstatus:</span>
              <span className="font-semibold text-emerald-800">Betaald via Mollie</span>
            </div>
            <div className="flex justify-between gap-3">
              <span className="text-stone-500">Levermethode:</span>
              <span className="font-medium text-stone-900 text-right">
                {getDeliveryLabel(orderComplete.deliveryMethod, orderComplete.shippingAddress?.postalCode)}
              </span>
            </div>
            {orderComplete.trackingCode && (
              <div className="flex justify-between gap-3">
                <span className="text-stone-500">Trackingcode:</span>
                <span className="font-mono text-amber-900">{orderComplete.trackingCode}</span>
              </div>
            )}

            {orderComplete.items && orderComplete.items.length > 0 && (
              <div className="pt-2.5 border-t border-stone-200 space-y-1.5">
                <span className="text-stone-500 font-medium">Bestelde artikelen:</span>
                <div className="space-y-2">
                  {orderComplete.items.map((it: any, idx: number) => (
                    <div key={idx} className="p-2.5 rounded-xl bg-white border border-stone-200/80 flex justify-between items-start text-xs gap-3">
                      <div className="space-y-0.5">
                        <span className="font-bold text-stone-900 text-xs sm:text-sm block">{it.productName}</span>
                        {it.variantWeight && (
                          <div className="text-[11px] text-stone-600">
                            Gewicht: <span className="font-semibold text-stone-900">{it.variantWeight}</span>
                          </div>
                        )}
                        {!it.selectedColor ? (
                          <div className="text-[11px] text-stone-600">
                            Maalgraad: <span className="font-semibold text-amber-950">{formatGrindSetting(it.grindOption)}</span>
                          </div>
                        ) : (
                          <div className="text-[11px] text-stone-600">
                            Kleur: <span className="font-semibold text-stone-900">{it.selectedColor}</span>
                            {it.selectedSize && <span> · Maat: <span className="font-semibold text-stone-900">{it.selectedSize}</span></span>}
                          </div>
                        )}
                        {it.selectedBeans && it.selectedBeans.length > 0 && (
                          <div className="text-[11px] text-amber-900">
                            Selectie: {it.selectedBeans.join(', ')}
                          </div>
                        )}
                        <div className="text-[11px] text-stone-600 pt-0.5">
                          Aantal besteld: <span className="font-bold text-stone-900">{it.quantity}×</span>
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <span className="font-bold text-stone-900 text-xs sm:text-sm block">
                          €{((it.unitPrice || 0) * (it.quantity || 1)).toFixed(2)}
                        </span>
                        {it.quantity > 1 && (
                          <span className="text-[10px] text-stone-500 block">
                            (€{(it.unitPrice || 0).toFixed(2)} / stuk)
                          </span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {orderComplete.discountCode && (
              <div className="flex justify-between text-emerald-800 font-medium pt-1">
                <span>Toegepaste kortingscode ({orderComplete.discountCode}):</span>
                <span>
                  {orderComplete.discountAmount > 0
                    ? `-€${Number(orderComplete.discountAmount).toFixed(2)}`
                    : 'Gratis verzending'}
                </span>
              </div>
            )}

            <div className="flex justify-between text-stone-600 pt-1">
              <span>Verzendkosten:</span>
              <span className="font-medium text-stone-900">
                {Number(orderComplete.shippingCost || 0) === 0
                  ? 'Gratis'
                  : `€${Number(orderComplete.shippingCost).toFixed(2)}`}
              </span>
            </div>

            <div className="flex justify-between pt-2 border-t border-stone-200 font-bold text-stone-900 text-sm">
              <span>Totaal voldaan:</span>
              <span>€{Number(orderComplete.total || 0).toFixed(2)}</span>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row gap-3 justify-center">
            <button
              onClick={() => navigate('/account')}
              className="bg-amber-900 hover:bg-amber-800 text-white px-5 py-2.5 rounded-xl text-xs font-semibold uppercase tracking-wider transition-colors shadow-xs"
            >
              Naar Mijn Account & Facturen
            </button>
            <button
              onClick={() => navigate('/webshop')}
              className="bg-stone-100 hover:bg-stone-200 text-stone-800 border border-stone-200 px-5 py-2.5 rounded-xl text-xs font-semibold uppercase tracking-wider transition-colors"
            >
              Verder Winkelen
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen text-stone-800 py-6 sm:py-8">
      <div className="max-w-6xl mx-auto px-4 sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4 pb-3 border-b border-stone-200/80">
          <button
            type="button"
            onClick={() => navigate('/webshop')}
            className="inline-flex items-center gap-2 text-xs font-semibold text-stone-700 hover:text-amber-950 bg-stone-100 hover:bg-stone-200/80 px-3.5 py-2 rounded-lg border border-stone-300/80 transition-all shadow-2xs group"
            title="Keer terug naar de webshop om verder te winkelen"
          >
            <ArrowLeft className="w-3.5 h-3.5 group-hover:-translate-x-0.5 transition-transform text-amber-900" />
            <span>← Verder winkelen / Terug naar Webshop</span>
          </button>
          <div className="text-[11px] text-stone-500 flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-emerald-500 inline-block shrink-0" />
            <span>Uw winkelmand blijft veilig bewaard</span>
          </div>
        </div>

        {/* H1: 48-64px / 32-40px, font-weight 700 */}
        <h1 className="text-2xl sm:text-3xl lg:text-4xl font-bold tracking-tight text-stone-900 mb-4 sm:mb-5">
          Afrekenen & Betaling
        </h1>

        {paymentStatusBanner && (
          <div className="mb-4 p-3.5 rounded-xl bg-amber-50 border border-amber-200 flex items-start gap-3 text-amber-900 text-sm">
            <AlertCircle className="w-5 h-5 text-amber-800 shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold">
                {paymentStatusBanner.type === 'expired'
                  ? 'Betaalsessie verlopen'
                  : paymentStatusBanner.type === 'failed'
                  ? 'Betaling niet voltooid'
                  : 'Betaling geannuleerd via Mollie'}
              </p>
              <p className="text-xs text-amber-800 mt-0.5">{paymentStatusBanner.message}</p>
            </div>
          </div>
        )}

        {errorMessage && (
          <div className="mb-4 p-3.5 rounded-xl bg-rose-50 border border-rose-200 flex items-start gap-3 text-rose-900 text-sm">
            <AlertCircle className="w-5 h-5 text-rose-700 shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold">Fout bij starten van betaling</p>
              <p className="text-xs text-rose-800 mt-0.5">{errorMessage}</p>
            </div>
          </div>
        )}

        {items.length === 0 ? (
          <div className="bg-white rounded-2xl border border-stone-200 p-8 text-center">
            <p className="text-base text-stone-600 font-normal mb-4">Uw winkelwagen is momenteel leeg.</p>
            <button
              onClick={() => navigate('/webshop')}
              className="bg-amber-900 text-white px-6 py-2.5 rounded-xl text-xs font-semibold uppercase tracking-wider shadow-xs"
            >
              Bekijk Koffie Aanbod
            </button>
          </div>
        ) : (
          <form onSubmit={handleProcessOrder} className="grid grid-cols-1 lg:grid-cols-12 gap-5 sm:gap-6 items-start">
            {/* Top Warning Banner for Unavailable Items */}
            {hasUnavailableItems && (
              <div className="lg:col-span-12 bg-rose-50 border border-rose-300 rounded-2xl p-4 sm:p-5 flex items-start gap-3.5 shadow-2xs">
                <AlertCircle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
                <div className="flex-1 min-w-0">
                  <h3 className="text-sm sm:text-base font-bold text-rose-900">
                    Bestelling kan niet worden geplaatst: niet-beschikbare artikelen
                  </h3>
                  <p className="text-xs sm:text-sm text-rose-700 mt-1">
                    Uw winkelwagen bevat artikelen die momenteel gemarkeerd zijn als &apos;Niet Beschikbaar&apos; of &apos;Binnenkort Beschikbaar&apos;. Verwijder deze artikelen om te kunnen afrekenen via Mollie:
                  </p>
                  <ul className="list-disc list-inside text-xs text-rose-900 font-semibold mt-2 space-y-1">
                    {unavailableItems.map((it, i) => {
                      const avail = getItemAvailability(it.productId);
                      return (
                        <li key={i}>
                          {it.productName} ({avail.badge || '🔴 Niet Beschikbaar'})
                        </li>
                      );
                    })}
                  </ul>
                  <button
                    type="button"
                    onClick={() => navigate('/webshop')}
                    className="mt-3 inline-flex items-center gap-1.5 text-xs font-semibold text-amber-900 hover:text-amber-950 underline cursor-pointer"
                  >
                    ← Naar assortiment / beheer mandje
                  </button>
                </div>
              </div>
            )}

            {/* Left Column: Form details */}
            <div className="lg:col-span-7 space-y-4">
              {/* Delivery Method Selection */}
              <div className="bg-white rounded-2xl border border-stone-200 p-4 sm:p-5 shadow-2xs space-y-3">
                {/* H2: 32-40px / 20-24px, font-weight 600 */}
                <h2 className="text-xl sm:text-2xl font-semibold tracking-tight text-stone-900 mb-2">
                  1. Kies uw Levermethode
                </h2>

                <div className="space-y-3 text-xs">
                  {/* Option 1: bpost */}
                  <label
                    className={`p-4 rounded-xl border flex items-start gap-3 cursor-pointer transition-colors ${
                      deliveryMethod === 'bpost'
                        ? 'border-amber-900 bg-amber-50/50'
                        : 'border-stone-200 hover:bg-stone-50'
                    }`}
                  >
                    <input
                      type="radio"
                      name="delivery"
                      checked={deliveryMethod === 'bpost'}
                      onChange={() => setDeliveryMethod('bpost')}
                      className="accent-amber-900 mt-1"
                    />
                    <div className="flex-1">
                      <div className="flex justify-between font-semibold text-stone-900">
                        <span>bpost Thuislevering</span>
                        <span>
                          {shippingCost === 0 || isDendermonde9200 ? (
                            <span className="text-emerald-700 font-bold">Gratis</span>
                          ) : (
                            `€${shippingCost.toFixed(2)}`
                          )}
                        </span>
                      </div>
                      <p className="text-stone-500 mt-0.5">
                        Binnen 2-3 werkdagen bezorgd met trackingcode. Gratis vanaf €45, in Groot Dendermonde (9200) of bij abonnement vanaf 2kg/maand.
                      </p>
                      {isDendermonde9200 && deliveryMethod === 'bpost' && (
                        <p className="text-emerald-700 font-medium mt-1">
                          Postcode 9200 herkend — gratis levering in Groot Dendermonde automatisch toegepast.
                        </p>
                      )}
                    </div>
                  </label>

                  {/* Option 2: Gratis levering Groot Dendermonde (9200) */}
                  <label
                    className={`p-4 rounded-xl border flex items-start gap-3 cursor-pointer transition-colors ${
                      deliveryMethod === 'dendermonde'
                        ? 'border-amber-900 bg-amber-50/50'
                        : 'border-stone-200 hover:bg-stone-50'
                    }`}
                  >
                    <input
                      type="radio"
                      name="delivery"
                      checked={deliveryMethod === 'dendermonde'}
                      onChange={() => {
                        setDeliveryMethod('dendermonde');
                        if (!formData.postalCode.trim()) {
                          setFormData((prev) => ({
                            ...prev,
                            postalCode: '9200',
                            city: prev.city || 'Dendermonde',
                          }));
                        }
                      }}
                      className="accent-amber-900 mt-1"
                    />
                    <div className="flex-1">
                      <div className="flex justify-between font-semibold text-stone-900">
                        <span>Gratis Levering Groot Dendermonde (9200)</span>
                        <span className="text-emerald-700 font-bold">Gratis</span>
                      </div>
                      <p className="text-stone-500 mt-0.5">
                        Persoonlijke gratis levering aan huis binnen postcode 9200 (Dendermonde, Oudegem, Schoonaarde, Appels, Baasrode, Grembergen, Mespelare &amp; Sint-Gillis).
                      </p>
                    </div>
                  </label>

                  {/* Option 3: Atelier afhaling */}
                  <label
                    className={`p-4 rounded-xl border flex items-start gap-3 cursor-pointer transition-colors ${
                      deliveryMethod === 'atelier'
                        ? 'border-amber-900 bg-amber-50/50'
                        : 'border-stone-200 hover:bg-stone-50'
                    }`}
                  >
                    <input
                      type="radio"
                      name="delivery"
                      checked={deliveryMethod === 'atelier'}
                      onChange={() => setDeliveryMethod('atelier')}
                      className="accent-amber-900 mt-1"
                    />
                    <div className="flex-1">
                      <div className="flex justify-between font-semibold text-stone-900">
                        <span>Gratis Afhalen in Atelier Maison Milau</span>
                        <span className="text-emerald-700 font-bold">Gratis</span>
                      </div>
                      <p className="text-stone-500 mt-0.5">
                        Jef Scheirsstraat 29, 9200 Oudegem (Dendermonde). Klaar binnen 24 uur na bestelling.
                      </p>
                    </div>
                  </label>
                </div>
              </div>

              {/* Customer Contact & Address */}
              <div className="bg-white rounded-2xl border border-stone-200 p-6 shadow-2xs text-xs space-y-4">
                {/* H2: 32-40px / 20-24px, font-weight 600 */}
                <h2 className="text-xl sm:text-2xl font-semibold tracking-tight text-stone-900">
                  2. Uw Gegevens & Verzendadres
                </h2>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block font-semibold text-stone-700 mb-1">Volledige Naam *</label>
                    <input
                      type="text"
                      required
                      value={formData.name}
                      onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                      className="w-full p-2.5 bg-stone-50 border border-stone-300 rounded-xl focus:ring-2 focus:ring-amber-800 focus:outline-none text-xs"
                    />
                  </div>

                  <div>
                    <label className="block font-semibold text-stone-700 mb-1">E-mailadres *</label>
                    <input
                      type="email"
                      required
                      value={formData.email}
                      onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                      className="w-full p-2.5 bg-stone-50 border border-stone-300 rounded-xl focus:ring-2 focus:ring-amber-800 focus:outline-none text-xs"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block font-semibold text-stone-700 mb-1">Telefoonnummer *</label>
                    <input
                      type="tel"
                      required
                      value={formData.phone}
                      onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                      className="w-full p-2.5 bg-stone-50 border border-stone-300 rounded-xl focus:ring-2 focus:ring-amber-800 focus:outline-none text-xs"
                    />
                  </div>

                  <div className="grid grid-cols-3 gap-2">
                    <div className="col-span-2">
                      <label className="block font-semibold text-stone-700 mb-1">Straat *</label>
                      <input
                        type="text"
                        required
                        value={formData.street}
                        onChange={(e) => setFormData({ ...formData, street: e.target.value })}
                        className="w-full p-2.5 bg-stone-50 border border-stone-300 rounded-xl focus:ring-2 focus:ring-amber-800 focus:outline-none text-xs"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-stone-700 mb-1">Nr. *</label>
                      <input
                        type="text"
                        required
                        value={formData.houseNumber}
                        onChange={(e) => setFormData({ ...formData, houseNumber: e.target.value })}
                        className="w-full p-2.5 bg-stone-50 border border-stone-300 rounded-xl focus:ring-2 focus:ring-amber-800 focus:outline-none text-xs"
                      />
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block font-semibold text-stone-700 mb-1">Postcode *</label>
                    <input
                      type="text"
                      required
                      value={formData.postalCode}
                      onChange={(e) => setFormData({ ...formData, postalCode: e.target.value })}
                      className="w-full p-2.5 bg-stone-50 border border-stone-300 rounded-xl focus:ring-2 focus:ring-amber-800 focus:outline-none text-xs"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-stone-700 mb-1">Gemeente / Stad *</label>
                    <input
                      type="text"
                      required
                      value={formData.city}
                      onChange={(e) => setFormData({ ...formData, city: e.target.value })}
                      className="w-full p-2.5 bg-stone-50 border border-stone-300 rounded-xl focus:ring-2 focus:ring-amber-800 focus:outline-none text-xs"
                    />
                  </div>
                </div>
              </div>
            </div>

            {/* Right: Order Summary */}
            <div className="lg:col-span-5">
              <div className="bg-white rounded-2xl border border-stone-200 p-6 shadow-2xs space-y-4 sticky top-24">
                {/* H2: 32-40px / 20-24px, font-weight 600 */}
                <h2 className="text-xl sm:text-2xl font-semibold tracking-tight text-stone-900 pb-3 border-b border-stone-100">
                  Overzicht Bestelling
                </h2>

                <div className="divide-y divide-stone-100 max-h-72 overflow-y-auto text-xs">
                  {items.map((it, idx) => {
                    const avail = getItemAvailability(it.productId);
                    const isItemUnavailable = !avail.isPurchasable;

                    return (
                      <div
                        key={`${it.productId}-${it.variantWeight}-${it.grindOption}-${it.selectedColor || ''}-${it.selectedSize || ''}-${idx}`}
                        className={`py-3 flex justify-between items-start gap-3 rounded-lg px-1.5 ${
                          isItemUnavailable ? 'bg-rose-50/70 border border-rose-200' : ''
                        }`}
                      >
                        <div className="flex items-start gap-2.5 min-w-0">
                          {it.imageUrl && (
                            <img
                              src={it.imageUrl}
                              alt={it.productName}
                              className="w-9 h-9 object-cover rounded-md border border-stone-200 shrink-0 mt-0.5"
                              onError={(e) => {
                                e.currentTarget.style.display = 'none';
                              }}
                            />
                          )}
                          <div className="min-w-0 flex-1">
                            <div className="font-bold text-stone-900 leading-snug break-words text-xs sm:text-sm">
                              {it.productName}
                            </div>
                            {isItemUnavailable && (
                              <div className="mt-1 flex items-center gap-1 text-[10px] font-semibold text-rose-700">
                                <AlertCircle className="w-2.5 h-2.5 text-rose-600 shrink-0" />
                                <span>{avail.badge || '🔴 Niet Beschikbaar'}</span>
                              </div>
                            )}
                            <div className="mt-1 space-y-0.5 text-[11px] text-stone-700">
                              {it.variantWeight && (
                                <div className="flex items-center gap-1">
                                  <span className="text-stone-500">Gewicht:</span>
                                  <span className="font-semibold text-stone-900">{it.variantWeight}</span>
                                </div>
                              )}
                              {!it.selectedColor ? (
                                <div className="flex items-center gap-1">
                                  <span className="text-stone-500">Maling:</span>
                                  <span className="font-semibold text-amber-950">
                                    {formatGrindSetting(it.grindOption)}
                                  </span>
                                </div>
                              ) : (
                                <div className="flex items-center gap-1">
                                  <span className="text-stone-500">Optie:</span>
                                  <span className="font-semibold text-stone-900">
                                    {it.selectedColor}{it.selectedSize ? ` · Maat ${it.selectedSize}` : ''}
                                  </span>
                                </div>
                              )}
                              {it.selectedBeans && it.selectedBeans.length > 0 && (
                                <div className="text-[10px] text-amber-900 leading-snug break-words">
                                  <span className="text-stone-500">Selectie:</span> {it.selectedBeans.join(', ')}
                                </div>
                              )}
                              <div className="flex items-center gap-1 pt-0.5">
                                <span className="text-stone-500">Aantal:</span>
                                <span className="font-bold text-stone-900">{it.quantity}×</span>
                              </div>
                            </div>
                          </div>
                        </div>
                        <div className="font-semibold text-stone-900 shrink-0">
                          €{(it.unitPrice * it.quantity).toFixed(2)}
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Kortingscode Input */}
                <div className="pt-3 pb-1 border-t border-stone-200">
                  <CouponInput customerEmail={formData.email} />
                </div>

                <div className="pt-3 border-t border-stone-200 text-xs space-y-2 text-stone-600">
                  {isB2B && (
                    <div className="p-2 rounded-lg bg-amber-50 border border-amber-200 text-amber-900 font-semibold text-[11px] mb-1">
                      Professioneel B2B Tarief actief (Belgische btw-factuur)
                    </div>
                  )}
                  <div className="flex justify-between">
                    <span>{isB2B ? 'Subtotaal (excl. BTW)' : 'Subtotaal'}</span>
                    <span className="font-semibold text-stone-900">
                      €{(isB2B ? subtotal / 1.06 : subtotal).toFixed(2)}
                    </span>
                  </div>
                  {appliedCoupon && (discountAmount > 0 || appliedCoupon.discountType === 'free_shipping') && (
                    <div className="flex justify-between text-emerald-800 font-medium bg-emerald-50/60 p-2 rounded-lg border border-emerald-200/70">
                      <span className="flex items-center gap-1.5">
                        <span>Korting</span>
                        <span className="font-mono text-[10px] bg-emerald-100 text-emerald-950 px-1.5 py-0.5 rounded uppercase font-bold">
                          {appliedCoupon.code}
                        </span>
                      </span>
                      <span className="font-bold">
                        {discountAmount > 0 ? `-€${discountAmount.toFixed(2)}` : 'Gratis verzending'}
                      </span>
                    </div>
                  )}
                  <div className="flex justify-between">
                    <span>Verzendkosten</span>
                    <span className="font-semibold text-stone-900">
                      {effectiveShipping === 0
                        ? deliveryMethod === 'dendermonde' || isDendermonde9200
                          ? 'Gratis (Groot Dendermonde 9200)'
                          : 'Gratis'
                        : `€${effectiveShipping.toFixed(2)}`}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span>{isB2B ? 'BTW (6% op bonen / 21% non-food)' : 'BTW (6% inbegrepen op koffie)'}</span>
                    <span className="font-medium text-stone-900">
                      €{(isB2B ? subtotal - subtotal / 1.06 : (subtotal / 1.06) * 0.06).toFixed(2)}
                    </span>
                  </div>
                  <div className="flex justify-between text-base font-bold text-stone-900 pt-3 border-t border-stone-200">
                    <span>{isB2B ? 'Totaal te voldoen (incl. BTW)' : 'Totaal (incl. BTW)'}</span>
                    <span>€{grandTotal.toFixed(2)}</span>
                  </div>
                </div>

                <button
                  id="btn-pay-now"
                  type="submit"
                  disabled={isProcessing || hasUnavailableItems}
                  className={`w-full py-3.5 rounded-xl font-semibold text-xs uppercase tracking-wider flex items-center justify-center gap-2 shadow-xs transition-colors ${
                    hasUnavailableItems
                      ? 'bg-stone-300 text-stone-500 cursor-not-allowed opacity-90'
                      : 'bg-amber-900 hover:bg-amber-800 disabled:bg-stone-400 disabled:cursor-not-allowed text-white cursor-pointer'
                  }`}
                >
                  {isProcessing ? (
                    <>
                      <RefreshCw className="w-4 h-4 animate-spin text-amber-200" />
                      <span>Bezig met doorsturen naar Mollie...</span>
                    </>
                  ) : hasUnavailableItems ? (
                    <>
                      <AlertCircle className="w-4 h-4" />
                      <span>Niet-beschikbare artikelen in mand</span>
                    </>
                  ) : (
                    <>
                      <Lock className="w-4 h-4" />
                      <span>Afrekenen met Mollie</span>
                    </>
                  )}
                </button>

                <div className="flex items-center justify-center gap-2 text-[11px] text-stone-500 pt-1">
                  <ShieldCheck className="w-4 h-4 text-emerald-600" />
                  <span>256-bit SSL beveiligde checkout · Bancontact, iDEAL & Kredietkaart via Mollie</span>
                </div>

                {/* Secondary Option: Return to Shop while keeping cart */}
                <button
                  type="button"
                  onClick={() => navigate('/webshop')}
                  className="w-full mt-2 bg-stone-100 hover:bg-stone-200 text-stone-700 hover:text-stone-900 py-2.5 rounded-xl font-medium text-xs border border-stone-300 transition-colors flex items-center justify-center gap-1.5"
                  title="Keer terug naar de webshop om extra artikelen toe te voegen"
                >
                  <ArrowLeft className="w-3.5 h-3.5 text-stone-500" />
                  <span>Verder winkelen (mandje blijft bewaard)</span>
                </button>
              </div>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
