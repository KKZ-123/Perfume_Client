import React, { useState, useEffect, useMemo } from 'react';
import { CloseIcon, CheckIcon } from './Icons';
import { API_ENDPOINTS, apiFetch, bulkUpdatePerfumePrices } from '../config/api';
import { buildBulkPricePreview } from '../utils/priceCalculator';

const formatKs = (val) => {
  const num = Number(val) || 0;
  return `${Math.round(num).toLocaleString('en-US')} Ks`;
};

export const BulkPriceModal = ({
  isOpen,
  onClose,
  catalog = [],
  onPricesUpdated
}) => {
  const [brands, setBrands] = useState([]);
  const [brandsLoading, setBrandsLoading] = useState(false);

  const [brandFilter, setBrandFilter] = useState('ALL');
  const [targetScope, setTargetScope] = useState('BOTH'); // 'WHOLE' | 'DECANT' | 'BOTH'
  const [onlyActiveDecants, setOnlyActiveDecants] = useState(true);

  const [changeType, setChangeType] = useState('PERCENTAGE'); // 'PERCENTAGE' | 'FIXED'
  const [operation, setOperation] = useState('INCREASE'); // 'INCREASE' | 'DECREASE' | 'SET'
  const [amountValue, setAmountValue] = useState('');

  const [excludedKeys, setExcludedKeys] = useState({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');

  useEffect(() => {
    if (!isOpen) return;

    let cancelled = false;
    const loadBrands = async () => {
      setBrandsLoading(true);
      try {
        const res = await apiFetch(API_ENDPOINTS.BRANDS, { method: 'GET' });
        const json = await res.json().catch(() => ({}));
        if (!cancelled && res.ok && json?.success && Array.isArray(json.data)) {
          setBrands(json.data);
        }
      } catch {
        // Fallback to brands derived from catalog
      } finally {
        if (!cancelled) setBrandsLoading(false);
      }
    };

    loadBrands();
    return () => {
      cancelled = true;
    };
  }, [isOpen]);

  // Merge API brands and any brands present in the catalog
  const brandOptions = useMemo(() => {
    const map = new Map();
    brands.forEach((b) => {
      if (!b?.name) return;
      const key = String(b.syskey || b.name).trim();
      map.set(b.name.trim().toLowerCase(), {
        value: b.syskey || b.name.trim(),
        syskey: b.syskey || '',
        label: b.name.trim(),
        key
      });
    });

    catalog.forEach((item) => {
      const name = String(item?.brand || item?.brand_name || '').trim();
      if (!name) return;
      const lower = name.toLowerCase();
      if (!map.has(lower)) {
        map.set(lower, {
          value: item.brand_syskey || name,
          syskey: item.brand_syskey || '',
          label: name,
          key: item.brand_syskey || name
        });
      }
    });

    return Array.from(map.values()).sort((a, b) => a.label.localeCompare(b.label));
  }, [brands, catalog]);

  const isPercentageExceeded =
    changeType === 'PERCENTAGE' &&
    amountValue !== '' &&
    !Number.isNaN(Number(amountValue)) &&
    Number(amountValue) > 100;

  const previewRows = useMemo(
    () =>
      buildBulkPricePreview({
        catalog,
        brandFilter,
        targetScope,
        decantSizeFilter: 'ALL',
        onlyActiveDecants,
        changeType,
        operation,
        value: isPercentageExceeded ? '' : amountValue,
        roundTo: 1
      }),
    [
      catalog,
      brandFilter,
      targetScope,
      onlyActiveDecants,
      changeType,
      operation,
      amountValue,
      isPercentageExceeded
    ]
  );

  const selectedChangedRows = useMemo(
    () => previewRows.filter((row) => !excludedKeys[row.rowKey] && row.diff !== 0),
    [previewRows, excludedKeys]
  );

  const allChecked =
    previewRows.length > 0 && previewRows.every((row) => !excludedKeys[row.rowKey]);

  const handleToggleAll = () => {
    if (allChecked) {
      const next = {};
      previewRows.forEach((r) => {
        next[r.rowKey] = true;
      });
      setExcludedKeys(next);
    } else {
      setExcludedKeys({});
    }
  };

  const handleToggleRow = (rowKey) => {
    setExcludedKeys((prev) => ({
      ...prev,
      [rowKey]: !prev[rowKey]
    }));
  };

  const handleChangeTypeSwitch = (nextType) => {
    setChangeType(nextType);
    setAmountValue('');
    if (nextType === 'PERCENTAGE' && operation === 'SET') {
      setOperation('INCREASE');
    }
    if (errorMessage) setErrorMessage('');
  };

  const handleAmountChange = (val) => {
    if (val === '') {
      setAmountValue('');
      if (errorMessage) setErrorMessage('');
      return;
    }

    const num = Number(val);
    if (Number.isNaN(num) || num < 0) {
      return;
    }

    if (changeType === 'PERCENTAGE' && num > 100) {
      return;
    }

    setAmountValue(val);
    if (errorMessage) setErrorMessage('');
  };

  const handleNumberKeyDown = (e) => {
    if (e.key === 'e' || e.key === 'E' || e.key === '+' || e.key === '-') {
      e.preventDefault();
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setErrorMessage('');

    const numVal = Number(amountValue);
    if (amountValue === '' || Number.isNaN(numVal) || numVal < 0) {
      setErrorMessage(
        changeType === 'PERCENTAGE'
          ? 'Please enter a valid percentage between 0 and 100.'
          : 'Please enter a valid non-negative fixed amount.'
      );
      return;
    }

    if (changeType === 'PERCENTAGE' && numVal > 100) {
      setErrorMessage('Percentage must not be greater than 100%.');
      return;
    }

    if (selectedChangedRows.length === 0) {
      setErrorMessage('No items have a price change to apply.');
      return;
    }

    setIsSubmitting(true);

    try {
      const selectedBrand =
        brandFilter === 'ALL'
          ? null
          : brandOptions.find((b) => b.value === brandFilter) || null;
      const resolvedBrandSyskey = selectedBrand?.syskey ? selectedBrand.syskey : null;

      const selectedItemsPayload = selectedChangedRows.map((row) => {
        if (row.targetType === 'WHOLE') {
          return {
            item_type: 'WHOLE',
            perfume_syskey: row.perfumeSyskey || row.perfumeId
          };
        }
        return {
          item_type: 'DECANT',
          decant_price_id: row.decantPriceId
        };
      });

      const payload = {
        brand_syskey: resolvedBrandSyskey,
        apply_to: targetScope,
        change_type: changeType,
        action: operation,
        value: numVal,
        only_active_decant_tiers: Boolean(onlyActiveDecants),
        selected_items: selectedItemsPayload
      };

      const res = await bulkUpdatePerfumePrices(payload);
      const json = await res.json().catch(() => ({}));

      if (res.ok && json?.success !== false) {
        if (onPricesUpdated) {
          onPricesUpdated(selectedChangedRows);
        }
        onClose();
      } else {
        setErrorMessage(
          json?.message ||
            json?.error ||
            `Failed to update prices (HTTP ${res.status}).`
        );
      }
    } catch (err) {
      setErrorMessage(
        err?.message?.includes('fetch')
          ? 'Failed to connect to backend server. Please ensure server is running.'
          : (err?.message || 'Failed to update prices. Please try again.')
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="modal-overlay" onClick={() => !isSubmitting && onClose()} style={{ zIndex: 1050 }}>
      <div
        className="modal-card"
        onClick={(e) => e.stopPropagation()}
        style={{ maxWidth: '780px', width: '95%', maxHeight: '90vh', display: 'flex', flexDirection: 'column' }}
      >
        <div className="modal-header">
          <div>
            <h2 className="modal-title">Update Prices by Brand</h2>
            <p className="card-subtitle">
              Adjust whole bottle or decant prices by percentage (%) or fixed amount (Ks)
            </p>
          </div>
          <button
            type="button"
            className="modal-close-btn"
            onClick={() => !isSubmitting && onClose()}
            disabled={isSubmitting}
            aria-label="Close modal"
          >
            <CloseIcon className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', minHeight: 0, flex: 1 }}>
          <div style={{ overflowY: 'auto', paddingRight: '4px', flex: 1 }}>
            {/* Row 1: Brand & Target Scope */}
            <div className="modal-form-grid-2" style={{ marginBottom: '14px' }}>
              <div className="pos-form-group" style={{ marginBottom: 0 }}>
                <label className="pos-label" htmlFor="bulk-price-brand">
                  Brand {brandsLoading ? '(Loading...)' : ''}
                </label>
                <select
                  id="bulk-price-brand"
                  className="pos-select"
                  value={brandFilter}
                  onChange={(e) => {
                    setBrandFilter(e.target.value);
                    setExcludedKeys({});
                  }}
                  disabled={isSubmitting}
                >
                  <option value="ALL">All Brands</option>
                  {brandOptions.map((b) => (
                    <option key={b.key} value={b.value}>
                      {b.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="pos-form-group" style={{ marginBottom: 0 }}>
                <label className="pos-label">Apply To</label>
                <div className="time-filter-group" style={{ width: '100%' }}>
                  {[
                    { value: 'WHOLE', label: 'Whole Bottle' },
                    { value: 'DECANT', label: 'Decant' },
                    { value: 'BOTH', label: 'Both' }
                  ].map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      className={`time-pill ${targetScope === opt.value ? 'active' : ''}`}
                      style={{ flex: 1 }}
                      onClick={() => {
                        setTargetScope(opt.value);
                        setExcludedKeys({});
                      }}
                      disabled={isSubmitting}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Row 2: Price Change Type & Adjustment Action */}
            <div className="modal-form-grid-2" style={{ marginBottom: '14px' }}>
              <div className="pos-form-group" style={{ marginBottom: 0 }}>
                <label className="pos-label">Price Change Type</label>
                <div className="time-filter-group" style={{ width: '100%' }}>
                  <button
                    type="button"
                    className={`time-pill ${changeType === 'PERCENTAGE' ? 'active' : ''}`}
                    style={{ flex: 1 }}
                    onClick={() => handleChangeTypeSwitch('PERCENTAGE')}
                    disabled={isSubmitting}
                  >
                    Percentage (%)
                  </button>
                  <button
                    type="button"
                    className={`time-pill ${changeType === 'FIXED' ? 'active' : ''}`}
                    style={{ flex: 1 }}
                    onClick={() => handleChangeTypeSwitch('FIXED')}
                    disabled={isSubmitting}
                  >
                    Fixed Amount (Ks)
                  </button>
                </div>
              </div>

              <div className="pos-form-group" style={{ marginBottom: 0 }}>
                <label className="pos-label">Adjustment Action</label>
                <div className="time-filter-group" style={{ width: '100%' }}>
                  <button
                    type="button"
                    className={`time-pill ${operation === 'INCREASE' ? 'active' : ''}`}
                    style={{ flex: 1 }}
                    onClick={() => setOperation('INCREASE')}
                    disabled={isSubmitting}
                  >
                    + Increase
                  </button>
                  <button
                    type="button"
                    className={`time-pill ${operation === 'DECREASE' ? 'active' : ''}`}
                    style={{ flex: 1 }}
                    onClick={() => setOperation('DECREASE')}
                    disabled={isSubmitting}
                  >
                    − Decrease
                  </button>
                  {changeType === 'FIXED' && (
                    <button
                      type="button"
                      className={`time-pill ${operation === 'SET' ? 'active' : ''}`}
                      style={{ flex: 1 }}
                      onClick={() => setOperation('SET')}
                      disabled={isSubmitting}
                    >
                      = Set Price
                    </button>
                  )}
                </div>
              </div>
            </div>

            {/* Row 3: Single Conditional Value Box (Percentage OR Fixed Amount) */}
            <div className="pos-form-group" style={{ marginBottom: '14px' }}>
              {changeType === 'PERCENTAGE' ? (
                <>
                  <label className="pos-label" htmlFor="bulk-price-value">
                    Percentage (%)
                  </label>
                  <input
                    id="bulk-price-value"
                    type="number"
                    min="0"
                    max="100"
                    step="0.1"
                    className="pos-input"
                    placeholder="e.g. 10 (max 100%)"
                    value={amountValue}
                    onChange={(e) => handleAmountChange(e.target.value)}
                    onKeyDown={handleNumberKeyDown}
                    disabled={isSubmitting}
                    required
                  />
                  {isPercentageExceeded && (
                    <div
                      role="alert"
                      style={{
                        marginTop: '6px',
                        fontSize: '12px',
                        fontWeight: 600,
                        color: 'var(--red-alert)'
                      }}
                    >
                      Percentage must not be greater than 100%.
                    </div>
                  )}
                </>
              ) : (
                <>
                  <label className="pos-label" htmlFor="bulk-price-value">
                    {operation === 'SET' ? 'New Fixed Price (Ks)' : 'Fixed Amount (Ks)'}
                  </label>
                  <input
                    id="bulk-price-value"
                    type="number"
                    min="0"
                    step="1"
                    className="pos-input"
                    placeholder="e.g. 5000"
                    value={amountValue}
                    onChange={(e) => handleAmountChange(e.target.value)}
                    onKeyDown={handleNumberKeyDown}
                    disabled={isSubmitting}
                    required
                  />
                </>
              )}
            </div>

            {/* Decant Active Tiers Toggle */}
            {(targetScope === 'DECANT' || targetScope === 'BOTH') && (
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  marginBottom: '14px',
                  padding: '8px 12px',
                  borderRadius: '10px',
                  background: '#faf8fc',
                  border: '1px solid #ede8f3'
                }}
              >
                <label className="pos-remember-toggle" style={{ fontSize: '12.5px' }}>
                  <input
                    type="checkbox"
                    checked={onlyActiveDecants}
                    onChange={(e) => setOnlyActiveDecants(e.target.checked)}
                    disabled={isSubmitting}
                  />
                  <span>Only active decant tiers (skip Sold Out / Inactive)</span>
                </label>
              </div>
            )}

            {/* Live Preview Table */}
            <div
              style={{
                border: '1px solid var(--card-border)',
                borderRadius: '12px',
                overflow: 'hidden',
                marginBottom: '14px'
              }}
            >
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  padding: '10px 14px',
                  background: '#faf8fc',
                  borderBottom: '1px solid #ede8f3',
                  fontSize: '12.5px'
                }}
              >
                <span style={{ fontWeight: 700, color: 'var(--text-main)' }}>
                  Price Preview ({previewRows.length} {previewRows.length === 1 ? 'item' : 'items'})
                </span>
                <span style={{ color: 'var(--purple-brand)', fontWeight: 600 }}>
                  {selectedChangedRows.length} selected with changes
                </span>
              </div>

              <div className="table-responsive" style={{ maxHeight: '240px', overflowY: 'auto' }}>
                <table className="invoices-table" style={{ fontSize: '12.5px' }}>
                  <thead>
                    <tr>
                      <th style={{ width: '36px', textAlign: 'center' }}>
                        <input
                          type="checkbox"
                          checked={allChecked}
                          onChange={handleToggleAll}
                          aria-label="Select all preview rows"
                          disabled={previewRows.length === 0 || isSubmitting}
                        />
                      </th>
                      <th>Perfume & Brand</th>
                      <th>Type</th>
                      <th style={{ textAlign: 'right' }}>Current</th>
                      <th style={{ textAlign: 'right' }}>New Price</th>
                      <th style={{ textAlign: 'right' }}>Change</th>
                    </tr>
                  </thead>
                  <tbody>
                    {previewRows.length === 0 ? (
                      <tr>
                        <td colSpan="6" style={{ textAlign: 'center', padding: '24px', color: 'var(--text-muted)' }}>
                          No matching perfumes or decants found for this brand filter.
                        </td>
                      </tr>
                    ) : (
                      previewRows.map((row) => {
                        const checked = !excludedKeys[row.rowKey];
                        const diffLabel =
                          row.diff === 0
                            ? 'No change'
                            : `${row.diff > 0 ? '+' : '−'}${formatKs(Math.abs(row.diff))}`;

                        return (
                          <tr
                            key={row.rowKey}
                            style={{ opacity: checked ? 1 : 0.5 }}
                          >
                            <td style={{ textAlign: 'center' }}>
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() => handleToggleRow(row.rowKey)}
                                disabled={isSubmitting}
                                aria-label={`Include ${row.perfumeName} ${row.variantLabel}`}
                              />
                            </td>
                            <td>
                              <div style={{ fontWeight: 600, color: 'var(--text-main)' }}>
                                {row.perfumeName}
                              </div>
                              <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                                {row.brandName}
                              </div>
                            </td>
                            <td>
                              <span
                                style={{
                                  fontSize: '11px',
                                  fontWeight: 600,
                                  padding: '2px 8px',
                                  borderRadius: '6px',
                                  background: row.targetType === 'DECANT' ? '#ecfdf5' : '#f3eef8',
                                  color: row.targetType === 'DECANT' ? '#047857' : 'var(--purple-brand)'
                                }}
                              >
                                {row.variantLabel}
                              </span>
                            </td>
                            <td style={{ textAlign: 'right', color: 'var(--text-secondary)' }}>
                              {formatKs(row.currentPrice)}
                            </td>
                            <td style={{ textAlign: 'right', fontWeight: 700, color: 'var(--text-main)' }}>
                              {formatKs(row.newPrice)}
                            </td>
                            <td
                              style={{
                                textAlign: 'right',
                                fontWeight: 600,
                                color:
                                  row.diff > 0
                                    ? 'var(--green-trend)'
                                    : row.diff < 0
                                      ? 'var(--red-alert)'
                                      : 'var(--text-muted)'
                              }}
                            >
                              {diffLabel}
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            {errorMessage && (
              <div className="pos-auth-error-banner" role="alert" style={{ marginBottom: '12px' }}>
                <span>{errorMessage}</span>
              </div>
            )}
          </div>

          <div
            style={{
              display: 'flex',
              justifyContent: 'flex-end',
              gap: '12px',
              borderTop: '1px solid #e8e2ee',
              paddingTop: '14px',
              marginTop: '4px'
            }}
          >
            <button
              type="button"
              className="action-btn-outline"
              onClick={onClose}
              disabled={isSubmitting}
            >
              Cancel
            </button>
            <button
              type="submit"
              className="action-btn-primary"
              disabled={isSubmitting || isPercentageExceeded || selectedChangedRows.length === 0 || amountValue === ''}
              style={{
                padding: '10px 22px',
                opacity: isSubmitting || isPercentageExceeded || selectedChangedRows.length === 0 || amountValue === '' ? 0.72 : 1,
                cursor: isSubmitting ? 'wait' : 'pointer'
              }}
            >
              {isSubmitting ? (
                <>
                  <span className="pos-auth-spinner" style={{ width: '14px', height: '14px' }} />
                  <span>Updating prices...</span>
                </>
              ) : (
                <>
                  <CheckIcon className="w-4 h-4" />
                  <span>Apply to {selectedChangedRows.length} {selectedChangedRows.length === 1 ? 'Item' : 'Items'}</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
