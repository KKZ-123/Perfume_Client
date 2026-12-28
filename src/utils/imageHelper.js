export const getPerfumeImageUrl = (item) => {
  if (!item || typeof item !== 'object') return '';
  return String(
    item.imageUrl || item.image_url || item.image || item.photo_url || ''
  ).trim();
};

const readFileAsDataUrl = (file) =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Failed to read image file.'));
    reader.readAsDataURL(file);
  });

const compressViaCanvas = async (file, { maxSize = 480, quality = 0.82 } = {}) => {
  const dataUrl = await readFileAsDataUrl(file);
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      let { width, height } = img;
      if (width > maxSize || height > maxSize) {
        const scale = maxSize / Math.max(width, height);
        width = Math.max(1, Math.round(width * scale));
        height = Math.max(1, Math.round(height * scale));
      }

      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve(dataUrl);
        return;
      }
      ctx.drawImage(img, 0, 0, width, height);
      const output = canvas.toDataURL('image/webp', quality);
      // Fallback to JPEG if browser doesn't support WebP canvas encoding
      if (!output.startsWith('data:image/webp')) {
        resolve(canvas.toDataURL('image/jpeg', quality));
      } else {
        resolve(output);
      }
    };
    img.onerror = () => reject(new Error('Invalid image file.'));
    img.src = dataUrl;
  });
};

/**
 * Processes a selected image file for Stock Register:
 * - If VITE_CLOUDINARY_CLOUD_NAME and VITE_CLOUDINARY_UPLOAD_PRESET are set, uploads to Cloudinary and returns HTTPS URL.
 * - Otherwise resizes & compresses client-side to a lightweight WebP/JPEG data URL.
 */
export const processPerfumeImageFile = async (file) => {
  if (!file) throw new Error('No file selected.');
  if (!file.type || !file.type.startsWith('image/')) {
    throw new Error('Please choose a valid image file (JPG, PNG, or WebP).');
  }
  const maxBytes = 10 * 1024 * 1024;
  if (file.size > maxBytes) {
    throw new Error('Image file must be smaller than 10 MB.');
  }

  const cloudName = import.meta.env.VITE_CLOUDINARY_CLOUD_NAME;
  const uploadPreset = import.meta.env.VITE_CLOUDINARY_UPLOAD_PRESET;

  if (cloudName && uploadPreset) {
    const formData = new FormData();
    formData.append('file', file);
    formData.append('upload_preset', uploadPreset);

    const res = await fetch(`https://api.cloudinary.com/v1_1/${encodeURIComponent(cloudName)}/image/upload`, {
      method: 'POST',
      body: formData
    });
    const json = await res.json().catch(() => ({}));
    if (res.ok && json.secure_url) {
      return json.secure_url;
    }
    throw new Error(json?.error?.message || 'Cloud image upload failed.');
  }

  return await compressViaCanvas(file);
};
