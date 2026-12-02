import React, { useEffect, useState } from 'react';
import { Disc3 } from 'lucide-react';

interface ArtworkImageProps {
  src?: string | null;
  videoId?: string | null;
  alt?: string;
  className?: string;
  loading?: 'lazy' | 'eager';
}

export const ArtworkImage: React.FC<ArtworkImageProps> = ({
  src,
  videoId,
  alt = '',
  className = '',
  loading = 'lazy',
}) => {
  const ytFallback = videoId
    ? `https://i.ytimg.com/vi/${encodeURIComponent(videoId)}/hqdefault.jpg`
    : '';

  const initialSrc = src || ytFallback;
  const [activeSrc, setActiveSrc] = useState<string>(initialSrc);
  const [failedAll, setFailedAll] = useState<boolean>(!initialSrc);

  useEffect(() => {
    const next = src || ytFallback;
    setActiveSrc(next);
    setFailedAll(!next);
  }, [src, ytFallback]);

  if (failedAll || !activeSrc) {
    return (
      <div
        aria-hidden="true"
        className={`flex items-center justify-center bg-gradient-to-br from-zinc-800/80 via-zinc-900 to-zinc-950 text-zinc-500 ${className}`}
      >
        <Disc3 className="h-1/3 w-1/3 max-h-8 max-w-8 opacity-60" />
      </div>
    );
  }

  return (
    <img
      src={activeSrc}
      alt={alt}
      loading={loading}
      referrerPolicy="no-referrer"
      onError={() => {
        if (ytFallback && activeSrc !== ytFallback) {
          setActiveSrc(ytFallback);
        } else {
          setFailedAll(true);
        }
      }}
      className={className}
    />
  );
};
