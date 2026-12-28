import React, { useState } from 'react';
import { PlusIcon, BoxStockIcon, EditIcon, TrashIcon, CloseIcon } from './Icons';
import { StockRegisterModal } from './StockRegisterModal';
import { StockDetailModal } from './StockDetailModal';
import { BulkPriceModal } from './BulkPriceModal';
import { PerfumeThumbnail } from './PerfumeThumbnail';
import { getPerfumeImageUrl } from '../utils/imageHelper';

// Helper to format numeric values with comma separators, without $ and without trailing .00
const formatNumberValue = (val) => {
  if (val === undefined || val === null || val === '') return '—';
  const num = typeof val === 'number' ? val : parseFloat(String(val).replace(/[^0-9.-]+/g, ''));
  if (isNaN(num)) return '—';
  if (num === 0) return '0';
  // Strip trailing .00 or clean decimal without trailing zeroes
  const isInt = Number.isInteger(num);
  const formattedStr = isInt ? String(num) : String(parseFloat(num.toFixed(2)));
  const parts = formattedStr.split('.');
  parts[0] = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return parts.join('.');
};

export const StockRegisterView = ({ catalog = [], invoices = [], onRestock, onRegisterStock, onDeleteStock, onPricesUpdated }) => {
  const [filter, setFilter] = useState('all');
  const [search, setSearch] = useState('');
  
  // Stock Register & Edit Modal state
  const [isRegisterModalOpen, setIsRegisterModalOpen] = useState(false);
  const [isBulkPriceModalOpen, setIsBulkPriceModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState(null);

  // Stock Detail Modal state
  const [selectedItem, setSelectedItem] = useState(null);

  // Delete confirmation modal state
  const [deletingItem, setDeletingItem] = useState(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const lowStockCount = catalog.filter(
    (item) => Number(item.stock ?? 0) <= Number(item.reorderLevel ?? 0)
  ).length;

  const filteredCatalog = catalog.filter((item) => {
    const q = search.trim().toLowerCase();
    const matchesSearch =
      !q ||
      (item.name && item.name.toLowerCase().includes(q)) ||
      (item.brand && item.brand.toLowerCase().includes(q)) ||
      (item.sku && item.sku.toLowerCase().includes(q)) ||
      (item.category && item.category.toLowerCase().includes(q)) ||
      (item.gender && item.gender.toLowerCase().includes(q));

    if (filter === 'low') {
      return matchesSearch && Number(item.stock ?? 0) <= Number(item.reorderLevel ?? 0);
    }
    return matchesSearch;
  });

  const handleOpenRegisterModal = () => {
    setEditingItem(null);
    setIsRegisterModalOpen(true);
  };

  const handleOpenEditModal = (item) => {
    setEditingItem(item);
    setIsRegisterModalOpen(true);
  };

  const handleOpenDeleteModal = (item) => {
    setDeletingItem(item);
  };

  const handleConfirmDelete = async () => {
    if (!deletingItem) return;
    setIsDeleting(true);
    try {
      if (onDeleteStock) {
        await onDeleteStock(deletingItem.id, deletingItem);
      }
    } finally {
      setIsDeleting(false);
      setDeletingItem(null);
    }
  };

  const handleStockSubmitted = (stockData) => {
    if (onRegisterStock) {
      onRegisterStock(stockData);
    } else if (stockData.isExisting && onRestock) {
      onRestock(stockData.existingId, stockData.stock);
    }
  };

  return (
    <div className="dashboard-content-wrapper">
      <header className="dashboard-header">
        <div className="header-left">
          <span className="header-eyebrow">Inventory Ledger · Main boutique</span>
          <h1 className="dashboard-title">Stock</h1>
        </div>

        <div className="header-actions">
          {/* Search perfume, SKU, category */}
          <input
            type="text"
            placeholder="Search perfume, SKU, category..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pos-input header-search-input"
          />

          {/* Filter Pills */}
          <div className="time-filter-group">
            <button
              type="button"
              className={`time-pill ${filter === 'all' ? 'active' : ''}`}
              onClick={() => setFilter('all')}
            >
              All items ({formatNumberValue(catalog.length)})
            </button>
            <button
              type="button"
              className={`time-pill ${filter === 'low' ? 'active' : ''}`}
              onClick={() => setFilter('low')}
            >
              Low stock ({formatNumberValue(lowStockCount)})
            </button>
          </div>

          {/* Bulk Price Update Button */}
          <button
            type="button"
            className="action-btn-outline"
            onClick={() => setIsBulkPriceModalOpen(true)}
            disabled={catalog.length === 0}
            title="Update whole bottle or decant prices by brand"
          >
            <EditIcon size={14} />
            <span>Update Prices</span>
          </button>

          {/* Register Stock Button */}
          <button 
            type="button"
            className="action-btn-primary"
            onClick={handleOpenRegisterModal}
            title="Register new fragrance or decant inventory"
          >
            <PlusIcon className="w-4 h-4" />
            <span>Register</span>
          </button>
        </div>
      </header>

      <div className="dashboard-card">
        <div className="table-responsive">
          <table className="invoices-table stock-table">
            <thead>
              <tr>
                <th>Fragrance</th>
                <th className="col-sku">SKU</th>
                <th className="col-concentration">Concentration</th>
                <th className="col-size">Size</th>
                <th className="col-orig-price">Original Price</th>
                <th className="col-price">Price</th>
                <th className="col-stock">In Stock</th>
                <th style={{ textAlign: 'center', width: '100px' }}>Action</th>
              </tr>
            </thead>
            <tbody>
              {filteredCatalog.length === 0 ? (
                <tr>
                  <td colSpan="8" style={{ textAlign: 'center', padding: search.trim() ? '36px 20px' : '40px 20px', color: 'var(--text-muted)' }}>
                    {search.trim() ? (
                      <div style={{ fontSize: '14px', color: 'var(--text-secondary)', fontWeight: 500 }}>
                        No inventory items found
                      </div>
                    ) : (
                      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '10px' }}>
                        <BoxStockIcon className="w-8 h-8" style={{ color: 'var(--text-muted)', opacity: 0.6 }} />
                        <div style={{ fontWeight: 600, fontSize: '15px', color: 'var(--text-main)' }}>
                          No inventory items found
                        </div>
                        <div style={{ fontSize: '13px' }}>
                          {filter === 'low'
                            ? 'All fragrances are currently above their reorder level.'
                            : 'Your stock register has no registered items yet.'}
                        </div>
                        <button
                          type="button"
                          onClick={handleOpenRegisterModal}
                          className="action-btn-primary"
                          style={{ marginTop: '6px', fontSize: '12px', padding: '6px 16px' }}
                        >
                          <PlusIcon className="w-3.5 h-3.5" />
                          <span>Register First Fragrance</span>
                        </button>
                      </div>
                    )}
                  </td>
                </tr>
              ) : (
                filteredCatalog.map((item) => {
                  const isOutOfStock = item.stock === 0;
                  const isLowStock = item.stock > 0 && item.stock <= item.reorderLevel;

                  return (
                    <tr
                      key={item.id}
                      onClick={() => setSelectedItem(item)}
                      style={{ cursor: 'pointer' }}
                      title={`View ${item.name} stock & decant details`}
                    >
                      <td>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                          <PerfumeThumbnail
                            src={getPerfumeImageUrl(item)}
                            alt={item.name || 'Perfume'}
                            size={38}
                            borderRadius={8}
                          />
                          <div style={{ minWidth: 0 }}>
                            <div style={{ fontWeight: 600, color: 'var(--text-main)', display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                              <span>{item.name}</span>
                              {item.brand && (
                                <span style={{ fontSize: '10.5px', padding: '1px 6px', borderRadius: '4px', background: '#ede9fe', color: 'var(--purple-brand)', fontWeight: 600 }}>
                                  {item.brand}
                                </span>
                              )}
                              {item.gender && (
                                <span style={{ fontSize: '10.5px', padding: '1px 6px', borderRadius: '4px', background: '#f3eef8', color: 'var(--purple-brand)', fontWeight: 600 }}>
                                  {item.gender}
                                </span>
                              )}
                              {item.hasDecant && (
                                <span 
                                  style={{ fontSize: '10.5px', padding: '1px 6px', borderRadius: '4px', background: '#ecfdf5', color: '#047857', fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: '3px' }}
                                  title={`Decant open bottle: ${item.openBottle?.code || 'Active'} · ${item.openBottle?.balance_ml ?? item.size_ml} ml available`}
                                >
                                  <span>🧪 Decant ({item.openBottle?.balance_ml ?? item.size_ml} ml)</span>
                                </span>
                              )}
                            </div>
                            {item.notes && (
                              <div style={{ fontSize: '11.5px', color: 'var(--text-muted)' }}>{item.notes}</div>
                            )}
                            {item.hasDecant && Array.isArray(item.decantPrices) && item.decantPrices.length > 0 && (
                              <div style={{ fontSize: '11px', color: 'var(--purple-brand)', marginTop: '2px', fontWeight: 500 }}>
                                Decant portions: {item.decantPrices.map(d => `${d.size_ml}ml`).join(' · ')}
                              </div>
                            )}
                          </div>
                        </div>
                      </td>
                      <td className="col-sku" style={{ fontFamily: 'monospace', color: 'var(--purple-brand)', fontWeight: 600 }}>
                        {item.sku}
                      </td>
                      <td className="col-concentration">{item.concentration || '—'}</td>
                      <td className="col-size">{item.size || '—'}</td>
                      <td className="col-orig-price">
                        <div style={{ fontWeight: 600, color: 'var(--text-secondary)' }}>
                          {formatNumberValue(item.originalPrice ?? item.original_price)}
                        </div>
                      </td>
                      <td className="col-price">
                        <div style={{ fontWeight: 700, color: 'var(--text-main)' }}>
                          {formatNumberValue(item.price ?? item.sell_price)}
                        </div>
                      </td>
                      <td className="col-stock" style={{ fontWeight: 700, fontSize: '14px' }}>
                        <span style={{ color: isOutOfStock ? 'var(--red-alert)' : isLowStock ? 'var(--amber-badge-text)' : 'inherit' }}>
                          {formatNumberValue(item.stock)} units
                        </span>
                      </td>
                      <td style={{ whiteSpace: 'nowrap', textAlign: 'center' }}>
                        <div style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '6px' }}>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleOpenEditModal(item);
                            }}
                            className="action-btn-outline"
                            style={{
                              padding: '6px',
                              display: 'inline-flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              color: 'var(--purple-brand)',
                              borderColor: '#d8cfe6'
                            }}
                            title={`Edit ${item.name}`}
                            aria-label={`Edit ${item.name}`}
                          >
                            <EditIcon size={14} />
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleOpenDeleteModal(item);
                            }}
                            className="action-btn-outline"
                            style={{
                              padding: '6px',
                              display: 'inline-flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              color: '#dc2626',
                              borderColor: '#fca5a5',
                              background: '#fff5f5'
                            }}
                            title={`Delete ${item.name}`}
                            aria-label={`Delete ${item.name}`}
                          >
                            <TrashIcon size={14} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Stock Detail Modal */}
      <StockDetailModal
        isOpen={Boolean(selectedItem)}
        onClose={() => setSelectedItem(null)}
        item={selectedItem}
        invoices={invoices}
        onEdit={handleOpenEditModal}
      />

      {/* Stock Register / Edit Modal */}
      <StockRegisterModal
        isOpen={isRegisterModalOpen}
        onClose={() => {
          setIsRegisterModalOpen(false);
          setEditingItem(null);
        }}
        catalog={catalog}
        onRegisterStock={handleStockSubmitted}
        editItem={editingItem}
      />

      {/* Bulk Price Update by Brand Modal */}
      {isBulkPriceModalOpen && (
        <BulkPriceModal
          isOpen={isBulkPriceModalOpen}
          onClose={() => setIsBulkPriceModalOpen(false)}
          catalog={catalog}
          onPricesUpdated={onPricesUpdated}
        />
      )}

      {/* Delete Confirmation Modal */}
      {deletingItem && (
        <div className="modal-overlay" onClick={() => !isDeleting && setDeletingItem(null)} style={{ zIndex: 1050 }}>
          <div
            className="modal-card logout-modal-card"
            onClick={(e) => e.stopPropagation()}
            style={{ maxWidth: '440px' }}
          >
            <div className="modal-header">
              <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                <div
                  style={{
                    width: '38px',
                    height: '38px',
                    borderRadius: '10px',
                    background: '#fef2f2',
                    color: '#dc2626',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center'
                  }}
                >
                  <TrashIcon size={18} />
                </div>
                <div>
                  <h2 className="modal-title" style={{ fontSize: '18px', color: '#111827' }}>Delete Fragrance</h2>
                  <p className="card-subtitle">Permanent inventory removal</p>
                </div>
              </div>
              <button
                className="modal-close-btn"
                onClick={() => !isDeleting && setDeletingItem(null)}
                aria-label="Close modal"
                disabled={isDeleting}
              >
                <CloseIcon className="w-4 h-4" />
              </button>
            </div>

            <div className="logout-modal-body" style={{ paddingTop: '8px' }}>
              <p style={{ color: 'var(--text-secondary)', fontSize: '13.5px', lineHeight: 1.5, marginBottom: '14px' }}>
                Are you sure you want to delete <strong>{deletingItem.name}</strong> ({deletingItem.sku || 'No SKU'})? This will permanently remove it from your stock catalog.
              </p>

              <div
                style={{
                  background: '#faf7fc',
                  border: '1px solid #e8e2ee',
                  borderRadius: '8px',
                  padding: '10px 14px',
                  marginBottom: '18px',
                  fontSize: '12.5px'
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '4px' }}>
                  <span style={{ color: 'var(--text-muted)' }}>Stock Level:</span>
                  <span style={{ fontWeight: 600, color: 'var(--text-main)' }}>{formatNumberValue(deletingItem.stock)} units</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span style={{ color: 'var(--text-muted)' }}>Concentration & Size:</span>
                  <span style={{ fontWeight: 600, color: 'var(--text-main)' }}>
                    {deletingItem.concentration || deletingItem.type || 'EDP'} · {deletingItem.size || '100 ml'}
                  </span>
                </div>
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
                <button
                  type="button"
                  className="action-btn-outline"
                  onClick={() => setDeletingItem(null)}
                  disabled={isDeleting}
                  style={{ padding: '8px 16px', fontSize: '13px' }}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleConfirmDelete}
                  disabled={isDeleting}
                  style={{
                    padding: '8px 18px',
                    fontSize: '13px',
                    fontWeight: 600,
                    borderRadius: '8px',
                    border: 'none',
                    background: '#dc2626',
                    color: '#ffffff',
                    cursor: isDeleting ? 'not-allowed' : 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '6px',
                    opacity: isDeleting ? 0.7 : 1
                  }}
                >
                  <TrashIcon size={14} />
                  <span>{isDeleting ? 'Deleting...' : 'Confirm Delete'}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
