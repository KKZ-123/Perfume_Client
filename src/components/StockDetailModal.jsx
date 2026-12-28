import React, { useState, useEffect, useMemo } from 'react';
import { CloseIcon, BoxStockIcon, FlaskIcon, EditIcon } from './Icons';
import { API_ENDPOINTS, apiFetch } from '../config/api';
import { PerfumeThumbnail } from './PerfumeThumbnail';
import { getPerfumeImageUrl } from '../utils/imageHelper';

const formatNumberValue = (val) => {
  if (val === undefined || val === null || val === '') return '—';
  const num = typeof val === 'number' ? val : parseFloat(String(val).replace(/[^0-9.-]+/g, ''));
  if (isNaN(num)) return '—';
  if (num === 0) return '0';
  const isInt = Number.isInteger(num);
  const formattedStr = isInt ? String(num) : String(parseFloat(num.toFixed(2)));
  const parts = formattedStr.split('.');
  parts[0] = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return parts.join('.');
};

const normalizeStatusBadge = (rawStatus) => {
  const s = String(rawStatus || 'ACTIVE').trim().toUpperCase();
  if (s === 'SOLD OUT' || s === 'SOLD_OUT' || s === 'SOLD' || s === 'COMPLETED' || s === 'DEPLETED' || s === 'EMPTY' || s === 'CLOSED') {
    return {
      label: s === 'DEPLETED' || s === 'EMPTY' ? 'Depleted' : (s === 'SOLD OUT' || s === 'SOLD_OUT' ? 'Sold Out' : 'Sold'),
      isSold: true,
      bg: '#fef2f2',
      color: '#dc2626',
      border: '#fecaca'
    };
  }
  if (s === 'OPENED' || s === 'OPEN' || s === 'ACTIVE' || s === 'IN_STOCK' || s === 'AVAILABLE') {
    return {
      label: s === 'OPENED' || s === 'OPEN' ? 'Opened / Active' : 'Active',
      isSold: false,
      bg: '#ecfdf5',
      color: '#047857',
      border: '#a7f3d0'
    };
  }
  return {
    label: rawStatus || 'Active',
    isSold: false,
    bg: '#f3eef8',
    color: 'var(--purple-brand)',
    border: '#d8cfe6'
  };
};

export const StockDetailModal = ({
  isOpen,
  onClose,
  item,
  invoices = [],
  onEdit
}) => {
  const [statusFilter, setStatusFilter] = useState('all'); // 'all' | 'active' | 'sold'
  const [detailData, setDetailData] = useState(null);
  const [isLoadingDetails, setIsLoadingDetails] = useState(false);

  useEffect(() => {
    if (!isOpen || !item) {
      setDetailData(null);
      return;
    }

    setStatusFilter('all');
    setDetailData(item);

    const targetId = item.perfume_id || item.id || item.syskey;
    if (!targetId || String(targetId).startsWith('perf-')) {
      return;
    }

    let cancelled = false;
    const fetchPerfumeDetails = async () => {
      setIsLoadingDetails(true);
      try {
        const res = await apiFetch(`${API_ENDPOINTS.PERFUMES}/${encodeURIComponent(targetId)}`, {
          method: 'GET'
        });
        if (res.ok && !cancelled) {
          const json = await res.json().catch(() => ({}));
          const record = json?.data && !Array.isArray(json.data) ? json.data : json;
          if (record && typeof record === 'object') {
            setDetailData((prev) => ({
              ...(prev || item),
              ...record,
              openBottle: record.openBottle || record.open_bottle || prev?.openBottle || item.openBottle,
              decantPrices: record.decantPrices || record.decant_prices || prev?.decantPrices || item.decantPrices || []
            }));
          }
        }
      } catch {
        // Keep local item data when detail endpoint is unavailable
      } finally {
        if (!cancelled) {
          setIsLoadingDetails(false);
        }
      }
    };

    fetchPerfumeDetails();
    return () => {
      cancelled = true;
    };
  }, [isOpen, item]);

  const activeItem = detailData || item;

  // Build Stock Items list (Active & Sold)
  const stockItemsList = useMemo(() => {
    if (!activeItem) return [];
    const list = [];

    // 1. If backend returns explicit stock_items / stockItems array
    const apiStockItems = activeItem.stock_items || activeItem.stockItems || activeItem.bottles || [];
    if (Array.isArray(apiStockItems) && apiStockItems.length > 0) {
      apiStockItems.forEach((s, idx) => {
        const rawStatus = s.status || (Number(s.qty ?? s.stock ?? 1) > 0 ? 'ACTIVE' : 'SOLD');
        const badge = normalizeStatusBadge(rawStatus);
        list.push({
          id: s.id || s.syskey || `api-stock-${idx}`,
          code: s.code || s.sku || activeItem.sku || '—',
          label: s.label || s.name || `${activeItem.name} (${activeItem.size || 'Full Bottle'})`,
          qty: s.qty ?? s.quantity ?? s.stock ?? 1,
          price: s.sell_price ?? s.price ?? activeItem.price ?? 0,
          date: s.sold_date || s.created_at || s.date || '—',
          customer: s.customer || s.customer_name || null,
          invoiceId: s.invoice_id || s.invoice_no || null,
          badge
        });
      });
    } else {
      // Fallback: current active stock summary row from catalog item
      const currentQty = Number(activeItem.stock ?? activeItem.qty ?? 0);
      if (currentQty > 0) {
        list.push({
          id: `active-stock-${activeItem.id}`,
          code: activeItem.sku || activeItem.code || '—',
          label: `${activeItem.name} · ${activeItem.size || '100 ml'} (Sealed Bottle)`,
          qty: currentQty,
          price: activeItem.price ?? activeItem.sell_price ?? 0,
          date: 'In Inventory',
          customer: null,
          invoiceId: null,
          badge: normalizeStatusBadge('ACTIVE')
        });
      }
    }

    // 2. Append sold full-bottle line items from invoices (avoiding duplicates if API already supplied them)
    const itemNameLower = String(activeItem.name || '').trim().toLowerCase();
    const itemId = activeItem.id || activeItem.perfume_id;

    if (Array.isArray(invoices)) {
      invoices.forEach((inv) => {
        if (!Array.isArray(inv.lineItems)) return;
        inv.lineItems.forEach((line, idx) => {
          const lineNameLower = String(line.name || '').trim().toLowerCase();
          const matchesItem =
            (line.perfumeId && itemId && line.perfumeId === itemId) ||
            (lineNameLower && itemNameLower && (lineNameLower === itemNameLower || lineNameLower.includes(itemNameLower)));

          if (!matchesItem) return;

          const isDecantLine =
            Boolean(line.isDecant) ||
            String(line.type || '').toLowerCase() === 'decant' ||
            String(line.name || '').toLowerCase().includes('decant');

          if (isDecantLine) return;

          list.push({
            id: `inv-stock-${inv.id}-${idx}`,
            code: inv.id,
            label: `${line.name || activeItem.name}${line.size ? ` (${line.size})` : ''}`,
            qty: line.qty ?? 1,
            price: line.price ?? line.total ?? activeItem.price ?? 0,
            date: [inv.date, inv.time].filter(Boolean).join(' · ') || 'Sold',
            customer: inv.customer || 'Walk-in',
            invoiceId: inv.id,
            badge: normalizeStatusBadge('SOLD')
          });
        });
      });
    }

    return list;
  }, [activeItem, invoices]);

  // Build Decant Items list (Open Bottles, Active Tiers & Sold Decants)
  const decantItemsList = useMemo(() => {
    if (!activeItem) return [];
    const list = [];

    // 1. Open Bottles (from open_bottles / openBottles array or single openBottle object)
    const rawBottles = [];
    if (Array.isArray(activeItem.open_bottles) && activeItem.open_bottles.length > 0) {
      rawBottles.push(...activeItem.open_bottles);
    } else if (Array.isArray(activeItem.openBottles) && activeItem.openBottles.length > 0) {
      rawBottles.push(...activeItem.openBottles);
    } else if (activeItem.openBottle || activeItem.open_bottle) {
      rawBottles.push(activeItem.openBottle || activeItem.open_bottle);
    }

    rawBottles.forEach((b, idx) => {
      if (!b) return;
      const balance = Number(b.balance_ml ?? activeItem.balance_ml ?? 0);
      const initial = Number(b.initial_ml ?? activeItem.size_ml ?? 100);
      const rawStatus = b.status || (balance > 0 ? 'OPENED' : 'DEPLETED');
      const badge = normalizeStatusBadge(rawStatus);
      list.push({
        id: b.id || b.code || `open-bottle-${idx}`,
        kind: 'Open Bottle',
        code: b.code || `${activeItem.sku || 'PERF'}-OB00${idx + 1}`,
        sizeLabel: `${formatNumberValue(balance)} / ${formatNumberValue(initial)} ml`,
        price: null,
        detail: b.opened_date ? `Opened ${b.opened_date}` : 'Active decant source',
        badge
      });
    });

    // 2. Decant Pricing Tiers / Active Decant Portions
    const rawPrices = activeItem.decantPrices || activeItem.decant_prices || [];
    if (Array.isArray(rawPrices)) {
      rawPrices.forEach((d, idx) => {
        const badge = normalizeStatusBadge(d.status || 'ACTIVE');
        list.push({
          id: d.id || `decant-tier-${idx}`,
          kind: 'Decant Tier',
          code: `${d.size_ml} ml portion`,
          sizeLabel: `${d.size_ml} ml`,
          price: d.sell_price ?? d.price ?? 0,
          detail: d.container_cost ? `Vial cost: ${formatNumberValue(d.container_cost)}` : 'Ready for sale',
          badge
        });
      });
    }

    // 3. Explicit decant_items / decantItems / sold_decants from API
    const apiDecantItems = activeItem.decant_items || activeItem.decantItems || activeItem.sold_decants || [];
    if (Array.isArray(apiDecantItems)) {
      apiDecantItems.forEach((d, idx) => {
        const badge = normalizeStatusBadge(d.status || 'SOLD');
        list.push({
          id: d.id || `api-decant-${idx}`,
          kind: 'Decant Sale',
          code: d.code || d.invoice_id || `DEC-${idx + 1}`,
          sizeLabel: d.size_ml ? `${d.size_ml} ml` : (d.size || '—'),
          price: d.sell_price ?? d.price ?? d.total ?? 0,
          detail: [d.customer, d.sold_date || d.date].filter(Boolean).join(' · ') || 'Decant item',
          badge
        });
      });
    }

    // 4. Sold decant line items from invoices
    const itemNameLower = String(activeItem.name || '').trim().toLowerCase();
    const itemId = activeItem.id || activeItem.perfume_id;

    if (Array.isArray(invoices)) {
      invoices.forEach((inv) => {
        if (!Array.isArray(inv.lineItems)) return;
        inv.lineItems.forEach((line, idx) => {
          const lineNameLower = String(line.name || '').trim().toLowerCase();
          const matchesItem =
            (line.perfumeId && itemId && line.perfumeId === itemId) ||
            (lineNameLower && itemNameLower && (lineNameLower === itemNameLower || lineNameLower.includes(itemNameLower)));

          if (!matchesItem) return;

          const isDecantLine =
            Boolean(line.isDecant) ||
            String(line.type || '').toLowerCase() === 'decant' ||
            String(line.name || '').toLowerCase().includes('decant');

          if (!isDecantLine) return;

          list.push({
            id: `inv-decant-${inv.id}-${idx}`,
            kind: 'Decant Sale',
            code: inv.id,
            sizeLabel: line.size || `${line.size_ml || ''} ml`,
            price: line.price ?? line.total ?? 0,
            detail: `${inv.customer || 'Walk-in'} · ${[inv.date, inv.time].filter(Boolean).join(' ')}`,
            badge: normalizeStatusBadge('SOLD')
          });
        });
      });
    }

    return list;
  }, [activeItem, invoices]);

  if (!isOpen || !activeItem) return null;

  const filterByStatus = (entries) => {
    if (statusFilter === 'active') return entries.filter((e) => !e.badge.isSold);
    if (statusFilter === 'sold') return entries.filter((e) => e.badge.isSold);
    return entries;
  };

  const filteredStockItems = filterByStatus(stockItemsList);
  const filteredDecantItems = filterByStatus(decantItemsList);

  const totalActiveStock = stockItemsList.filter((e) => !e.badge.isSold).length;
  const totalSoldStock = stockItemsList.filter((e) => e.badge.isSold).length;
  const totalActiveDecant = decantItemsList.filter((e) => !e.badge.isSold).length;
  const totalSoldDecant = decantItemsList.filter((e) => e.badge.isSold).length;

  const isOutOfStock = Number(activeItem.stock ?? 0) === 0;
  const isLowStock = Number(activeItem.stock ?? 0) > 0 && Number(activeItem.stock ?? 0) <= Number(activeItem.reorderLevel ?? 0);

  return (
    <div className="modal-overlay" onClick={onClose} style={{ zIndex: 1040 }}>
      <div
        className="modal-card"
        onClick={(e) => e.stopPropagation()}
        style={{ maxWidth: '920px', width: '94vw', maxHeight: '90vh', display: 'flex', flexDirection: 'column' }}
      >
        {/* Modal Header */}
        <div className="modal-header" style={{ paddingBottom: '14px', borderBottom: '1px solid #e8e2ee' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            <PerfumeThumbnail
              src={getPerfumeImageUrl(activeItem)}
              alt={activeItem.name || 'Perfume'}
              size={48}
              borderRadius={10}
            />
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                <h2 className="modal-title" style={{ fontSize: '18px', margin: 0 }}>
                  {activeItem.name}
                </h2>
                {activeItem.brand && (
                  <span style={{ fontSize: '11px', padding: '2px 8px', borderRadius: '5px', background: '#ede9fe', color: 'var(--purple-brand)', fontWeight: 600 }}>
                    {activeItem.brand}
                  </span>
                )}
                {activeItem.gender && (
                  <span style={{ fontSize: '11px', padding: '2px 8px', borderRadius: '5px', background: '#f3eef8', color: 'var(--purple-brand)', fontWeight: 600 }}>
                    {activeItem.gender}
                  </span>
                )}
              </div>
              <p className="card-subtitle" style={{ marginTop: '2px', fontFamily: 'monospace' }}>
                SKU: {activeItem.sku || activeItem.code || '—'} · {activeItem.concentration || 'EDP'} · {activeItem.size || '100 ml'}
                {isLoadingDetails ? ' · Syncing...' : ''}
              </p>
            </div>
          </div>
          <button
            type="button"
            className="modal-close-btn"
            onClick={onClose}
            aria-label="Close modal"
          >
            <CloseIcon className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div style={{ overflowY: 'auto', padding: '16px 2px', flex: 1 }}>
          {/* Summary Grid */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(125px, 1fr))',
              gap: '10px',
              marginBottom: '16px'
            }}
          >
            <div style={{ background: '#faf7fc', border: '1px solid #e8e2ee', borderRadius: '8px', padding: '10px 12px' }}>
              <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginBottom: '2px' }}>In Stock</div>
              <div
                style={{
                  fontSize: '15px',
                  fontWeight: 700,
                  color: isOutOfStock ? 'var(--red-alert)' : isLowStock ? 'var(--amber-badge-text)' : 'var(--text-main)'
                }}
              >
                {formatNumberValue(activeItem.stock)} units
              </div>
            </div>
            <div style={{ background: '#faf7fc', border: '1px solid #e8e2ee', borderRadius: '8px', padding: '10px 12px' }}>
              <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginBottom: '2px' }}>Original Price</div>
              <div style={{ fontSize: '15px', fontWeight: 700, color: 'var(--text-secondary)' }}>
                {formatNumberValue(activeItem.originalPrice ?? activeItem.original_price)}
              </div>
            </div>
            <div style={{ background: '#faf7fc', border: '1px solid #e8e2ee', borderRadius: '8px', padding: '10px 12px' }}>
              <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginBottom: '2px' }}>Sell Price</div>
              <div style={{ fontSize: '15px', fontWeight: 700, color: 'var(--text-main)' }}>
                {formatNumberValue(activeItem.price ?? activeItem.sell_price)}
              </div>
            </div>
            <div style={{ background: '#faf7fc', border: '1px solid #e8e2ee', borderRadius: '8px', padding: '10px 12px' }}>
              <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginBottom: '2px' }}>Reorder Level</div>
              <div style={{ fontSize: '15px', fontWeight: 700, color: 'var(--text-main)' }}>
                {formatNumberValue(activeItem.reorderLevel)} units
              </div>
            </div>
          </div>

          {activeItem.notes && (
            <div
              style={{
                background: '#fcfafd',
                border: '1px solid #eee8f5',
                borderRadius: '8px',
                padding: '8px 12px',
                fontSize: '12.5px',
                color: 'var(--text-secondary)',
                marginBottom: '16px'
              }}
            >
              <strong style={{ color: 'var(--text-main)' }}>Remark:</strong> {activeItem.notes}
            </div>
          )}

          {/* Status Filter Pills */}
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '10px', marginBottom: '14px' }}>
            <div style={{ fontSize: '13px', fontWeight: 600, color: 'var(--text-main)' }}>
              Stock &amp; Decant Items
            </div>
            <div className="time-filter-group">
              <button
                type="button"
                className={`time-pill ${statusFilter === 'all' ? 'active' : ''}`}
                onClick={() => setStatusFilter('all')}
              >
                All ({stockItemsList.length + decantItemsList.length})
              </button>
              <button
                type="button"
                className={`time-pill ${statusFilter === 'active' ? 'active' : ''}`}
                onClick={() => setStatusFilter('active')}
              >
                Active ({totalActiveStock + totalActiveDecant})
              </button>
              <button
                type="button"
                className={`time-pill ${statusFilter === 'sold' ? 'active' : ''}`}
                onClick={() => setStatusFilter('sold')}
              >
                Sold ({totalSoldStock + totalSoldDecant})
              </button>
            </div>
          </div>

          {/* Section 1: Stock Items (Full Bottles) */}
          <div style={{ marginBottom: '18px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '8px', fontSize: '12.5px', fontWeight: 700, color: 'var(--purple-brand)' }}>
              <BoxStockIcon size={14} />
              <span>Stock Items ({filteredStockItems.length})</span>
            </div>
            <div className="table-responsive" style={{ border: '1px solid #e8e2ee', borderRadius: '8px', overflow: 'hidden' }}>
              <table className="invoices-table" style={{ margin: 0 }}>
                <thead>
                  <tr>
                    <th style={{ fontSize: '11.5px', padding: '8px 10px' }}>SKU</th>
                    <th style={{ fontSize: '11.5px', padding: '8px 10px' }}>Item</th>
                    <th style={{ fontSize: '11.5px', padding: '8px 10px' }}>Qty</th>
                    <th style={{ fontSize: '11.5px', padding: '8px 10px' }}>Price</th>
                    <th style={{ fontSize: '11.5px', padding: '8px 10px' }}>Date / Info</th>
                    <th style={{ fontSize: '11.5px', padding: '8px 10px', textAlign: 'center' }}>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredStockItems.length === 0 ? (
                    <tr>
                      <td colSpan="6" style={{ textAlign: 'center', padding: '16px', color: 'var(--text-muted)', fontSize: '12.5px' }}>
                        No {statusFilter === 'all' ? '' : `${statusFilter} `}stock items found.
                      </td>
                    </tr>
                  ) : (
                    filteredStockItems.map((row) => (
                      <tr key={row.id}>
                        <td style={{ fontFamily: 'monospace', fontSize: '12px', fontWeight: 600, color: 'var(--purple-brand)', padding: '8px 10px' }}>
                          {row.code}
                        </td>
                        <td style={{ fontSize: '12.5px', padding: '8px 10px' }}>
                          <div style={{ fontWeight: 500, color: 'var(--text-main)' }}>{row.label}</div>
                          {row.customer && (
                            <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>Customer: {row.customer}</div>
                          )}
                        </td>
                        <td style={{ fontSize: '12.5px', fontWeight: 600, padding: '8px 10px' }}>
                          {formatNumberValue(row.qty)}
                        </td>
                        <td style={{ fontSize: '12.5px', fontWeight: 600, padding: '8px 10px' }}>
                          {formatNumberValue(row.price)}
                        </td>
                        <td style={{ fontSize: '12px', color: 'var(--text-secondary)', padding: '8px 10px' }}>
                          {row.date}
                        </td>
                        <td style={{ textAlign: 'center', padding: '8px 10px' }}>
                          <span
                            style={{
                              fontSize: '11px',
                              fontWeight: 600,
                              padding: '2px 8px',
                              borderRadius: '999px',
                              background: row.badge.bg,
                              color: row.badge.color,
                              border: `1px solid ${row.badge.border}`
                            }}
                          >
                            {row.badge.label}
                          </span>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Section 2: Decant Items (Open Bottles, Tiers & Sales) */}
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '8px', fontSize: '12.5px', fontWeight: 700, color: '#047857' }}>
              <FlaskIcon size={14} />
              <span>Decant Items ({filteredDecantItems.length})</span>
            </div>
            <div className="table-responsive" style={{ border: '1px solid #e8e2ee', borderRadius: '8px', overflow: 'hidden' }}>
              <table className="invoices-table" style={{ margin: 0 }}>
                <thead>
                  <tr>
                    <th style={{ fontSize: '11.5px', padding: '8px 10px' }}>Type</th>
                    <th style={{ fontSize: '11.5px', padding: '8px 10px' }}>SKU</th>
                    <th style={{ fontSize: '11.5px', padding: '8px 10px' }}>Volume</th>
                    <th style={{ fontSize: '11.5px', padding: '8px 10px' }}>Price</th>
                    <th style={{ fontSize: '11.5px', padding: '8px 10px' }}>Details</th>
                    <th style={{ fontSize: '11.5px', padding: '8px 10px', textAlign: 'center' }}>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredDecantItems.length === 0 ? (
                    <tr>
                      <td colSpan="6" style={{ textAlign: 'center', padding: '16px', color: 'var(--text-muted)', fontSize: '12.5px' }}>
                        No {statusFilter === 'all' ? '' : `${statusFilter} `}decant items found.
                      </td>
                    </tr>
                  ) : (
                    filteredDecantItems.map((row) => (
                      <tr key={row.id}>
                        <td style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-secondary)', padding: '8px 10px', whiteSpace: 'nowrap' }}>
                          {row.kind}
                        </td>
                        <td style={{ fontFamily: 'monospace', fontSize: '12px', fontWeight: 600, color: 'var(--purple-brand)', padding: '8px 10px', whiteSpace: 'nowrap' }}>
                          {row.code}
                        </td>
                        <td style={{ fontSize: '12.5px', fontWeight: 600, padding: '8px 10px', whiteSpace: 'nowrap' }}>
                          {row.sizeLabel}
                        </td>
                        <td style={{ fontSize: '12.5px', fontWeight: 600, padding: '8px 10px', whiteSpace: 'nowrap' }}>
                          {row.price !== null ? formatNumberValue(row.price) : '—'}
                        </td>
                        <td style={{ fontSize: '12px', color: 'var(--text-secondary)', padding: '8px 10px' }}>
                          {row.detail}
                        </td>
                        <td style={{ textAlign: 'center', padding: '8px 10px', whiteSpace: 'nowrap' }}>
                          <span
                            style={{
                              fontSize: '11px',
                              fontWeight: 600,
                              padding: '2px 8px',
                              borderRadius: '999px',
                              background: row.badge.bg,
                              color: row.badge.color,
                              border: `1px solid ${row.badge.border}`,
                              whiteSpace: 'nowrap',
                              display: 'inline-block'
                            }}
                          >
                            {row.badge.label}
                          </span>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div
          style={{
            display: 'flex',
            justifyContent: 'flex-end',
            gap: '10px',
            borderTop: '1px solid #e8e2ee',
            paddingTop: '14px',
            marginTop: '6px'
          }}
        >
          <button
            type="button"
            className="action-btn-outline"
            onClick={onClose}
            style={{ padding: '8px 18px', fontSize: '13px' }}
          >
            Close
          </button>
          {onEdit && (
            <button
              type="button"
              className="action-btn-primary"
              onClick={() => {
                onClose();
                onEdit(activeItem);
              }}
              style={{ padding: '8px 18px', fontSize: '13px' }}
            >
              <EditIcon size={14} />
              <span>Edit</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
