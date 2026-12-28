import React, { useState } from 'react';
import { PerfumeBottleIcon } from './Icons';

export const PerfumeThumbnail = ({
  src,
  alt = 'Perfume',
  size = 40,
  borderRadius = 10
}) => {
  const [failedSrc, setFailedSrc] = useState('');
  const cleanSrc = String(src || '').trim();
  const showImage = Boolean(cleanSrc) && failedSrc !== cleanSrc;

  return (
    <div
      style={{
        width: `${size}px`,
        height: `${size}px`,
        minWidth: `${size}px`,
        minHeight: `${size}px`,
        borderRadius: `${borderRadius}px`,
        background: '#f5f0fa',
        border: '1px solid #e8e2ee',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        overflow: 'hidden',
        color: 'var(--purple-brand)',
        flexShrink: 0
      }}
    >
      {showImage ? (
        <img
          src={cleanSrc}
          alt={alt}
          onError={() => setFailedSrc(cleanSrc)}
          style={{
            width: '100%',
            height: '100%',
            objectFit: 'cover',
            display: 'block'
          }}
        />
      ) : (
        <PerfumeBottleIcon size={Math.max(16, Math.round(size * 0.48))} />
      )}
    </div>
  );
};
