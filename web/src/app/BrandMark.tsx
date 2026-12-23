import { useState } from 'react';
import { BuildingColor } from '@fluentui/react-icons';

interface BrandMarkProps {
  size?: number;
}

/**
 * The app's own mark, a bed under a roof (public/favicon.svg, shared with the browser tab).
 * Decorative: the app title always sits beside it. Falls back to a neutral icon if the asset is missing.
 */
export function BrandMark({ size = 24 }: BrandMarkProps) {
  const [failed, setFailed] = useState(false);

  if (failed) {
    return <BuildingColor fontSize={size} />;
  }

  return (
    <img
      src="/favicon.svg"
      alt=""
      width={size}
      height={size}
      style={{ display: 'block' }}
      onError={() => setFailed(true)}
    />
  );
}
