import { cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { BrandMark } from './BrandMark';

afterEach(() => cleanup());

describe('BrandMark', () => {
  it('shows the app mark at the requested size, hidden from screen readers beside the title', () => {
    const { container } = render(<BrandMark size={32} />);
    const img = container.querySelector('img')!;
    expect(img.getAttribute('src')).toBe('/favicon.svg');
    expect(img.getAttribute('alt')).toBe('');
    expect(img.getAttribute('width')).toBe('32');
  });

  it('falls back to an icon when the asset cannot be loaded', () => {
    const { container } = render(<BrandMark />);
    fireEvent.error(container.querySelector('img')!);
    expect(container.querySelector('img')).toBeNull();
    expect(container.querySelector('svg')).not.toBeNull();
  });
});
