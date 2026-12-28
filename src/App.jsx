import React, { useState, useEffect, useCallback } from 'react';
import { 
  DashboardIcon, 
  BoxStockIcon, 
  InvoiceIcon, 
  UsersIcon,
  CheckIcon,
  ChevronDownIcon
} from './components/Icons';
import { DashboardView } from './components/DashboardView';
import { StockRegisterView } from './components/StockRegisterView';
import { InvoicesView } from './components/InvoicesView';
import { StaffView } from './components/StaffView';
import { StaffDetailModal } from './components/StaffDetailModal';
import { ProfilePopover } from './components/ProfilePopover';
import { NewSaleModal } from './components/NewSaleModal';
import { ExportReportModal } from './components/ExportReportModal';
import { LogoutModal } from './components/LogoutModal';
import { LoginView } from './components/LoginView';
import { perfumeCatalog } from './data/mockData';
import {
  clearAuthTokens,
  getRefreshToken,
  isJwtExpired,
  forceLogout,
  fetchFullUserProfile,
  fetchDashboardData,
  apiFetch,
  API_ENDPOINTS
} from './config/api';
import {
  createEmptyDashboardState,
  getDateRangeForPreset,
  mapDashboardApiResponse,
  normalizeDashboardInvoice
} from './utils/dashboardMapper';
import logoImg from './assets/logo.png';

export default function App() {
  // Authentication state (automatically checks if refresh token is expired on app load)
  const [currentUser, setCurrentUser] = useState(() => {
    try {
      const saved = localStorage.getItem('aurelia_pos_user');
      if (saved && saved !== 'null' && saved !== 'logged_out') {
        const user = JSON.parse(saved);
        const refreshToken =
          user?.refreshToken ||
          user?.refresh_token ||
          localStorage.getItem('pos_refresh_token');

        // If refresh token exists and is expired, auto logout immediately
        if (refreshToken && isJwtExpired(refreshToken)) {
          clearAuthTokens();
          return null;
        }
        return user;
      }
      return null;
    } catch {
      return null;
    }
  });

  const [sessionExpiredReason, setSessionExpiredReason] = useState(null);
  const [currentNav, setCurrentNav] = useState('dashboard');
  const [dashboardTimeRange, setDashboardTimeRange] = useState('This month');
  const [dashboardCustomRange, setDashboardCustomRange] = useState(() =>
    getDateRangeForPreset('This month')
  );
  const [dashboardData, setDashboardData] = useState(() =>
    createEmptyDashboardState(getDateRangeForPreset('This month'), 'This month')
  );
  const [dashboardLoading, setDashboardLoading] = useState(false);
  const [dashboardError, setDashboardError] = useState(null);
  const [invoicesList, setInvoicesList] = useState([]);
  const [catalog, setCatalog] = useState(perfumeCatalog);
  
  // Modals state
  const [isSaleModalOpen, setIsSaleModalOpen] = useState(false);
  const [isExportModalOpen, setIsExportModalOpen] = useState(false);
  const [isLogoutModalOpen, setIsLogoutModalOpen] = useState(false);
  const [isProfilePopoverOpen, setIsProfilePopoverOpen] = useState(false);
  const [profileAnchorRect, setProfileAnchorRect] = useState(null);
  const [isProfileModalOpen, setIsProfileModalOpen] = useState(false);
  const [openPasswordDirectly, setOpenPasswordDirectly] = useState(false);

  // Sidebar compact (icon-only) & adjustable width state
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(() => {
    try {
      return localStorage.getItem('prestige_sidebar_collapsed') === 'true';
    } catch {
      return false;
    }
  });
  const [sidebarWidth, setSidebarWidth] = useState(() => {
    try {
      const saved = parseInt(localStorage.getItem('prestige_sidebar_width'), 10);
      if (!Number.isNaN(saved) && saved >= 200 && saved <= 340) {
        return saved;
      }
      return 250;
    } catch {
      return 250;
    }
  });
  const [isResizingSidebar, setIsResizingSidebar] = useState(false);

  const toggleSidebarCollapsed = useCallback(() => {
    setIsProfilePopoverOpen(false);
    setIsSidebarCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('prestige_sidebar_collapsed', String(next));
      } catch {
        // ignore storage errors
      }
      return next;
    });
  }, []);

  const handleBrandClick = useCallback(() => {
    if (typeof window !== 'undefined' && window.innerWidth > 768) {
      toggleSidebarCollapsed();
    } else {
      setCurrentNav('dashboard');
    }
  }, [toggleSidebarCollapsed]);

  const handleSidebarResizeStart = useCallback((e) => {
    e.preventDefault();
    setIsResizingSidebar(true);
    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';

    const handleMouseMove = (moveEvent) => {
      if (moveEvent.clientX < 140) {
        setIsSidebarCollapsed(true);
      } else {
        setIsSidebarCollapsed(false);
        const clampedWidth = Math.min(340, Math.max(200, moveEvent.clientX));
        setSidebarWidth(clampedWidth);
      }
    };

    const handleMouseUp = (upEvent) => {
      setIsResizingSidebar(false);
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
      const collapsed = upEvent.clientX < 140;
      try {
        localStorage.setItem('prestige_sidebar_collapsed', String(collapsed));
        if (!collapsed) {
          const finalWidth = Math.min(340, Math.max(200, upEvent.clientX));
          localStorage.setItem('prestige_sidebar_width', String(finalWidth));
        }
      } catch {
        // ignore storage errors
      }
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };

    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);
  }, []);

  // Sync full user profile info (Name, Email, User ID, Role, Initials) from backend
  const handleUserProfileSynced = React.useCallback((updatedData) => {
    if (!updatedData) return;
    setCurrentUser((prev) => {
      if (!prev) return prev;
      const nextUser = { ...prev, ...updatedData };
      try {
        const saved = localStorage.getItem('aurelia_pos_user');
        if (saved && saved !== 'null' && saved !== 'logged_out') {
          localStorage.setItem('aurelia_pos_user', JSON.stringify(nextUser));
        }
      } catch {
        // ignore storage errors
      }
      return nextUser;
    });
  }, []);

  useEffect(() => {
    if (!currentUser) return;
    let active = true;
    fetchFullUserProfile(currentUser).then((fullData) => {
      if (active && fullData) {
        handleUserProfileSynced(fullData);
      }
    });
    return () => {
      active = false;
    };
  }, [currentUser?.userid]);

  const handleToggleProfilePopover = (e) => {
    const rect = e.currentTarget.getBoundingClientRect();
    setProfileAnchorRect(rect);
    setIsProfilePopoverOpen((prev) => !prev);
  };
  
  // Toast notifications
  const [toastMessage, setToastMessage] = useState(null);

  const showToast = (message) => {
    setToastMessage(message);
    setTimeout(() => {
      setToastMessage(null);
    }, 3800);
  };

  // Sync user state on token refresh or session expiration
  useEffect(() => {
    const handleTokenReissued = (event) => {
      const newToken = event.detail?.accessToken;
      if (newToken) {
        setCurrentUser(prev => {
          if (!prev) return prev;
          return {
            ...prev,
            accessToken: newToken,
            access_token: newToken
          };
        });
      }
    };

    // Auto logout and show login page when session/refresh token expires
    const handleSessionExpired = (event) => {
      setIsLogoutModalOpen(false);
      setIsSaleModalOpen(false);
      setIsExportModalOpen(false);
      setIsProfilePopoverOpen(false);
      setIsProfileModalOpen(false);
      clearAuthTokens();
      setCurrentUser(null);
      setCurrentNav('dashboard');
      const reason = event.detail?.error || 'Your refresh token has expired. Please sign in again.';
      setSessionExpiredReason(reason);
      showToast(reason);
    };

    window.addEventListener('pos:token-reissued', handleTokenReissued);
    window.addEventListener('pos:session-expired', handleSessionExpired);

    // Background interval check for refresh token expiration (every 15 seconds)
    const expiryInterval = setInterval(() => {
      const currentRefresh = getRefreshToken();
      if (currentRefresh && isJwtExpired(currentRefresh)) {
        forceLogout('Your refresh token has expired. Please sign in again.');
      }
    }, 15000);

    return () => {
      clearInterval(expiryInterval);
      window.removeEventListener('pos:token-reissued', handleTokenReissued);
      window.removeEventListener('pos:session-expired', handleSessionExpired);
    };
  }, []);

  // Fetch real perfumes from backend API if available
  const fetchPerfumesList = useCallback(async () => {
    try {
      const res = await apiFetch(API_ENDPOINTS.PERFUMES, { method: 'GET' });
      if (res.ok) {
        const json = await res.json().catch(() => ({}));
        const rawList = Array.isArray(json.data) ? json.data : (Array.isArray(json) ? json : null);
        if (rawList && rawList.length > 0) {
          const normalized = rawList.map((item) => ({
            id: item.perfume_id || item.id || item.syskey || `perf-${item.code || item.sku || Date.now()}`,
            perfume_id: item.perfume_id || item.id || item.syskey || '',
            syskey: item.syskey || '',
            name: item.name || 'Unnamed Fragrance',
            brand: item.brand || item.brand_name || '',
            brand_syskey: item.brand_syskey || '',
            concentration: item.concentration || item.type || 'EDP',
            type: item.type || item.concentration || 'EDP',
            size: item.size || (item.size_ml ? `${item.size_ml} ml` : '100 ml'),
            size_ml: item.size_ml || (item.size ? parseInt(item.size, 10) : 100),
            sku: item.sku || item.code || '',
            code: item.code || item.sku || '',
            originalPrice: item.originalPrice !== undefined ? Number(item.originalPrice) : (item.original_price !== undefined ? Number(item.original_price) : 0),
            price: Number(item.price ?? item.sell_price ?? 0),
            sell_price: Number(item.sell_price ?? item.price ?? 0),
            stock: Number(item.stock ?? item.qty ?? 0),
            qty: Number(item.qty ?? item.stock ?? 0),
            reorderLevel: Number(item.reorderLevel ?? item.reorder_level ?? 6),
            category: item.category || 'Fragrance',
            gender: item.gender || 'Unisex',
            status: item.status || 'Active',
            imageUrl: item.image_url || item.image || item.imageUrl || item.photo_url || '',
            image_url: item.image_url || item.image || item.imageUrl || item.photo_url || '',
            notes: item.notes || '',
            hasDecant: Boolean(item.hasDecant || item.has_decant || item.open_bottle || item.openBottle || (item.decant_prices && item.decant_prices.length > 0) || (item.decantPrices && item.decantPrices.length > 0)),
            openBottle: item.openBottle || item.open_bottle || null,
            balance_ml: item.balance_ml ?? item.balance ?? item.openBottle?.balance_ml ?? item.open_bottle?.balance_ml ?? null,
            decantPrices: item.decantPrices || item.decant_prices || []
          }));
          setCatalog(normalized);
        }
      }
    } catch (err) {
      console.warn('Could not fetch perfumes from API:', err);
    }
  }, []);

  // Fetch real invoices from backend API
  const fetchInvoicesList = useCallback(async () => {
    try {
      const res = await apiFetch(API_ENDPOINTS.INVOICES, { method: 'GET' });
      if (res.ok) {
        const json = await res.json().catch(() => ({}));
        const rawList = Array.isArray(json.data) ? json.data : (Array.isArray(json) ? json : []);
        const normalized = rawList.map((inv, idx) => normalizeDashboardInvoice(inv, idx));
        setInvoicesList(normalized);
      }
    } catch (err) {
      console.warn('Could not fetch invoices from API:', err);
    }
  }, []);

  // Fetch dashboard report from POST /api/dashboard
  const fetchDashboardReport = useCallback(
    async (rangePreset = dashboardTimeRange, customRange = dashboardCustomRange) => {
      const requestedRange = getDateRangeForPreset(rangePreset, customRange);
      setDashboardLoading(true);
      setDashboardError(null);
      try {
        const res = await fetchDashboardData(requestedRange);
        const json = await res.json().catch(() => ({}));
        if (res.ok && json?.success !== false) {
          const mapped = mapDashboardApiResponse(json, requestedRange, rangePreset);
          setDashboardData(mapped);
        } else {
          setDashboardError(json?.message || json?.error || 'Unable to load dashboard data.');
        }
      } catch (err) {
        console.warn('Could not fetch dashboard data from API:', err);
        setDashboardError(err?.message || 'Network error loading dashboard data.');
      } finally {
        setDashboardLoading(false);
      }
    },
    [dashboardTimeRange, dashboardCustomRange]
  );

  useEffect(() => {
    if (currentUser) {
      fetchPerfumesList();
      fetchInvoicesList();
    }
  }, [currentUser, fetchPerfumesList, fetchInvoicesList]);

  useEffect(() => {
    if (currentUser) {
      fetchDashboardReport(dashboardTimeRange, dashboardCustomRange);
    }
  }, [currentUser, dashboardTimeRange, dashboardCustomRange, fetchDashboardReport]);

  const handleDashboardTimeRangeChange = useCallback((nextRange) => {
    setDashboardTimeRange(nextRange);
    if (nextRange !== 'Custom') {
      setDashboardCustomRange(getDateRangeForPreset(nextRange));
    }
  }, []);

  const handleDashboardCustomRangeChange = useCallback((nextCustomRange) => {
    setDashboardCustomRange(nextCustomRange);
    setDashboardTimeRange('Custom');
  }, []);

  // Login handler
  const handleLogin = (user, remember) => {
    setCurrentUser(user);
    setCurrentNav('dashboard'); // Always display dashboard as default page upon successful login
    setSessionExpiredReason(null);
    if (remember) {
      localStorage.setItem('aurelia_pos_user', JSON.stringify(user));
    } else {
      localStorage.removeItem('aurelia_pos_user');
    }
    showToast(`Welcome back, ${user.name}! Terminal active.`);
  };

  // Logout handler
  const handleLogout = () => {
    setIsLogoutModalOpen(false);
    setIsProfilePopoverOpen(false);
    setIsProfileModalOpen(false);
    setCurrentUser(null);
    setCurrentNav('dashboard');
    clearAuthTokens();
    showToast('Signed out of POS session safely.');
  };

  // Handler for completing a sale in the POS
  const handleCompleteSale = ({ customer, item, quantity, total, payment }) => {
    // 1. Update stock in catalog
    setCatalog(prev => prev.map(p => {
      if (p.id === item.id) {
        return { ...p, stock: Math.max(0, p.stock - quantity) };
      }
      return p;
    }));

    // 2. Format invoice ID
    const randomSeq = Math.floor(1000 + Math.random() * 9000);
    const newInvoiceId = `INV-2026-0${randomSeq}`;
    const now = new Date();
    const timeStr = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;

    const newInvoice = {
      id: newInvoiceId,
      time: timeStr,
      date: new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }),
      createddate: now.toISOString(),
      customer: customer || 'Walk-in',
      items: quantity,
      total: `${Number(total || 0).toLocaleString('en-US')} Ks`,
      rawTotal: total,
      payment: payment,
      status: 'Paid',
      lineItems: [
        {
          perfume: { name: item.name },
          name: item.name,
          size: `${item.concentration ? item.concentration.split(' ')[0] : 'EDP'} ${item.size || '50 ml'}`,
          qty: quantity,
          price: item.price,
          total: total
        }
      ]
    };

    setInvoicesList(prev => [newInvoice, ...prev]);

    // 3. Update dashboard metrics & recent invoices optimistically, then refresh from backend
    setDashboardData(prev => {
      const currentSalesNum = Number(prev.metrics.todaySales.rawValue ?? 0);
      const newTotalSales = currentSalesNum + (Number(total) || 0);
      const currentInvoicesNum = Number(prev.metrics.invoices.rawValue ?? 0);
      const newTotalInvoices = currentInvoicesNum + 1;

      return {
        ...prev,
        metrics: {
          ...prev.metrics,
          todaySales: {
            ...prev.metrics.todaySales,
            rawValue: newTotalSales,
            value: `${newTotalSales.toLocaleString('en-US')} Ks`
          },
          invoices: {
            ...prev.metrics.invoices,
            rawValue: newTotalInvoices,
            value: String(newTotalInvoices)
          }
        },
        recentInvoices: [newInvoice, ...prev.recentInvoices.slice(0, 4)]
      };
    });

    showToast(`Transaction complete! ${quantity}x ${item.name} (${Number(total || 0).toLocaleString('en-US')} Ks)`);
    fetchDashboardReport();
  };

  // Handler for creating a new boutique invoice from Invoices view
  const handleAddInvoice = (newInvoiceData) => {
    // 1. Update stock in catalog for any lineItems (whole bottles vs decants)
    if (Array.isArray(newInvoiceData.lineItems)) {
      setCatalog(prev => prev.map(p => {
        const matchingLines = newInvoiceData.lineItems.filter(
          li => (li.perfumeId && (li.perfumeId === p.id || li.perfumeId === p.perfume_id)) || (!li.perfumeId && li.name === p.name)
        );
        if (matchingLines.length === 0) return p;

        let nextStock = p.stock;
        let nextBalanceMl = p.openBottle?.balance_ml ?? p.balance_ml;
        let nextDecantPrices = p.decantPrices;

        matchingLines.forEach(line => {
          const qty = Number(line.qty) || 0;
          if (qty <= 0) return;

          if (line.isDecant || line.type === 'decant') {
            const lineSizeMl = Number(line.size_ml) || 0;
            const usedMl = qty * lineSizeMl;
            if (nextBalanceMl !== undefined && nextBalanceMl !== null && usedMl > 0) {
              nextBalanceMl = Math.max(0, Number(nextBalanceMl) - usedMl);
            }
            if (Array.isArray(nextDecantPrices) && lineSizeMl > 0) {
              nextDecantPrices = nextDecantPrices.map((tier) =>
                Number(tier.size_ml) === lineSizeMl
                  ? { ...tier, status: 'Sold Out' }
                  : tier
              );
            }
          } else {
            nextStock = Math.max(0, nextStock - qty);
          }
        });

        return {
          ...p,
          stock: nextStock,
          qty: nextStock,
          balance_ml: nextBalanceMl !== undefined ? nextBalanceMl : p.balance_ml,
          decantPrices: nextDecantPrices,
          openBottle: p.openBottle
            ? { ...p.openBottle, balance_ml: nextBalanceMl !== undefined ? nextBalanceMl : p.openBottle.balance_ml }
            : p.openBottle
        };
      }));
    }

    const totalNum = typeof newInvoiceData.rawTotal === 'number'
      ? newInvoiceData.rawTotal
      : (typeof newInvoiceData.total === 'number' 
          ? newInvoiceData.total 
          : parseFloat(String(newInvoiceData.total || '').replace(/[^0-9.-]+/g, '')) || 0);

    // 2. Prepend to invoices list and refresh dashboard metrics from backend
    setInvoicesList(prev => [newInvoiceData, ...prev]);

    setDashboardData(prev => {
      const currentSalesNum = Number(prev.metrics.todaySales.rawValue ?? 0);
      const isPaid = (newInvoiceData.status || '').toLowerCase() === 'paid';
      const newTotalSales = isPaid ? currentSalesNum + totalNum : currentSalesNum;
      const currentInvoicesNum = Number(prev.metrics.invoices.rawValue ?? 0);
      const newTotalInvoices = currentInvoicesNum + 1;

      return {
        ...prev,
        metrics: {
          ...prev.metrics,
          todaySales: {
            ...prev.metrics.todaySales,
            rawValue: newTotalSales,
            value: `${newTotalSales.toLocaleString('en-US')} Ks`
          },
          invoices: {
            ...prev.metrics.invoices,
            rawValue: newTotalInvoices,
            value: String(newTotalInvoices)
          }
        },
        recentInvoices: [newInvoiceData, ...prev.recentInvoices]
      };
    });

    showToast(`Invoice ${newInvoiceData.id} created successfully (${newInvoiceData.status})!`);
    fetchDashboardReport();
    fetchInvoicesList();
  };

  // Handler for restocking
  const handleRestock = (itemId, count = 10) => {
    setCatalog(prev => prev.map(item => {
      if (item.id === itemId) {
        return { ...item, stock: item.stock + count };
      }
      return item;
    }));
    showToast(`Restocked +${count} units successfully!`);
  };

  // Handler for registering new stock or receiving incoming stock batch
  const handleRegisterStock = (stockData) => {
    if (stockData.isEdit) {
      const editId = stockData.existingId || stockData.id || stockData.perfume_id;
      setCatalog(prev => prev.map(item => {
        if (item.id === editId || item.perfume_id === editId) {
          return {
            ...item,
            ...stockData
          };
        }
        return item;
      }));
      showToast(`Updated "${stockData.name}" details successfully!`);
      fetchPerfumesList();
      fetchDashboardReport();
      return;
    }

    if (stockData.isExisting && (stockData.existingId || stockData.perfume_id)) {
      const targetId = stockData.existingId || stockData.perfume_id;
      const addedQty = parseInt(stockData.stock, 10) || 0;
      setCatalog(prev => prev.map(item => {
        if (
          item.id === targetId ||
          item.perfume_id === targetId ||
          (stockData.perfume_id && (item.perfume_id === stockData.perfume_id || item.id === stockData.perfume_id))
        ) {
          const updatedStock = stockData.isOpenBottleOnly 
            ? Math.max(0, item.stock - (stockData.deductSealedUnit ? 1 : 0))
            : item.stock + addedQty;
          
          return {
            ...item,
            stock: updatedStock,
            qty: updatedStock,
            originalPrice: stockData.originalPrice !== undefined && stockData.originalPrice !== '' ? parseFloat(stockData.originalPrice) : item.originalPrice,
            price: stockData.price !== undefined && stockData.price !== '' ? parseFloat(stockData.price) : item.price,
            reorderLevel: stockData.reorderLevel !== undefined && stockData.reorderLevel !== '' ? parseInt(stockData.reorderLevel, 10) : item.reorderLevel,
            hasDecant: stockData.hasDecant !== undefined ? stockData.hasDecant : item.hasDecant,
            openBottle: stockData.openBottle !== undefined ? stockData.openBottle : item.openBottle,
            decantPrices: stockData.decantPrices !== undefined ? stockData.decantPrices : item.decantPrices
          };
        }
        return item;
      }));
      if (stockData.isOpenBottleOnly) {
        if (stockData.deductSealedUnit) {
          showToast(`Opened bottle ${stockData.openBottle?.code || ''} for decanting (-1 bottle deducted, ${stockData.openBottle?.initial_ml || 100} ml)!`);
        } else {
          showToast(`Decant configured for ${stockData.name} (Balance: ${stockData.openBottle?.balance_ml ?? 0} ml — no bottle deducted)!`);
        }
      } else {
        showToast(`Stock updated: +${addedQty} units added to ${stockData.name}!`);
      }
      // Re-fetch perfumes and dashboard from server to ensure fresh state
      fetchPerfumesList();
      fetchDashboardReport();
    } else {
      const newId = stockData.id || `perf-${Date.now()}`;
      const newItem = {
        id: newId,
        syskey: stockData.syskey || '',
        name: stockData.name.trim(),
        brand: stockData.brand || '',
        brand_syskey: stockData.brand_syskey || '',
        concentration: stockData.concentration || stockData.type || 'EDP',
        type: stockData.type || stockData.concentration || 'EDP',
        size: stockData.size || `${stockData.size_ml || 100} ml`,
        size_ml: stockData.size_ml || 100,
        sku: stockData.sku?.trim() || stockData.code || `SKU-${Math.floor(1000 + Math.random() * 9000)}`,
        code: stockData.code || stockData.sku?.trim(),
        originalPrice: stockData.original_price !== undefined ? parseFloat(stockData.original_price) : (stockData.originalPrice !== undefined && stockData.originalPrice !== '' ? parseFloat(stockData.originalPrice) : 0),
        price: stockData.sell_price !== undefined ? parseFloat(stockData.sell_price) : (parseFloat(stockData.price) || 0),
        sell_price: stockData.sell_price !== undefined ? parseFloat(stockData.sell_price) : (parseFloat(stockData.price) || 0),
        stock: stockData.qty !== undefined ? parseInt(stockData.qty, 10) : (parseInt(stockData.stock, 10) || 0),
        qty: stockData.qty !== undefined ? parseInt(stockData.qty, 10) : (parseInt(stockData.stock, 10) || 0),
        reorderLevel: parseInt(stockData.reorderLevel, 10) || 6,
        discount_percent: stockData.discount_percent || 0,
        category: stockData.category || 'Woody / Oriental',
        gender: stockData.gender || 'Male',
        status: stockData.status || 'Active',
        imageUrl: stockData.imageUrl || stockData.image_url || '',
        image_url: stockData.image_url || stockData.imageUrl || '',
        notes: stockData.notes?.trim() || 'Signature boutique fragrance',
        offeringType: stockData.offeringType || (stockData.hasDecant ? 'decant' : 'full'),
        hasDecant: Boolean(stockData.hasDecant),
        openBottle: stockData.openBottle || null,
        decantPrices: stockData.decantPrices || []
      };
      setCatalog(prev => [newItem, ...prev]);
      const decantNote = newItem.hasDecant ? ' + Decant configured' : '';
      showToast(`Registered "${newItem.name}" (${newItem.stock} units${decantNote}) into stock catalog!`);
      fetchDashboardReport();
    }
  };

  // Handler for deleting a fragrance item from catalog and backend
  const handleDeleteStock = async (itemId, itemData) => {
    const targetId = itemData?.perfume_id || itemId || itemData?.syskey;
    try {
      const res = await apiFetch(`${API_ENDPOINTS.PERFUMES}/${encodeURIComponent(targetId)}`, {
        method: 'DELETE'
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok && json.success === false) {
        console.warn('API delete returned non-ok, removing from local state:', json);
      }
    } catch (err) {
      console.warn('API delete request failed, removing locally:', err);
    }

    setCatalog(prev => prev.filter(item => 
      item.id !== itemId && 
      item.perfume_id !== targetId && 
      item.id !== targetId
    ));
    showToast(`Deleted "${itemData?.name || 'Fragrance'}" from stock catalog.`);
    fetchPerfumesList();
    fetchDashboardReport();
  };

  // Handler for bulk brand price updates (whole bottle & decant)
  const handleBulkPricesUpdated = (updatedRows = []) => {
    if (!Array.isArray(updatedRows) || updatedRows.length === 0) return;

    setCatalog((prev) =>
      prev.map((item) => {
        const itemId = item.perfume_id || item.id || item.syskey;
        const matchingWhole = updatedRows.find(
          (r) => r.targetType === 'WHOLE' && r.perfumeId === itemId
        );
        const matchingDecants = updatedRows.filter(
          (r) => r.targetType === 'DECANT' && r.perfumeId === itemId
        );

        if (!matchingWhole && matchingDecants.length === 0) return item;

        const nextPrice = matchingWhole ? matchingWhole.newPrice : item.price;
        const existingDecants = Array.isArray(item.decantPrices) ? item.decantPrices : [];
        const nextDecants =
          matchingDecants.length > 0
            ? existingDecants.map((tier, idx) => {
                const tierId = tier.syskey || tier.id || '';
                const matched = matchingDecants.find(
                  (md) =>
                    (tierId && md.tierId === tierId) ||
                    md.tierIndex === idx ||
                    Number(md.sizeMl) === Number(tier.size_ml)
                );
                return matched
                  ? { ...tier, sell_price: matched.newPrice, price: matched.newPrice }
                  : tier;
              })
            : existingDecants;

        return {
          ...item,
          price: nextPrice,
          sell_price: nextPrice,
          decantPrices: nextDecants
        };
      })
    );

    showToast(
      `Updated ${updatedRows.length} ${updatedRows.length === 1 ? 'price' : 'prices'} successfully!`
    );
    fetchPerfumesList();
    fetchDashboardReport();
  };

  // If not logged in, render the luxury login screen
  if (!currentUser) {
    return (
      <>
        <LoginView onLogin={handleLogin} sessionExpiredMessage={sessionExpiredReason} />
        {toastMessage && (
          <div className="toast-notification">
            <CheckIcon className="w-5 h-5" style={{ color: 'var(--gold-accent)' }} />
            <span>{toastMessage}</span>
          </div>
        )}
      </>
    );
  }

  const lowStockCount = catalog.filter(
    (item) => Number(item.stock ?? 0) <= Number(item.reorderLevel ?? 0)
  ).length;

  return (
    <div
      className={`app-container ${isSidebarCollapsed ? 'sidebar-is-collapsed' : ''} ${isResizingSidebar ? 'is-resizing-sidebar' : ''}`}
      style={{ '--sidebar-width': `${sidebarWidth}px` }}
    >
      {/* Dark Sidebar */}
      <aside className={`sidebar ${isSidebarCollapsed ? 'sidebar-collapsed' : ''}`}>
        <div className="sidebar-top-container">
          <div className="sidebar-brand-section">
            {/* Brand Logo & Name (click to expand/collapse sidebar on desktop) */}
            <div
              className="brand-wrapper"
              onClick={handleBrandClick}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  handleBrandClick();
                }
              }}
              role="button"
              tabIndex={0}
              title={isSidebarCollapsed ? 'Click logo to expand menu' : 'Click logo to collapse menu'}
            >
              <div className="brand-icon-box prestige-sidebar-logo-box">
                <img src={logoImg} alt="Prestige Logo" className="brand-logo-img" />
              </div>
              <div className="brand-text">
                <span className="brand-name">Prestige</span>
                <span className="brand-sub">PERFUME STUDIO</span>
              </div>
            </div>

            {/* Mobile / Tablet Header User Bar */}
            <div className="mobile-header-user">
              <div 
                className="user-avatar" 
                data-profile-trigger="true"
                style={{ background: currentUser.avatarBg || 'var(--purple-brand)' }}
                onClick={handleToggleProfilePopover}
                title="View user profile"
              >
                {currentUser.initials || 'AC'}
              </div>
            </div>
          </div>

          {/* Navigation Links */}
          <nav className="sidebar-nav">
            <button
              className={`nav-item ${currentNav === 'dashboard' ? 'active' : ''}`}
              onClick={() => setCurrentNav('dashboard')}
              title="Dashboard"
            >
              <DashboardIcon className="w-5 h-5" />
              <span>Dashboard</span>
            </button>

            <button
              className={`nav-item ${currentNav === 'stock' ? 'active' : ''}`}
              onClick={() => setCurrentNav('stock')}
              title={lowStockCount > 0 ? `Stock (${lowStockCount} low)` : 'Stock'}
            >
              <BoxStockIcon className="w-5 h-5" />
              <span>Stock</span>
              {lowStockCount > 0 && <span className="nav-badge">{lowStockCount} low</span>}
            </button>

            <button
              className={`nav-item ${currentNav === 'invoices' ? 'active' : ''}`}
              onClick={() => setCurrentNav('invoices')}
              title="Invoices"
            >
              <InvoiceIcon className="w-5 h-5" />
              <span>Invoices</span>
            </button>

            <button
              className={`nav-item ${currentNav === 'staff' ? 'active' : ''}`}
              onClick={() => setCurrentNav('staff')}
              title="Staff"
            >
              <UsersIcon className="w-5 h-5" />
              <span>Staff</span>
            </button>
          </nav>
        </div>

        {/* User Card at bottom of sidebar */}
        <div className="sidebar-footer">
          <div 
            className={`user-profile-card ${isProfilePopoverOpen ? 'active' : ''}`}
            data-profile-trigger="true"
            onClick={handleToggleProfilePopover}
            style={{ cursor: 'pointer' }}
            title="Click to view user profile info"
          >
            <div className="user-info-group">
              <div 
                className="user-avatar" 
                style={{ background: currentUser.avatarBg || 'var(--purple-brand)' }}
              >
                {currentUser.initials || 'AC'}
              </div>
              <div className="user-details">
                <span className="user-name">{currentUser.name}</span>
                <span className="user-role">{currentUser.role}</span>
              </div>
            </div>
            <span className={`user-profile-chevron ${isProfilePopoverOpen ? 'open' : ''}`}>
              <ChevronDownIcon size={15} />
            </span>
          </div>
        </div>
      </aside>

      {/* Desktop Drag-to-Resize / Collapse Handle */}
      <div
        className={`sidebar-resize-handle ${isResizingSidebar ? 'active' : ''}`}
        onMouseDown={handleSidebarResizeStart}
        onDoubleClick={toggleSidebarCollapsed}
        title="Drag to adjust menu width · Double-click to collapse/expand"
        role="separator"
        aria-orientation="vertical"
        aria-label="Resize sidebar"
      />

      {/* Main Content View Container */}
      <main className="main-content">
        {currentNav === 'dashboard' && (
          <DashboardView
            data={dashboardData}
            activeTimeRange={dashboardTimeRange}
            onTimeRangeChange={handleDashboardTimeRangeChange}
            customRange={dashboardCustomRange}
            onCustomRangeChange={handleDashboardCustomRangeChange}
            isLoading={dashboardLoading}
            error={dashboardError}
            onRetry={() => fetchDashboardReport(dashboardTimeRange, dashboardCustomRange)}
            onOpenStock={() => setCurrentNav('stock')}
            onOpenInvoices={() => setCurrentNav('invoices')}
            onNewSale={() => setIsSaleModalOpen(true)}
            onExportReport={() => setIsExportModalOpen(true)}
          />
        )}

        {currentNav === 'stock' && (
          <StockRegisterView
            catalog={catalog}
            invoices={invoicesList}
            onRestock={handleRestock}
            onRegisterStock={handleRegisterStock}
            onDeleteStock={handleDeleteStock}
            onPricesUpdated={handleBulkPricesUpdated}
          />
        )}

        {currentNav === 'invoices' && (
          <InvoicesView
            invoices={invoicesList}
            catalog={catalog}
            onAddInvoice={handleAddInvoice}
          />
        )}

        {currentNav === 'staff' && (
          <StaffView currentUser={currentUser} />
        )}
      </main>

      {/* Compact Profile Info Popover */}
      <ProfilePopover
        isOpen={isProfilePopoverOpen}
        onClose={() => setIsProfilePopoverOpen(false)}
        anchorRect={profileAnchorRect}
        user={currentUser}
        onUserUpdated={handleUserProfileSynced}
        onOpenChangePassword={() => {
          setOpenPasswordDirectly(true);
          setIsProfileModalOpen(true);
        }}
        onSignOut={() => setIsLogoutModalOpen(true)}
      />

      {/* User Profile / Change Password Modal */}
      <StaffDetailModal
        isOpen={isProfileModalOpen}
        onClose={() => {
          setIsProfileModalOpen(false);
          setOpenPasswordDirectly(false);
        }}
        staff={currentUser}
        currentUser={currentUser}
        title="User Profile"
        initialChangePassword={openPasswordDirectly}
        onUserUpdated={handleUserProfileSynced}
      />

      {/* New Sale POS Ring-up Modal */}
      <NewSaleModal
        isOpen={isSaleModalOpen}
        onClose={() => setIsSaleModalOpen(false)}
        catalog={catalog}
        onCompleteSale={handleCompleteSale}
      />

      {/* Export Report Modal */}
      <ExportReportModal
        isOpen={isExportModalOpen}
        onClose={() => setIsExportModalOpen(false)}
        data={dashboardData}
      />

      {/* Logout Confirmation Modal */}
      <LogoutModal
        isOpen={isLogoutModalOpen}
        onClose={() => setIsLogoutModalOpen(false)}
        onConfirm={handleLogout}
        user={currentUser}
      />

      {/* Interactive Toast Notification */}
      {toastMessage && (
        <div className="toast-notification">
          <CheckIcon className="w-5 h-5" style={{ color: 'var(--gold-accent)' }} />
          <span>{toastMessage}</span>
        </div>
      )}
    </div>
  );
}
