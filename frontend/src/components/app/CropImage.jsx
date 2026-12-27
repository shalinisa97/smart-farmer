import { useEffect, useState } from 'react';
import { Sprout } from 'lucide-react';

/**
 * Crop photograph with a graceful earth-tone fallback when an image is missing or fails to load.
 */
export default function CropImage({ src, alt = '', className = '', imgClassName = '', rounded = 'rounded-2xl', eager = false }) {
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    setFailed(false);
  }, [src]);

  const showImg = src && !failed;
  return (
    <div className={`relative overflow-hidden bg-gradient-to-br from-cream-sand via-cream-200 to-coffee-300 ${rounded} ${className}`}>
      {showImg ? (
        <img
          src={src}
          alt={alt}
          loading={eager ? 'eager' : 'lazy'}
          onError={() => setFailed(true)}
          className={`h-full w-full object-cover ${imgClassName}`}
        />
      ) : (
        <div className="flex h-full w-full min-h-[96px] flex-col items-center justify-center gap-1.5 bg-[radial-gradient(circle_at_30%_20%,#F5EBDD,transparent_55%),radial-gradient(circle_at_75%_80%,#D2B493,transparent_60%)] text-coffee-600">
          <Sprout className="h-7 w-7 opacity-70" aria-hidden="true" />
          <span className="px-3 text-center text-[10px] font-semibold uppercase tracking-[0.18em] opacity-70">Smart Farmer</span>
        </div>
      )}
    </div>
  );
}
