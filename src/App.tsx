import React, { useState, useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { getRouteDefinition } from './data/sitemap';
import { getSessionAttribution, trackPageView } from './utils/analytics';
import { AuthProvider } from './context/AuthContext';
import { CartProvider } from './context/CartContext';
import { StockProvider } from './context/StockContext';
import { DossierProvider } from './context/DossierContext';
import { Header } from './components/Header';
import { Footer } from './components/Footer';
import { CartDrawer } from './components/CartDrawer';
import { HomePage } from './pages/HomePage';
import { CatalogPage } from './pages/CatalogPage';
import { WebshopPage } from './pages/WebshopPage';
import { B2BPage } from './pages/B2BPage';
import { B2BCalculatorPage } from './pages/B2BCalculatorPage';
import { EventsPage } from './pages/EventsPage';
import { AboutPage } from './pages/AboutPage';
import { CONFIG } from './config';
import { FAQPage } from './pages/FAQPage';
import { AppointmentPage } from './pages/AppointmentPage';
import { CheckoutPage } from './pages/CheckoutPage';
import { AccountPage } from './pages/AccountPage';
import { AdminPage } from './pages/AdminPage';
import { PrivacyPage } from './pages/PrivacyPage';
import { CookiePolicyPage } from './pages/CookiePolicyPage';
import { TermsPage } from './pages/TermsPage';
import { ShippingReturnsPage } from './pages/ShippingReturnsPage';
import { CookieBanner } from './components/CookieBanner';

export default function App() {
  const { i18n } = useTranslation();
  const hasTrackedInitialGaPageRef = useRef(false);
  const [currentPath, setCurrentPath] = useState<string>(() => {
    return window.location.pathname || '/';
  });
  const [searchParams, setSearchParams] = useState<URLSearchParams>(() => {
    return new URLSearchParams(window.location.search);
  });

  const navigate = (pathWithQuery: string) => {
    let pathAndQuery = pathWithQuery;
    let hash = '';
    const hashIndex = pathAndQuery.indexOf('#');
    if (hashIndex !== -1) {
      hash = pathAndQuery.substring(hashIndex);
      pathAndQuery = pathAndQuery.substring(0, hashIndex);
    }

    let path = pathAndQuery;
    let query = '';
    const queryIndex = pathAndQuery.indexOf('?');
    if (queryIndex !== -1) {
      query = pathAndQuery.substring(queryIndex + 1);
      path = pathAndQuery.substring(0, queryIndex);
    }

    window.history.pushState({}, '', pathWithQuery);
    setCurrentPath(path || '/');
    const params = new URLSearchParams(query || '');
    setSearchParams(params);

    // Only scroll to top if there is NO deep-link target (product or coffee guide target)
    const hasTarget = Boolean(
      hash ||
      params.get('product') ||
      params.get('highlight') ||
      params.get('id') ||
      params.get('coffee') ||
      params.get('dossier')
    );

    if (path === '/afrekenen' || path === '/checkout') {
      window.scrollTo({ top: 0, left: 0, behavior: 'instant' as ScrollBehavior });
      document.documentElement.scrollTop = 0;
      document.body.scrollTop = 0;
    } else if (!hasTarget) {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  useEffect(() => {
    const handlePopState = () => {
      setCurrentPath(window.location.pathname || '/');
      setSearchParams(new URLSearchParams(window.location.search));
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  // Privacy-friendly page visit counter (no tracking cookies, excludes /admin)
  useEffect(() => {
    const path = currentPath || '/';
    if (path.startsWith('/admin')) return;

    let visitorKey = '';
    try {
      visitorKey = sessionStorage.getItem('mm_visitor_sid') || '';
      if (!visitorKey) {
        visitorKey = `vs-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
        sessionStorage.setItem('mm_visitor_sid', visitorKey);
      }
    } catch {
      visitorKey = '';
    }

    const attribution = getSessionAttribution();

    fetch('/api/analytics/visit', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        path,
        visitorId: visitorKey,
        source: attribution.source,
        campaign: attribution.campaign,
      }),
      keepalive: true,
    }).catch(() => {});

    // Avoid duplicating the initial page_view sent by the inline gtag('config') snippet
    if (hasTrackedInitialGaPageRef.current) {
      trackPageView(path);
    } else {
      hasTrackedInitialGaPageRef.current = true;
    }
  }, [currentPath]);

  // Dynamic per-route SEO metadata, canonical URL, robots directives, and html lang
  useEffect(() => {
    const cleanPath = (currentPath || '/').split('?')[0].split('#')[0] || '/';
    const route = getRouteDefinition(cleanPath);

    const defaultTitle = 'Maison Milau · Specialty Coffee Roastery Belgium & Oudegem';
    const defaultDescription =
      'Ambachtelijke specialty coffee branderij in Oudegem, Dendermonde (België). Bestel vers gebrande single origin koffiebonen (SCA 85.5+) en B2B-koffieformules.';

    const title = route?.title || defaultTitle;
    const description = route?.description || defaultDescription;

    const canonicalAliases: Record<string, string> = {
      '/shop': '/webshop',
      '/b2b': '/kantoor-en-horeca',
      '/koffies': '/koffiegids',
      '/barista': '/events',
    };
    const canonicalPath = canonicalAliases[cleanPath] || (cleanPath === '/' ? '/' : cleanPath);
    const canonicalUrl = `https://www.maison-milau.be${canonicalPath}`;

    const noIndexPrefixes = [
      '/admin',
      '/checkout',
      '/account',
      '/login',
      '/register',
      '/b2b/register',
      '/b2b/pending',
      '/b2b/calculator',
      '/calculator',
      '/forgot-password',
      '/reset-password',
      '/verify-email',
    ];
    const shouldNoIndex = noIndexPrefixes.some(
      (prefix) => cleanPath === prefix || cleanPath.startsWith(`${prefix}/`)
    );
    const robotsContent = shouldNoIndex
      ? 'noindex, nofollow'
      : 'index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1';

    document.title = title;

    const langCode = (i18n.language || 'nl').slice(0, 2).toLowerCase();
    const htmlLangMap: Record<string, string> = {
      nl: 'nl-BE',
      en: 'en',
      fr: 'fr-BE',
      de: 'de',
    };
    const ogLocaleMap: Record<string, string> = {
      nl: 'nl_BE',
      en: 'en_US',
      fr: 'fr_BE',
      de: 'de_DE',
    };
    document.documentElement.lang = htmlLangMap[langCode] || 'nl-BE';

    const setMeta = (selector: string, attrName: string, attrValue: string, content: string) => {
      let el = document.querySelector<HTMLMetaElement>(selector);
      if (!el) {
        el = document.createElement('meta');
        el.setAttribute(attrName, attrValue);
        document.head.appendChild(el);
      }
      el.setAttribute('content', content);
    };

    setMeta('meta[name="description"]', 'name', 'description', description);
    setMeta('meta[name="robots"]', 'name', 'robots', robotsContent);
    setMeta('meta[property="og:title"]', 'property', 'og:title', title);
    setMeta('meta[property="og:description"]', 'property', 'og:description', description);
    setMeta('meta[property="og:url"]', 'property', 'og:url', canonicalUrl);
    setMeta('meta[property="og:locale"]', 'property', 'og:locale', ogLocaleMap[langCode] || 'nl_BE');
    setMeta('meta[name="twitter:title"]', 'name', 'twitter:title', title);
    setMeta('meta[name="twitter:description"]', 'name', 'twitter:description', description);

    let canonicalLink = document.querySelector<HTMLLinkElement>('link[rel="canonical"]');
    if (!canonicalLink) {
      canonicalLink = document.createElement('link');
      canonicalLink.setAttribute('rel', 'canonical');
      document.head.appendChild(canonicalLink);
    }
    canonicalLink.setAttribute('href', canonicalUrl);
  }, [currentPath, i18n.language]);

  const renderCurrentPage = () => {
    if (currentPath.startsWith('/dossier/')) {
      const dossierId = currentPath.replace('/dossier/', '');
      return <CatalogPage navigate={navigate} searchParams={new URLSearchParams(`dossier=${dossierId}`)} />;
    }

    switch (currentPath) {
      case '/':
        return <HomePage navigate={navigate} />;
      case '/koffies':
      case '/koffiegids':
        return <CatalogPage navigate={navigate} searchParams={searchParams} />;
      case '/webshop':
      case '/shop':
        return <WebshopPage navigate={navigate} searchParams={searchParams} />;
      case '/kantoor-en-horeca':
      case '/b2b':
        return <B2BPage navigate={navigate} />;
      case '/b2b/calculator':
      case '/calculator':
        return <B2BCalculatorPage navigate={navigate} />;
      case '/events':
      case '/barista':
        return CONFIG.features.showEventsSection ? (
          <EventsPage navigate={navigate} />
        ) : (
          <HomePage navigate={navigate} />
        );
      case '/over-ons':
        return <AboutPage navigate={navigate} />;
      case '/faq':
        return <FAQPage navigate={navigate} />;
      case '/afspraakplanner':
        return <AppointmentPage navigate={navigate} />;
      case '/checkout':
        return <CheckoutPage navigate={navigate} />;
      case '/account':
      case '/login':
      case '/register':
      case '/b2b/register':
      case '/forgot-password':
      case '/reset-password':
      case '/verify-email':
        return <AccountPage navigate={navigate} />;
      case '/admin':
        return <AdminPage navigate={navigate} />;
      case '/privacy':
        return <PrivacyPage navigate={navigate} />;
      case '/cookies':
        return <CookiePolicyPage navigate={navigate} />;
      case '/terms':
        return <TermsPage navigate={navigate} />;
      case '/shipping':
        return <ShippingReturnsPage navigate={navigate} />;
      default:
        return <HomePage navigate={navigate} />;
    }
  };

  return (
    <AuthProvider>
      <StockProvider>
        <DossierProvider>
          <CartProvider>
            <div
              className="min-h-screen flex flex-col text-stone-800 font-sans selection:bg-amber-100 selection:text-amber-950"
              style={{
                backgroundColor: '#F8F6F2',
                backgroundImage:
                  'radial-gradient(circle at top left, #EFE7DB 0%, transparent 40%), radial-gradient(circle at bottom right, #E8DDCF 0%, transparent 35%)',
                backgroundAttachment: 'fixed',
              }}
            >
              <Header currentPath={currentPath} navigate={navigate} />

              <main className="flex-1">
                {renderCurrentPage()}
              </main>

              <Footer navigate={navigate} />

              <CartDrawer navigate={navigate} />
              <CookieBanner />
            </div>
          </CartProvider>
        </DossierProvider>
      </StockProvider>
    </AuthProvider>
  );
}
