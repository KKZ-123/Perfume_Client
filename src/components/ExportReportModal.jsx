import React from 'react';
import { CloseIcon, DownloadReportIcon } from './Icons';

const escapeCsvField = (value) => {
  const str = String(value ?? '');
  if (/[",\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
};

export const ExportReportModal = ({ isOpen, onClose, data }) => {
  if (!isOpen) return null;

  const recentInvoices = data?.recentInvoices || [];
  const periodText = data?.header?.periodLabel || data?.header?.date || 'Current Period';
  const totalSalesText = data?.metrics?.todaySales?.value || '0 Ks';
  const invoiceCountText = `${data?.metrics?.invoices?.value ?? recentInvoices.length} invoices`;
  const reorderCount = Number(data?.metrics?.needsReorder?.rawValue ?? data?.metrics?.needsReorder?.value ?? 0);
  const reorderText =
    reorderCount > 0
      ? `${reorderCount} ${reorderCount === 1 ? 'item requires' : 'items require'} reorder`
      : 'All stock healthy';

  const handleDownloadCSV = () => {
    const headerRow = 'Invoice,Date,Time,Customer,Items,Total,Payment,Status\n';
    const rows = recentInvoices
      .map((e) =>
        [
          escapeCsvField(e.id),
          escapeCsvField(e.date || ''),
          escapeCsvField(e.time || ''),
          escapeCsvField(e.customer),
          escapeCsvField(e.items),
          escapeCsvField(e.total),
          escapeCsvField(e.payment),
          escapeCsvField(e.status)
        ].join(',')
      )
      .join('\n');

    const blob = new Blob([headerRow + rows], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.setAttribute('href', url);
    link.setAttribute('download', `Prestige_Sales_Report_${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    onClose();
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div>
            <h2 className="modal-title">Export Sales Report</h2>
            <p className="card-subtitle">Generate boutique summary statement</p>
          </div>
          <button className="modal-close-btn" onClick={onClose}>
            <CloseIcon className="w-4 h-4" />
          </button>
        </div>

        <div style={{ marginBottom: '20px' }}>
          <div className="pos-cart-list">
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '8px' }}>
              <span style={{ color: 'var(--text-secondary)' }}>Boutique:</span>
              <span style={{ fontWeight: 600 }}>Prestige Perfume Studio · {data?.header?.location || 'Main boutique'}</span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '8px' }}>
              <span style={{ color: 'var(--text-secondary)' }}>Reporting Period:</span>
              <span style={{ fontWeight: 600 }}>{periodText}</span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '8px' }}>
              <span style={{ color: 'var(--text-secondary)' }}>Total Revenue:</span>
              <span style={{ fontWeight: 700, color: 'var(--green-trend)' }}>{totalSalesText}</span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '8px' }}>
              <span style={{ color: 'var(--text-secondary)' }}>Transactions:</span>
              <span style={{ fontWeight: 600 }}>{invoiceCountText}</span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span style={{ color: 'var(--text-secondary)' }}>Stock Alerts:</span>
              <span
                style={{
                  fontWeight: 600,
                  color: reorderCount > 0 ? 'var(--red-alert)' : 'var(--green-trend)'
                }}
              >
                {reorderText}
              </span>
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '12px' }}>
          <button type="button" className="action-btn-outline" onClick={onClose}>
            Close
          </button>
          <button
            type="button"
            className="action-btn-primary"
            onClick={handleDownloadCSV}
            style={{ padding: '10px 22px' }}
          >
            <DownloadReportIcon className="w-4 h-4" />
            <span>Download CSV Report</span>
          </button>
        </div>
      </div>
    </div>
  );
};
