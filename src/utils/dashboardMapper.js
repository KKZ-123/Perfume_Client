export const formatLocalYMD = (dateObj) => {
  const d = dateObj instanceof Date ? dateObj : new Date(dateObj);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

export const parseLocalYMD = (ymd) => {
  if (!ymd || typeof ymd !== 'string') return null;
  const match = ymd.trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return null;
  return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
};

export const formatKs = (val) => {
  const num = Number(val) || 0;
  const isInt = Number.isInteger(num);
  return `${num.toLocaleString('en-US', {
    minimumFractionDigits: isInt ? 0 : 2,
    maximumFractionDigits: 2
  })} Ks`;
};

export const formatCompactKs = (val) => {
  const num = Number(val) || 0;
  if (num === 0) return '0';
  if (Math.abs(num) >= 1_000_000) {
    const m = num / 1_000_000;
    return `${Number.isInteger(m) ? m : m.toFixed(1)}M`;
  }
  if (Math.abs(num) >= 1_000) {
    const k = num / 1_000;
    return `${Number.isInteger(k) ? k : k.toFixed(1)}k`;
  }
  return num.toLocaleString('en-US');
};

export const getDateRangeForPreset = (preset, customRange) => {
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const todayStr = formatLocalYMD(today);

  if (preset === 'Today') {
    return { startdate: todayStr, endate: todayStr };
  }

  if (preset === '7 days') {
    const start = new Date(today);
    start.setDate(start.getDate() - 6);
    return { startdate: formatLocalYMD(start), endate: todayStr };
  }

  if (preset === '30 days') {
    const start = new Date(today);
    start.setDate(start.getDate() - 29);
    return { startdate: formatLocalYMD(start), endate: todayStr };
  }

  if (preset === 'This month') {
    const first = new Date(today.getFullYear(), today.getMonth(), 1);
    const last = new Date(today.getFullYear(), today.getMonth() + 1, 0);
    return { startdate: formatLocalYMD(first), endate: formatLocalYMD(last) };
  }

  if (preset === 'Custom' && customRange?.startdate && customRange?.endate) {
    return {
      startdate: customRange.startdate,
      endate: customRange.endate
    };
  }

  const first = new Date(today.getFullYear(), today.getMonth(), 1);
  const last = new Date(today.getFullYear(), today.getMonth() + 1, 0);
  return { startdate: formatLocalYMD(first), endate: formatLocalYMD(last) };
};

export const formatHeaderTodayDate = () => {
  return new Date().toLocaleDateString('en-GB', {
    weekday: 'long',
    day: '2-digit',
    month: 'long',
    year: 'numeric'
  });
};

export const formatShortPeriod = (startdate, enddate) => {
  const s = parseLocalYMD(startdate);
  const e = parseLocalYMD(enddate);
  if (!s || !e) return '';
  const fmt = (d) =>
    d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
  if (startdate === enddate) return fmt(s);
  return `${fmt(s)} – ${fmt(e)}`;
};

export const normalizeDashboardInvoice = (inv, idx = 0) => {
  const rawLineItems = Array.isArray(inv?.items)
    ? inv.items
    : inv?.lineItems || inv?.line_items || inv?.items_detail || [];

  const normalizedLineItems = Array.isArray(rawLineItems)
    ? rawLineItems.map((li) => {
        const perfumeName =
          li?.perfume?.name ||
          (typeof li?.perfume === 'string' ? li.perfume : '') ||
          li?.perfume_name ||
          li?.perfumeName ||
          li?.name ||
          'Custom Fragrance';
        const itemType = String(li?.item_type || li?.type || '').toUpperCase();
        const isDecant = Boolean(li?.isDecant || itemType === 'DECANT');
        const sizeMl = Number(li?.size_ml ?? li?.perfume?.size_ml ?? 0) || 0;
        const qty = Number(li?.qty ?? li?.quantity ?? 1) || 1;
        const price = Number(li?.unit_price ?? li?.price ?? 0) || 0;
        const lineTotal = Number(li?.total ?? li?.line_total ?? li?.amount ?? qty * price) || 0;
        const sizeLabel =
          li?.size ||
          (sizeMl > 0
            ? `${isDecant ? 'Decant' : 'Whole bottle'} · ${sizeMl} ml`
            : li?.perfume?.size || '');

        return {
          ...li,
          perfumeId:
            li?.perfumeId ||
            li?.perfume_id ||
            li?.perfume_syskey ||
            li?.perfume?.perfume_id ||
            li?.perfume?.id ||
            li?.perfume?.syskey ||
            '',
          perfume:
            li?.perfume && typeof li.perfume === 'object'
              ? li.perfume
              : { name: perfumeName },
          name: perfumeName,
          perfumeName,
          brandName: li?.brand_name || li?.brandName || '',
          type: isDecant ? 'decant' : 'whole',
          isDecant,
          size_ml: sizeMl,
          size: sizeLabel,
          qty,
          price,
          total: lineTotal
        };
      })
    : [];

  const rawTotalNum = Number(inv?.rawTotal ?? inv?.grand_total ?? inv?.total_amount ?? inv?.total ?? 0);
  const formattedTotal = formatKs(rawTotalNum);
  const itemCount =
    inv?.total_units !== undefined && inv?.total_units !== null
      ? Number(inv.total_units) || 0
      : inv?.items !== undefined && !Array.isArray(inv.items)
        ? Number(inv.items) || 0
        : normalizedLineItems.reduce((sum, li) => sum + (Number(li.qty ?? li.quantity ?? 1) || 1), 0);

  const rawCreatedDate =
    inv?.invoice_date ??
    inv?.createddate ??
    inv?.createdDate ??
    inv?.created_date ??
    inv?.created_at ??
    inv?.date ??
    inv?.issue_date ??
    '';

  const rawStr = String(rawCreatedDate || '').trim();
  const normalizedDateStr = /^\d{4}-\d{2}-\d{2}\s+\d{2}:\d{2}/.test(rawStr)
    ? rawStr.replace(/\s+/, 'T')
    : rawStr;
  const parsedCreatedDate =
    normalizedDateStr && !/^\d{4}-\d{2}-\d{2}$/.test(normalizedDateStr)
      ? new Date(/^\d+$/.test(normalizedDateStr) ? Number(normalizedDateStr) : normalizedDateStr)
      : null;
  const hasValidCreatedDate = parsedCreatedDate && !Number.isNaN(parsedCreatedDate.getTime());

  const derivedTime = hasValidCreatedDate
    ? `${String(parsedCreatedDate.getHours()).padStart(2, '0')}:${String(parsedCreatedDate.getMinutes()).padStart(2, '0')}`
    : '—';
  const derivedDate = hasValidCreatedDate
    ? `${String(parsedCreatedDate.getDate()).padStart(2, '0')}-${String(parsedCreatedDate.getMonth() + 1).padStart(2, '0')}-${parsedCreatedDate.getFullYear()}`
    : '';
  const shortDateTime = hasValidCreatedDate
    ? `${parsedCreatedDate.toLocaleDateString('en-GB', { day: '2-digit', month: 'short' })} ${derivedTime}`
    : derivedTime;

  return {
    id: inv?.invoice_no || inv?.invoice_id || inv?.id || inv?.syskey || `INV-${idx + 1}`,
    syskey: inv?.syskey || '',
    time: inv?.time || derivedTime || '—',
    shortDateTime,
    date: inv?.date || inv?.issue_date || derivedDate,
    createddate: inv?.createddate || rawCreatedDate,
    invoiceDate: inv?.invoice_date || rawCreatedDate,
    customer: inv?.customer || inv?.customer_name || 'Walk-in',
    customerContact: inv?.customerContact || inv?.customer_phone || inv?.customer_contact || inv?.phone || '',
    items: itemCount,
    total: formattedTotal,
    rawTotal: rawTotalNum,
    payment: inv?.payment || inv?.payment_method || 'Cash',
    status: inv?.status || 'Paid',
    notes: inv?.notes || '',
    lineItems: normalizedLineItems
  };
};

export const createEmptyDashboardState = (range = { startdate: '', endate: '' }, activeRange = 'This month') => ({
  header: {
    date: formatHeaderTodayDate(),
    location: 'Main boutique',
    title: 'Sales dashboard',
    periodLabel: formatShortPeriod(range.startdate, range.endate || range.enddate)
  },
  period: {
    startdate: range.startdate || '',
    enddate: range.endate || range.enddate || ''
  },
  metrics: {
    todaySales: {
      label: activeRange === 'Today' ? "Today's sales" : `${activeRange} sales`,
      value: formatKs(0),
      rawValue: 0,
      change: '0 units sold',
      trend: 'neutral'
    },
    invoices: {
      label: 'Invoices',
      value: '0',
      rawValue: 0,
      change: 'No invoices in period',
      trend: 'neutral'
    },
    averageBasket: {
      label: 'Average basket',
      value: formatKs(0),
      rawValue: 0,
      change: 'Whole 0 Ks · Decant 0 Ks',
      trend: 'neutral'
    },
    needsReorder: {
      label: 'Needs reorder',
      value: '0',
      rawValue: 0,
      alert: '0 out of stock',
      trend: 'neutral'
    }
  },
  salesSummary: {
    totalSaleAmount: 0,
    paidAmount: 0,
    unpaidAmount: 0,
    cancelledAmount: 0,
    subtotalAmount: 0,
    discountTotal: 0,
    wholeSaleAmount: 0,
    decantSaleAmount: 0,
    totalUnitsSold: 0,
    byPaymentMethod: []
  },
  currentStockSummary: {
    totalPerfumes: 0,
    totalWholeBottles: 0,
    totalOpenBottles: 0,
    totalOpenBottleMl: 0,
    lowStockCount: 0,
    outOfStockCount: 0,
    totalStockValue: 0,
    totalCostValue: 0
  },
  salesChart: {
    title: activeRange === 'Today' ? 'Sales today' : `Sales, ${activeRange.toLowerCase()}`,
    subtitle: 'Revenue after discounts',
    totalLabel: `${activeRange} total`,
    totalValue: formatKs(0),
    days: []
  },
  topSellers: [],
  recentInvoices: [],
  lowStockAlerts: []
});

export const mapDashboardApiResponse = (apiPayload, requestedRange, activeRange = 'This month') => {
  const payload = apiPayload?.data || apiPayload || {};
  const periodStart = payload?.period?.startdate || requestedRange?.startdate || '';
  const periodEnd = payload?.period?.enddate || payload?.period?.endate || requestedRange?.endate || '';

  const salesSummary = payload?.sales_summary || {};
  const invoiceSummary = payload?.invoice || {};
  const currentStock = payload?.current_stock || {};

  const totalSaleAmount = Number(payload?.total_sale_amount ?? salesSummary?.total_sale_amount ?? 0);
  const paidAmount = Number(salesSummary?.paid_amount ?? 0);
  const unpaidAmount = Number(salesSummary?.unpaid_amount ?? 0);
  const cancelledAmount = Number(salesSummary?.cancelled_amount ?? 0);
  const subtotalAmount = Number(salesSummary?.subtotal_amount ?? totalSaleAmount);
  const discountTotal = Number(salesSummary?.discount_total ?? 0);
  const wholeSaleAmount = Number(salesSummary?.whole_sale_amount ?? 0);
  const decantSaleAmount = Number(salesSummary?.decant_sale_amount ?? 0);
  const totalUnitsSold = Number(salesSummary?.total_units_sold ?? 0);
  const byPaymentMethod = Array.isArray(salesSummary?.by_payment_method)
    ? salesSummary.by_payment_method
    : [];

  const totalInvoices = Number(invoiceSummary?.total_count ?? 0);
  const paidInvoices = Number(invoiceSummary?.paid_count ?? 0);
  const unpaidInvoices = Number(invoiceSummary?.unpaid_count ?? 0);
  const cancelledInvoices = Number(invoiceSummary?.cancelled_count ?? 0);
  const rawInvoiceItems = Array.isArray(invoiceSummary?.items) ? invoiceSummary.items : [];

  const activeInvoiceCount = paidInvoices + unpaidInvoices > 0 ? paidInvoices + unpaidInvoices : totalInvoices;
  const averageBasketVal = activeInvoiceCount > 0 ? Math.round(totalSaleAmount / activeInvoiceCount) : 0;

  const lowStockCount = Number(currentStock?.low_stock_count ?? 0);
  const outOfStockCount = Number(currentStock?.out_of_stock_count ?? 0);
  const totalPerfumes = Number(currentStock?.total_perfumes ?? 0);
  const totalWholeBottles = Number(currentStock?.total_whole_bottles ?? 0);
  const totalOpenBottles = Number(currentStock?.total_open_bottles ?? 0);
  const totalOpenBottleMl = Number(currentStock?.total_open_bottle_ml ?? 0);
  const totalStockValue = Number(currentStock?.total_stock_value ?? 0);
  const totalCostValue = Number(currentStock?.total_cost_value ?? 0);
  const rawStockItems = Array.isArray(currentStock?.items) ? currentStock.items : [];

  // Build chart daily series across the requested period
  const dailySalesRaw = Array.isArray(salesSummary?.daily_sales) ? salesSummary.daily_sales : [];
  const dailyMap = new Map();
  dailySalesRaw.forEach((entry) => {
    if (!entry?.date) return;
    const key = String(entry.date).slice(0, 10);
    dailyMap.set(key, {
      totalAmount: Number(entry.total_amount ?? 0),
      invoiceCount: Number(entry.invoice_count ?? 0)
    });
  });

  const startObj = parseLocalYMD(periodStart);
  const endObj = parseLocalYMD(periodEnd);
  let chartDays = [];

  if (startObj && endObj && endObj >= startObj) {
    const diffDays = Math.round((endObj.getTime() - startObj.getTime()) / (1000 * 60 * 60 * 24)) + 1;
    if (diffDays <= 62) {
      for (let i = 0; i < diffDays; i += 1) {
        const cur = new Date(startObj);
        cur.setDate(startObj.getDate() + i);
        const ymd = formatLocalYMD(cur);
        const found = dailyMap.get(ymd);
        const rawAmount = found ? found.totalAmount : 0;
        const invoiceCount = found ? found.invoiceCount : 0;
        const dayLabel =
          diffDays <= 7
            ? cur.toLocaleDateString('en-GB', { weekday: 'short', day: '2-digit' })
            : cur.toLocaleDateString('en-GB', { day: '2-digit', month: 'short' });

        chartDays.push({
          date: ymd,
          day: dayLabel,
          rawAmount,
          amount: formatCompactKs(rawAmount),
          fullAmount: formatKs(rawAmount),
          invoiceCount,
          active: false
        });
      }
    }
  }

  if (chartDays.length === 0 && dailySalesRaw.length > 0) {
    chartDays = [...dailySalesRaw]
      .sort((a, b) => String(a.date).localeCompare(String(b.date)))
      .map((entry) => {
        const ymd = String(entry.date).slice(0, 10);
        const parsed = parseLocalYMD(ymd);
        const rawAmount = Number(entry.total_amount ?? 0);
        return {
          date: ymd,
          day: parsed ? parsed.toLocaleDateString('en-GB', { day: '2-digit', month: 'short' }) : ymd,
          rawAmount,
          amount: formatCompactKs(rawAmount),
          fullAmount: formatKs(rawAmount),
          invoiceCount: Number(entry.invoice_count ?? 0),
          active: false
        };
      });
  }

  // Highlight latest day with sales, or last day in range
  if (chartDays.length > 0) {
    let activeIdx = -1;
    for (let i = chartDays.length - 1; i >= 0; i -= 1) {
      if (chartDays[i].rawAmount > 0) {
        activeIdx = i;
        break;
      }
    }
    if (activeIdx === -1) activeIdx = chartDays.length - 1;
    chartDays[activeIdx].active = true;
  }

  // Aggregate Top Sellers from non-cancelled invoices
  const sellerMap = new Map();
  rawInvoiceItems.forEach((inv) => {
    const invStatus = String(inv?.status || '').trim().toLowerCase();
    if (invStatus === 'cancelled' || invStatus === 'refund' || invStatus === 'refunded') return;
    const lines = Array.isArray(inv?.items) ? inv.items : [];
    lines.forEach((li) => {
      const key = li?.perfume_syskey || li?.perfume_code || li?.perfume_name || 'unknown';
      const brand = li?.brand_name ? `${li.brand_name} · ` : '';
      const baseName = li?.perfume_name || 'Unnamed Fragrance';
      const qty = Number(li?.qty ?? 0);
      const rev = Number(li?.line_total ?? qty * Number(li?.unit_price ?? 0));
      const itemType = String(li?.item_type || '').toUpperCase();
      const sizeStr = li?.size_ml ? `${li.size_ml}ml` : '';
      const variantLabel = itemType === 'DECANT' ? `Decant ${sizeStr}`.trim() : `Whole ${sizeStr}`.trim();

      const existing = sellerMap.get(key) || {
        id: key,
        name: `${brand}${baseName}`,
        units: 0,
        rawRevenue: 0,
        variants: new Set()
      };
      existing.units += qty;
      existing.rawRevenue += rev;
      if (variantLabel) existing.variants.add(variantLabel);
      sellerMap.set(key, existing);
    });
  });

  const sortedSellers = Array.from(sellerMap.values())
    .sort((a, b) => b.rawRevenue - a.rawRevenue)
    .slice(0, 5);
  const maxSellerRev = sortedSellers[0]?.rawRevenue || 0;
  const topSellers = sortedSellers.map((s) => ({
    id: s.id,
    name: s.name,
    units: s.units,
    rawRevenue: s.rawRevenue,
    revenue: formatKs(s.rawRevenue),
    variants: Array.from(s.variants).join(', '),
    percent: maxSellerRev > 0 ? Math.max(6, Math.round((s.rawRevenue / maxSellerRev) * 100)) : 0
  }));

  // Normalize recent invoices sorted newest first
  const recentInvoices = rawInvoiceItems
    .map((inv, idx) => normalizeDashboardInvoice(inv, idx))
    .sort((a, b) => String(b.invoiceDate || b.createddate || '').localeCompare(String(a.invoiceDate || a.createddate || '')));

  // Build low stock alerts from current_stock.items
  const normalizedStockItems = rawStockItems.map((item) => {
    const qty = Number(item?.qty ?? 0);
    const reorderLevel = Number(item?.reorder_level ?? item?.reorderLevel ?? 6);
    const brand = item?.brand_name ? `${item.brand_name} · ` : '';
    const sizeLabel = item?.size_ml ? `${item.size_ml} ml` : '';
    const typeLabel = item?.type || '';
    const displayName = [ `${brand}${item?.name || 'Fragrance'}`, typeLabel, sizeLabel ]
      .filter(Boolean)
      .join(' ');

    return {
      id: item?.syskey || item?.code || `stock-${item?.autoid ?? Math.random()}`,
      code: item?.code || '',
      name: displayName,
      reorderAt: reorderLevel,
      stockCount: qty,
      openBottleCount: Number(item?.open_bottle_count ?? 0),
      openBottleBalanceMl: Number(item?.open_bottle_balance_ml ?? 0),
      sellPrice: Number(item?.sell_price ?? 0),
      status: qty <= 0 ? 'Out of stock' : `${qty} left`,
      badgeType: qty <= 0 ? 'out' : 'low'
    };
  });

  let lowStockAlerts = normalizedStockItems.filter(
    (it) => it.stockCount <= 0 || it.stockCount <= it.reorderAt
  );
  if (lowStockAlerts.length === 0 && lowStockCount > 0) {
    lowStockAlerts = [...normalizedStockItems]
      .sort((a, b) => a.stockCount - b.stockCount)
      .slice(0, lowStockCount);
  }
  lowStockAlerts.sort((a, b) => a.stockCount - b.stockCount);

  const salesIndicator =
    unpaidAmount > 0
      ? `Paid ${formatKs(paidAmount)} · Unpaid ${formatKs(unpaidAmount)}`
      : `Paid ${formatKs(paidAmount)} · ${totalUnitsSold} ${totalUnitsSold === 1 ? 'unit' : 'units'} sold`;

  const invoiceParts = [`${paidInvoices} paid`];
  if (unpaidInvoices > 0) invoiceParts.push(`${unpaidInvoices} unpaid`);
  if (cancelledInvoices > 0) invoiceParts.push(`${cancelledInvoices} cancelled`);
  const invoiceIndicator =
    totalInvoices === 0 ? 'No invoices in period' : invoiceParts.join(' · ');

  const reorderAlertText =
    outOfStockCount > 0
      ? `${outOfStockCount} out of stock`
      : lowStockCount > 0
        ? `${totalPerfumes} ${totalPerfumes === 1 ? 'perfume' : 'perfumes'} · ${totalWholeBottles} ${totalWholeBottles === 1 ? 'bottle' : 'bottles'}`
        : 'All stock healthy';

  return {
    header: {
      date: formatHeaderTodayDate(),
      location: 'Main boutique',
      title: 'Sales dashboard',
      periodLabel: formatShortPeriod(periodStart, periodEnd)
    },
    period: {
      startdate: periodStart,
      enddate: periodEnd
    },
    metrics: {
      todaySales: {
        label: activeRange === 'Today' ? "Today's sales" : activeRange === 'Custom' ? 'Period sales' : `${activeRange} sales`,
        value: formatKs(totalSaleAmount),
        rawValue: totalSaleAmount,
        change: salesIndicator,
        trend: totalSaleAmount > 0 ? 'up' : 'neutral'
      },
      invoices: {
        label: 'Invoices',
        value: String(totalInvoices),
        rawValue: totalInvoices,
        change: invoiceIndicator,
        trend: totalInvoices > 0 ? 'up' : 'neutral'
      },
      averageBasket: {
        label: 'Average basket',
        value: formatKs(averageBasketVal),
        rawValue: averageBasketVal,
        change: `Whole ${formatKs(wholeSaleAmount)} · Decant ${formatKs(decantSaleAmount)}`,
        trend: 'neutral'
      },
      needsReorder: {
        label: 'Needs reorder',
        value: String(lowStockCount),
        rawValue: lowStockCount,
        alert: reorderAlertText,
        trend: lowStockCount > 0 || outOfStockCount > 0 ? 'alert' : 'up'
      }
    },
    salesSummary: {
      totalSaleAmount,
      paidAmount,
      unpaidAmount,
      cancelledAmount,
      subtotalAmount,
      discountTotal,
      wholeSaleAmount,
      decantSaleAmount,
      totalUnitsSold,
      byPaymentMethod
    },
    currentStockSummary: {
      totalPerfumes,
      totalWholeBottles,
      totalOpenBottles,
      totalOpenBottleMl,
      lowStockCount,
      outOfStockCount,
      totalStockValue,
      totalCostValue
    },
    salesChart: {
      title: activeRange === 'Today' ? 'Sales today' : activeRange === 'Custom' ? 'Daily sales' : `Sales, ${activeRange.toLowerCase()}`,
      subtitle: `Revenue after discounts · ${formatShortPeriod(periodStart, periodEnd)}`,
      totalLabel: activeRange === 'Custom' ? 'Period total' : `${activeRange} total`,
      totalValue: formatKs(totalSaleAmount),
      days: chartDays
    },
    topSellers,
    recentInvoices,
    lowStockAlerts
  };
};
