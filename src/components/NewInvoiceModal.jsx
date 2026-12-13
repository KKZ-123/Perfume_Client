import React, { useState, useEffect } from 'react';
import { CloseIcon, CheckIcon, PlusIcon, TrashIcon } from './Icons';
import { API_ENDPOINTS, apiFetch } from '../config/api';

// Helper to generate random invoice ID
const generateInvoiceId = () => {
  const randomSeq = Math.floor(1000 + Math.random() * 9000);
  return `INV-2026-0${randomSeq}`;
};

const getTodayDate = () => {
  const d = new Date();
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

const getCurrentTime = () => {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};

const formatDisplayDate = (issueDate) => {
  try {
    if (issueDate) {
      const parts = issueDate.split('-');
      if (parts.length === 3) {
        const d = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
        return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
      }
    }
  } catch {
    // fallback
  }
  const now = new Date();
  return now.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
};

const formatKsNumber = (val) => {
  const num = Number(val) || 0;
  const isInt = Number.isInteger(num);
  return num.toLocaleString('en-US', {
    minimumFractionDigits: isInt ? 0 : 2,
    maximumFractionDigits: 2
  });
};

const getDecantTiers = (perfume) => {
  if (!perfume) return [];
  const raw = perfume.decantPrices || perfume.decant_prices || [];
  if (!Array.isArray(raw)) return [];
  return raw.filter((d) => {
    const s = String(d.status || 'ACTIVE').trim().toUpperCase();
    return s !== 'INACTIVE' && s !== 'SOLD OUT' && s !== 'SOLD_OUT' && s !== 'SOLD';
  });
};

const createLineItem = (perfume, idSeed = Date.now()) => {
  const tiers = getDecantTiers(perfume);
  const canWhole = Number(perfume?.stock ?? 0) > 0 || tiers.length === 0;
  const defaultSaleType = canWhole ? 'whole' : 'decant';
  const firstTier = tiers[0] || null;
  const defaultPrice =
    defaultSaleType === 'decant' && firstTier
      ? Number(firstTier.sell_price ?? firstTier.price ?? 0)
      : Number(perfume?.price ?? perfume?.sell_price ?? 0);

  return {
    id: idSeed,
    perfumeId: perfume?.id || '',
    saleType: defaultSaleType,
    decantSizeMl: firstTier ? String(firstTier.size_ml) : '',
    qty: 1,
    price: defaultPrice
  };
};

const getRowStockLimits = (items, row, catalog) => {
  const perf = catalog.find((p) => p.id === row?.perfumeId);
  if (!perf || !row) {
    return { maxQty: 99, isExceeded: false, remainingWhole: 0, remainingMl: null };
  }

  if (row.saleType === 'decant') {
    const openBottleBalance = perf.openBottle?.balance_ml ?? perf.balance_ml;
    if (openBottleBalance === undefined || openBottleBalance === null) {
      return { maxQty: 99, isExceeded: false, remainingWhole: Number(perf.stock ?? 0), remainingMl: null };
    }
    const usedMlByOthers = items.reduce((sum, it) => {
      if (it.id !== row.id && it.perfumeId === row.perfumeId && it.saleType === 'decant') {
        return sum + (Number(it.qty) || 0) * (Number(it.decantSizeMl) || 0);
      }
      return sum;
    }, 0);
    const remainingMl = Math.max(0, Number(openBottleBalance) - usedMlByOthers);
    const sizeMl = Number(row.decantSizeMl) || 0;
    const maxQty = sizeMl > 0 ? Math.floor(remainingMl / sizeMl) : 0;
    const requestedMl = (Number(row.qty) || 0) * sizeMl;
    return {
      maxQty,
      isExceeded: requestedMl > remainingMl,
      remainingWhole: Number(perf.stock ?? 0),
      remainingMl
    };
  }

  const totalStock = Number(perf.stock ?? 0);
  const usedByOthers = items.reduce((sum, it) => {
    if (it.id !== row.id && it.perfumeId === row.perfumeId && it.saleType === 'whole') {
      return sum + (Number(it.qty) || 0);
    }
    return sum;
  }, 0);
  const remainingWhole = Math.max(0, totalStock - usedByOthers);
  return {
    maxQty: remainingWhole,
    isExceeded: (Number(row.qty) || 0) > remainingWhole,
    remainingWhole,
    remainingMl: null
  };
};

export const NewInvoiceModal = ({ isOpen, onClose, catalog = [], onCreateInvoice }) => {
  const [invoiceId, setInvoiceId] = useState(generateInvoiceId);
  const [customer, setCustomer] = useState('Walk-in');
  const [customerContact, setCustomerContact] = useState('');
  const [issueDate, setIssueDate] = useState(getTodayDate);
  const [issueTime, setIssueTime] = useState(getCurrentTime);
  const [notes, setNotes] = useState('');
  const [items, setItems] = useState([]);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');

  // Reset form and initialize default line item whenever modal opens
  useEffect(() => {
    if (!isOpen) return;
    setInvoiceId(generateInvoiceId());
    setCustomer('Walk-in');
    setCustomerContact('');
    setIssueDate(getTodayDate());
    setIssueTime(getCurrentTime());
    setNotes('');
    setIsSubmitting(false);
    setSubmitError('');
    const defaultPerfume =
      catalog.find((p) => Number(p.stock ?? 0) > 0 || getDecantTiers(p).length > 0) || catalog[0] || null;
    setItems([createLineItem(defaultPerfume, Date.now())]);
  }, [isOpen, catalog]);

  if (!isOpen) return null;

  // Add line item (prefer a perfume that still has unallocated stock)
  const handleAddItem = () => {
    const availablePerfume =
      catalog.find((p) => {
        const usedWhole = items.reduce(
          (sum, it) => (it.perfumeId === p.id && it.saleType === 'whole' ? sum + (Number(it.qty) || 0) : sum),
          0
        );
        const remainingWhole = Number(p.stock ?? 0) - usedWhole;
        const tiers = getDecantTiers(p);
        const openBal = p.openBottle?.balance_ml ?? p.balance_ml;
        const usedDecantMl = items.reduce(
          (sum, it) =>
            it.perfumeId === p.id && it.saleType === 'decant'
              ? sum + (Number(it.qty) || 0) * (Number(it.decantSizeMl) || 0)
              : sum,
          0
        );
        const hasRemainingDecant =
          tiers.length > 0 && (openBal === undefined || openBal === null || Number(openBal) - usedDecantMl > 0);
        return remainingWhole > 0 || hasRemainingDecant;
      }) ||
      catalog[0] ||
      null;
    setItems((prev) => [...prev, createLineItem(availablePerfume, Date.now() + Math.random())]);
  };

  // Remove line item
  const handleRemoveItem = (id) => {
    if (items.length <= 1) return;
    setItems((prev) => prev.filter((it) => it.id !== id));
  };

  // Update line item perfume
  const handlePerfumeChange = (id, perfumeId) => {
    const selected = catalog.find((p) => p.id === perfumeId);
    const tiers = getDecantTiers(selected);
    setItems((prev) =>
      prev.map((it) => {
        if (it.id !== id) return it;
        const nextSaleType =
          it.saleType === 'decant' && tiers.length > 0
            ? 'decant'
            : Number(selected?.stock ?? 0) > 0 || tiers.length === 0
              ? 'whole'
              : 'decant';
        const firstTier = tiers[0] || null;
        const nextPrice =
          nextSaleType === 'decant' && firstTier
            ? Number(firstTier.sell_price ?? firstTier.price ?? 0)
            : Number(selected?.price ?? selected?.sell_price ?? 0);

        return {
          ...it,
          perfumeId,
          saleType: nextSaleType,
          decantSizeMl: firstTier ? String(firstTier.size_ml) : '',
          qty: 1,
          price: nextPrice
        };
      })
    );
  };

  // Unified Type / Size change: "whole" or "decant:<size_ml>"
  const handleTypeSizeChange = (id, combinedValue) => {
    setItems((prev) =>
      prev.map((it) => {
        if (it.id !== id) return it;
        const perf = catalog.find((p) => p.id === it.perfumeId);
        const tiers = getDecantTiers(perf);

        if (combinedValue.startsWith('decant:')) {
          const sizeMl = combinedValue.slice('decant:'.length);
          const matchedTier = tiers.find((t) => String(t.size_ml) === String(sizeMl)) || tiers[0];
          if (!matchedTier) return it;
          return {
            ...it,
            saleType: 'decant',
            decantSizeMl: String(matchedTier.size_ml),
            qty: 1,
            price: Number(matchedTier.sell_price ?? matchedTier.price ?? 0)
          };
        }

        return {
          ...it,
          saleType: 'whole',
          qty: 1,
          price: Number(perf?.price ?? perf?.sell_price ?? 0)
        };
      })
    );
  };

  // Update item quantity (clamped to remaining available stock across all rows)
  const handleQtyChange = (id, qty) => {
    const parsedQty = Math.max(1, parseInt(qty, 10) || 1);
    setItems((prev) =>
      prev.map((it) => {
        if (it.id !== id) return it;
        const { maxQty } = getRowStockLimits(prev, it, catalog);
        const clampedQty = maxQty > 0 ? Math.min(parsedQty, maxQty) : 1;
        return { ...it, qty: clampedQty };
      })
    );
  };

  // Update item price
  const handlePriceChange = (id, price) => {
    const validPrice = Math.max(0, parseFloat(price) || 0);
    setItems((prev) => prev.map((it) => (it.id === id ? { ...it, price: validPrice } : it)));
  };

  // Validate combined stock across all rows per perfume
  const stockErrors = [];
  const perfumeIdsInInvoice = Array.from(new Set(items.map((it) => it.perfumeId).filter(Boolean)));
  perfumeIdsInInvoice.forEach((pid) => {
    const perf = catalog.find((p) => p.id === pid);
    if (!perf) return;
    const totalWhole = items.reduce(
      (sum, it) => (it.perfumeId === pid && it.saleType === 'whole' ? sum + (Number(it.qty) || 0) : sum),
      0
    );
    const availableWhole = Number(perf.stock ?? 0);
    if (totalWhole > availableWhole) {
      stockErrors.push(
        `${perf.name} ${perf.size || ''}: requested ${totalWhole} ${totalWhole === 1 ? 'bottle' : 'bottles'}, but only ${availableWhole} available.`
      );
    }

    const openBal = perf.openBottle?.balance_ml ?? perf.balance_ml;
    if (openBal !== undefined && openBal !== null) {
      const totalDecantMl = items.reduce(
        (sum, it) =>
          it.perfumeId === pid && it.saleType === 'decant'
            ? sum + (Number(it.qty) || 0) * (Number(it.decantSizeMl) || 0)
            : sum,
        0
      );
      if (totalDecantMl > Number(openBal)) {
        stockErrors.push(
          `${perf.name} ${perf.size || ''}: requested ${formatKsNumber(totalDecantMl)} ml decant, but only ${formatKsNumber(openBal)} ml available.`
        );
      }
    }
  });

  // Calculate totals (no tax %)
  const total = items.reduce((sum, it) => sum + it.qty * it.price, 0);
  const totalItemsCount = items.reduce((sum, it) => sum + it.qty, 0);

  // Submit handler
  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!customer.trim() || items.length === 0 || stockErrors.length > 0 || isSubmitting) return;

    setSubmitError('');
    setIsSubmitting(true);

    const finalInvoiceNo = invoiceId.trim() || generateInvoiceId();
    const finalTime = issueTime || getCurrentTime();
    const formattedTime = finalTime.length === 5 ? `${finalTime}:00` : finalTime;
    const finalDate = issueDate || getTodayDate();
    const invoiceDateIso = `${finalDate}T${formattedTime}`;

    const apiPayload = {
      invoice_no: finalInvoiceNo,
      invoice_date: invoiceDateIso,
      customer_name: customer.trim(),
      phone: customerContact.trim(),
      notes: notes.trim(),
      payment_method: 'Cash',
      items: items.map((it) => {
        const perf = catalog.find((p) => p.id === it.perfumeId) || {};
        const isDecant = it.saleType === 'decant';
        const sizeMl = isDecant ? Number(it.decantSizeMl) || 0 : Number(perf.size_ml) || 0;

        return {
          perfume_syskey: perf.syskey || perf.perfume_id || perf.id || it.perfumeId,
          item_type: isDecant ? 'DECANT' : 'WHOLE',
          size_ml: sizeMl,
          qty: Number(it.qty) || 1,
          unit_price: Number(it.price) || 0
        };
      })
    };

    try {
      const res = await apiFetch(API_ENDPOINTS.INVOICES, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(apiPayload)
      });

      const resData = await res.json().catch(() => ({}));
      if (!res.ok || resData.success === false) {
        setSubmitError(resData.message || resData.error || 'Failed to create invoice. Please try again.');
        setIsSubmitting(false);
        return;
      }

      // Best-effort sync of decant price tier status to 'Sold Out' via /api/decantprices/:id
      const decantItemsToUpdate = items.filter((it) => it.saleType === 'decant');
      await Promise.all(
        decantItemsToUpdate.map(async (it) => {
          const perf = catalog.find((p) => p.id === it.perfumeId);
          const tiers = getDecantTiers(perf);
          const matchedTier = tiers.find((t) => String(t.size_ml) === String(it.decantSizeMl));
          const tierId = matchedTier?.syskey || matchedTier?.id;
          if (!tierId) return;
          try {
            await apiFetch(`${API_ENDPOINTS.DECANTPRICES}/${encodeURIComponent(tierId)}`, {
              method: 'PUT',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ status: 'Sold Out' })
            });
          } catch {
            // Backend /api/invoices may already handle perfume_decantprice status update
          }
        })
      );

      const lineItems = items.map((it) => {
        const perf = catalog.find((p) => p.id === it.perfumeId) || {};
        const isDecant = it.saleType === 'decant';
        const sizeMl = isDecant ? Number(it.decantSizeMl) || 0 : Number(perf.size_ml) || 0;

        return {
          perfumeId: it.perfumeId,
          perfume: { name: perf.name || 'Custom Fragrance' },
          name: perf.name || 'Custom Fragrance',
          type: isDecant ? 'decant' : 'whole',
          isDecant,
          size_ml: sizeMl,
          size: isDecant ? `Decant · ${it.decantSizeMl} ml` : `Whole bottle · ${perf.size || '100 ml'}`,
          qty: it.qty,
          price: it.price,
          total: +(it.qty * it.price).toFixed(2)
        };
      });

      const displayDate = formatDisplayDate(finalDate);
      const createdData = resData.data && typeof resData.data === 'object' ? resData.data : {};

      const newInvoice = {
        id: createdData.invoice_no || createdData.id || finalInvoiceNo,
        time: finalTime,
        date: displayDate,
        createddate:
          createdData.createddate ??
          createdData.createdDate ??
          createdData.created_date ??
          createdData.created_at ??
          invoiceDateIso,
        customer: customer.trim(),
        customerContact: customerContact.trim(),
        items: totalItemsCount,
        total: `${formatKsNumber(total)} Ks`,
        rawTotal: total,
        subtotal: total,
        payment: 'Cash',
        status: createdData.status || 'Paid',
        notes: notes.trim(),
        lineItems
      };

      if (onCreateInvoice) {
        onCreateInvoice(newInvoice);
      }
      onClose();
    } catch (err) {
      setSubmitError(err?.message || 'Network error while creating invoice.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="modal-overlay" onClick={onClose} style={{ zIndex: 1050 }}>
      <div
        className="modal-card new-invoice-modal-card"
        onClick={(e) => e.stopPropagation()}
        style={{ maxWidth: '780px', width: '94%', maxHeight: '90vh', overflowY: 'auto' }}
      >
        {/* Header */}
        <div className="modal-header">
          <div>
            <span className="header-eyebrow" style={{ fontSize: '11px' }}>Boutique Sales · Invoicing</span>
            <h2 className="modal-title" style={{ fontSize: '20px', marginTop: '2px' }}>New Invoice</h2>
            <p className="card-subtitle">Generate and register customer sales invoice</p>
          </div>
          <button type="button" className="modal-close-btn" onClick={onClose} title="Close modal">
            <CloseIcon className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit}>
          {/* Top Invoice Metadata Grid */}
          <div className="modal-form-grid-3">
            <div className="pos-form-group" style={{ marginBottom: 0 }}>
              <label className="pos-label">Invoice Number</label>
              <input
                type="text"
                className="pos-input"
                value={invoiceId}
                onChange={(e) => setInvoiceId(e.target.value)}
                placeholder="INV-2026-0XXXX"
                required
                style={{ fontWeight: 600, fontFamily: 'monospace' }}
              />
            </div>

            <div className="pos-form-group" style={{ marginBottom: 0 }}>
              <label className="pos-label">Invoice Date</label>
              <input
                type="date"
                className="pos-input"
                value={issueDate}
                onChange={(e) => setIssueDate(e.target.value)}
                required
              />
            </div>

            <div className="pos-form-group" style={{ marginBottom: 0 }}>
              <label className="pos-label">Time</label>
              <input
                type="time"
                className="pos-input"
                value={issueTime}
                onChange={(e) => setIssueTime(e.target.value)}
                required
              />
            </div>
          </div>

          {/* Customer Details */}
          <div className="modal-form-grid-2">
            <div className="pos-form-group" style={{ marginBottom: 0 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <label className="pos-label">Customer Name</label>
                <div style={{ display: 'flex', gap: '6px', marginBottom: '4px' }}>
                  <button
                    type="button"
                    onClick={() => setCustomer('Walk-in')}
                    className="time-pill"
                    style={{ padding: '2px 8px', fontSize: '11px', cursor: 'pointer' }}
                  >
                    Walk-in
                  </button>
                  <button
                    type="button"
                    onClick={() => setCustomer('VIP Client')}
                    className="time-pill"
                    style={{ padding: '2px 8px', fontSize: '11px', cursor: 'pointer' }}
                  >
                    VIP
                  </button>
                </div>
              </div>
              <input
                type="text"
                className="pos-input"
                value={customer}
                onChange={(e) => setCustomer(e.target.value)}
                placeholder="e.g. Daw Thin, Walk-in, Ko Zaw"
                required
              />
            </div>

            <div className="pos-form-group" style={{ marginBottom: 0 }}>
              <label className="pos-label">Phone</label>
              <input
                type="text"
                className="pos-input"
                value={customerContact}
                onChange={(e) => setCustomerContact(e.target.value)}
                placeholder="09XXXXXXXXX"
              />
            </div>
          </div>

          {/* Line Items Section */}
          <div style={{ marginBottom: '20px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
              <span className="pos-label" style={{ marginBottom: 0 }}>Fragrance Items</span>
              <button
                type="button"
                onClick={handleAddItem}
                className="action-btn-outline"
                style={{ padding: '4px 10px', fontSize: '12px', display: 'inline-flex', alignItems: 'center', gap: '4px' }}
              >
                <PlusIcon className="w-3.5 h-3.5" />
                <span>Add Item</span>
              </button>
            </div>

            <div className="invoice-items-table-wrapper" style={{ border: '1px solid #ebe6f0', borderRadius: '10px', overflowX: 'auto', WebkitOverflowScrolling: 'touch' }}>
              <table style={{ width: '100%', minWidth: '580px', borderCollapse: 'collapse', fontSize: '13px' }}>
                <thead>
                  <tr style={{ background: '#faf8fc', borderBottom: '1px solid #ebe6f0', textAlign: 'left', color: 'var(--text-secondary)' }}>
                    <th style={{ padding: '9px 12px', fontWeight: 600 }}>Fragrance</th>
                    <th style={{ padding: '9px 10px', width: '185px', fontWeight: 600 }}>Type / Size</th>
                    <th style={{ padding: '9px 8px', width: '68px', fontWeight: 600 }}>Qty</th>
                    <th style={{ padding: '9px 8px', width: '105px', fontWeight: 600 }}>Price (Ks)</th>
                    <th style={{ padding: '9px 12px', width: '105px', fontWeight: 600, textAlign: 'right' }}>Total (Ks)</th>
                    <th style={{ padding: '9px 6px', width: '34px' }}></th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((item) => {
                    const selectedPerf = catalog.find((p) => p.id === item.perfumeId);
                    const decantTiers = getDecantTiers(selectedPerf);
                    const hasDecantOption = decantTiers.length > 0;
                    const openBottleBalance = selectedPerf?.openBottle?.balance_ml ?? selectedPerf?.balance_ml;
                    const { maxQty, isExceeded } = getRowStockLimits(items, item, catalog);
                    const typeSizeValue =
                      item.saleType === 'decant' && hasDecantOption
                        ? `decant:${item.decantSizeMl || decantTiers[0]?.size_ml}`
                        : 'whole';
                    const lineTotal = formatKsNumber(item.qty * item.price);
                    const stockSubtext =
                      item.saleType === 'decant'
                        ? `Decant stock: ${
                            openBottleBalance !== undefined && openBottleBalance !== null
                              ? formatKsNumber(openBottleBalance)
                              : '—'
                          } ml`
                        : `${formatKsNumber(selectedPerf?.stock ?? 0)} ${
                            Number(selectedPerf?.stock ?? 0) === 1 ? 'bottle' : 'bottles'
                          } available`;

                    return (
                      <tr key={item.id} style={{ borderBottom: '1px solid #f2edf6', verticalAlign: 'top' }}>
                        <td style={{ padding: '8px 12px' }}>
                          <select
                            className="pos-select"
                            value={item.perfumeId}
                            onChange={(e) => handlePerfumeChange(item.id, e.target.value)}
                            style={{ padding: '6px 8px', fontSize: '13px', fontWeight: 500 }}
                          >
                            {catalog.length === 0 ? (
                              <option value="" disabled>No fragrances registered</option>
                            ) : (
                              catalog.map((perf) => (
                                <option key={perf.id} value={perf.id}>
                                  {perf.name} {perf.size || ''}
                                </option>
                              ))
                            )}
                          </select>
                          {selectedPerf && (
                            <div
                              style={{
                                marginTop: '4px',
                                fontSize: '11.5px',
                                fontStyle: 'italic',
                                color: 'var(--text-muted)'
                              }}
                            >
                              {stockSubtext}
                            </div>
                          )}
                        </td>

                        <td style={{ padding: '8px 10px' }}>
                          <select
                            className="pos-select"
                            value={typeSizeValue}
                            onChange={(e) => handleTypeSizeChange(item.id, e.target.value)}
                            style={{ padding: '6px 8px', fontSize: '13px' }}
                            required
                          >
                            <option value="whole">
                              Whole bottle · {selectedPerf?.size || '100 ml'}
                            </option>
                            {decantTiers.map((tier, idx) => (
                              <option key={tier.id || idx} value={`decant:${tier.size_ml}`}>
                                Decant · {tier.size_ml} ml
                              </option>
                            ))}
                          </select>
                        </td>

                        <td style={{ padding: '8px 8px' }}>
                          <input
                            type="number"
                            min="1"
                            max={maxQty > 0 ? maxQty : 1}
                            className="pos-input"
                            value={item.qty}
                            onChange={(e) => handleQtyChange(item.id, e.target.value)}
                            style={{
                              padding: '6px 6px',
                              fontSize: '13px',
                              textAlign: 'center',
                              borderColor: isExceeded ? '#dc2626' : undefined,
                              color: isExceeded ? '#dc2626' : undefined
                            }}
                          />
                        </td>

                        <td style={{ padding: '8px 8px' }}>
                          <input
                            type="number"
                            step="1"
                            min="0"
                            className="pos-input"
                            value={item.price}
                            onChange={(e) => handlePriceChange(item.id, e.target.value)}
                            style={{ padding: '6px 8px', fontSize: '13px' }}
                          />
                        </td>

                        <td style={{ padding: '8px 12px', textAlign: 'right', fontWeight: 600, paddingTop: '14px' }}>
                          {lineTotal}
                        </td>

                        <td style={{ padding: '8px 6px', textAlign: 'center', paddingTop: '10px' }}>
                          {items.length > 1 && (
                            <button
                              type="button"
                              onClick={() => handleRemoveItem(item.id)}
                              style={{
                                background: 'transparent',
                                border: 'none',
                                color: 'var(--red-alert)',
                                cursor: 'pointer',
                                padding: '4px',
                                borderRadius: '4px'
                              }}
                              title="Remove item"
                            >
                              <TrashIcon className="w-4 h-4" />
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            {stockErrors.length > 0 && (
              <div
                style={{
                  marginTop: '8px',
                  padding: '8px 12px',
                  borderRadius: '8px',
                  background: '#fef2f2',
                  border: '1px solid #fecaca',
                  color: '#dc2626',
                  fontSize: '12px',
                  fontWeight: 500
                }}
              >
                {stockErrors.map((err, i) => (
                  <div key={i}>{err}</div>
                ))}
              </div>
            )}
          </div>

          {/* Notes field */}
          <div className="pos-form-group" style={{ marginBottom: '16px' }}>
            <label className="pos-label">Notes / Remarks (Optional)</label>
            <input
              type="text"
              className="pos-input"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="e.g. Gift packaging requested, customer discount, etc."
            />
          </div>

          {/* Financial Summary Card */}
          <div className="pos-cart-list" style={{ marginBottom: '20px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '6px', fontSize: '13px' }}>
              <span style={{ color: 'var(--text-secondary)' }}>Total Fragrance Items:</span>
              <span style={{ fontWeight: 600 }}>{Number(totalItemsCount).toLocaleString('en-US')} units</span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', borderTop: '1px solid #e8e2ee', paddingTop: '10px', marginTop: '6px' }}>
              <div>
                <span style={{ fontWeight: 700, fontSize: '16px', display: 'block' }}>Invoice Total</span>
              </div>
              <span style={{ fontWeight: 700, fontSize: '22px', color: 'var(--purple-brand)' }}>
                {formatKsNumber(total)} Ks
              </span>
            </div>
          </div>

          {submitError && (
            <div
              style={{
                marginBottom: '14px',
                padding: '10px 12px',
                borderRadius: '8px',
                background: '#fef2f2',
                border: '1px solid #fecaca',
                color: '#dc2626',
                fontSize: '12.5px',
                fontWeight: 500
              }}
            >
              {submitError}
            </div>
          )}

          {/* Action Buttons */}
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '12px' }}>
            <button type="button" className="action-btn-outline" onClick={onClose} disabled={isSubmitting}>
              Cancel
            </button>
            <button
              type="submit"
              className="action-btn-primary"
              disabled={stockErrors.length > 0 || isSubmitting}
              style={{
                padding: '10px 24px',
                opacity: stockErrors.length > 0 || isSubmitting ? 0.72 : 1,
                cursor: stockErrors.length > 0 || isSubmitting ? 'not-allowed' : 'pointer'
              }}
            >
              {isSubmitting ? (
                <>
                  <span className="pos-auth-spinner" style={{ width: '14px', height: '14px' }} />
                  <span>Creating...</span>
                </>
              ) : (
                <>
                  <CheckIcon className="w-4 h-4" />
                  <span>Create</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
