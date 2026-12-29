// A SPOT ON THE MAP (docs/decisions/on-the-map.md): "latitude,longitude", kept for the business, a customer and a job. It imports nothing, so anything may use it.
/** A spot as it is kept, or null when it is not one, or is too rough to find a door by (four decimals is about ten metres). */
export function mapPin(v: string): string | null {
  const m = /^(-?\d{1,2}\.\d{4,}), ?(-?\d{1,3}\.\d{4,})$/.exec(v.trim()); if (!m) return null;
  const lat = Number(m[1]), lng = Number(m[2]);
  return Math.abs(lat) <= 90 && Math.abs(lng) <= 180 && (lat !== 0 || lng !== 0) ? `${lat.toFixed(6)},${lng.toFixed(6)}` : null;
}
/** The map at exactly that spot, or at what those words find. */
export const mapUrl = (p: { address: string | null; pin: string | null }): string => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(p.pin ?? p.address ?? "")}`;
