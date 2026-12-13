import React, { useEffect, useState } from 'react';
import { Film } from 'lucide-react';

interface SafeThumbnailProps {
  src: string;
  alt: string;
  className?: string;
}

export const SafeThumbnail: React.FC<SafeThumbnailProps> = ({ src, alt, className = '' }) => {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  if (failed || !src) {
    return (
      <div className="w-full h-full bg-gradient-to-br from-[#0e1911] via-[#121613] to-[#080a09] flex flex-col items-center justify-center p-3 text-center">
        <Film className="w-6 h-6 text-[#4ade80] mb-1.5" />
        <span className="text-[11px] font-medium text-[#b5c2b7] line-clamp-2">{alt}</span>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
    />
  );
};
