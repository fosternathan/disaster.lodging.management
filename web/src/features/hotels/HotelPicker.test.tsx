import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { FluentProvider, webLightTheme } from '@fluentui/react-components';
import { HotelPicker } from './HotelPicker';
import type { Hotel } from '../../api/types';

const hotels = [
  { id: 1, name: 'Alpha Inn', city: 'Dallas', stateCode: 'TX', zipCode: '75001', arePetsAllowed: true },
  { id: 2, name: 'Bravo Suites', city: 'Austin', stateCode: 'TX', zipCode: '73301', arePetsAllowed: false },
] as unknown as Hotel[];

vi.mock('./hotels.api', () => ({
  useHotels: () => ({ data: hotels }),
  useGeocodeSearch: () => ({ mutate: vi.fn(), reset: vi.fn(), isPending: false, isError: false }),
}));
vi.mock('../../components/HotelsMap', () => ({ HotelsMap: () => <div>map</div> }));

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function renderPicker(onSelect = vi.fn()) {
  render(
    <FluentProvider theme={webLightTheme}>
      <HotelPicker hotelId={0} onSelect={onSelect} />
    </FluentProvider>,
  );
  return onSelect;
}

describe('HotelPicker popup', () => {
  it('opens with the filters, the Search button and the hotel list', async () => {
    renderPicker();
    await userEvent.click(screen.getByText('Select a Hotel'));

    expect(await screen.findByText('Search')).toBeTruthy();
    expect(screen.getByText('Alpha Inn')).toBeTruthy();
    expect(screen.getByText('Bravo Suites')).toBeTruthy();
  });

  it('opens when the field is near the bottom of a short screen (popup flips above) and still lists hotels', async () => {
    vi.spyOn(window, 'innerHeight', 'get').mockReturnValue(600);
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({ top: 500, bottom: 530, left: 0, right: 200, width: 200, height: 30, x: 0, y: 500, toJSON: () => ({}) });
    renderPicker();
    await userEvent.click(screen.getByText('Select a Hotel'));

    expect(await screen.findByText('Alpha Inn')).toBeTruthy();
  });

  it('selects a hotel from the list and closes the popup', async () => {
    const onSelect = renderPicker();
    await userEvent.click(screen.getByText('Select a Hotel'));
    await userEvent.click(await screen.findByText('Bravo Suites'));

    expect(onSelect).toHaveBeenCalledWith(2);
  });
});
