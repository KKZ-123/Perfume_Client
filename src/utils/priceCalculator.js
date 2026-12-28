export const roundPriceValue = (rawPrice, roundTo = 1) => {
  const safeVal = Math.max(0, Number(rawPrice) || 0);
  const step = Number(roundTo) || 1;
  if (step <= 1) {
    return Math.round(safeVal);
  }
  return Math.max(0, Math.round(safeVal / step) * step);
};

export const calculateAdjustedPrice = ({
  currentPrice,
  changeType = 'PERCENTAGE', // 'PERCENTAGE' | 'FIXED'
  operation = 'INCREASE', // 'INCREASE' | 'DECREASE' | 'SET'
  value = 0,
  roundTo = 1
}) => {
  const base = Math.max(0, Number(currentPrice) || 0);
  const numVal = Number(value);
  if (Number.isNaN(numVal) || numVal < 0) {
    return base;
  }
  if (changeType === 'PERCENTAGE' && numVal > 100) {
    return base;
  }

  let nextRaw = base;
  if (operation === 'SET') {
    nextRaw = numVal;
  } else if (changeType === 'PERCENTAGE') {
    const delta = base * (numVal / 100);
    nextRaw = operation === 'DECREASE' ? base - delta : base + delta;
  } else {
    nextRaw = operation === 'DECREASE' ? base - numVal : base + numVal;
  }

  return roundPriceValue(nextRaw, roundTo);
};

export const isDecantTierActive = (tier) => {
  const s = String(tier?.status || 'ACTIVE').trim().toUpperCase();
  return s !== 'INACTIVE' && s !== 'SOLD OUT' && s !== 'SOLD_OUT' && s !== 'SOLD';
};

export const buildBulkPricePreview = ({
  catalog = [],
  brandFilter = 'ALL', // 'ALL' or brand name / syskey
  targetScope = 'BOTH', // 'WHOLE' | 'DECANT' | 'BOTH'
  decantSizeFilter = 'ALL', // 'ALL' or numeric string e.g. '10'
  onlyActiveDecants = true,
  changeType = 'PERCENTAGE',
  operation = 'INCREASE',
  value = '',
  roundTo = 1
}) => {
  const hasNumericValue = value !== '' && !Number.isNaN(Number(value)) && Number(value) >= 0;
  const rows = [];

  catalog.forEach((item) => {
    if (!item) return;

    const itemBrand = String(item.brand || item.brand_name || '').trim();
    const itemBrandSyskey = String(item.brand_syskey || '').trim();

    if (brandFilter !== 'ALL') {
      const filterLower = String(brandFilter).trim().toLowerCase();
      const matchesBrand =
        (itemBrandSyskey && itemBrandSyskey.toLowerCase() === filterLower) ||
        (itemBrand && itemBrand.toLowerCase() === filterLower);
      if (!matchesBrand) return;
    }

    const perfumeId = item.perfume_id || item.id || item.syskey || '';
    const perfumeSyskey = item.syskey || item.perfume_id || item.id || '';

    // Whole bottle row
    if (targetScope === 'WHOLE' || targetScope === 'BOTH') {
      const currentPrice = Number(item.sell_price ?? item.price ?? 0) || 0;
      const newPrice = hasNumericValue
        ? calculateAdjustedPrice({ currentPrice, changeType, operation, value, roundTo })
        : currentPrice;

      rows.push({
        rowKey: `whole:${perfumeId}`,
        targetType: 'WHOLE',
        perfumeId,
        perfumeSyskey,
        perfume: item,
        brandName: itemBrand || 'Unbranded',
        perfumeName: item.name || 'Unnamed Fragrance',
        variantLabel: `Whole · ${item.size || `${item.size_ml || 100} ml`}`,
        currentPrice,
        newPrice,
        diff: newPrice - currentPrice
      });
    }

    // Decant tier rows
    if (targetScope === 'DECANT' || targetScope === 'BOTH') {
      const tiers = Array.isArray(item.decantPrices)
        ? item.decantPrices
        : Array.isArray(item.decant_prices)
          ? item.decant_prices
          : [];

      tiers.forEach((tier, idx) => {
        if (onlyActiveDecants && !isDecantTierActive(tier)) return;
        const sizeMl = Number(tier.size_ml ?? 0);
        if (decantSizeFilter !== 'ALL' && String(sizeMl) !== String(decantSizeFilter)) {
          return;
        }

        const rawDecantId = tier.decant_price_id ?? tier.autoid ?? tier.id ?? tier.syskey ?? null;
        const decantPriceId =
          rawDecantId !== null && rawDecantId !== '' && /^\d+$/.test(String(rawDecantId))
            ? Number(rawDecantId)
            : rawDecantId;
        const tierId = tier.syskey || tier.id || (rawDecantId !== null ? String(rawDecantId) : '');
        const currentPrice = Number(tier.sell_price ?? tier.price ?? 0) || 0;
        const newPrice = hasNumericValue
          ? calculateAdjustedPrice({ currentPrice, changeType, operation, value, roundTo })
          : currentPrice;

        rows.push({
          rowKey: `decant:${perfumeId}:${tierId || sizeMl || idx}`,
          targetType: 'DECANT',
          perfumeId,
          perfumeSyskey,
          perfume: item,
          tierId,
          decantPriceId,
          tierIndex: idx,
          tier,
          sizeMl,
          brandName: itemBrand || 'Unbranded',
          perfumeName: item.name || 'Unnamed Fragrance',
          variantLabel: `Decant · ${sizeMl} ml`,
          currentPrice,
          newPrice,
          diff: newPrice - currentPrice
        });
      });
    }
  });

  return rows;
};
