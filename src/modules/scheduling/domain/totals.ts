/**
 * Booking totals (BR-033). Mirrors `_book_appointment()`: the database recomputes these on insert,
 * so this is only for previews and slot search.
 */
export type CatalogItem = {
  durationMinutes: number;
  priceMinor: number | null;
  bufferMinutes?: number;
  requiresManualQuote?: boolean;
};

export type BookingTotals = {
  durationMinutes: number;
  bufferMinutes: number;
  priceMinor: number | null;
  priceIsEstimate: boolean;
};

export function computeBookingTotals(
  services: CatalogItem[],
  addons: CatalogItem[],
  clientExtraMinutes = 0,
): BookingTotals {
  const manual = services.some((s) => s.requiresManualQuote === true);
  const duration =
    services.reduce((sum, s) => sum + s.durationMinutes, 0) +
    addons.reduce((sum, a) => sum + a.durationMinutes, 0) +
    Math.max(0, clientExtraMinutes);
  const buffer = services.reduce((max, s) => Math.max(max, s.bufferMinutes ?? 0), 0);
  const price = [...services, ...addons].reduce((sum, i) => sum + (i.priceMinor ?? 0), 0);
  return {
    durationMinutes: duration,
    bufferMinutes: buffer,
    priceMinor: manual ? null : price,
    priceIsEstimate: manual,
  };
}
