import React, { useState, useEffect } from 'react';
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

    fetch('/api/analytics/visit', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ path, visitorId: visitorKey }),
      keepalive: true,
    }).catch(() => {});
  }, [currentPath]);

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
