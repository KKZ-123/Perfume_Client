import React, { useState, useEffect, useRef } from 'react';
import { CloseIcon, PlusIcon, BoxStockIcon, ChevronDownIcon, CheckIcon, TrashIcon, FlaskIcon } from './Icons';
import { API_BASE_URL, API_ENDPOINTS, apiFetch, getAccessToken, registerDecantStock } from '../config/api';
import { PerfumeThumbnail } from './PerfumeThumbnail';
import { getPerfumeImageUrl, processPerfumeImageFile } from '../utils/imageHelper';

// Categories list matching luxury perfumery standards
const CATEGORIES = [
  'Woody / Oriental',
  'Floral',
  'Warm Spice',
  'Fresh / Citrus',
  'Oud / Amber',
  'Gourmand',
  'Aromatic / Fougère',
  'Chypre / Leather'
];

// Concentrations / Types
const CONCENTRATIONS = [
  { value: 'EDP', label: 'EDP — Eau de Parfum' },
  { value: 'EDT', label: 'EDT — Eau de Toilette' },
  { value: 'Extrait', label: 'Extrait — Extrait de Parfum' },
  { value: 'EDC', label: 'EDC — Cologne' },
  { value: 'Oil', label: 'Parfum Oil' }
];

// Genders
const GENDERS = ['Male', 'Female', 'Unisex'];

// Standard perfume sizes
const SIZES = ['30 ml', '50 ml', '100 ml', '150 ml', '200 ml'];

// Helper to generate a standardized SKU based on name, concentration, and size
const generateSuggestedSku = (name, concentration, size) => {
  const nameParts = (name || 'PERF').trim().split(/\s+/);
  const initials = nameParts.length === 1 
    ? nameParts[0].slice(0, 3).toUpperCase() 
    : nameParts.map(p => p[0]).join('').slice(0, 3).toUpperCase();
  
  let concCode = 'EDP';
  const cStr = typeof concentration === 'object' ? concentration.value : String(concentration || '');
  if (cStr.includes('Extrait') || cStr === 'EXT' || cStr === 'Extrait') concCode = 'EXT';
  else if (cStr.includes('Toilette') || cStr === 'EDT') concCode = 'EDT';
  else if (cStr.includes('Cologne') || cStr === 'EDC') concCode = 'EDC';
  else if (cStr.includes('Oil')) concCode = 'OIL';

  const sizeCode = (String(size) || '100').replace(/[^0-9]/g, '') || '100';
  return `${initials}-${concCode}-${sizeCode}`;
};

// Helper to format numeric values with comma separators, without $ and without trailing .00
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

// Helper to determine if stock deduction (1 sealed bottle) is required for decant:
// Deducts 1 bottle if:
// 1. No open bottle exists yet for this fragrance
// 2. The remaining open bottle balance is 0 ml
// 3. The total decant ml required (sum of decant sizes) exceeds the remaining balance (e.g. 50ml + 55ml = 105ml > 90ml balance)
// 4. Any single decant size exceeds the remaining balance (e.g. 95ml size > 90ml balance)
// Does NOT deduct if the existing balance is sufficient to cover the decant sizes.
const calculateDecantStockDeduction = (perfume, balanceVal, sizesList) => {
  const hasExistingOpenBottle = Boolean(
    perfume?.openBottle?.code ||
    perfume?.open_bottle?.code ||
    (perfume?.openBottle?.balance_ml !== undefined && perfume?.openBottle?.balance_ml !== null) ||
    (perfume?.open_bottle?.balance_ml !== undefined && perfume?.open_bottle?.balance_ml !== null) ||
    (perfume?.balance_ml !== undefined && perfume?.balance_ml !== null) ||
    (perfume?.balance !== undefined && perfume?.balance !== null)
  );

  // If perfume has no open bottle at all, opening for decant requires deducting 1 sealed bottle
  if (!hasExistingOpenBottle) {
    return true;
  }

  const parsedBal = parseFloat(balanceVal);
  if (isNaN(parsedBal) || parsedBal <= 0) {
    return true; // 0 ml left in open bottle -> must deduct a new sealed bottle
  }

  const validSizes = (sizesList || [])
    .map((d) => parseFloat(d.size_ml))
    .filter((n) => !isNaN(n) && n > 0);

  if (validSizes.length === 0) {
    return parsedBal < 5;
  }

  const totalDecantSize = validSizes.reduce((acc, curr) => acc + curr, 0);
  const maxDecantSize = Math.max(...validSizes);

  // Deduct 1 bottle when:
  // - Total required decant volume exceeds available balance in open bottle (e.g. 50ml + 55ml = 105ml > 90ml balance)
  // - Or any single portion size is larger than the available balance
  return parsedBal < totalDecantSize || parsedBal < maxDecantSize;
};

export const StockRegisterModal = ({
  isOpen,
  onClose,
  catalog = [],
  onRegisterStock,
  editItem = null
}) => {
  if (!isOpen) return null;

  return (
    <StockRegisterForm
      onClose={onClose}
      catalog={catalog}
      onRegisterStock={onRegisterStock}
      editItem={editItem}
    />
  );
};

const StockRegisterForm = ({
  onClose,
  catalog = [],
  onRegisterStock,
  editItem = null
}) => {
  const isEditMode = Boolean(editItem);

  // Brands fetched from API
  const [brands, setBrands] = useState([]);
  const [brandsLoading, setBrandsLoading] = useState(false);
  const [brand, setBrand] = useState(editItem?.brand || '');
  const [brandSyskey, setBrandSyskey] = useState(editItem?.brand_syskey || '');
  const [brandInput, setBrandInput] = useState(editItem?.brand || '');
  const [isBrandDropdownOpen, setIsBrandDropdownOpen] = useState(false);
  const [isCreatingBrand, setIsCreatingBrand] = useState(false);
  const [brandFeedback, setBrandFeedback] = useState(null); // { type: 'success' | 'error' | 'warning' | 'info', message: string }
  const brandContainerRef = useRef(null);
  const brandInputRef = useRef(null);

  // Helper to obtain bearer token
  const getAuthToken = () => {
    const token = getAccessToken();
    if (token) return token;
    return (
      localStorage.getItem('pos_access_token') ||
      localStorage.getItem('token') ||
      localStorage.getItem('access_token') ||
      ''
    );
  };

  // Fetch brand list from API (GET http://localhost:5000/api/brands)
  const fetchBrands = async () => {
    setBrandsLoading(true);
    try {
      const token = getAuthToken();
      const headers = token ? { Authorization: `Bearer ${token}` } : {};
      const res = await apiFetch(`${API_BASE_URL}/brands`, {
        method: 'GET',
        headers
      });
      const json = await res.json().catch(() => ({}));
      if (json.success && Array.isArray(json.data)) {
        setBrands(json.data);
        if (json.data.length > 0 && !brand) {
          setBrand(json.data[0].name);
          setBrandInput(json.data[0].name);
          setBrandSyskey(json.data[0].syskey || '');
        }
      }
    } catch (err) {
      console.error('Failed to fetch brands:', err);
    } finally {
      setBrandsLoading(false);
    }
  };

  useEffect(() => {
    fetchBrands();
  }, []);

  // Handle clicking outside the brand combobox
  useEffect(() => {
    const handleClickOutside = (e) => {
      if (brandContainerRef.current && !brandContainerRef.current.contains(e.target)) {
        setIsBrandDropdownOpen(false);
        // If user typed something and clicked away without selecting, sync with current brand or match
        if (brandInput && brandInput.trim()) {
          const match = brands.find(
            (b) => b.name && b.name.toLowerCase() === brandInput.trim().toLowerCase()
          );
          if (match) {
            setBrand(match.name);
            setBrandInput(match.name);
            setBrandSyskey(match.syskey || '');
          } else if (brand) {
            setBrandInput(brand);
          }
        } else if (brand) {
          setBrandInput(brand);
        }
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [brand, brandInput, brands]);

  // Insert brand API handler: POST http://localhost:5000/api/brands with Bearer Token { "name": "..." }
  const handleCreateBrand = async (rawName) => {
    const brandNameToAdd = (rawName || brandInput).trim();
    if (!brandNameToAdd) return null;

    // Check if brand already exists in list (case-insensitive)
    const existing = brands.find(
      (b) => b.name && b.name.toLowerCase() === brandNameToAdd.toLowerCase()
    );
    if (existing) {
      setBrand(existing.name);
      setBrandInput(existing.name);
      setBrandSyskey(existing.syskey || '');
      setIsBrandDropdownOpen(false);
      setBrandFeedback({ type: 'info', message: `Selected existing brand "${existing.name}".` });
      setTimeout(() => setBrandFeedback(null), 3000);
      return existing;
    }

    setIsCreatingBrand(true);
    setBrandFeedback(null);

    try {
      const token = getAuthToken();
      const headers = {
        'Content-Type': 'application/json'
      };
      if (token) {
        headers['Authorization'] = `Bearer ${token}`;
      }

      const res = await apiFetch(`${API_BASE_URL}/brands`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ name: brandNameToAdd })
      });

      const json = await res.json().catch(() => ({}));

      if (res.ok && (json.success !== false)) {
        const createdBrand =
          json.data && typeof json.data === 'object' && json.data.name
            ? json.data
            : {
                autoid: json.data?.autoid || Date.now(),
                syskey: json.data?.syskey || `brand-${Date.now()}`,
                name: brandNameToAdd
              };

        setBrands((prev) => {
          if (prev.some((b) => b.name.toLowerCase() === createdBrand.name.toLowerCase())) {
            return prev;
          }
          return [...prev, createdBrand];
        });

        setBrand(createdBrand.name);
        setBrandInput(createdBrand.name);
        setBrandSyskey(createdBrand.syskey || '');
        setIsBrandDropdownOpen(false);
        setBrandFeedback({
          type: 'success',
          message: `Brand "${createdBrand.name}" created successfully!`
        });
        setTimeout(() => setBrandFeedback(null), 3500);
        return createdBrand;
      } else {
        const errMsg = json.error || json.message || 'Failed to create brand.';
        setBrandFeedback({ type: 'error', message: errMsg });
        return null;
      }
    } catch (err) {
      console.error('Error creating brand via API:', err);
      // Fallback: register locally if server is unreachable
      const fallbackBrand = {
        autoid: Date.now(),
        syskey: `brand-${Date.now()}`,
        name: brandNameToAdd
      };
      setBrands((prev) => [...prev, fallbackBrand]);
      setBrand(fallbackBrand.name);
      setBrandInput(fallbackBrand.name);
      setBrandSyskey(fallbackBrand.syskey || '');
      setIsBrandDropdownOpen(false);
      setBrandFeedback({
        type: 'warning',
        message: `Offline mode: Brand "${brandNameToAdd}" added locally.`
      });
      setTimeout(() => setBrandFeedback(null), 4000);
      return fallbackBrand;
    } finally {
      setIsCreatingBrand(false);
    }
  };

  // Offering Type: 'full' (Full Size Bottle) | 'decant' (Decant Size)
  const [offeringType, setOfferingType] = useState(
    editItem?.hasDecant || editItem?.offeringType === 'decant' ? 'decant' : 'full'
  );

  // Fragrance Form State
  const [name, setName] = useState(editItem?.name || '');
  const [sku, setSku] = useState(editItem?.sku || editItem?.code || '');
  const [category, setCategory] = useState(editItem?.category || CATEGORIES[0]);
  const [gender, setGender] = useState(editItem?.gender || GENDERS[0]);
  const [concentration, setConcentration] = useState(
    editItem?.concentration || editItem?.type || CONCENTRATIONS[0].value
  );
  const [size, setSize] = useState(
    editItem?.size || (editItem?.size_ml ? `${editItem.size_ml} ml` : '100 ml')
  );
  const [originalPrice, setOriginalPrice] = useState(
    editItem?.originalPrice !== undefined ? String(editItem.originalPrice) : (editItem?.original_price !== undefined ? String(editItem.original_price) : '')
  );
  const [price, setPrice] = useState(
    editItem?.price !== undefined ? String(editItem.price) : (editItem?.sell_price !== undefined ? String(editItem.sell_price) : '')
  );
  const [stock, setStock] = useState(
    editItem?.stock !== undefined ? String(editItem.stock) : (editItem?.qty !== undefined ? String(editItem.qty) : '25')
  );
  const [reorderLevel, setReorderLevel] = useState(
    editItem?.reorderLevel !== undefined ? String(editItem.reorderLevel) : (editItem?.reorder_level !== undefined ? String(editItem.reorder_level) : '6')
  );
  const [status, setStatus] = useState(editItem?.status || 'Active');
  const [notes, setNotes] = useState(editItem?.notes || '');
  const [batchCode, setBatchCode] = useState(editItem?.batchCode || '');
  const [imageUrl, setImageUrl] = useState(() => getPerfumeImageUrl(editItem));
  const [imageUploading, setImageUploading] = useState(false);
  const [imageError, setImageError] = useState('');
  const imageFileInputRef = useRef(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Open Bottle (perfume_openbottle) Form State
  const [openBottleCode, setOpenBottleCode] = useState(editItem?.openBottle?.code || '');
  const [initialMl, setInitialMl] = useState(
    String(editItem?.openBottle?.initial_ml || editItem?.size_ml || '100')
  );
  const [balanceMl, setBalanceMl] = useState(
    String(editItem?.openBottle?.balance_ml ?? editItem?.balance_ml ?? editItem?.size_ml ?? '100')
  );
  const [openedDate, setOpenedDate] = useState(() =>
    editItem?.openBottle?.opened_date || new Date().toISOString().split('T')[0]
  );
  const [openBottleStatus, setOpenBottleStatus] = useState(
    editItem?.openBottle?.status || 'OPENED'
  );
  const [hasUserEditedOpenBottleCode, setHasUserEditedOpenBottleCode] = useState(Boolean(editItem?.openBottle?.code));

  // Selected Perfume for Decant Offering Form
  const [decantPerfumeId, setDecantPerfumeId] = useState(
    editItem?.perfume_id || editItem?.id || editItem?.syskey || catalog[0]?.perfume_id || catalog[0]?.id || catalog[0]?.syskey || ''
  );

  // Selected decant item helper
  const selectedDecantPerfume =
    (editItem && (editItem.perfume_id || editItem.id))
      ? editItem
      : (catalog.find(
          (p) =>
            String(p.perfume_id) === String(decantPerfumeId) ||
            String(p.id) === String(decantPerfumeId) ||
            String(p.syskey) === String(decantPerfumeId)
        ) || catalog[0] || null);

  // Decant Sizes (perfume_decantprice) Form State
  const [decantSizes, setDecantSizes] = useState(() => {
    if (Array.isArray(editItem?.decantPrices) && editItem.decantPrices.length > 0) {
      return editItem.decantPrices.map((d, i) => ({
        id: `ds-${d.size_ml || i}-${Date.now()}`,
        size_ml: d.size_ml,
        sell_price: d.sell_price,
        container_cost: d.container_cost !== undefined ? d.container_cost : 0,
        status: d.status || 'ACTIVE'
      }));
    }
    return [
      { id: 'ds-5', size_ml: 5, sell_price: '', container_cost: 0, status: 'ACTIVE' },
      { id: 'ds-10', size_ml: 10, sell_price: '', container_cost: 0, status: 'ACTIVE' }
    ];
  });

  const [deductSealedBottle, setDeductSealedBottle] = useState(() => {
    const initItem = editItem || catalog[0];
    const bal = initItem?.openBottle?.balance_ml ?? initItem?.balance_ml ?? 0;
    return calculateDecantStockDeduction(initItem, bal, [{ size_ml: 5 }]);
  });

  // Automatically check decant size against balance:
  // If decant size is less than or equal to balance, don't deduct bottle.
  // Only deduct when balance is lower than decant size.
  useEffect(() => {
    if (offeringType === 'decant' && selectedDecantPerfume) {
      const shouldDeduct = calculateDecantStockDeduction(
        selectedDecantPerfume,
        balanceMl,
        decantSizes
      );
      setDeductSealedBottle(shouldDeduct);
    }
  }, [offeringType, selectedDecantPerfume, balanceMl, decantSizes]);

  useEffect(() => {
    if (catalog.length > 0 && !decantPerfumeId) {
      const first = catalog[0];
      const firstId = first.perfume_id || first.id || first.syskey || '';
      setDecantPerfumeId(firstId);
      const numMl = first.size_ml || parseFloat(String(first.size || '').replace(/[^0-9.]/g, '')) || 100;
      const bottleBalance =
        first.openBottle?.balance_ml ??
        first.open_bottle?.balance_ml ??
        first.balance_ml ??
        first.balance ??
        numMl;
      const bottleInitial =
        first.openBottle?.initial_ml ??
        first.open_bottle?.initial_ml ??
        first.initial_ml ??
        numMl;
      setInitialMl(String(bottleInitial));
      setBalanceMl(String(bottleBalance));
      const skuCode = first.sku || first.code || 'PERF';
      const bottleCode = first.openBottle?.code || first.open_bottle?.code || `${skuCode}-OB001`;
      setOpenBottleCode(bottleCode);
    }
  }, [catalog, decantPerfumeId]);

  const handleDecantPerfumeSelect = (id) => {
    setDecantPerfumeId(id);
    const found = catalog.find(
      (p) =>
        String(p.perfume_id) === String(id) ||
        String(p.id) === String(id) ||
        String(p.syskey) === String(id)
    );
    if (found) {
      const numMl = found.size_ml || parseFloat(String(found.size || '').replace(/[^0-9.]/g, '')) || 100;
      const bottleBalance =
        found.openBottle?.balance_ml ??
        found.open_bottle?.balance_ml ??
        found.balance_ml ??
        found.balance ??
        numMl;
      const bottleInitial =
        found.openBottle?.initial_ml ??
        found.open_bottle?.initial_ml ??
        found.initial_ml ??
        numMl;
      setInitialMl(String(bottleInitial));
      setBalanceMl(String(bottleBalance));
      const skuCode = found.sku || found.code || 'PERF';
      const bottleCode = found.openBottle?.code || found.open_bottle?.code || `${skuCode}-OB001`;
      setOpenBottleCode(bottleCode);
      setHasUserEditedOpenBottleCode(false);
      if (found.decantPrices && found.decantPrices.length > 0) {
        setDecantSizes(
          found.decantPrices.map((d, i) => ({
            id: `ds-${d.size_ml || i}-${Date.now()}`,
            size_ml: d.size_ml,
            sell_price: d.sell_price,
            container_cost: d.container_cost !== undefined ? d.container_cost : 0,
            status: d.status || 'ACTIVE'
          }))
        );
      }
    }
  };

  const DECANT_PRESETS = [2, 5, 10, 15, 20, 30];

  const handleAddPresetDecant = (ml) => {
    setError('');
    if (decantSizes.some((d) => parseFloat(d.size_ml) === ml)) {
      return;
    }
    const newTier = {
      id: `ds-${ml}-${Date.now()}`,
      size_ml: ml,
      sell_price: '',
      container_cost: 0,
      status: 'ACTIVE'
    };
    const updated = [...decantSizes, newTier].sort((a, b) => parseFloat(a.size_ml) - parseFloat(b.size_ml));
    setDecantSizes(updated);
  };

  const handleAddCustomDecant = () => {
    const nextSize = decantSizes.length > 0 
      ? Math.max(...decantSizes.map(d => parseFloat(d.size_ml) || 0)) + 5 
      : 5;
    const newTier = {
      id: `ds-custom-${Date.now()}`,
      size_ml: nextSize,
      sell_price: '',
      container_cost: 0,
      status: 'ACTIVE'
    };
    setDecantSizes(prev => [...prev, newTier]);
  };

  const handleRemoveDecantTier = (id) => {
    setDecantSizes(prev => prev.filter(d => d.id !== id));
  };

  const handleUpdateDecantTier = (id, field, value) => {
    setDecantSizes(prev => prev.map(d => {
      if (d.id === id) {
        return { ...d, [field]: value };
      }
      return d;
    }));
  };

  const handleAutoOpenBottleCode = () => {
    if (offeringType === 'decant') {
      const base = selectedDecantPerfume?.sku?.trim() || 'PERF';
      setOpenBottleCode(`${base}-OB001`);
    } else {
      const base = sku.trim() || generateSuggestedSku(name, concentration, size);
      setOpenBottleCode(`${base}-OB001`);
    }
    setHasUserEditedOpenBottleCode(false);
  };

  // UI state
  const [error, setError] = useState('');

  const handleImageFileChange = async (e) => {
    const file = e.target?.files?.[0];
    if (!file) return;
    setImageError('');
    setImageUploading(true);
    try {
      const processedUrl = await processPerfumeImageFile(file);
      setImageUrl(processedUrl);
    } catch (err) {
      setImageError(err?.message || 'Failed to process image.');
    } finally {
      setImageUploading(false);
      if (e.target) e.target.value = '';
    }
  };

  const handleAutoSku = () => {
    if (!name.trim()) {
      setError('Please enter a fragrance name first to auto-generate SKU.');
      return;
    }
    setError('');
    const suggested = generateSuggestedSku(name, concentration, size);
    setSku(suggested);
    if (!hasUserEditedOpenBottleCode) {
      setOpenBottleCode(`${suggested}-OB001`);
    }
  };

  const handleSizeChange = (newSize) => {
    setSize(newSize);
    const numMl = parseFloat(String(newSize).replace(/[^0-9.]/g, '')) || 100;
    setInitialMl(String(numMl));
    setBalanceMl(String(numMl));
    if (name.trim()) {
      const suggestedSku = generateSuggestedSku(name, concentration, newSize);
      setSku(suggestedSku);
      if (!hasUserEditedOpenBottleCode) {
        setOpenBottleCode(`${suggestedSku}-OB001`);
      }
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    if (offeringType === 'decant') {
        if (!selectedDecantPerfume) {
          setError('Please select a fragrance from the dropdown list.');
          return;
        }

        const finalOpenBottleCode = openBottleCode.trim() || `${selectedDecantPerfume.sku || 'PERF'}-OB001`;
        if (!finalOpenBottleCode) {
          setError('Open bottle code is required for decant tracking.');
          return;
        }

        const parsedInitialMl = parseFloat(initialMl);
        if (isNaN(parsedInitialMl) || parsedInitialMl <= 0) {
          setError('Open bottle initial volume must be greater than 0 ml.');
          return;
        }

        const parsedBalanceMl = parseFloat(balanceMl);
        if (isNaN(parsedBalanceMl) || parsedBalanceMl < 0 || parsedBalanceMl > parsedInitialMl) {
          setError(`Open bottle balance must be between 0 and ${parsedInitialMl} ml.`);
          return;
        }

        if (decantSizes.length === 0) {
          setError('Please define at least one decant portion size (e.g. 5 ml, 10 ml).');
          return;
        }

        const seenSizes = new Set();
        for (const tier of decantSizes) {
          const sMl = parseFloat(tier.size_ml);
          if (isNaN(sMl) || sMl <= 0) {
            setError('All decant sizes must be greater than 0 ml.');
            return;
          }
          if (seenSizes.has(sMl)) {
            setError(`Duplicate decant size: ${sMl} ml appears multiple times.`);
            return;
          }
          seenSizes.add(sMl);

          const sPrice = parseFloat(tier.sell_price);
          if (isNaN(sPrice) || sPrice < 0) {
            setError(`Please enter a valid sell price for ${sMl} ml decant.`);
            return;
          }

          const sCost = tier.container_cost !== '' ? parseFloat(tier.container_cost) : 0;
          if (isNaN(sCost) || sCost < 0) {
            setError(`Please enter a valid container cost for ${sMl} ml decant.`);
            return;
          }
        }

        setIsSubmitting(true);
        try {
          const targetPerfumeId =
            selectedDecantPerfume?.perfume_id ||
            selectedDecantPerfume?.id ||
            selectedDecantPerfume?.syskey ||
            decantPerfumeId;

          const decantPayload = {
            perfume_id: targetPerfumeId,
            bottle: {
              code: finalOpenBottleCode,
              initial_ml: Number(parsedInitialMl),
              balance_ml: Number(parsedBalanceMl),
              opened_date: openedDate || new Date().toISOString().split('T')[0],
              status: openBottleStatus || 'OPENED'
            },
            prices: decantSizes.map((d) => ({
              size_ml: Number(d.size_ml),
              sell_price: Number(d.sell_price) || 0,
              container_cost: d.container_cost !== '' && d.container_cost !== undefined ? Number(d.container_cost) : 0,
              status: d.status || 'ACTIVE'
            })),
            deduct_stock: Boolean(deductSealedBottle)
          };

          const res = await registerDecantStock(decantPayload);
          const json = await res.json().catch(() => ({}));

          if (!res.ok || json.success === false) {
            const errMsg = json.error || json.message || 'Failed to register decant stock on server.';
            setError(errMsg);
            return;
          }

          const registeredBottle = json.data?.bottle || json.bottle || decantPayload.bottle;
          const registeredPrices = json.data?.prices || json.prices || decantPayload.prices;

          if (onRegisterStock) {
            onRegisterStock({
              isExisting: true,
              isOpenBottleOnly: true,
              existingId: selectedDecantPerfume?.id || targetPerfumeId,
              perfume_id: targetPerfumeId,
              name: selectedDecantPerfume?.name || 'Decant Bottle',
              deductSealedUnit: Boolean(deductSealedBottle),
              hasDecant: true,
              openBottle: registeredBottle,
              decantPrices: registeredPrices,
              notes: notes.trim()
            });
          }
          onClose();
        } catch (err) {
          console.error('Error submitting decant offering:', err);
          setError(err?.message || 'Failed to configure decant bottle. Please try again.');
        } finally {
          setIsSubmitting(false);
        }
        return;
      }

      if (!name.trim()) {
        setError('Fragrance name is required.');
        return;
      }

      const origPriceNum = originalPrice !== '' ? parseFloat(originalPrice) : 0;
      if (originalPrice !== '' && (isNaN(origPriceNum) || origPriceNum < 0)) {
        setError('Please enter a valid original price.');
        return;
      }

      const priceNum = parseFloat(price);
      if (isNaN(priceNum) || priceNum < 0) {
        setError('Please enter a valid retail price for full size bottle.');
        return;
      }
      const stockNum = parseInt(stock, 10);
      if (isNaN(stockNum) || stockNum < 0) {
        setError('Please enter a valid initial stock quantity.');
        return;
      }

      const reorderNum = parseInt(reorderLevel, 10);
      if (isNaN(reorderNum) || reorderNum < 0) {
        setError('Please enter a valid reorder threshold level.');
        return;
      }

      setIsSubmitting(true);

      try {
        // Check if user entered a new brand that needs to be registered
        let finalBrand = brand;
        let finalBrandSyskey = brandSyskey;
        const typedBrand = brandInput.trim();

        if (typedBrand) {
          const match = brands.find(
            (b) => b.name && b.name.toLowerCase() === typedBrand.toLowerCase()
          );
          if (match) {
            finalBrand = match.name;
            finalBrandSyskey = match.syskey || match.id || '';
          } else {
            const created = await handleCreateBrand(typedBrand);
            if (created && created.name) {
              finalBrand = created.name;
              finalBrandSyskey = created.syskey || created.id || '';
            } else {
              finalBrand = typedBrand;
            }
          }
        } else if (brand) {
          const match = brands.find(
            (b) => b.name && b.name.toLowerCase() === brand.toLowerCase()
          );
          if (match) {
            finalBrandSyskey = match.syskey || match.id || '';
          }
        }

        const finalSku = sku.trim() || generateSuggestedSku(name, concentration, size);
        const sizeMl = parseInt(String(size).replace(/[^0-9]/g, ''), 10) || 100;
        const genderVal = gender || 'Male';
        const typeVal = typeof concentration === 'object' ? concentration.value : (concentration || 'EDP');
        const statusVal = status || 'Active';

        const hasDecant = offeringType === 'decant';
        const openBottleData = hasDecant ? {
          code: finalOpenBottleCode,
          initial_ml: parsedInitialMl,
          balance_ml: parsedBalanceMl,
          status: openBottleStatus || 'OPENED',
          opened_date: openedDate || new Date().toISOString().split('T')[0]
        } : null;

        const decantPricesData = hasDecant ? decantSizes.map(d => ({
          size_ml: parseFloat(d.size_ml),
          sell_price: parseFloat(d.sell_price) || 0,
          container_cost: parseFloat(d.container_cost) || 0,
          status: d.status || 'ACTIVE'
        })) : [];

        // Prepare payload for POST /api/perfumes
        const payload = {
          code: finalSku,
          brand_syskey: finalBrandSyskey || '',
          name: name.trim(),
          type: typeVal,
          size_ml: sizeMl,
          qty: stockNum,
          gender: genderVal,
          original_price: origPriceNum,
          sell_price: priceNum,
          status: statusVal,
          image_url: imageUrl.trim() || null,
          offering_type: offeringType,
          has_decant: hasDecant,
          open_bottle: openBottleData,
          decant_prices: decantPricesData
        };

        const token = getAuthToken();
        const headers = {
          'Content-Type': 'application/json'
        };
        if (token) {
          headers['Authorization'] = `Bearer ${token}`;
        }

        let res;
        const editId = isEditMode ? (editItem.perfume_id || editItem.id || editItem.syskey) : null;
        if (isEditMode) {
          res = await apiFetch(`${API_ENDPOINTS.PERFUMES}/${encodeURIComponent(editId)}`, {
            method: 'PUT',
            headers,
            body: JSON.stringify(payload)
          });
        } else {
          res = await apiFetch(API_ENDPOINTS.PERFUMES, {
            method: 'POST',
            headers,
            body: JSON.stringify(payload)
          });
        }

        const json = await res.json().catch(() => ({}));

        if (res.ok && json.success !== false) {
          const responseData = json.data || {};
          const targetId = isEditMode ? editId : (responseData.id || responseData.syskey || `perf-${Date.now()}`);
          if (onRegisterStock) {
            onRegisterStock({
              ...(isEditMode ? editItem : {}),
              id: targetId,
              perfume_id: targetId,
              syskey: responseData.syskey || finalBrandSyskey,
              isExisting: isEditMode,
              isEdit: isEditMode,
              existingId: targetId,
              name: name.trim(),
              sku: finalSku,
              code: finalSku,
              brand: finalBrand || 'Chanel',
              brand_syskey: finalBrandSyskey,
              category,
              gender: genderVal,
              concentration: typeVal,
              type: typeVal,
              size: `${sizeMl} ml`,
              size_ml: sizeMl,
              originalPrice: origPriceNum,
              original_price: origPriceNum,
              price: priceNum,
              sell_price: priceNum,
              stock: stockNum,
              qty: stockNum,
              reorderLevel: reorderNum,
              status: statusVal,
              imageUrl: imageUrl.trim(),
              image_url: imageUrl.trim() || null,
              notes: notes.trim() || 'Signature boutique fragrance',
              batchCode: batchCode.trim(),
              offeringType,
              hasDecant,
              openBottle: openBottleData,
              decantPrices: decantPricesData
            });
          }
          onClose();
        } else {
          const errMsg = json.error || json.message || (isEditMode ? 'Failed to update fragrance on server.' : 'Failed to register fragrance on server.');
          setError(errMsg);
        }
      } catch (err) {
        console.error('Error submitting perfume API:', err);
        // Fallback for offline mode so user can still work
        const finalSku = sku.trim() || generateSuggestedSku(name, concentration, size);
        const sizeMl = parseInt(String(size).replace(/[^0-9]/g, ''), 10) || 100;
        const origPriceNum = originalPrice !== '' ? parseFloat(originalPrice) : 0;
        const genderVal = gender || 'Male';
        const typeVal = typeof concentration === 'object' ? concentration.value : (concentration || 'EDP');
        const statusVal = status || 'Active';

        const hasDecant = offeringType === 'decant';
        const openBottleData = hasDecant ? {
          code: finalOpenBottleCode || `${finalSku}-OB001`,
          initial_ml: parsedInitialMl || sizeMl,
          balance_ml: parsedBalanceMl || sizeMl,
          status: openBottleStatus || 'OPENED',
          opened_date: openedDate || new Date().toISOString().split('T')[0]
        } : null;

        const decantPricesData = hasDecant ? decantSizes.map(d => ({
          size_ml: parseFloat(d.size_ml),
          sell_price: parseFloat(d.sell_price) || 0,
          container_cost: parseFloat(d.container_cost) || 0,
          status: d.status || 'ACTIVE'
        })) : [];

        if (onRegisterStock) {
          const editId = isEditMode ? (editItem.perfume_id || editItem.id || editItem.syskey) : null;
          const targetId = isEditMode ? editId : `perf-${Date.now()}`;
          onRegisterStock({
            ...(isEditMode ? editItem : {}),
            id: targetId,
            perfume_id: targetId,
            isExisting: isEditMode,
            isEdit: isEditMode,
            existingId: targetId,
            name: name.trim(),
            sku: finalSku,
            code: finalSku,
            brand: brand || 'Chanel',
            brand_syskey: brandSyskey || '',
            category,
            gender: genderVal,
            concentration: typeVal,
            type: typeVal,
            size: `${sizeMl} ml`,
            size_ml: sizeMl,
            originalPrice: origPriceNum,
            original_price: origPriceNum,
            price: priceNum,
            sell_price: priceNum,
            stock: stockNum,
            qty: stockNum,
            reorderLevel: reorderNum,
            status: statusVal,
            imageUrl: imageUrl.trim(),
            image_url: imageUrl.trim() || null,
            notes: notes.trim() || 'Signature boutique fragrance',
            batchCode: batchCode.trim(),
            offeringType,
            hasDecant,
            openBottle: openBottleData,
            decantPrices: decantPricesData
          });
        }
        onClose();
      } finally {
        setIsSubmitting(false);
      }
  };

  const trimmedBrandInput = brandInput.trim().toLowerCase();
  const filteredBrands = brands.filter((b) =>
    b.name && b.name.toLowerCase().includes(trimmedBrandInput)
  );
  const exactBrandMatch = brands.some(
    (b) => b.name && b.name.toLowerCase() === trimmedBrandInput
  );
  const showAddBrandSuggestion = trimmedBrandInput.length > 0 && !exactBrandMatch;

  return (
    <div className="modal-overlay" onClick={onClose} style={{ zIndex: 1050 }}>
      <div 
        className="modal-card stock-register-modal-card" 
        onClick={(e) => e.stopPropagation()}
        style={{ maxWidth: '720px', width: '92%', maxHeight: '92vh', overflowY: 'auto' }}
      >
        {/* Header */}
        <div className="modal-header">
          <div>
            <span className="header-eyebrow" style={{ fontSize: '11px' }}>
              Inventory Ledger · Stock Management
            </span>
            <h2 className="modal-title" style={{ fontSize: '20px', marginTop: '2px', display: 'flex', alignItems: 'center', gap: '8px' }}>
              <BoxStockIcon className="w-5 h-5" style={{ color: 'var(--purple-brand)' }} />
              <span>{isEditMode ? `Edit Fragrance` : 'Stock Register'}</span>
            </h2>
            {isEditMode && editItem?.name && (
              <p className="card-subtitle" style={{ fontSize: '12px', marginTop: '2px' }}>
                Editing <strong>{editItem.name}</strong> ({editItem.sku || 'No SKU'})
              </p>
            )}
          </div>
          <button className="modal-close-btn" onClick={onClose} title="Close modal">
            <CloseIcon className="w-4 h-4" />
          </button>
        </div>

        {/* Error notification banner */}
        {error && (
          <div style={{
            background: 'var(--red-alert-bg)',
            color: 'var(--red-alert-text)',
            padding: '10px 14px',
            borderRadius: '8px',
            marginBottom: '16px',
            fontSize: '13px',
            display: 'flex',
            alignItems: 'center',
            gap: '8px'
          }}>
            <span>⚠️ {error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit}>
          {/* Offering Type Selector (Full Bottle / Decant) */}
          <div className="pos-form-group" style={{ marginBottom: '18px' }}>
                <label className="pos-label" style={{ marginBottom: '8px', fontSize: '12.5px', fontWeight: 700 }}>
                  Product Offering Type
                </label>
                <div className="offering-type-selector">
                  <button
                    type="button"
                    className={`offering-pill ${offeringType === 'full' ? 'active' : ''}`}
                    onClick={() => {
                      setOfferingType('full');
                      setError('');
                    }}
                  >
                    <span className="pill-icon">🧴</span>
                    <div className="pill-text">
                      <strong>Full Size Bottle</strong>
                      <small>Sealed retail stock only</small>
                    </div>
                  </button>
                  <button
                    type="button"
                    className={`offering-pill ${offeringType === 'decant' ? 'active' : ''}`}
                    onClick={() => {
                      setOfferingType('decant');
                      setError('');
                      if (selectedDecantPerfume) {
                        const numMl = selectedDecantPerfume.size_ml || parseFloat(String(selectedDecantPerfume.size || '').replace(/[^0-9.]/g, '')) || 100;
                        const bottleBalance =
                          selectedDecantPerfume.openBottle?.balance_ml ??
                          selectedDecantPerfume.open_bottle?.balance_ml ??
                          selectedDecantPerfume.balance_ml ??
                          selectedDecantPerfume.balance ??
                          numMl;
                        const bottleInitial =
                          selectedDecantPerfume.openBottle?.initial_ml ??
                          selectedDecantPerfume.open_bottle?.initial_ml ??
                          selectedDecantPerfume.initial_ml ??
                          numMl;
                        setInitialMl(String(bottleInitial));
                        setBalanceMl(String(bottleBalance));
                        const skuCode = selectedDecantPerfume.sku || selectedDecantPerfume.code || 'PERF';
                        const bottleCode = selectedDecantPerfume.openBottle?.code || selectedDecantPerfume.open_bottle?.code || `${skuCode}-OB001`;
                        setOpenBottleCode(bottleCode);
                      }
                    }}
                  >
                    <span className="pill-icon">🧪</span>
                    <div className="pill-text">
                      <strong>Decant Size</strong>
                      <small>Open bottle & by-ml portions</small>
                    </div>
                  </button>
                </div>
              </div>

              {offeringType === 'full' ? (
                <>
                  {/* Row 1: Fragrance Name & SKU */}
                  <div className="sr-row-name-sku">
                    <div className="pos-form-group" style={{ marginBottom: 0 }}>
                      <label className="pos-label">
                        Fragrance Name <span style={{ color: 'var(--red-alert)' }}>*</span>
                      </label>
                      <input
                        type="text"
                        className="pos-input"
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        required
                      />
                    </div>

                    <div className="pos-form-group" style={{ marginBottom: 0 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <label className="pos-label">SKU Code</label>
                        <button
                          type="button"
                          onClick={handleAutoSku}
                          style={{
                            background: 'transparent',
                            border: 'none',
                            color: 'var(--purple-brand)',
                            fontSize: '11px',
                            cursor: 'pointer',
                            padding: 0,
                            textDecoration: 'underline'
                          }}
                          title="Auto-generate SKU from name & concentration"
                        >
                          Auto-generate
                        </button>
                      </div>
                      <input
                        type="text"
                        className="pos-input"
                        value={sku}
                        onChange={(e) => setSku(e.target.value)}
                        style={{ fontFamily: 'monospace', fontWeight: 600 }}
                      />
                    </div>
                  </div>

                  {/* Row 2: Brand, Gender, Type, Size */}
                  <div className="sr-row-details">
                    <div
                      ref={brandContainerRef}
                      className="pos-form-group"
                      style={{
                        marginBottom: 0,
                        position: 'relative',
                        zIndex: isBrandDropdownOpen ? 30 : 1
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <label className="pos-label">Brand</label>
                        {isCreatingBrand && (
                          <span style={{ fontSize: '11px', color: 'var(--purple-brand)', fontWeight: 600 }}>
                            Adding brand...
                          </span>
                        )}
                      </div>
                      <div className="pos-select-wrapper" style={{ position: 'relative' }}>
                        <input
                          ref={brandInputRef}
                          type="text"
                          className="pos-input"
                          value={brandInput}
                          onChange={(e) => {
                            setBrandInput(e.target.value);
                            if (!isBrandDropdownOpen) setIsBrandDropdownOpen(true);
                          }}
                          onFocus={() => setIsBrandDropdownOpen(true)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              if (showAddBrandSuggestion) {
                                handleCreateBrand(brandInput);
                              } else if (filteredBrands.length > 0) {
                                setBrand(filteredBrands[0].name);
                                setBrandInput(filteredBrands[0].name);
                                setIsBrandDropdownOpen(false);
                              }
                            } else if (e.key === 'Escape') {
                              setIsBrandDropdownOpen(false);
                            }
                          }}
                          placeholder="Type or select brand..."
                          style={{ paddingRight: '32px' }}
                          autoComplete="off"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            setIsBrandDropdownOpen((prev) => !prev);
                            brandInputRef.current?.focus();
                          }}
                          style={{
                            position: 'absolute',
                            right: '8px',
                            top: '50%',
                            transform: 'translateY(-50%)',
                            background: 'transparent',
                            border: 'none',
                            cursor: 'pointer',
                            padding: '4px',
                            color: 'var(--text-muted, #78716c)',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center'
                          }}
                          title="Toggle brand suggestions"
                        >
                          <ChevronDownIcon
                            className="w-4 h-4"
                            style={{
                              transform: isBrandDropdownOpen ? 'rotate(180deg)' : 'none',
                              transition: 'transform 0.2s ease'
                            }}
                          />
                        </button>
                      </div>

                      {/* Dropdown Suggestions List */}
                      {isBrandDropdownOpen && (
                        <div
                          style={{
                            position: 'absolute',
                            top: 'calc(100% + 4px)',
                            left: 0,
                            right: 0,
                            minWidth: '220px',
                            maxHeight: '220px',
                            overflowY: 'auto',
                            background: '#ffffff',
                            border: '1px solid #dfd8e6',
                            borderRadius: '10px',
                            boxShadow: '0 10px 25px -5px rgba(0, 0, 0, 0.15), 0 8px 10px -6px rgba(0, 0, 0, 0.1)',
                            zIndex: 100
                          }}
                        >
                          {showAddBrandSuggestion && (
                            <div
                              className="brand-suggestion-add-item"
                              onClick={() => handleCreateBrand(brandInput)}
                              style={{
                                padding: '10px 12px',
                                background: '#faf5ff',
                                borderBottom: '1px solid #ede4f5',
                                cursor: 'pointer',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'space-between',
                                gap: '8px',
                                color: 'var(--purple-brand, #7c3aed)',
                                fontWeight: 600,
                                fontSize: '12.5px',
                                transition: 'background 0.15s ease'
                              }}
                              onMouseEnter={(e) => (e.currentTarget.style.background = '#f3e8ff')}
                              onMouseLeave={(e) => (e.currentTarget.style.background = '#faf5ff')}
                            >
                              <div style={{ display: 'flex', alignItems: 'center', gap: '6px', overflow: 'hidden' }}>
                                <PlusIcon className="w-3.5 h-3.5" style={{ flexShrink: 0 }} />
                                <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                                  Add <strong>"{brandInput.trim()}"</strong>
                                </span>
                              </div>
                              <span
                                style={{
                                  fontSize: '10px',
                                  background: 'var(--purple-brand, #7c3aed)',
                                  color: '#fff',
                                  padding: '2px 7px',
                                  borderRadius: '6px',
                                  fontWeight: 600,
                                  flexShrink: 0
                                }}
                              >
                                {isCreatingBrand ? 'Saving...' : 'New Brand'}
                              </span>
                            </div>
                          )}

                          {filteredBrands.length > 0 ? (
                            filteredBrands.map((b) => {
                              const isSelected = b.name && b.name.toLowerCase() === (brand || '').toLowerCase();
                              return (
                                <div
                                  key={b.autoid || b.syskey || b.name}
                                  onClick={() => {
                                    setBrand(b.name);
                                    setBrandInput(b.name);
                                    setBrandSyskey(b.syskey || '');
                                    setIsBrandDropdownOpen(false);
                                    setBrandFeedback(null);
                                  }}
                                  style={{
                                    padding: '8px 12px',
                                    cursor: 'pointer',
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'space-between',
                                    fontSize: '13px',
                                    background: isSelected ? '#f5f0fa' : 'transparent',
                                    color: isSelected ? 'var(--purple-brand, #7c3aed)' : 'var(--text-main, #1c1917)',
                                    fontWeight: isSelected ? 600 : 400
                                  }}
                                  onMouseEnter={(e) => {
                                    if (!isSelected) e.currentTarget.style.background = '#f9f7fa';
                                  }}
                                  onMouseLeave={(e) => {
                                    if (!isSelected) e.currentTarget.style.background = 'transparent';
                                  }}
                                >
                                  <span>{b.name}</span>
                                  {isSelected && (
                                    <CheckIcon className="w-3.5 h-3.5" style={{ color: 'var(--purple-brand)' }} />
                                  )}
                                </div>
                              );
                            })
                          ) : (
                            !showAddBrandSuggestion && (
                              <div
                                style={{
                                  padding: '12px',
                                  textAlign: 'center',
                                  color: 'var(--text-muted, #78716c)',
                                  fontSize: '12px'
                                }}
                              >
                                {brandsLoading ? 'Loading brands...' : 'No brands available'}
                              </div>
                            )
                          )}
                        </div>
                      )}

                      {brandFeedback && (
                        <div
                          style={{
                            fontSize: '11px',
                            marginTop: '4px',
                            color:
                              brandFeedback.type === 'error'
                                ? 'var(--red-alert, #ef4444)'
                                : brandFeedback.type === 'success'
                                ? '#16a34a'
                                : 'var(--purple-brand, #7c3aed)',
                            display: 'flex',
                            alignItems: 'center',
                            gap: '4px'
                          }}
                        >
                          <span>
                            {brandFeedback.type === 'success' ? '✓' : brandFeedback.type === 'error' ? '⚠️' : 'ℹ️'}
                          </span>
                          <span>{brandFeedback.message}</span>
                        </div>
                      )}
                    </div>

                    <div className="pos-form-group" style={{ marginBottom: 0 }}>
                      <label className="pos-label">Gender</label>
                      <div className="pos-select-wrapper">
                        <select
                          className="pos-select"
                          value={gender}
                          onChange={(e) => setGender(e.target.value)}
                        >
                          {GENDERS.map((g) => (
                            <option key={g} value={g}>{g}</option>
                          ))}
                        </select>
                        <div className="pos-select-icon">
                          <ChevronDownIcon className="w-4 h-4" />
                        </div>
                      </div>
                    </div>

                    <div className="pos-form-group" style={{ marginBottom: 0 }}>
                      <label className="pos-label">Type</label>
                      <div className="pos-select-wrapper">
                        <select
                          className="pos-select"
                          value={concentration}
                          onChange={(e) => setConcentration(e.target.value)}
                        >
                          {CONCENTRATIONS.map((conc) => (
                            <option
                              key={typeof conc === 'object' ? conc.value : conc}
                              value={typeof conc === 'object' ? conc.value : conc}
                            >
                              {typeof conc === 'object' ? conc.label : conc}
                            </option>
                          ))}
                        </select>
                        <div className="pos-select-icon">
                          <ChevronDownIcon className="w-4 h-4" />
                        </div>
                      </div>
                    </div>

                    <div className="pos-form-group" style={{ marginBottom: 0 }}>
                      <label className="pos-label">Bottle Size</label>
                      <div className="pos-select-wrapper">
                        <select
                          className="pos-select"
                          value={size}
                          onChange={(e) => handleSizeChange(e.target.value)}
                        >
                          {SIZES.map((sz) => (
                            <option key={sz} value={sz}>{sz}</option>
                          ))}
                        </select>
                        <div className="pos-select-icon">
                          <ChevronDownIcon className="w-4 h-4" />
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Pricing & Stock for Full Size */}
                  <div className="sr-row-pricing">
                    <div className="pos-form-group" style={{ marginBottom: 0 }}>
                      <label className="pos-label">Original Price</label>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        className="pos-input"
                        value={originalPrice}
                        onChange={(e) => setOriginalPrice(e.target.value)}
                        placeholder="140"
                        style={{ fontWeight: 600 }}
                      />
                    </div>

                    <div className="pos-form-group" style={{ marginBottom: 0 }}>
                      <label className="pos-label">
                        Retail Price <span style={{ color: 'var(--red-alert)' }}>*</span>
                      </label>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        className="pos-input"
                        value={price}
                        onChange={(e) => setPrice(e.target.value)}
                        placeholder="165"
                        required
                        style={{ fontWeight: 600 }}
                      />
                    </div>

                    <div className="pos-form-group" style={{ marginBottom: 0 }}>
                      <label className="pos-label">
                        Initial Stock <span style={{ color: 'var(--red-alert)' }}>*</span>
                      </label>
                      <input
                        type="number"
                        min="0"
                        className="pos-input"
                        value={stock}
                        onChange={(e) => setStock(e.target.value)}
                        placeholder="25"
                        required
                      />
                    </div>

                    <div className="pos-form-group" style={{ marginBottom: 0 }}>
                      <label className="pos-label">Reorder Alert Level</label>
                      <input
                        type="number"
                        min="0"
                        className="pos-input"
                        value={reorderLevel}
                        onChange={(e) => setReorderLevel(e.target.value)}
                        placeholder="6"
                        required
                      />
                    </div>
                  </div>

                  {/* Perfume Image Upload */}
                  <div className="pos-form-group" style={{ marginTop: '14px', marginBottom: '12px' }}>
                    <label className="pos-label">Perfume Image</label>
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: '12px',
                        padding: '10px 12px',
                        borderRadius: '10px',
                        background: '#faf8fc',
                        border: '1px solid #e8e2ee',
                        flexWrap: 'wrap'
                      }}
                    >
                      <div style={{ position: 'relative' }}>
                        <PerfumeThumbnail
                          src={imageUrl}
                          alt={name || 'Perfume preview'}
                          size={60}
                          borderRadius={10}
                        />
                        {imageUrl && (
                          <button
                            type="button"
                            onClick={() => {
                              setImageUrl('');
                              setImageError('');
                            }}
                            title="Remove image"
                            aria-label="Remove perfume image"
                            style={{
                              position: 'absolute',
                              top: '-6px',
                              right: '-6px',
                              width: '20px',
                              height: '20px',
                              borderRadius: '50%',
                              border: '1px solid #e8e2ee',
                              background: '#ffffff',
                              color: '#dc2626',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              cursor: 'pointer',
                              padding: 0,
                              boxShadow: '0 1px 4px rgba(0,0,0,0.12)'
                            }}
                          >
                            <CloseIcon size={11} />
                          </button>
                        )}
                      </div>

                      <div style={{ flex: 1, minWidth: '210px', display: 'flex', flexDirection: 'column', gap: '6px' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                          <input
                            ref={imageFileInputRef}
                            type="file"
                            accept="image/*"
                            onChange={handleImageFileChange}
                            style={{ display: 'none' }}
                          />
                          <button
                            type="button"
                            className="action-btn-outline"
                            onClick={() => imageFileInputRef.current?.click()}
                            disabled={imageUploading || isSubmitting}
                            style={{ padding: '6px 12px', fontSize: '12px' }}
                          >
                            {imageUploading ? (
                              <>
                                <span className="pos-auth-spinner-dark" style={{ width: '12px', height: '12px' }} />
                                <span>Processing...</span>
                              </>
                            ) : (
                              <>
                                <PlusIcon size={13} />
                                <span>{imageUrl ? 'Change Image' : 'Upload Image'}</span>
                              </>
                            )}
                          </button>
                          <span style={{ fontSize: '11.5px', color: 'var(--text-muted)' }}>
                            JPG, PNG, or WebP
                          </span>
                        </div>

                        {imageError && (
                          <div style={{ fontSize: '11.5px', color: 'var(--red-alert)', fontWeight: 600 }}>
                            {imageError}
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                </>
              ) : (
                /* ================= DECANT SIZE FORM: SYMMETRICAL & COMPACT ================= */
                <>
                  {/* Row 1: Select Fragrance (2 cols) & Open Bottle Code */}
                  <div className="sr-row-name-sku">
                    <div className="pos-form-group" style={{ marginBottom: 0 }}>
                      <label className="pos-label">
                        Select Fragrance <span style={{ color: 'var(--red-alert)' }}>*</span>
                      </label>
                      <div className="pos-select-wrapper">
                        <select
                          className="pos-select"
                          value={decantPerfumeId}
                          onChange={(e) => handleDecantPerfumeSelect(e.target.value)}
                          style={{ fontWeight: 600 }}
                          required
                        >
                          {catalog.length === 0 ? (
                            <option value="">No perfumes available in catalog</option>
                          ) : (
                            catalog.map((item) => {
                              const itemKey = item.perfume_id || item.id || item.syskey;
                              return (
                                <option key={itemKey} value={itemKey}>
                                  {item.name} ({item.sku || item.code || 'No SKU'}) — {formatNumberValue(item.stock ?? item.qty)} in stock
                                </option>
                              );
                            })
                          )}
                        </select>
                        <div className="pos-select-icon">
                          <ChevronDownIcon className="w-4 h-4" />
                        </div>
                      </div>
                    </div>

                    <div className="pos-form-group" style={{ marginBottom: 0 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <label className="pos-label">
                          Open Bottle Code <span style={{ color: 'var(--red-alert)' }}>*</span>
                        </label>
                        <button
                          type="button"
                          onClick={handleAutoOpenBottleCode}
                          style={{
                            background: 'transparent',
                            border: 'none',
                            color: 'var(--purple-brand)',
                            fontSize: '11px',
                            cursor: 'pointer',
                            padding: 0,
                            textDecoration: 'underline'
                          }}
                          title="Auto-generate open bottle code"
                        >
                          Auto
                        </button>
                      </div>
                      <input
                        type="text"
                        className="pos-input"
                        value={openBottleCode}
                        onChange={(e) => {
                          setOpenBottleCode(e.target.value);
                          setHasUserEditedOpenBottleCode(true);
                        }}
                        placeholder="e.g. BO-EDP-100-OB001"
                        style={{ fontFamily: 'monospace', fontWeight: 600 }}
                        required
                      />
                    </div>
                  </div>

                  {/* Row 2: Initial Volume, Balance, Opened Date, Deduct Stock (4 cols) */}
                  <div className="sr-row-details">
                    <div className="pos-form-group" style={{ marginBottom: 0 }}>
                      <label className="pos-label">
                        Initial Volume (ml) <span style={{ color: 'var(--red-alert)' }}>*</span>
                      </label>
                      <input
                        type="number"
                        step="0.1"
                        min="1"
                        className="pos-input"
                        value={initialMl}
                        onChange={(e) => {
                          const v = e.target.value;
                          setInitialMl(v);
                          const hasExistingBottleBalance =
                            selectedDecantPerfume?.openBottle?.balance_ml !== undefined ||
                            selectedDecantPerfume?.open_bottle?.balance_ml !== undefined ||
                            selectedDecantPerfume?.balance_ml !== undefined;
                          if (!hasExistingBottleBalance) {
                            setBalanceMl(v);
                          }
                        }}
                        placeholder="100"
                        required
                      />
                    </div>

                    <div className="pos-form-group" style={{ marginBottom: 0 }}>
                      <label className="pos-label">
                        Balance (ml) <span style={{ color: 'var(--red-alert)' }}>*</span>
                      </label>
                      <input
                        type="number"
                        step="0.1"
                        min="0"
                        className="pos-input"
                        value={balanceMl}
                        disabled
                        readOnly
                        placeholder="100"
                        style={{
                          backgroundColor: '#f8f6fb',
                          color: 'var(--text-muted, #7e738c)',
                          cursor: 'not-allowed',
                          opacity: 0.9,
                          border: '1px solid #e2d9eb',
                          fontWeight: 600
                        }}
                        title="Balance ml value of selected perfume (read-only)"
                      />
                    </div>

                    <div className="pos-form-group" style={{ marginBottom: 0 }}>
                      <label className="pos-label">Opened Date</label>
                      <input
                        type="date"
                        className="pos-input"
                        value={openedDate}
                        onChange={(e) => setOpenedDate(e.target.value)}
                        style={{ fontSize: '12.5px' }}
                      />
                    </div>

                    <div className="pos-form-group" style={{ marginBottom: 0 }}>
                      <label className="pos-label">Stock Deduction</label>
                      <label
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: '8px',
                          height: '42px',
                          background: deductSealedBottle ? '#faf7fc' : '#f9fafb',
                          border: deductSealedBottle ? '1px solid #d4c5e2' : '1px solid #e5e7eb',
                          borderRadius: '8px',
                          padding: '0 10px',
                          cursor: 'pointer',
                          fontSize: '12px',
                          color: deductSealedBottle ? 'var(--text-main)' : 'var(--text-secondary, #6b7280)',
                          userSelect: 'none',
                          transition: 'all 0.15s ease'
                        }}
                        title={
                          deductSealedBottle
                            ? 'Decant portion requirements exceed existing bottle balance — 1 sealed bottle will be opened & deducted'
                            : 'Existing bottle balance is sufficient to cover decant sizes — no sealed bottle deduction needed'
                        }
                      >
                        <input
                          type="checkbox"
                          checked={deductSealedBottle}
                          onChange={(e) => setDeductSealedBottle(e.target.checked)}
                          style={{ accentColor: 'var(--purple-brand)', width: '15px', height: '15px', cursor: 'pointer' }}
                        />
                        <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                          Deduct 1 bottle
                        </span>
                      </label>
                    </div>
                  </div>

                  {/* Row 3: Decant Portion Pricing (By ml) */}
                  <div style={{ marginBottom: '16px' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px', marginBottom: '6px' }}>
                      <label className="pos-label" style={{ margin: 0, fontWeight: 700 }}>
                        Decant Portion Pricing (By ml) <span style={{ color: 'var(--red-alert)' }}>*</span>
                      </label>
                      
                      {/* Quick Add Preset Chips */}
                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                        <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>Quick add:</span>
                        {DECANT_PRESETS.map((ml) => {
                          const isAdded = decantSizes.some((d) => parseFloat(d.size_ml) === ml);
                          return (
                            <button
                              key={ml}
                              type="button"
                              className={`decant-preset-chip ${isAdded ? 'active' : ''}`}
                              onClick={() => handleAddPresetDecant(ml)}
                              style={{ padding: '2px 8px', fontSize: '11px', ...(isAdded ? { opacity: 0.5, cursor: 'default' } : {}) }}
                              title={isAdded ? `${ml} ml already added` : `Add ${ml} ml decant tier`}
                            >
                              +{ml}ml
                            </button>
                          );
                        })}
                        <button
                          type="button"
                          onClick={handleAddCustomDecant}
                          className="action-btn-outline"
                          style={{ fontSize: '11px', padding: '2px 8px', height: '24px', marginLeft: '4px' }}
                        >
                          <PlusIcon size={11} />
                          <span>Add Size</span>
                        </button>
                      </div>
                    </div>

                    {/* Decant Tiers Table */}
                    <div className="decant-tier-table-wrapper" style={{ marginTop: '4px', maxHeight: '110px', overflowY: 'auto' }}>
                      <table className="decant-tier-table" style={{ margin: 0 }}>
                        <thead>
                          <tr>
                            <th style={{ width: '25%', padding: '5px 8px', fontSize: '11px' }}>Size (ml)</th>
                            <th style={{ width: '37%', padding: '5px 8px', fontSize: '11px' }}>Sell Price</th>
                            <th style={{ width: '30%', padding: '5px 8px', fontSize: '11px' }}>Vial / Label Cost</th>
                            <th style={{ width: '8%', padding: '5px 8px', textAlign: 'center' }}></th>
                          </tr>
                        </thead>
                        <tbody>
                          {decantSizes.length === 0 ? (
                            <tr>
                              <td colSpan="4" style={{ textAlign: 'center', padding: '12px', color: 'var(--text-muted)', fontSize: '12px' }}>
                                No decant sizes added. Use quick-add chips above to add sizes.
                              </td>
                            </tr>
                          ) : (
                            decantSizes.map((tier) => (
                              <tr key={tier.id}>
                                <td style={{ padding: '4px 8px' }}>
                                  <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                                    <input
                                      type="number"
                                      step="0.5"
                                      min="0.5"
                                      className="pos-input"
                                      value={tier.size_ml}
                                      onChange={(e) => handleUpdateDecantTier(tier.id, 'size_ml', e.target.value)}
                                      style={{ padding: '4px 6px', fontSize: '12px', fontWeight: 600, width: '65px', height: '30px' }}
                                      required
                                    />
                                    <span style={{ fontSize: '11.5px', color: 'var(--text-secondary)' }}>ml</span>
                                  </div>
                                </td>
                                <td style={{ padding: '4px 8px' }}>
                                  <input
                                    type="number"
                                    step="0.01"
                                    min="0"
                                    className="pos-input"
                                    value={tier.sell_price}
                                    onChange={(e) => handleUpdateDecantTier(tier.id, 'sell_price', e.target.value)}
                                    placeholder="e.g. 15"
                                    style={{ padding: '4px 6px', fontSize: '12px', fontWeight: 600, height: '30px' }}
                                    required
                                  />
                                </td>
                                <td style={{ padding: '4px 8px' }}>
                                  <input
                                    type="number"
                                    step="0.01"
                                    min="0"
                                    className="pos-input"
                                    value={tier.container_cost}
                                    onChange={(e) => handleUpdateDecantTier(tier.id, 'container_cost', e.target.value)}
                                    placeholder="0"
                                    style={{ padding: '4px 6px', fontSize: '12px', height: '30px' }}
                                  />
                                </td>
                                <td style={{ textAlign: 'center', padding: '4px 8px' }}>
                                  <button
                                    type="button"
                                    onClick={() => handleRemoveDecantTier(tier.id)}
                                    style={{
                                      background: 'transparent',
                                      border: 'none',
                                      color: 'var(--red-alert)',
                                      cursor: 'pointer',
                                      padding: '4px',
                                      display: 'inline-flex',
                                      alignItems: 'center',
                                      justifyContent: 'center',
                                      opacity: 0.7
                                    }}
                                    title="Remove decant size"
                                  >
                                    <TrashIcon size={14} />
                                  </button>
                                </td>
                              </tr>
                            ))
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </>
              )}

              {/* Row 4: Olfactory Notes */}
              <div className="pos-form-group" style={{ marginBottom: '16px' }}>
                <label className="pos-label">Remark</label>
                <input
                  type="text"
                  className="pos-input"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="e.g. Cardamom, Bourbon Vanilla, Cedarwood, Tonka"
                />
              </div>
            {/* Action Buttons */}
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '12px', borderTop: '1px solid #e8e2ee', paddingTop: '16px', marginTop: '16px' }}>
            <button
              type="submit"
              className="action-btn-primary"
              disabled={isSubmitting}
              style={{
                padding: '10px 24px',
                opacity: isSubmitting ? 0.85 : 1,
                cursor: isSubmitting ? 'wait' : 'pointer'
              }}
            >
              {isSubmitting ? (
                <>
                  <span className="pos-auth-spinner" style={{ width: '14px', height: '14px' }} />
                  <span>Saving...</span>
                </>
              ) : (
                <span>{isEditMode ? 'Update' : 'Save'}</span>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
