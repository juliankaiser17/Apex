/**
 * The map's tile provider in one place (legal sprint A6; docs/legal/PROGRAM_LOG.md).
 *
 * Default: OpenStreetMap's own tile servers. Their usage policy (operations.osmfoundation.org/policies/tiles, read
 * 2026-11-26) allows apps only with a distinct User-Agent naming the app, clearly visible attribution, honouring
 * cache headers, no offline / prefetch use, and says access for commercial services "may be withdrawn at any point".
 * A keyed provider with commercial terms is the long-term choice (owner: OQ-L4). Switching needs only env values:
 *   VITE_MAP_TILE_URL        e.g. https://api.example.com/tiles/{z}/{x}/{y}.png?key=...   ({s} optional)
 *   VITE_MAP_ATTRIBUTION     the provider's required attribution HTML (OSM's credit must stay in it)
 *   VITE_MAP_SUBDOMAINS      e.g. "abc" (only if the URL has {s})
 *   VITE_MAP_MAX_ZOOM        default 19
 */
const OSM_ATTRIBUTION = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';

export interface MapTiles {
  url: string;
  attribution: string;
  subdomains: string;
  maxZoom: number;
  /** true while the default OpenStreetMap servers are used */
  isOsmDefault: boolean;
}

export function mapTiles(env: Record<string, string | undefined> = import.meta.env as Record<string, string | undefined>): MapTiles {
  const url = (env.VITE_MAP_TILE_URL || '').trim();
  const zoom = Number(env.VITE_MAP_MAX_ZOOM);
  if (!url) {
    return { url: 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', attribution: OSM_ATTRIBUTION, subdomains: 'abc', maxZoom: 19, isOsmDefault: true };
  }
  const attribution = (env.VITE_MAP_ATTRIBUTION || '').trim();
  return {
    url,
    // a provider built on OSM data must still credit OSM (ODbL); never leave the credit empty
    attribution: attribution || OSM_ATTRIBUTION,
    subdomains: (env.VITE_MAP_SUBDOMAINS || 'abc').trim(),
    maxZoom: Number.isFinite(zoom) && zoom > 0 ? zoom : 19,
    isOsmDefault: false,
  };
}
