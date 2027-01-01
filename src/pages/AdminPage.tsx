import React, { useState, useEffect } from 'react';
import { useAuth } from '../context/AuthContext';
import {
  ShieldCheck,
  Flame,
  Package,
  Users,
  Mail,
  Download,
  CheckCircle2,
  Clock,
  Truck,
  Calendar,
  Coffee,
  Search,
  Filter,
  RefreshCw,
  Lock,
  ArrowRight,
  ExternalLink,
  ChevronRight,
  Award,
  FileText,
  Layers,
  Save,
  AlertTriangle,
  Wheat,
  Scale,
  Bell,
  Trash2,
  Radio,
  Tag,
  Eye,
  BarChart3,
} from 'lucide-react';
import { Order, Invoice, CoffeeReview } from '../types';
import { PrintReceiptButton } from '../components/admin/PrintReceiptButton';
import { useStock } from '../context/StockContext';
import { SHOP_PRODUCTS } from '../data/shopData';
import { GreenCoffeeManagement } from '../components/admin/GreenCoffeeManagement';
import { BlendCapacityView } from '../components/admin/BlendCapacityView';
import { RoastBatchModal } from '../components/admin/RoastBatchModal';
import { ProductAvailabilityTable } from '../components/admin/ProductAvailabilityTable';
import { CoffeeDossiersManagement } from '../components/admin/CoffeeDossiersManagement';
import { ActivityNotificationCenter } from '../components/admin/ActivityNotificationCenter';
import { AdminPromotionsManager } from '../components/AdminPromotionsManager';
import { formatGrindSetting } from '../utils/cartAndRoastHelpers';

interface AdminPageProps {
  navigate: (path: string) => void;
}

export const AdminPage: React.FC<AdminPageProps> = ({ navigate }) => {
  const { user, isAuthenticated } = useAuth();
  const { stockMap, updateStock, getAvailabilityInfo, refreshStock, getStockKg } = useStock();
  const [isAdminUnlocked, setIsAdminUnlocked] = useState<boolean>(false);
  const [adminPin, setAdminPin] = useState<string>('');
  const [pinError, setPinError] = useState<string>('');

  const [activeTab, setActiveTab] = useState<
    'roastery' | 'visitors' | 'promotions' | 'notifications' | 'stock' | 'dossiers' | 'orders' | 'customers' | 'emails' | 'inquiries'
  >('roastery');
  const [visitorStats, setVisitorStats] = useState<{
    today: { views: number; uniqueVisitors: number };
    last7Days: { views: number; uniqueVisitors: number };
    last30Days: { views: number; uniqueVisitors: number };
    allTime: { views: number; uniqueVisitors: number };
    dailyTrend: Array<{ date: string; label: string; views: number; uniqueVisitors: number }>;
    topPages: Array<{ path: string; views: number; share: number }>;
    trafficSources?: Array<{ source: string; label: string; visits: number; share: number }>;
    topCampaigns?: Array<{ campaign: string; source: string; label: string; visits: number }>;
    trackingSince: string | null;
  } | null>(null);
  const [stockSubTab, setStockSubTab] = useState<'products' | 'green' | 'capacities'>('products');
  const [isRoastModalOpen, setIsRoastModalOpen] = useState<boolean>(false);
  const [roastModalBlendId, setRoastModalBlendId] = useState<string>('blend-budget-espresso');
  const [stockSearchQuery, setStockSearchQuery] = useState<string>('');
  const [stockFilterCategory, setStockFilterCategory] = useState<string>('all');
  const [stockEditingState, setStockEditingState] = useState<Record<string, number>>({});
  const [stockSavingMap, setStockSavingMap] = useState<Record<string, boolean>>({});
  const [stockSaveNotification, setStockSaveNotification] = useState<string>('');
  const [timeFilter, setTimeFilter] = useState<'today' | 'thisWeek' | 'thisMonth' | 'allTime'>('thisWeek');
  const [statsData, setStatsData] = useState<any>(null);
  const [orders, setOrders] = useState<Order[]>([]);
  const [users, setUsers] = useState<any[]>([]);
  const [emails, setEmails] = useState<any[]>([]);
  const [emailConfig, setEmailConfig] = useState<any>(null);
  const [isSendingTestEmail, setIsSendingTestEmail] = useState<boolean>(false);
  const [testEmailFeedback, setTestEmailFeedback] = useState<{ ok: boolean; message: string } | null>(null);
  const [isSubmittingIndexNow, setIsSubmittingIndexNow] = useState<boolean>(false);
  const [indexNowFeedback, setIndexNowFeedback] = useState<{ ok: boolean; message: string } | null>(null);
  const [b2bQuotes, setB2bQuotes] = useState<any[]>([]);
  const [eventQuotes, setEventQuotes] = useState<any[]>([]);
  const [appointments, setAppointments] = useState<any[]>([]);
  const [supportTickets, setSupportTickets] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [updatingOrderId, setUpdatingOrderId] = useState<string | null>(null);

  // Live Synchronisation & Test Data Detection State
  const [testDataStats, setTestDataStats] = useState<{
    testAccountsCount: number;
    testOrdersCount: number;
    testAccounts: any[];
    testOrders: any[];
  }>({
    testAccountsCount: 0,
    testOrdersCount: 0,
    testAccounts: [],
    testOrders: [],
  });
  const [isCleaningTestData, setIsCleaningTestData] = useState<boolean>(false);
  const [cleanupFeedback, setCleanupFeedback] = useState<string | null>(null);
  const [autoSync, setAutoSync] = useState<boolean>(true);
  const [lastSyncedAt, setLastSyncedAt] = useState<Date | null>(null);
  const [deletingOrderId, setDeletingOrderId] = useState<string | null>(null);
  const [deletingUserId, setDeletingUserId] = useState<string | null>(null);

  // Auto-unlock if user is logged in as store_admin
  useEffect(() => {
    if (user?.role === 'store_admin' || user?.role === 'admin') {
      setIsAdminUnlocked(true);
    }
  }, [user]);

  const handleUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
    setPinError('');
    try {
      const res = await fetch('/api/admin/verify-pin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: adminPin }),
      });
      const data = await res.json();
      if (data.success) {
        if (data.token) {
          localStorage.setItem('mm_auth_token', data.token);
        }
        setIsAdminUnlocked(true);
        setPinError('');
        setAdminPin('');
      } else {
        setPinError(data.error || 'Ongeldig beheerderswachtwoord. Toegang geweigerd.');
      }
    } catch (err) {
      setPinError('Verbindingsfout tijdens verificatie van het beheerdersaccount.');
    }
  };

  const handleAdminLock = async () => {
    try {
      const token = localStorage.getItem('mm_auth_token');
      await fetch('/api/admin/logout', {
        method: 'POST',
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
    } catch (e) {}
    localStorage.removeItem('mm_auth_token');
    setIsAdminUnlocked(false);
    setAdminPin('');
  };

  const fetchAdminData = async (silent = false) => {
    if (!silent) setIsLoading(true);
    try {
      const token = localStorage.getItem('mm_auth_token') || localStorage.getItem('milau_token');
      const authHeaders: HeadersInit = token ? { Authorization: `Bearer ${token}` } : {};

      const [statsRes, ordRes, usrRes, emlRes, b2bRes, evtRes, aptRes, tktRes, testRes, visRes] = await Promise.all([
        fetch('/api/admin/roastery-stats', { headers: authHeaders }),
        fetch('/api/orders', { headers: authHeaders }),
        fetch('/api/auth/users', { headers: authHeaders }),
        fetch('/api/admin/emails', { headers: authHeaders }),
        fetch('/api/b2b-quotes', { headers: authHeaders }),
        fetch('/api/event-quotes', { headers: authHeaders }),
        fetch('/api/appointments', { headers: authHeaders }),
        fetch('/api/support-tickets', { headers: authHeaders }),
        fetch('/api/admin/test-data', { headers: authHeaders }),
        fetch('/api/admin/visitors', { headers: authHeaders }),
      ]);

      const [stats, ord, usr, eml, b2b, evt, apt, tkt, testData, vis] = await Promise.all([
        statsRes.json().catch(() => ({ success: false })),
        ordRes.json().catch(() => ({ success: false })),
        usrRes.json().catch(() => ({ success: false })),
        emlRes.json().catch(() => ({ success: false })),
        b2bRes.json().catch(() => ({ success: false })),
        evtRes.json().catch(() => ({ success: false })),
        aptRes.json().catch(() => ({ success: false })),
        tktRes.json().catch(() => ({ success: false })),
        testRes.json().catch(() => ({ success: false })),
        visRes.json().catch(() => ({ success: false })),
      ]);

      if (stats?.success) setStatsData(stats.data);
      if (ord?.success) setOrders(ord.data || []);
      if (usr?.success) setUsers(usr.data || []);
      if (eml?.success) {
        setEmails(eml.data || []);
        if (eml.config) setEmailConfig(eml.config);
      }
      if (b2b?.success) setB2bQuotes(b2b.data || []);
      if (evt?.success) setEventQuotes(evt.data || []);
      if (apt?.success) setAppointments(apt.data || []);
      if (tkt?.success) setSupportTickets(tkt.data || []);
      if (testData?.success && testData.data) {
        setTestDataStats(testData.data);
      }
      if (vis?.success && vis.data) {
        setVisitorStats(vis.data);
      }
      setLastSyncedAt(new Date());
    } catch (err) {
      console.error('Error fetching admin data:', err);
    } finally {
      if (!silent) setIsLoading(false);
    }
  };

  // Live Auto-Sync Polling every 15 seconds
  useEffect(() => {
    if (!isAdminUnlocked) return;
    fetchAdminData(false);

    if (!autoSync) return;
    const interval = setInterval(() => {
      fetchAdminData(true);
    }, 15000);

    return () => clearInterval(interval);
  }, [isAdminUnlocked, autoSync]);

  const handleCleanupTestData = async () => {
    if (
      !window.confirm(
        `Weet u zeker dat u alle gedetecteerde testaccounts (${testDataStats.testAccountsCount}) en testbestellingen (${testDataStats.testOrdersCount}) definitief wilt opschonen uit de database? Echte klantaccounts en echte bestellingen blijven onaangeroerd.`
      )
    ) {
      return;
    }
    setIsCleaningTestData(true);
    setCleanupFeedback(null);
    try {
      const token = localStorage.getItem('mm_auth_token') || localStorage.getItem('milau_token');
      const res = await fetch('/api/admin/test-data/cleanup', {
        method: 'POST',
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      const data = await res.json();
      if (data.success) {
        setCleanupFeedback(data.message || 'Testgegevens succesvol opgeschoond.');
        await fetchAdminData(false);
      } else {
        alert(data.error || 'Fout bij opschonen van testgegevens.');
      }
    } catch (err) {
      alert('Verbindingsfout tijdens het opschonen van testgegevens.');
    } finally {
      setIsCleaningTestData(false);
    }
  };

  const handleDeleteOrder = async (orderId: string, orderNumber: string) => {
    if (!window.confirm(`Weet u zeker dat u bestelling ${orderNumber} definitief wilt verwijderen? Deze actie kan niet ongedaan worden gemaakt.`)) {
      return;
    }
    setDeletingOrderId(orderId);
    try {
      const token = localStorage.getItem('mm_auth_token') || localStorage.getItem('milau_token');
      const res = await fetch(`/api/orders/${orderId}`, {
        method: 'DELETE',
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      const data = await res.json();
      if (data.success) {
        await fetchAdminData(false);
      } else {
        alert(data.error || 'Kon bestelling niet verwijderen.');
      }
    } catch (err) {
      alert('Verbindingsfout tijdens verwijderen van bestelling.');
    } finally {
      setDeletingOrderId(null);
    }
  };

  const handleDeleteUser = async (userId: string, userEmail: string) => {
    if (!window.confirm(`Weet u zeker dat u het account van ${userEmail} definitief wilt verwijderen?`)) {
      return;
    }
    setDeletingUserId(userId);
    try {
      const token = localStorage.getItem('mm_auth_token') || localStorage.getItem('milau_token');
      const res = await fetch(`/api/auth/users/${userId}`, {
        method: 'DELETE',
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      const data = await res.json();
      if (data.success) {
        await fetchAdminData(false);
      } else {
        alert(data.error || 'Kon gebruiker niet verwijderen.');
      }
    } catch (err) {
      alert('Verbindingsfout tijdens verwijderen van gebruiker.');
    } finally {
      setDeletingUserId(null);
    }
  };

  const handleUpdateOrderStatus = async (orderId: string, roasteryStatus: string) => {
    setUpdatingOrderId(orderId);
    try {
      const token = localStorage.getItem('mm_auth_token') || localStorage.getItem('milau_token');
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (token) headers['Authorization'] = `Bearer ${token}`;

      const res = await fetch(`/api/orders/${orderId}/status`, {
        method: 'PATCH',
        headers,
        body: JSON.stringify({ roasteryStatus }),
      });
      if (res.ok) {
        fetchAdminData(true);
      }
    } catch (err) {
      console.error(err);
    } finally {
      setUpdatingOrderId(null);
    }
  };

  if (!isAdminUnlocked) {
    return (
      <div className="min-h-screen bg-stone-900 text-stone-100 flex items-center justify-center p-4">
        <div className="bg-stone-800/90 border border-stone-700 rounded-3xl p-8 max-w-md w-full shadow-2xl space-y-6">
          <div className="w-16 h-16 bg-amber-900/40 border border-amber-600/40 text-amber-400 rounded-2xl flex items-center justify-center mx-auto shadow-inner">
            <Lock className="w-8 h-8" />
          </div>

          <div className="text-center space-y-1.5">
            <h1 className="text-2xl font-bold tracking-tight text-white">Beheerderspaneel</h1>
            <p className="text-xs text-stone-400">
              Maison Milau Roastery Management · Beperkte toegang
            </p>
          </div>

          {pinError && (
            <div className="p-3 bg-rose-900/50 border border-rose-700 text-rose-200 text-xs rounded-xl">
              {pinError}
            </div>
          )}

          <form onSubmit={handleUnlock} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-stone-300 mb-1">
                Voer beheerderswachtwoord in:
              </label>
              <input
                type="password"
                required
                autoFocus
                placeholder="Voer wachtwoord in"
                value={adminPin}
                onChange={(e) => setAdminPin(e.target.value)}
                autoComplete="current-password"
                className="w-full text-sm p-3 rounded-xl border border-stone-600 bg-stone-900 text-white placeholder-stone-500 focus:outline-none focus:ring-2 focus:ring-amber-500"
              />
            </div>

            <button
              type="submit"
              className="w-full py-3 bg-amber-700 hover:bg-amber-600 text-white font-semibold text-xs uppercase tracking-wider rounded-xl transition-all shadow-md"
            >
              Ontgrendel Roastery Dashboard
            </button>
          </form>

          <div className="text-center pt-2 border-t border-stone-700">
            <p className="text-[11px] text-stone-500">
              Webowner contact: <span className="text-stone-400">info@maison-milau.be</span>
            </p>
          </div>
        </div>
      </div>
    );
  }

  const currentPeriodStats = statsData?.periods?.[timeFilter] || { ordersCount: 0, kgRoasted: 0 };

  return (
    <div className="min-h-screen text-stone-900 pb-24">
      {/* Top Admin Navigation Banner */}
      <header className="bg-stone-900 text-stone-100 border-b border-stone-800 sticky top-0 z-30 shadow-md">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="p-2.5 bg-amber-900/80 text-amber-300 rounded-xl border border-amber-700/50">
              <Flame className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-xs uppercase tracking-widest text-amber-400 font-semibold">
                  Maison Milau Roastery
                </span>
                <span className="px-2 py-0.5 rounded-full bg-amber-950 text-amber-300 text-[10px] font-bold border border-amber-800">
                  Admin Live
                </span>
              </div>
              <h1 className="text-lg font-bold text-white leading-tight">
                Branderij & Order Management Dashboard
              </h1>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            {/* Live Sync Status & Controls */}
            <div className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-stone-800 border border-stone-700">
              <span className="relative flex h-2 w-2">
                {autoSync ? (
                  <>
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                    <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
                  </>
                ) : (
                  <span className="relative inline-flex rounded-full h-2 w-2 bg-amber-500"></span>
                )}
              </span>
              <span className="text-[11px] font-medium text-stone-300">
                {autoSync ? 'Live Sync (15s)' : 'Sync Gepauzeerd'}
              </span>
              <button
                type="button"
                onClick={() => setAutoSync(!autoSync)}
                className="text-[10px] text-stone-400 hover:text-amber-300 underline ml-1"
                title={autoSync ? 'Pauzeer automatische updates' : 'Hervat automatische updates'}
              >
                {autoSync ? 'Pauzeer' : 'Hervat'}
              </button>
            </div>

            {lastSyncedAt && (
              <span className="hidden lg:inline-block text-[10px] text-stone-400 font-mono">
                Bijgewerkt: {lastSyncedAt.toLocaleTimeString('nl-BE')}
              </span>
            )}

            <a
              href="/api/admin/export/orders.csv"
              download
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-stone-800 hover:bg-stone-700 text-stone-200 border border-stone-700 transition-colors font-semibold"
            >
              <Download className="w-4 h-4 text-emerald-400" />
              <span>Excel Export (.csv)</span>
            </a>
            <button
              onClick={() => fetchAdminData(false)}
              disabled={isLoading}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-amber-900 hover:bg-amber-800 text-white font-semibold transition-colors shadow-xs"
            >
              <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`} />
              <span>Verversen</span>
            </button>
            <button
              onClick={handleAdminLock}
              className="px-3 py-2 rounded-xl bg-stone-800 hover:bg-stone-700 text-stone-400 hover:text-white transition-colors"
            >
              Vergrendel
            </button>
          </div>
        </div>

        {/* Tab Navigation Bar */}
        <div className="max-w-7xl mx-auto px-4 sm:px-6 flex overflow-x-auto no-scrollbar gap-2 pt-2 border-t border-stone-800 text-xs">
          {[
            { id: 'roastery', label: 'Roastery Orders', icon: Flame },
            { id: 'visitors', label: 'Bezoekers', icon: Eye },
            { id: 'promotions', label: 'Promoties & Kortingscodes', icon: Tag },
            { id: 'notifications', label: 'Notificatiecentrum & Activiteiten', icon: Bell },
            { id: 'stock', label: 'Voorraad & Stock Beheer', icon: Layers },
            { id: 'dossiers', label: 'Koffiedossiers', icon: FileText },
            { id: 'orders', label: 'Alle Bestellingen', icon: Package },
            { id: 'customers', label: 'Klanten & Accounts', icon: Users },
            { id: 'emails', label: 'E-mail Notificaties', icon: Mail },
            { id: 'inquiries', label: 'B2B, Events & Afspraken', icon: Calendar },
          ].map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id as any)}
                className={`flex items-center gap-2 px-4 py-3 font-semibold border-b-2 whitespace-nowrap transition-colors ${
                  isActive
                    ? 'border-amber-400 text-amber-400 bg-stone-800/50'
                    : 'border-transparent text-stone-400 hover:text-stone-200'
                }`}
              >
                <Icon className="w-4 h-4" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 pt-5 space-y-5">
        {/* Test Data Cleanup Banner if test records detected */}
        {(testDataStats.testAccountsCount > 0 || testDataStats.testOrdersCount > 0) && (
          <div className="bg-amber-500/10 border border-amber-500/30 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
            <div className="flex items-start gap-3">
              <div className="p-2 bg-amber-500/20 text-amber-800 rounded-xl mt-0.5">
                <AlertTriangle className="w-4 h-4" />
              </div>
              <div>
                <p className="font-bold text-stone-900 text-sm">
                  Testgegevens Gedetecteerd in Productieomgeving
                </p>
                <p className="text-stone-600 mt-0.5">
                  Er zijn nog {testDataStats.testAccountsCount} testaccount(s) en {testDataStats.testOrdersCount} testbestelling(en) aanwezig in de database. Schoon deze op om uitsluitend 100% echte klantdata te tonen.
                </p>
              </div>
            </div>
            <button
              onClick={handleCleanupTestData}
              disabled={isCleaningTestData}
              className="inline-flex items-center justify-center gap-2 px-4 py-2 bg-amber-900 hover:bg-amber-800 text-white font-semibold rounded-xl transition-colors shrink-0 shadow-xs disabled:opacity-50"
            >
              <Trash2 className="w-4 h-4" />
              <span>{isCleaningTestData ? 'Opschonen...' : 'Testdata Nu Opschonen'}</span>
            </button>
          </div>
        )}

        {/* Cleanup confirmation notification */}
        {cleanupFeedback && (
          <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-4 flex items-center justify-between gap-3 text-xs text-emerald-900">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-600" />
              <span className="font-semibold">{cleanupFeedback}</span>
            </div>
            <button
              onClick={() => setCleanupFeedback(null)}
              className="text-stone-400 hover:text-stone-600 text-[11px]"
            >
              Sluiten
            </button>
          </div>
        )}
        {/* Tab: Website Visitor Analytics */}
        {activeTab === 'visitors' && (
          <div className="space-y-5">
            <div className="bg-white rounded-2xl border border-stone-200 p-6 shadow-xs">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-4 border-b border-stone-200">
                <div>
                  <h2 className="text-lg font-bold text-stone-900 flex items-center gap-2">
                    <BarChart3 className="w-5 h-5 text-amber-800" />
                    <span>Websitebezoekers & Paginaweergaven</span>
                  </h2>
                  <p className="text-xs text-stone-500 mt-0.5">
                    Privacyvriendelijke telling zonder trackingcookies (adminbezoeken en bots worden niet meegeteld).
                    {visitorStats?.trackingSince ? ` Actief sinds ${visitorStats.trackingSince}.` : ''}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5 mt-5">
                {[
                  {
                    label: 'Vandaag',
                    uniques: visitorStats?.today.uniqueVisitors ?? 0,
                    views: visitorStats?.today.views ?? 0,
                    highlight: true,
                  },
                  {
                    label: 'Laatste 7 dagen',
                    uniques: visitorStats?.last7Days.uniqueVisitors ?? 0,
                    views: visitorStats?.last7Days.views ?? 0,
                    highlight: false,
                  },
                  {
                    label: 'Laatste 30 dagen',
                    uniques: visitorStats?.last30Days.uniqueVisitors ?? 0,
                    views: visitorStats?.last30Days.views ?? 0,
                    highlight: false,
                  },
                  {
                    label: 'Totaal',
                    uniques: visitorStats?.allTime.uniqueVisitors ?? 0,
                    views: visitorStats?.allTime.views ?? 0,
                    highlight: false,
                  },
                ].map((card) => (
                  <div
                    key={card.label}
                    className={`rounded-2xl p-4 border ${
                      card.highlight
                        ? 'bg-amber-50/70 border-amber-200'
                        : 'bg-stone-50 border-stone-200'
                    }`}
                  >
                    <div className="text-xs font-semibold uppercase tracking-wide text-stone-500">
                      {card.label}
                    </div>
                    <div className="text-3xl font-bold text-stone-900 mt-1.5 tabular-nums">
                      {card.uniques}
                    </div>
                    <div className="text-[11px] text-stone-600 mt-1">
                      unieke bezoekers · <span className="font-semibold">{card.views}</span> weergaven
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
              {/* 14-day Trend Bar Chart */}
              <div className="lg:col-span-2 bg-white rounded-2xl border border-stone-200 p-6 shadow-xs">
                <h3 className="text-sm font-bold text-stone-900 mb-1">Bezoekers per dag (laatste 14 dagen)</h3>
                <p className="text-xs text-stone-500 mb-5">Donkere balk = unieke bezoekers · Lichte balk = totaal paginaweergaven</p>
                {(() => {
                  const trend = visitorStats?.dailyTrend || [];
                  const maxVal = Math.max(1, ...trend.map((d) => Math.max(d.views, d.uniqueVisitors)));
                  return (
                    <div className="grid grid-cols-14 gap-1.5 items-end h-44 pt-4">
                      {trend.map((day) => {
                        const viewsHeight = Math.max(day.views > 0 ? 8 : 2, Math.round((day.views / maxVal) * 100));
                        const uniqueHeight = Math.max(day.uniqueVisitors > 0 ? 8 : 2, Math.round((day.uniqueVisitors / maxVal) * 100));
                        return (
                          <div
                            key={day.date}
                            className="flex flex-col items-center justify-end h-full group"
                            title={`${day.date}: ${day.uniqueVisitors} unieke bezoekers, ${day.views} weergaven`}
                          >
                            <div className="w-full flex items-end justify-center gap-0.5 flex-1">
                              <div
                                className="w-1/2 rounded-t bg-amber-800 group-hover:bg-amber-700 transition-all"
                                style={{ height: `${uniqueHeight}%` }}
                              />
                              <div
                                className="w-1/2 rounded-t bg-amber-200 group-hover:bg-amber-300 transition-all"
                                style={{ height: `${viewsHeight}%` }}
                              />
                            </div>
                            <span className="text-[9px] text-stone-500 mt-1.5 tabular-nums whitespace-nowrap">
                              {day.label}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  );
                })()}
              </div>

              {/* Top Pages */}
              <div className="bg-white rounded-2xl border border-stone-200 p-6 shadow-xs">
                <h3 className="text-sm font-bold text-stone-900 mb-1">Meest bezochte pagina's</h3>
                <p className="text-xs text-stone-500 mb-4">Verdeling van alle gemeten weergaven</p>
                {visitorStats && visitorStats.topPages.length > 0 ? (
                  <div className="space-y-3">
                    {visitorStats.topPages.map((pg) => (
                      <div key={pg.path}>
                        <div className="flex items-center justify-between text-xs mb-1">
                          <span className="font-medium text-stone-800 truncate pr-2">
                            {pg.path === '/' ? '/ (Homepagina)' : pg.path}
                          </span>
                          <span className="text-stone-500 tabular-nums shrink-0">
                            {pg.views} ({pg.share}%)
                          </span>
                        </div>
                        <div className="w-full h-2 bg-stone-100 rounded-full overflow-hidden">
                          <div
                            className="h-full bg-amber-700 rounded-full"
                            style={{ width: `${Math.max(4, pg.share)}%` }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="text-xs text-stone-400 italic py-8 text-center">
                    Nog geen paginabezoeken geregistreerd.
                  </div>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              {/* Traffic Sources (Google Ads, GBP, Organic, Social, Direct) */}
              <div className="bg-white rounded-2xl border border-stone-200 p-6 shadow-xs">
                <h3 className="text-sm font-bold text-stone-900 mb-1">Herkomst van bezoekers</h3>
                <p className="text-xs text-stone-500 mb-4">
                  Unieke dagbezoeken per kanaal (o.a. Google Ads via <code className="text-[11px] bg-stone-100 px-1 rounded">gclid</code>/UTM en Google Bedrijfsprofiel)
                </p>
                {visitorStats?.trafficSources && visitorStats.trafficSources.length > 0 ? (
                  <div className="space-y-3">
                    {visitorStats.trafficSources.map((src) => {
                      const barColor =
                        src.source === 'google_ads'
                          ? 'bg-emerald-600'
                          : src.source === 'google_gbp'
                            ? 'bg-sky-600'
                            : src.source === 'google_organic'
                              ? 'bg-amber-600'
                              : src.source === 'social'
                                ? 'bg-violet-600'
                                : 'bg-stone-500';
                      return (
                        <div key={src.source}>
                          <div className="flex items-center justify-between text-xs mb-1">
                            <span className="font-medium text-stone-800">{src.label}</span>
                            <span className="text-stone-500 tabular-nums shrink-0">
                              {src.visits} ({src.share}%)
                            </span>
                          </div>
                          <div className="w-full h-2 bg-stone-100 rounded-full overflow-hidden">
                            <div
                              className={`h-full rounded-full ${barColor}`}
                              style={{ width: `${Math.max(4, src.share)}%` }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <div className="text-xs text-stone-400 italic py-6 text-center">
                    Nieuwe bezoeken vanuit Google Ads, Google Zoeken en uw Bedrijfsprofiel verschijnen hier automatisch.
                  </div>
                )}
              </div>

              {/* Active Campaigns */}
              <div className="bg-white rounded-2xl border border-stone-200 p-6 shadow-xs">
                <h3 className="text-sm font-bold text-stone-900 mb-1">Campagnes & verwijzingen</h3>
                <p className="text-xs text-stone-500 mb-4">
                  Actieve UTM-campagnes (bijv. uit Google Ads of uw Google Bedrijfsprofiel-link)
                </p>
                {visitorStats?.topCampaigns && visitorStats.topCampaigns.length > 0 ? (
                  <div className="divide-y divide-stone-100">
                    {visitorStats.topCampaigns.map((c) => (
                      <div key={`${c.source}-${c.campaign}`} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                        <div className="min-w-0">
                          <div className="font-semibold text-stone-800 truncate">{c.campaign}</div>
                          <div className="text-[11px] text-stone-500">{c.label}</div>
                        </div>
                        <span className="font-bold text-stone-900 tabular-nums shrink-0 bg-stone-100 px-2.5 py-1 rounded-full">
                          {c.visits}
                        </span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="text-xs text-stone-400 leading-relaxed bg-stone-50 border border-stone-200 rounded-xl p-4">
                    <div className="font-semibold text-stone-700 mb-1">Tip voor uw Google Bedrijfsprofiel</div>
                    Gebruik als websitelink in Google Bedrijfsprofiel:<br />
                    <code className="block mt-1.5 text-[11px] text-amber-900 bg-amber-50 border border-amber-200 rounded px-2 py-1 break-all">
                      https://www.maison-milau.be/?utm_source=gbp&utm_medium=organic&utm_campaign=google-bedrijfsprofiel
                    </code>
                  </div>
                )}
              </div>
            </div>

            {/* IndexNow Instant Search Engine Submission */}
            <div className="bg-white rounded-2xl border border-stone-200 p-6 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <h3 className="text-sm font-bold text-stone-900">IndexNow (Bing, DuckDuckGo, Yahoo &amp; AI-zoekmachines)</h3>
                <p className="text-xs text-stone-500 mt-1 leading-relaxed">
                  Sleutelbestand actief op{' '}
                  <code className="text-[11px] bg-stone-100 px-1.5 py-0.5 rounded text-stone-700">
                    /7c28edeb64804dbca2503f9d7f12f650.txt
                  </code>
                  . Klik na publicatie om alle 12 publieke URL's in één keer in te dienen bij IndexNow.
                </p>
                {indexNowFeedback && (
                  <p className={`text-xs font-medium mt-2 ${indexNowFeedback.ok ? 'text-emerald-700' : 'text-amber-700'}`}>
                    {indexNowFeedback.message}
                  </p>
                )}
              </div>
              <button
                type="button"
                disabled={isSubmittingIndexNow}
                onClick={async () => {
                  setIsSubmittingIndexNow(true);
                  setIndexNowFeedback(null);
                  try {
                    const token = localStorage.getItem('mm_auth_token') || localStorage.getItem('milau_token');
                    const res = await fetch('/api/admin/indexnow/submit', {
                      method: 'POST',
                      headers: token ? { Authorization: `Bearer ${token}` } : {},
                    });
                    const data = await res.json();
                    setIndexNowFeedback({
                      ok: Boolean(data.success),
                      message: data.message || data.error || 'Onbekende reactie van IndexNow.',
                    });
                  } catch {
                    setIndexNowFeedback({ ok: false, message: 'Kon geen verbinding maken met de server.' });
                  } finally {
                    setIsSubmittingIndexNow(false);
                  }
                }}
                className="shrink-0 bg-amber-900 hover:bg-amber-800 disabled:bg-stone-400 text-white px-4 py-2.5 rounded-xl text-xs font-semibold transition-colors cursor-pointer"
              >
                {isSubmittingIndexNow ? 'Indienen...' : "URL's indienen bij IndexNow"}
              </button>
            </div>
          </div>
        )}

        {/* Tab: Promotions & Coupons */}
        {activeTab === 'promotions' && (
          <AdminPromotionsManager />
        )}

        {/* Centralized Admin Notification Center & Activity Feed */}
        {activeTab === 'notifications' && (
          <ActivityNotificationCenter onNavigateTab={(tab) => setActiveTab(tab as any)} />
        )}

        {/* Tab 1: Roastery Orders Management */}
        {activeTab === 'roastery' && (
          <div className="space-y-4">
            {/* Live Period Filter Cards */}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              {[
                { id: 'today', label: 'Vandaag', desc: 'Vandaag te branden' },
                { id: 'thisWeek', label: 'Deze Week', desc: 'Wekelijkse batch' },
                { id: 'thisMonth', label: 'Deze Maand', desc: 'Maandelijkse batch' },
                { id: 'allTime', label: 'Totaal', desc: 'Historisch volume' },
              ].map((p) => {
                const isSelected = timeFilter === p.id;
                const pData = statsData?.periods?.[p.id] || { ordersCount: 0, kgRoasted: 0 };
                return (
                  <button
                    key={p.id}
                    onClick={() => setTimeFilter(p.id as any)}
                    className={`p-4 rounded-2xl border text-left transition-all ${
                      isSelected
                        ? 'bg-stone-900 text-white border-amber-600 shadow-md ring-2 ring-amber-600'
                        : 'bg-white text-stone-800 border-stone-200 hover:bg-stone-50'
                    }`}
                  >
                    <div className="text-xs font-semibold text-stone-500">{p.label}</div>
                    <div className="text-2xl font-black mt-1">
                      {pData.kgRoasted || pData.totalKg || 0}{' '}
                      <span className="text-sm font-normal">kg bonen</span>
                    </div>
                    <div className="text-[11px] text-stone-400 mt-0.5">
                      {pData.ordersCount} actieve bestellingen
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Orders Processing Queue */}
            <div className="bg-white rounded-2xl border border-stone-200 p-6 shadow-xs space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-stone-200">
                <div>
                  <h2 className="text-lg font-bold text-stone-900">Roastery Productielijst & Batchverwerking</h2>
                  <p className="text-xs text-stone-500">
                    Filter: {timeFilter} · Pas de rooster- en verpakkingsstatus direct aan
                  </p>
                </div>
                <a
                  href="/api/admin/export/orders.csv"
                  download
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-600 text-white text-xs font-semibold uppercase tracking-wider transition-colors shadow-xs self-start"
                >
                  <Download className="w-4 h-4" />
                  <span>Download Roasting Sheet (Excel)</span>
                </a>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="bg-stone-50 text-stone-600 uppercase font-semibold tracking-wider text-[10px]">
                    <tr>
                      <th className="p-3">Order</th>
                      <th className="p-3">Klant & Type</th>
                      <th className="p-3">Koffies & Maalgraad</th>
                      <th className="p-3">Totaal</th>
                      <th className="p-3">Roastery Status</th>
                      <th className="p-3">Actie</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-100">
                    {orders.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="p-8 text-center text-stone-400">
                          Geen actieve bestellingen gevonden.
                        </td>
                      </tr>
                    ) : (
                      orders.map((order) => (
                        <tr key={order.id} className="hover:bg-stone-50 transition-colors">
                          <td className="p-3 font-mono font-bold text-stone-900">
                            {order.orderNumber}
                            <div className="text-[10px] font-sans text-stone-400 font-normal">
                              {order.createdAt.slice(0, 10)}
                            </div>
                          </td>
                          <td className="p-3">
                            <div className="font-semibold text-stone-900">{order.customerName}</div>
                            <div className="text-[11px] text-stone-500">{order.customerEmail}</div>
                            <span className="inline-block mt-0.5 px-2 py-0.5 text-[9px] font-bold rounded-full bg-stone-100 text-stone-700">
                              {order.customerType === 'professioneel' ? 'B2B Horeca/Kantoor' : 'Particulier'}
                            </span>
                          </td>
                          <td className="p-3">
                            <ul className="space-y-1">
                              {(order.items || []).map((it, idx) => (
                                <li key={idx} className="flex flex-col text-xs">
                                  <div className="flex items-center gap-1.5">
                                    <Coffee className="w-3.5 h-3.5 text-amber-900 shrink-0" />
                                    <span className="font-medium text-stone-900">
                                      {it.quantity}x {it.productName}
                                    </span>
                                    <span className="text-[10px] text-stone-500">
                                      {it.selectedColor ? `(${it.selectedColor}, ${it.selectedSize || 'L'})` : `(${it.variantWeight}, ${formatGrindSetting(it.grindOption)})`}
                                    </span>
                                  </div>
                                  {it.selectedBeans && it.selectedBeans.length > 0 && (
                                    <div className="text-[10px] text-amber-800 ml-5 font-mono">
                                      ↳ Bonen: {it.selectedBeans.join(', ')}
                                    </div>
                                  )}
                                </li>
                              ))}
                            </ul>
                          </td>
                          <td className="p-3 font-semibold text-stone-900">
                            €{order.total?.toFixed(2)}
                            <div className="text-[10px] text-emerald-600 font-normal">
                              {order.status === 'payment_successful' ? 'Betaald (Mollie)' : order.status}
                            </div>
                          </td>
                          <td className="p-3">
                            <span
                              className={`px-2.5 py-1 rounded-full font-bold text-[10px] ${
                                (order as any).roasteryStatus === 'verzonden'
                                  ? 'bg-emerald-100 text-emerald-800'
                                  : (order as any).roasteryStatus === 'gebrand'
                                  ? 'bg-amber-100 text-amber-800'
                                  : 'bg-stone-200 text-stone-800'
                              }`}
                            >
                              {(order as any).roasteryStatus || 'In brandplanning'}
                            </span>
                          </td>
                          <td className="p-3">
                            <div className="flex items-center gap-2">
                              <select
                                value={(order as any).roasteryStatus || 'In brandplanning'}
                                onChange={(e) => handleUpdateOrderStatus(order.id, e.target.value)}
                                disabled={updatingOrderId === order.id}
                                className="text-[11px] p-1.5 rounded-lg border border-stone-300 bg-white focus:ring-1 focus:ring-amber-900"
                              >
                                <option value="In brandplanning">In brandplanning</option>
                                <option value="gebrand">Gebrand & Verpakt</option>
                                <option value="verzonden">Onderweg / Verzonden</option>
                                <option value="afgehaald">Afgehaald Atelier</option>
                              </select>
                              <PrintReceiptButton order={order} />
                            </div>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* Alle Bestellingen */}
        {activeTab === 'orders' && (
          <div className="bg-white rounded-2xl border border-stone-200 p-6 shadow-xs space-y-4">
            <div className="flex justify-between items-center">
              <h2 className="text-lg font-bold text-stone-900">Alle Bestellingen ({orders.length})</h2>
              <a
                href="/api/admin/export/orders.csv"
                download
                className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-stone-100 hover:bg-stone-200 text-stone-700 text-xs font-semibold rounded-lg transition-colors"
              >
                <Download className="w-4 h-4 text-emerald-600" />
                <span>Exporteer naar Excel</span>
              </a>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-stone-50 text-stone-600 uppercase font-semibold tracking-wider text-[10px]">
                  <tr>
                    <th className="p-3">Order #</th>
                    <th className="p-3">Klant</th>
                    <th className="p-3">Leveringsadres / Methode</th>
                    <th className="p-3">Bedrag</th>
                    <th className="p-3">Mollie Betaalstatus</th>
                    <th className="p-3">Factuur</th>
                    <th className="p-3 text-center">Bon-Etiket</th>
                    <th className="p-3 text-right">Acties</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100">
                  {orders.map((o) => (
                    <tr key={o.id} className="hover:bg-stone-50">
                      <td className="p-3 font-mono font-bold">{o.orderNumber}</td>
                      <td className="p-3">
                        <div className="font-semibold">{o.customerName}</div>
                        <div className="text-[11px] text-stone-500">{o.customerEmail}</div>
                      </td>
                      <td className="p-3 text-[11px] text-stone-600">
                        {o.shippingAddress?.street}, {o.shippingAddress?.city}
                      </td>
                      <td className="p-3 font-bold text-stone-900">€{o.total?.toFixed(2)}</td>
                      <td className="p-3">
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800">
                          {o.status}
                        </span>
                      </td>
                      <td className="p-3">
                        <div className="font-mono font-bold text-stone-900">{o.invoiceId || o.invoiceNumber || 'INV-2026'}</div>
                        <div className="flex items-center gap-2 mt-1">
                          <a
                            href={`/api/invoices/${o.invoiceId || o.invoiceNumber || o.id}/pdf`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-900 hover:text-amber-700 hover:underline"
                            title="Bekijk officiële PDF factuur in browser"
                          >
                            <FileText className="w-3.5 h-3.5" />
                            <span>PDF</span>
                          </a>
                          <span className="text-stone-300">·</span>
                          <a
                            href={`/api/invoices/${o.invoiceId || o.invoiceNumber || o.id}/pdf?download=1`}
                            className="inline-flex items-center gap-1 text-[11px] font-semibold text-stone-600 hover:text-stone-900 hover:underline"
                            title="Download PDF factuur"
                          >
                            <Download className="w-3.5 h-3.5" />
                            <span>Download</span>
                          </a>
                        </div>
                      </td>
                      <td className="p-3 text-center">
                        <PrintReceiptButton order={o} />
                      </td>
                      <td className="p-3 text-right">
                        <button
                          onClick={() => handleDeleteOrder(o.id, o.orderNumber)}
                          disabled={deletingOrderId === o.id}
                          className="p-1.5 text-stone-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors inline-flex items-center"
                          title="Bestelling definitief verwijderen"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Tab 4: Klanten & Accounts */}
        {activeTab === 'customers' && (
          <div className="bg-white rounded-2xl border border-stone-200 p-6 shadow-xs space-y-4">
            <h2 className="text-lg font-bold text-stone-900">Geregistreerde Klanten & Accounts ({users.length})</h2>
            <p className="text-xs text-stone-500">
              Overzicht van alle geregistreerde consumenten en zakelijke accounts.
            </p>

            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-stone-50 text-stone-600 uppercase font-semibold tracking-wider text-[10px]">
                  <tr>
                    <th className="p-3">Klantnaam</th>
                    <th className="p-3">E-mail</th>
                    <th className="p-3">Type</th>
                    <th className="p-3">Bedrijf / BTW</th>
                    <th className="p-3">Loyalty Punten</th>
                    <th className="p-3">Geregistreerd op</th>
                    <th className="p-3 text-right">Acties</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100">
                  {users.map((u) => (
                    <tr key={u.id} className="hover:bg-stone-50">
                      <td className="p-3 font-semibold text-stone-900">{u.name}</td>
                      <td className="p-3 text-stone-600">{u.email}</td>
                      <td className="p-3">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                            u.role === 'store_admin' || u.role === 'admin'
                              ? 'bg-purple-100 text-purple-900 border border-purple-200'
                              : u.accountType === 'professioneel' || u.role === 'b2b' || u.b2bRole === 'b2b'
                              ? 'bg-amber-100 text-amber-900 border border-amber-200'
                              : 'bg-stone-100 text-stone-700'
                          }`}>
                            {u.role === 'store_admin' || u.role === 'admin' ? 'Beheerder' : u.accountType === 'professioneel' || u.role === 'b2b' ? 'B2B Zakelijk' : 'B2C Particulier'}
                          </span>
                          <span className={`px-1.5 py-0.5 rounded text-[9px] font-medium ${
                            u.isEmailVerified ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' : 'bg-amber-50 text-amber-700 border border-amber-200'
                          }`}>
                            {u.isEmailVerified ? 'Geverifieerd' : 'Wacht op verificatie'}
                          </span>
                        </div>
                      </td>
                      <td className="p-3 text-[11px] text-stone-500">
                        {u.companyName ? `${u.companyName} (${u.vatNumber})` : '—'}
                      </td>
                      <td className="p-3 font-bold text-amber-900">{u.loyaltyPoints || 0} pts</td>
                      <td className="p-3 text-stone-400">{u.createdAt?.slice(0, 10)}</td>
                      <td className="p-3 text-right">
                        {u.role === 'store_admin' || u.role === 'admin' ? (
                          <span className="text-[10px] text-stone-400 italic">Systeem</span>
                        ) : (
                          <button
                            onClick={() => handleDeleteUser(u.id, u.email)}
                            disabled={deletingUserId === u.id}
                            className="p-1.5 text-stone-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors inline-flex items-center"
                            title="Account definitief verwijderen"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Tab 5: E-mail Notificaties Log */}
        {activeTab === 'emails' && (
          <div className="bg-white rounded-2xl border border-stone-200 p-6 shadow-xs space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-stone-200">
              <div>
                <h2 className="text-lg font-bold text-stone-900">E-mail Notificaties & Auto-Replies ({emails.length})</h2>
                <p className="text-xs text-stone-500">
                  Alle admin-meldingen naar <span className="font-semibold text-stone-800">{emailConfig?.adminEmail || 'info@maison-milau.be'}</span>{' '}
                  met CC naar <span className="font-semibold text-stone-800">{emailConfig?.adminCc?.join(', ') || 'michiels.laurent@yahoo.com'}</span>.
                </p>
              </div>
              <button
                type="button"
                disabled={isSendingTestEmail}
                onClick={async () => {
                  setIsSendingTestEmail(true);
                  setTestEmailFeedback(null);
                  try {
                    const token = localStorage.getItem('mm_auth_token') || localStorage.getItem('milau_token');
                    const res = await fetch('/api/admin/emails/test', {
                      method: 'POST',
                      headers: {
                        'Content-Type': 'application/json',
                        ...(token ? { Authorization: `Bearer ${token}` } : {}),
                      },
                      body: JSON.stringify({}),
                    });
                    const data = await res.json();
                    if (res.ok && data.success) {
                      setTestEmailFeedback({ ok: true, message: data.message });
                    } else {
                      setTestEmailFeedback({ ok: false, message: data.error || 'Test e-mail mislukt.' });
                    }
                    await fetchAdminData(true);
                  } catch (err: any) {
                    setTestEmailFeedback({ ok: false, message: err?.message || 'Verbindingsfout bij versturen test e-mail.' });
                  } finally {
                    setIsSendingTestEmail(false);
                  }
                }}
                className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-amber-900 hover:bg-amber-800 disabled:bg-stone-400 text-white text-xs font-semibold shrink-0 transition-colors"
              >
                <Mail className="w-3.5 h-3.5" />
                <span>{isSendingTestEmail ? 'Test verzenden...' : 'Test E-mail Versturen'}</span>
              </button>
            </div>

            {emailConfig && (
              <div
                className={`p-3.5 rounded-xl border text-xs flex items-start gap-2.5 ${
                  emailConfig.configured && !emailConfig.smtpPassWarning && (!emailConfig.resendFromDomainBlocked || emailConfig.smtpConfigured)
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-950'
                    : 'bg-amber-50 border-amber-300 text-amber-950'
                }`}
              >
                {emailConfig.configured && !emailConfig.smtpPassWarning && (!emailConfig.resendFromDomainBlocked || emailConfig.smtpConfigured) ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                ) : (
                  <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                )}
                <div className="space-y-0.5">
                  <div className="font-semibold">
                    {emailConfig.configured
                      ? `Live e-mailprovider actief: ${emailConfig.provider}`
                      : 'Geen live e-mailprovider geconfigureerd'}
                  </div>
                  <div className="text-[11px] opacity-90">
                    {emailConfig.configured
                      ? `Admin: ${emailConfig.adminEmail} · CC: ${emailConfig.adminCc?.join(', ') || 'geen'}${emailConfig.smtpUserMasked ? ` · SMTP: ${emailConfig.smtpUserMasked}` : ''}`
                      : emailConfig.missingMessage}
                  </div>
                  {emailConfig.smtpPassWarning && (
                    <div className="text-[11px] font-medium text-amber-900 pt-1">
                      {emailConfig.smtpPassWarning}
                    </div>
                  )}
                  {emailConfig.resendFromWarning && (
                    <div className="text-[11px] text-amber-800 pt-1">
                      {emailConfig.resendFromWarning}
                    </div>
                  )}
                </div>
              </div>
            )}

            {testEmailFeedback && (
              <div
                className={`p-3 rounded-xl border text-xs font-medium ${
                  testEmailFeedback.ok
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                    : 'bg-rose-50 border-rose-200 text-rose-900'
                }`}
              >
                {testEmailFeedback.message}
              </div>
            )}

            <div className="space-y-3">
              {emails.length === 0 ? (
                <div className="p-8 text-center text-stone-400 text-xs">
                  Nog geen verzonden notificaties in deze sessie.
                </div>
              ) : (
                emails.map((eml) => (
                  <div key={eml.id} className="p-4 rounded-xl border border-stone-200 bg-stone-50/50 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <Mail className="w-4 h-4 text-amber-900" />
                        <span className="font-bold text-stone-900 text-xs">{eml.subject}</span>
                      </div>
                      <span className="text-[10px] text-stone-400">
                        {new Date(eml.sentAt).toLocaleString('nl-BE')}
                      </span>
                    </div>

                    <div className="flex flex-wrap gap-4 text-[11px] text-stone-600">
                      <div>
                        <span className="font-semibold">Ontvanger:</span>{' '}
                        <span className="font-mono text-amber-950">{eml.recipient}</span>
                      </div>
                      {eml.cc && (
                        <div>
                          <span className="font-semibold">CC:</span>{' '}
                          <span className="font-mono text-amber-950">{eml.cc}</span>
                        </div>
                      )}
                      <div>
                        <span className="font-semibold">Type:</span> {eml.type}
                      </div>
                      {eml.status && (
                        <div>
                          <span className="font-semibold">Status:</span>{' '}
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                              eml.status === 'sent'
                                ? 'bg-emerald-100 text-emerald-800'
                                : eml.status === 'failed'
                                ? 'bg-rose-100 text-rose-800'
                                : 'bg-amber-100 text-amber-800'
                            }`}
                          >
                            {eml.status.toUpperCase()}
                          </span>
                        </div>
                      )}
                      {eml.previewUrl && (
                        <div>
                          <a
                            href={eml.previewUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-amber-800 hover:text-amber-950 underline font-semibold text-[11px]"
                          >
                            Bekijk Ethereal Preview ↗
                          </a>
                        </div>
                      )}
                    </div>

                    {eml.error && (
                      <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-900 text-[11px] font-medium">
                        Foutmelding: {eml.error}
                      </div>
                    )}

                    <div className="p-2.5 rounded-lg bg-white border border-stone-200 font-mono text-[11px] text-stone-700 whitespace-pre-line leading-relaxed">
                      {eml.text || eml.body}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {/* Tab 6: B2B, Events & Afspraken */}
        {activeTab === 'inquiries' && (
          <div className="space-y-6">
            {/* B2B Quotes */}
            <div className="bg-white rounded-2xl border border-stone-200 p-6 shadow-xs space-y-4">
              <h2 className="text-lg font-bold text-stone-900">B2B Aanvragen ({b2bQuotes.length})</h2>
              <div className="space-y-3">
                {b2bQuotes.map((q) => (
                  <div key={q.id} className="p-4 rounded-xl border border-stone-200 bg-stone-50 space-y-1.5 text-xs">
                    <div className="flex justify-between font-bold text-stone-900">
                      <span>{q.companyName} ({q.contactPerson})</span>
                      <span className="text-amber-900">~{q.monthlyVolumeKg} kg / mnd</span>
                    </div>
                    <div className="text-stone-600 flex gap-4">
                      <span>E-mail: {q.email}</span>
                      <span>Tel: {q.phone}</span>
                      <span>Sector: {q.sector}</span>
                    </div>
                    <div className="text-[11px] text-stone-500">
                      Behoefte: {q.machineNeed}
                    </div>
                    {q.notes && <div className="text-[11px] italic text-stone-600">"{q.notes}"</div>}
                  </div>
                ))}
              </div>
            </div>

            {/* Atelier Appointments */}
            <div className="bg-white rounded-2xl border border-stone-200 p-6 shadow-xs space-y-4">
              <h2 className="text-lg font-bold text-stone-900">Atelier Afspraken & Proeverijen ({appointments.length})</h2>
              <div className="space-y-3">
                {appointments.map((apt) => (
                  <div key={apt.id} className="p-4 rounded-xl border border-stone-200 bg-stone-50 space-y-1 text-xs">
                    <div className="flex justify-between font-bold text-stone-900">
                      <span>{apt.customerName}</span>
                      <span className="text-emerald-700">{apt.date} · {apt.timeSlot}</span>
                    </div>
                    <div className="text-stone-600">
                      Type: {apt.type} · E-mail: {apt.email} · Tel: {apt.phone}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* Tab: Central Stock & Roastery Management Console */}
        {activeTab === 'stock' && (
          <div className="space-y-5">
            {/* Roastery Management Sub-Navigation & Quick Action Bar */}
            <div className="bg-stone-900 text-white rounded-2xl p-4 sm:p-5 border border-stone-800 shadow-md flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div>
                <div className="flex items-center gap-2 text-amber-400 font-bold text-xs uppercase tracking-wider">
                  <Flame className="w-4 h-4 text-amber-500" />
                  <span>Geïntegreerd Branderijsysteem · Single Source of Truth</span>
                </div>
                <h2 className="text-lg font-bold text-white mt-1">
                  Voorraad, Recepten, Capaciteit & Beschikbaarheid
                </h2>
                <p className="text-xs text-stone-400 mt-0.5">
                  Verbindt groene bonen per herkomst, blendrecepten, gebrande voorraad en actuele webshopstatussen.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    setRoastModalBlendId('blend-budget');
                    setIsRoastModalOpen(true);
                  }}
                  className="px-4 py-2.5 rounded-xl bg-amber-600 hover:bg-amber-500 text-white font-bold text-xs transition-colors flex items-center gap-2 shadow-sm cursor-pointer"
                >
                  <Flame className="w-4 h-4 text-amber-200" />
                  <span>Brandbatch Registreren</span>
                </button>
              </div>
            </div>

            {/* Sub-tab Pills */}
            <div className="flex flex-wrap items-center gap-2 border-b border-stone-200 pb-3">
              {[
                {
                  id: 'products',
                  label: 'Eindproducten & 4 Statussen',
                  icon: Layers,
                  desc: 'Beschikbaar, Lage Voorraad, Binnenkort, Niet Beschikbaar',
                },
                {
                  id: 'green',
                  label: 'Groene Koffie per Herkomst',
                  icon: Wheat,
                  desc: 'Ruwe bonen, gereserveerd & inkomend',
                },
                {
                  id: 'capacities',
                  label: 'Blend Recepten & Capaciteit (Knelpunten)',
                  icon: Scale,
                  desc: 'Berekende brandcapaciteit & knelpunten',
                },
              ].map((sub) => {
                const Icon = sub.icon;
                const isActive = stockSubTab === sub.id;
                return (
                  <button
                    key={sub.id}
                    type="button"
                    onClick={() => setStockSubTab(sub.id as any)}
                    className={`px-4 py-2.5 rounded-xl text-xs font-bold transition-all flex items-center gap-2 cursor-pointer ${
                      isActive
                        ? 'bg-amber-900 text-white shadow-sm ring-1 ring-amber-800'
                        : 'bg-white text-stone-600 hover:text-stone-900 border border-stone-200 hover:bg-stone-50'
                    }`}
                  >
                    <Icon className={`w-4 h-4 ${isActive ? 'text-amber-300' : 'text-stone-500'}`} />
                    <span>{sub.label}</span>
                  </button>
                );
              })}
            </div>

            {/* Sub-Tab Views */}
            {stockSubTab === 'products' && (
              <ProductAvailabilityTable
                onOpenRoastModal={(blendId) => {
                  setRoastModalBlendId(blendId);
                  setIsRoastModalOpen(true);
                }}
              />
            )}

            {stockSubTab === 'green' && <GreenCoffeeManagement />}

            {stockSubTab === 'capacities' && (
              <BlendCapacityView
                onOpenRoastModal={(blendId) => {
                  setRoastModalBlendId(blendId);
                  setIsRoastModalOpen(true);
                }}
              />
            )}
          </div>
        )}

        {/* Tab: Centralized Coffee Dossier Management (Single Source of Truth) */}
        {activeTab === 'dossiers' && (
          <CoffeeDossiersManagement
            onOpenPublicDossier={(dossierId) => {
              navigate(`/koffie-ontdekken?dossier=${dossierId}`);
            }}
          />
        )}
      </main>

      {/* Roasting Batch Registration Modal */}
      <RoastBatchModal
        isOpen={isRoastModalOpen}
        onClose={() => setIsRoastModalOpen(false)}
        initialBlendId={roastModalBlendId}
      />
    </div>
  );
};
