import React, { useState } from 'react';
import {
  ArrowUpTrend,
  ArrowDownTrend,
  AlertWarning,
  DownloadReportIcon,
  ArrowRightIcon,
  PlusIcon
} from './Icons';
import { InvoiceReceiptModal } from './InvoiceReceiptModal';
import { formatKs } from '../utils/dashboardMapper';

const TIME_RANGES = ['Today', '7 days', '30 days', 'This month', 'Custom'];

export const DashboardView = ({
  data,
  activeTimeRange = 'This month',
  onTimeRangeChange,
  customRange,
  onCustomRangeChange,
  isLoading = false,
  error = null,
  onRetry,
  onOpenStock,
  onOpenInvoices,
  onNewSale,
  onExportReport
}) => {
  const [selectedDate, setSelectedDate] = useState('');
  const [hoveredDate, setHoveredDate] = useState(null);
  const [selectedInvoice, setSelectedInvoice] = useState(null);
  const [draftRange, setDraftRange] = useState(null);

  const draftStartDate = draftRange?.startdate ?? customRange?.startdate ?? '';
  const draftEndDate = draftRange?.endate ?? customRange?.endate ?? '';

  const chartDays = data?.salesChart?.days || [];

  // Build responsive SVG line chart geometry
  const chartWidth = 640;
  const chartHeight = 250;
  const padLeft = 38;
  const padRight = 38;
  const padTop = 36;
  const padBottom = 36;
  const plotWidth = chartWidth - padLeft - padRight;
  const plotHeight = chartHeight - padTop - padBottom;
  const yBottom = padTop + plotHeight;

  const maxRawAmount = Math.max(
    ...chartDays.map((d) => Number(d.rawAmount) || 0),
    1
  );
  const yMax = maxRawAmount * 1.1;

  const chartPoints = chartDays.map((item, idx) => {
    const x =
      chartDays.length > 1
        ? padLeft + (idx / (chartDays.length - 1)) * plotWidth
        : padLeft + plotWidth / 2;
    const val = Number(item.rawAmount) || 0;
    const y = yBottom - (val / yMax) * plotHeight;
    const pointKey = item.date || `${item.day}-${idx}`;
    return { ...item, x, y, pointKey };
  });

  const buildLinePath = (pts) => {
    if (pts.length === 0) return '';
    return pts
      .map((pt, i) => `${i === 0 ? 'M' : 'L'} ${pt.x} ${pt.y}`)
      .join(' ');
  };

  const linePath = buildLinePath(chartPoints);
  const areaPath =
    chartPoints.length > 0
      ? `${linePath} L ${chartPoints[chartPoints.length - 1].x} ${yBottom} L ${chartPoints[0].x} ${yBottom} Z`
      : '';
  const gridRatios = [0, 0.33, 0.66, 1];
  const defaultActivePt = chartPoints.find((pt) => pt.active) || chartPoints[chartPoints.length - 1];
  const resolvedSelectedKey = chartPoints.some(
    (pt) => pt.pointKey === selectedDate || pt.date === selectedDate
  )
    ? selectedDate
    : (defaultActivePt?.date || defaultActivePt?.pointKey || '');
  const highlightedKey = hoveredDate || resolvedSelectedKey;
  const isDenseChart = chartPoints.length > 10;

  const handleApplyCustomRange = (e) => {
    e.preventDefault();
    if (!draftStartDate || !draftEndDate) return;
    const start = draftStartDate <= draftEndDate ? draftStartDate : draftEndDate;
    const end = draftStartDate <= draftEndDate ? draftEndDate : draftStartDate;
    setDraftRange(null);
    if (onCustomRangeChange) {
      onCustomRangeChange({ startdate: start, endate: end });
    }
  };

  const metrics = data?.metrics || {};
  const todaySalesMetric = metrics.todaySales || {};
  const invoicesMetric = metrics.invoices || {};
  const avgBasketMetric = metrics.averageBasket || {};
  const reorderMetric = metrics.needsReorder || {};

  const paymentMethods = data?.salesSummary?.byPaymentMethod || [];
  const stockSummary = data?.currentStockSummary || {};
  const topSellers = data?.topSellers || [];
  const recentInvoices = data?.recentInvoices || [];
  const lowStockAlerts = data?.lowStockAlerts || [];

  const getTrendClass = (trend) => {
    if (trend === 'up') return 'trend-up';
    if (trend === 'alert') return 'trend-alert';
    return 'trend-down';
  };

  return (
    <div className="dashboard-content-wrapper">
      {/* Top Header */}
      <header className="dashboard-header">
        <div className="header-left">
          <span className="header-eyebrow">
            {data?.header?.date} · {data?.header?.location}
            {data?.header?.periodLabel ? ` · Period: ${data.header.periodLabel}` : ''}
          </span>
          <h1 className="dashboard-title" style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            <span>{data?.header?.title || 'Sales dashboard'}</span>
            {isLoading && (
              <span
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                  fontFamily: 'var(--font-sans)',
                  fontSize: '12px',
                  fontWeight: 600,
                  color: 'var(--purple-brand)',
                  background: '#f3eef8',
                  padding: '4px 10px',
                  borderRadius: '9999px'
                }}
              >
                <span className="pos-auth-spinner-dark" />
                <span>Loading...</span>
              </span>
            )}
          </h1>
        </div>

        <div className="header-actions">
          {/* Time range pills */}
          <div className="time-filter-group">
            {TIME_RANGES.map((range) => (
              <button
                key={range}
                type="button"
                className={`time-pill ${activeTimeRange === range ? 'active' : ''}`}
                onClick={() => onTimeRangeChange && onTimeRangeChange(range)}
              >
                {range}
              </button>
            ))}
          </div>

          {/* Export Report Pill Button */}
          <button
            type="button"
            className="action-btn-outline"
            onClick={onExportReport}
            title="Download sales report"
          >
            <DownloadReportIcon className="w-4 h-4" />
            <span>Export report</span>
          </button>

          {/* Quick POS New Sale Button */}
          <button
            type="button"
            className="action-btn-primary"
            onClick={onNewSale}
            title="Ring up a new sale"
          >
            <PlusIcon className="w-4 h-4" />
            <span>New sale</span>
          </button>
        </div>
      </header>

      {/* Custom Date Range Bar */}
      {activeTimeRange === 'Custom' && (
        <form
          onSubmit={handleApplyCustomRange}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '10px',
            flexWrap: 'wrap',
            marginBottom: '18px',
            padding: '10px 14px',
            borderRadius: '12px',
            background: '#ffffff',
            border: '1px solid var(--card-border)'
          }}
        >
          <span style={{ fontSize: '12.5px', fontWeight: 600, color: 'var(--text-secondary)' }}>
            Date range:
          </span>
          <input
            type="date"
            className="pos-input"
            value={draftStartDate}
            onChange={(e) =>
              setDraftRange({ startdate: e.target.value, endate: draftEndDate })
            }
            style={{ width: 'auto', padding: '6px 10px', fontSize: '12.5px' }}
            aria-label="Start date"
            required
          />
          <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>to</span>
          <input
            type="date"
            className="pos-input"
            value={draftEndDate}
            onChange={(e) =>
              setDraftRange({ startdate: draftStartDate, endate: e.target.value })
            }
            style={{ width: 'auto', padding: '6px 10px', fontSize: '12.5px' }}
            aria-label="End date"
            required
          />
          <button
            type="submit"
            className="action-btn-primary"
            style={{ padding: '6px 14px', fontSize: '12.5px' }}
            disabled={isLoading}
          >
            Apply
          </button>
        </form>
      )}

      {/* Error Banner */}
      {error && (
        <div
          role="alert"
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '12px',
            marginBottom: '18px',
            padding: '12px 16px',
            borderRadius: '12px',
            background: '#fef2f2',
            border: '1px solid #fecaca',
            color: '#991b1b',
            fontSize: '13px',
            fontWeight: 500
          }}
        >
          <span>{error}</span>
          {onRetry && (
            <button
              type="button"
              onClick={onRetry}
              className="action-btn-outline"
              style={{ padding: '5px 12px', fontSize: '12px' }}
            >
              Retry
            </button>
          )}
        </div>
      )}

      {/* KPI 4 Cards Grid */}
      <section className="metrics-grid" style={{ opacity: isLoading ? 0.72 : 1, transition: 'opacity 0.2s ease' }}>
        {/* Total Sales */}
        <div className="metric-card">
          <span className="metric-label">
            {todaySalesMetric.label || (activeTimeRange === 'Today' ? "Today's sales" : `${activeTimeRange} sales`)}
          </span>
          <div className="metric-value">{todaySalesMetric.value || '0 Ks'}</div>
          <div className={`metric-indicator ${getTrendClass(todaySalesMetric.trend)}`}>
            {todaySalesMetric.trend === 'up' && <ArrowUpTrend className="w-3.5 h-3.5" />}
            <span>{todaySalesMetric.change || '0 units sold'}</span>
          </div>
        </div>

        {/* Invoices */}
        <div className="metric-card">
          <span className="metric-label">{invoicesMetric.label || 'Invoices'}</span>
          <div className="metric-value">{invoicesMetric.value ?? '0'}</div>
          <div className={`metric-indicator ${getTrendClass(invoicesMetric.trend)}`}>
            {invoicesMetric.trend === 'up' && <ArrowUpTrend className="w-3.5 h-3.5" />}
            <span>{invoicesMetric.change || 'No invoices in period'}</span>
          </div>
        </div>

        {/* Average basket */}
        <div className="metric-card">
          <span className="metric-label">{avgBasketMetric.label || 'Average basket'}</span>
          <div className="metric-value">{avgBasketMetric.value || '0 Ks'}</div>
          <div className={`metric-indicator ${getTrendClass(avgBasketMetric.trend)}`}>
            {avgBasketMetric.trend === 'down' && <ArrowDownTrend className="w-3.5 h-3.5" />}
            <span>{avgBasketMetric.change || 'Whole 0 Ks · Decant 0 Ks'}</span>
          </div>
        </div>

        {/* Needs reorder */}
        <div className="metric-card" onClick={onOpenStock} style={{ cursor: 'pointer' }}>
          <span className="metric-label">{reorderMetric.label || 'Needs reorder'}</span>
          <div className="metric-value">{reorderMetric.value ?? '0'}</div>
          <div className={`metric-indicator ${getTrendClass(reorderMetric.trend)}`}>
            {reorderMetric.trend === 'alert' ? (
              <AlertWarning className="w-3.5 h-3.5" />
            ) : (
              <ArrowUpTrend className="w-3.5 h-3.5" />
            )}
            <span>{reorderMetric.alert || '0 out of stock'}</span>
          </div>
        </div>
      </section>

      {/* Middle Row: Sales Chart & Top Sellers */}
      <section className="dashboard-row-grid">
        {/* Daily Sales Chart */}
        <div className="dashboard-card">
          <div className="card-header-flex">
            <div>
              <h2 className="card-title">{data?.salesChart?.title || 'Sales'}</h2>
              <p className="card-subtitle">{data?.salesChart?.subtitle || 'Revenue after discounts'}</p>
            </div>
            <div className="card-header-right">
              <div className="stat-label-small">{data?.salesChart?.totalLabel || 'Period total'}</div>
              <div className="stat-value-large">{data?.salesChart?.totalValue || '0 Ks'}</div>
            </div>
          </div>

          {/* Line Chart Container */}
          {chartPoints.length === 0 ? (
            <div
              className="line-chart-container"
              style={{ color: 'var(--text-muted)', fontSize: '13.5px' }}
            >
              {isLoading ? 'Loading sales chart...' : 'No daily sales recorded for this period.'}
            </div>
          ) : (
            <div className="line-chart-container">
              <svg
                className="line-chart-svg"
                viewBox={`0 0 ${chartWidth} ${chartHeight}`}
                preserveAspectRatio="xMidYMid meet"
                role="img"
                aria-label="Daily sales trend"
              >
                <defs>
                  <linearGradient id="salesAreaGradient" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#6b2f8a" stopOpacity="0.22" />
                    <stop offset="100%" stopColor="#6b2f8a" stopOpacity="0.01" />
                  </linearGradient>
                </defs>

                {/* Subtle horizontal gridlines */}
                {gridRatios.map((ratio, idx) => {
                  const gy = padTop + ratio * plotHeight;
                  return (
                    <line
                      key={idx}
                      x1={padLeft - 12}
                      y1={gy}
                      x2={chartWidth - padRight + 12}
                      y2={gy}
                      className={idx === gridRatios.length - 1 ? 'line-chart-baseline' : 'line-chart-gridline'}
                    />
                  );
                })}

                {/* Soft gradient area under the line */}
                {areaPath && (
                  <path d={areaPath} fill="url(#salesAreaGradient)" />
                )}

                {/* Smooth sales trend line */}
                {linePath && (
                  <path
                    d={linePath}
                    fill="none"
                    className="line-chart-stroke"
                  />
                )}

                {/* Interactive points, vertical guide, value labels, and day labels */}
                {chartPoints.map((pt, idx) => {
                  const isActive =
                    highlightedKey === pt.pointKey ||
                    highlightedKey === pt.date ||
                    (highlightedKey === '' && pt.active);
                  const colWidth =
                    chartPoints.length > 1
                      ? Math.max(14, plotWidth / (chartPoints.length - 1))
                      : plotWidth;

                  const showAmountLabel = !isDenseChart || isActive || pt.rawAmount > 0;
                  const showDayLabel =
                    !isDenseChart ||
                    isActive ||
                    idx === 0 ||
                    idx === chartPoints.length - 1 ||
                    idx % 5 === 0;

                  return (
                    <g
                      key={pt.pointKey}
                      className={`line-chart-point-group ${isActive ? 'active' : ''}`}
                      onClick={() => setSelectedDate(pt.date || pt.pointKey)}
                      onMouseEnter={() => setHoveredDate(pt.date || pt.pointKey)}
                      onMouseLeave={() => setHoveredDate(null)}
                    >
                      <title>{`${pt.date || pt.day}: ${pt.fullAmount || pt.amount} (${pt.invoiceCount ?? 0} ${pt.invoiceCount === 1 ? 'invoice' : 'invoices'})`}</title>

                      {/* Invisible hit column for easy click/hover */}
                      <rect
                        x={pt.x - colWidth / 2}
                        y={0}
                        width={colWidth}
                        height={chartHeight}
                        fill="transparent"
                      />

                      {/* Vertical dashed guide line for active/hovered day */}
                      {isActive && (
                        <line
                          x1={pt.x}
                          y1={pt.y + 6}
                          x2={pt.x}
                          y2={yBottom}
                          className="line-chart-guide"
                        />
                      )}

                      {/* Outer halo for active/hovered point */}
                      {isActive && (
                        <circle
                          cx={pt.x}
                          cy={pt.y}
                          r="11"
                          className="line-chart-halo"
                        />
                      )}

                      {/* Point marker */}
                      <circle
                        cx={pt.x}
                        cy={pt.y}
                        r={isActive ? 5.5 : isDenseChart && pt.rawAmount === 0 ? 2.5 : 4.5}
                        className={`line-chart-dot ${isActive ? 'active' : ''}`}
                      />

                      {/* Revenue amount label */}
                      {showAmountLabel && (
                        <text
                          x={pt.x}
                          y={Math.max(16, pt.y - 14)}
                          textAnchor="middle"
                          className={`line-chart-amount ${isActive ? 'active' : ''}`}
                        >
                          {pt.amount}
                        </text>
                      )}

                      {/* Day label on X-axis */}
                      {showDayLabel && (
                        <text
                          x={pt.x}
                          y={chartHeight - 10}
                          textAnchor="middle"
                          className={`line-chart-day ${isActive ? 'active' : ''}`}
                        >
                          {pt.day}
                        </text>
                      )}
                    </g>
                  );
                })}
              </svg>
            </div>
          )}

          {/* Payment Methods Breakdown */}
          {paymentMethods.length > 0 && (
            <div
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                gap: '10px',
                marginTop: '14px',
                paddingTop: '12px',
                borderTop: '1px solid #f0ecf4',
                fontSize: '12px',
                color: 'var(--text-secondary)'
              }}
            >
              <span style={{ fontWeight: 600, color: 'var(--text-muted)' }}>By payment:</span>
              {paymentMethods.map((pm, idx) => (
                <span
                  key={`${pm.payment_method || 'pm'}-${idx}`}
                  style={{
                    background: '#f7f4fb',
                    color: 'var(--text-main)',
                    padding: '3px 10px',
                    borderRadius: '9999px',
                    fontWeight: 600
                  }}
                >
                  {pm.payment_method}: {formatKs(pm.total_amount)} ({pm.invoice_count})
                </span>
              ))}
            </div>
          )}
        </div>

        {/* Top sellers */}
        <div className="dashboard-card">
          <div className="card-header-flex">
            <div>
              <h2 className="card-title">
                {activeTimeRange === 'Today' ? 'Top sellers today' : 'Top sellers'}
              </h2>
              <p className="card-subtitle">
                By revenue{data?.header?.periodLabel ? ` · ${data.header.periodLabel}` : ''}
              </p>
            </div>
          </div>

          {topSellers.length === 0 ? (
            <div style={{ padding: '32px 12px', textAlign: 'center', color: 'var(--text-muted)', fontSize: '13.5px' }}>
              {isLoading ? 'Loading top sellers...' : 'No fragrance sales in this period.'}
            </div>
          ) : (
            <div className="top-sellers-list">
              {topSellers.map((item) => (
                <div key={item.id} className="top-seller-item">
                  <div className="top-seller-info-row">
                    <span className="top-seller-name">{item.name}</span>
                    <span className="top-seller-revenue">{item.revenue}</span>
                  </div>
                  <div className="top-seller-units">
                    {item.units} {item.units === 1 ? 'unit' : 'units'}
                    {item.variants ? ` · ${item.variants}` : ''}
                  </div>
                  <div className="top-seller-bar-track">
                    <div
                      className="top-seller-bar-fill"
                      style={{ width: `${item.percent}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Bottom Row: Recent Invoices & Low Stock Alerts */}
      <section className="dashboard-row-grid">
        {/* Recent Invoices Table */}
        <div className="dashboard-card">
          <div className="card-header-flex">
            <div>
              <h2 className="card-title">Recent invoices</h2>
              <p className="card-subtitle">
                {invoicesMetric.value ?? 0} total{data?.header?.periodLabel ? ` · ${data.header.periodLabel}` : ''}
              </p>
            </div>
            <button
              type="button"
              className="card-header-link"
              onClick={onOpenInvoices}
              style={{ background: 'none', border: 'none' }}
            >
              View all
            </button>
          </div>

          {recentInvoices.length === 0 ? (
            <div style={{ padding: '28px 12px', textAlign: 'center', color: 'var(--text-muted)', fontSize: '13.5px' }}>
              {isLoading ? 'Loading invoices...' : 'No invoices found in this period.'}
            </div>
          ) : (
            <div className="table-responsive">
              <table className="invoices-table dashboard-table">
                <thead>
                  <tr>
                    <th>Invoice</th>
                    <th className="col-time">Time</th>
                    <th>Customer</th>
                    <th className="col-items">Items</th>
                    <th>Total</th>
                    <th className="col-payment">Payment</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {recentInvoices.slice(0, 6).map((inv) => (
                    <tr
                      key={inv.syskey || inv.id}
                      onClick={() => setSelectedInvoice(inv)}
                      style={{ cursor: 'pointer' }}
                      title="Click to view invoice receipt"
                    >
                      <td className="invoice-id-cell">{inv.id}</td>
                      <td className="invoice-time-cell col-time" title={inv.date || ''}>
                        {inv.shortDateTime || inv.time}
                      </td>
                      <td className="invoice-customer-cell">{inv.customer}</td>
                      <td className="invoice-items-cell col-items">{inv.items}</td>
                      <td className="invoice-total-cell">{inv.total}</td>
                      <td className="invoice-payment-cell col-payment">{inv.payment}</td>
                      <td>
                        <span className={`status-badge ${String(inv.status || 'paid').toLowerCase()}`}>
                          {inv.status}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Low Stock Alerts */}
        <div className="dashboard-card">
          <div className="card-header-flex">
            <div>
              <h2 className="card-title">Low stock alerts</h2>
              <p className="card-subtitle">
                {stockSummary.totalWholeBottles ?? 0} whole bottles · {stockSummary.totalOpenBottles ?? 0} open ({stockSummary.totalOpenBottleMl ?? 0} ml)
              </p>
            </div>
            <div className="card-header-right">
              <div className="stat-label-small">Stock value</div>
              <div style={{ fontSize: '14px', fontWeight: 700, color: 'var(--text-main)' }}>
                {formatKs(stockSummary.totalStockValue ?? 0)}
              </div>
            </div>
          </div>

          {lowStockAlerts.length === 0 ? (
            <div style={{ padding: '24px 12px', textAlign: 'center', color: 'var(--text-muted)', fontSize: '13.5px' }}>
              {isLoading ? 'Checking stock levels...' : 'All fragrances are above reorder level.'}
            </div>
          ) : (
            <div className="low-stock-list">
              {lowStockAlerts.map((item) => (
                <div key={item.id} className="low-stock-item">
                  <div className="low-stock-info">
                    <span className="low-stock-name">{item.name}</span>
                    <span className="low-stock-reorder">
                      {item.code ? `${item.code}` : `Reorder at ${item.reorderAt}`}
                      {item.openBottleCount > 0 ? ` · Open: ${item.openBottleBalanceMl} ml` : ''}
                    </span>
                  </div>
                  <span className={`stock-tag ${item.badgeType}`}>
                    {item.status}
                  </span>
                </div>
              ))}
            </div>
          )}

          <button type="button" className="card-footer-action" onClick={onOpenStock}>
            <span>Open stock register</span>
            <ArrowRightIcon className="w-4 h-4" />
          </button>
        </div>
      </section>

      <InvoiceReceiptModal
        isOpen={Boolean(selectedInvoice)}
        onClose={() => setSelectedInvoice(null)}
        invoice={selectedInvoice}
      />
    </div>
  );
};
