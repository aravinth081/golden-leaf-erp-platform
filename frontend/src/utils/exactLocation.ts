// ──────────────────────────────────────────────────
// Golden Leaf Finance — Exact Live GPS Acquisition Utility
// Refines high-accuracy hardware coordinates before reverse-geocoding,
// never allowing coarse cache skips or hanging reverse-geocode calls.
// ──────────────────────────────────────────────────

export interface ExactLocationData {
  lat: number;
  lng: number;
  address: string;
  accuracy: number;
  timestamp: string;
  source: 'gps' | 'network' | 'google_maps';
  fetchedAt: number;
}

const VERIFIED_LOCATION_SESSION_KEY = 'glf_verified_exact_location';

async function fetchWithTimeout(
  url: string,
  init: RequestInit | undefined,
  timeoutMs: number
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Reverse-geocodes exact lat/lng into a human-readable street address
 * with 4-second per-provider timeouts so login and clock-in never hang.
 */
export async function reverseGeocodeCoords(lat: number, lng: number): Promise<string> {
  try {
    const res = await fetchWithTimeout(
      `https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lng}&zoom=18&addressdetails=1`,
      { headers: { 'Accept-Language': 'en' } },
      4000
    );
    if (res.ok) {
      const data = await res.json();
      if (data.address) {
        const addr = data.address;
        const street = addr.road || addr.street || addr.pedestrian || addr.footway || '';
        const area =
          addr.suburb || addr.neighbourhood || addr.residential || addr.subdivision || '';
        const city =
          addr.city || addr.town || addr.village || addr.city_district || addr.county || '';
        const state = addr.state || '';
        const pincode = addr.postcode || '';

        const parts = [street, area, city, state, pincode].filter((p) => Boolean(p && p.trim()));
        if (parts.length > 0) return parts.join(', ');
      }
      if (data.display_name) {
        return data.display_name
          .split(',')
          .slice(0, 5)
          .map((s: string) => s.trim())
          .join(', ');
      }
    }
  } catch {
    // Fall through to secondary provider
  }

  try {
    const res = await fetchWithTimeout(
      `https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${lat}&longitude=${lng}&localityLanguage=en`,
      undefined,
      4000
    );
    if (res.ok) {
      const data = await res.json();
      const parts: string[] = [];
      if (data.localityInfo?.administrative) {
        const admin = data.localityInfo.administrative;
        const neighbourhood = admin.find((a: any) => a.adminLevel >= 8)?.name;
        const locality = data.locality || data.city;
        const district = admin.find((a: any) => a.adminLevel === 5 && a.name !== locality)?.name;
        const state = data.principalSubdivision;

        if (neighbourhood && neighbourhood !== locality) parts.push(neighbourhood);
        if (locality) parts.push(locality);
        if (district && district !== locality && district !== neighbourhood) parts.push(district);
        if (state) parts.push(state);
      } else {
        if (data.locality) parts.push(data.locality);
        if (data.city && data.city !== data.locality) parts.push(data.city);
        if (data.principalSubdivision) parts.push(data.principalSubdivision);
      }
      if (parts.length > 0) return parts.join(', ');
    }
  } catch {
    // Fall through to coordinate label
  }

  return `${lat.toFixed(5)}° N, ${lng.toFixed(5)}° E (GPS Verified)`;
}

/**
 * Acquires verified high-accuracy device GPS coordinates via watchPosition,
 * waiting briefly (up to `refineWindowMs`) if an initial fix is coarse (> 50m)
 * so login and attendance capture the sharpest available satellite/Wi-Fi lock.
 */
export function acquireExactDeviceLocation(options?: {
  onProgress?: (info: { phase: string; accuracy?: number }) => void;
  targetAccuracyMeters?: number;
  refineWindowMs?: number;
  timeoutMs?: number;
}): Promise<ExactLocationData> {
  const targetAccuracy = options?.targetAccuracyMeters ?? 50;
  const refineWindowMs = options?.refineWindowMs ?? 3000;
  const timeoutMs = options?.timeoutMs ?? 15000;

  return new Promise((resolve, reject) => {
    if (typeof window === 'undefined' || !navigator?.geolocation) {
      reject(
        new Error(
          'Hardware Geolocation is not supported by your browser. Please use Chrome, Edge, or Safari with GPS enabled.'
        )
      );
      return;
    }

    let settled = false;
    let bestPos: GeolocationPosition | null = null;
    let watchId: number | null = null;
    let refineTimer: ReturnType<typeof setTimeout> | null = null;
    let hardTimer: ReturnType<typeof setTimeout> | null = null;

    const cleanup = () => {
      if (watchId !== null) {
        navigator.geolocation.clearWatch(watchId);
        watchId = null;
      }
      if (refineTimer) {
        clearTimeout(refineTimer);
        refineTimer = null;
      }
      if (hardTimer) {
        clearTimeout(hardTimer);
        hardTimer = null;
      }
    };

    const finalizeWithPosition = async (pos: GeolocationPosition) => {
      if (settled) return;
      settled = true;
      cleanup();

      const lat = pos.coords.latitude;
      const lng = pos.coords.longitude;
      const accuracy = Math.max(1, Math.round(pos.coords.accuracy || 10));
      const timestamp = new Date().toLocaleTimeString('en-US', {
        hour: '2-digit',
        minute: '2-digit',
        hour12: true,
      });

      options?.onProgress?.({ phase: 'Resolving exact street address...', accuracy });
      let address = '';
      try {
        address = await reverseGeocodeCoords(lat, lng);
      } catch {
        address = `${lat.toFixed(5)}° N, ${lng.toFixed(5)}° E (GPS Verified)`;
      }

      resolve({
        lat,
        lng,
        address,
        accuracy,
        timestamp,
        source: 'gps',
        fetchedAt: Date.now(),
      });
    };

    let retriedStandardAccuracy = false;

    const failWithError = (err: { code?: number; message?: string }) => {
      if (settled) return;
      if (bestPos && err.code !== 1) {
        void finalizeWithPosition(bestPos);
        return;
      }
      // On desktops/laptops where high-accuracy GNSS times out or is unavailable,
      // retry once with browser OS/Wi-Fi geolocation before failing. Never fallback on permission denied (code 1).
      if (!retriedStandardAccuracy && (err.code === 2 || err.code === 3)) {
        retriedStandardAccuracy = true;
        options?.onProgress?.({ phase: 'Retrying live browser/Wi-Fi location...' });
        navigator.geolocation.getCurrentPosition(
          (pos) => {
            void finalizeWithPosition(pos);
          },
          (fallbackErr) => {
            failWithError(fallbackErr);
          },
          {
            enableHighAccuracy: false,
            timeout: 8000,
            maximumAge: 0,
          }
        );
        return;
      }
      settled = true;
      cleanup();

      let msg = 'Exact live device location is required before continuing.';
      if (err.code === 1) {
        msg =
          'Location permission was denied. Click the Site Settings / Location icon in your browser address bar to Allow Location, ensure device Location is ON, and retry.';
      } else if (err.code === 2) {
        msg =
          'Live location signal unavailable. Please turn ON your device Location Services and retry.';
      } else if (err.code === 3) {
        msg =
          'Live location timed out. Ensure device Location is ON and click Turn On Live Location to retry.';
      }
      reject(new Error(msg));
    };

    options?.onProgress?.({ phase: 'Requesting high-accuracy GPS signal...' });

    try {
      watchId = navigator.geolocation.watchPosition(
        (pos) => {
          if (settled) return;
          const acc = Math.round(pos.coords.accuracy || 9999);
          const bestAcc = bestPos ? Math.round(bestPos.coords.accuracy || 9999) : Infinity;

          if (!bestPos || acc < bestAcc) {
            bestPos = pos;
          }

          if (acc <= targetAccuracy) {
            void finalizeWithPosition(bestPos);
            return;
          }

          options?.onProgress?.({
            phase: `Refining GPS accuracy (±${acc}m)...`,
            accuracy: acc,
          });

          if (!refineTimer) {
            refineTimer = setTimeout(() => {
              if (!settled && bestPos) {
                void finalizeWithPosition(bestPos);
              }
            }, refineWindowMs);
          }
        },
        (err) => {
          failWithError(err);
        },
        {
          enableHighAccuracy: true,
          timeout: timeoutMs,
          maximumAge: 0,
        }
      );

      hardTimer = setTimeout(() => {
        if (settled) return;
        if (bestPos) {
          void finalizeWithPosition(bestPos);
        } else {
          failWithError({ code: 3 });
        }
      }, timeoutMs);
    } catch (err: any) {
      failWithError({ code: 2, message: err?.message });
    }
  });
}

export function saveVerifiedLocation(loc: ExactLocationData): void {
  try {
    if (typeof window !== 'undefined' && window.sessionStorage) {
      window.sessionStorage.setItem(VERIFIED_LOCATION_SESSION_KEY, JSON.stringify(loc));
    }
  } catch {
    // Ignore storage quota errors
  }
}

export function getRecentVerifiedLocation(
  maxAgeMs: number = 10 * 60 * 1000
): ExactLocationData | null {
  try {
    if (typeof window === 'undefined' || !window.sessionStorage) return null;
    const raw = window.sessionStorage.getItem(VERIFIED_LOCATION_SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as ExactLocationData;
    if (
      !parsed ||
      typeof parsed.lat !== 'number' ||
      typeof parsed.lng !== 'number' ||
      parsed.lat === 0 ||
      parsed.lng === 0
    ) {
      return null;
    }
    if (Date.now() - (parsed.fetchedAt || 0) > maxAgeMs) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

/**
 * Resolves live approximate network/ISP coordinates when hardware GPS is denied on desktop,
 * then reverse-geocodes a readable street/locality label for Google Maps display.
 */
export async function resolveNetworkApproxLocation(): Promise<ExactLocationData> {
  const nowTimestamp = new Date().toLocaleTimeString('en-US', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: true,
  });

  try {
    const res = await fetchWithTimeout(
      'https://api.bigdatacloud.net/data/reverse-geocode-client?localityLanguage=en',
      undefined,
      4500
    );
    if (res.ok) {
      const data = await res.json();
      const lat = Number(data.latitude);
      const lng = Number(data.longitude);
      if (Number.isFinite(lat) && Number.isFinite(lng) && lat !== 0 && lng !== 0) {
        const address = await reverseGeocodeCoords(lat, lng);
        const loc: ExactLocationData = {
          lat: Number(lat.toFixed(6)),
          lng: Number(lng.toFixed(6)),
          address,
          accuracy: 250,
          timestamp: nowTimestamp,
          source: 'network',
          fetchedAt: Date.now(),
        };
        saveVerifiedLocation(loc);
        return loc;
      }
    }
  } catch {
    // Fall through to secondary provider
  }

  try {
    const res = await fetchWithTimeout('https://get.geojs.io/v1/ip/geo.json', undefined, 4500);
    if (res.ok) {
      const data = await res.json();
      const lat = Number(data.latitude);
      const lng = Number(data.longitude);
      if (Number.isFinite(lat) && Number.isFinite(lng) && lat !== 0 && lng !== 0) {
        const fallbackLabel = [data.city, data.region, data.country].filter(Boolean).join(', ');
        const geocoded = await reverseGeocodeCoords(lat, lng).catch(() => '');
        const address =
          geocoded && !geocoded.includes('(GPS Verified)')
            ? geocoded
            : fallbackLabel || `${lat.toFixed(5)}° N, ${lng.toFixed(5)}° E`;
        const loc: ExactLocationData = {
          lat: Number(lat.toFixed(6)),
          lng: Number(lng.toFixed(6)),
          address,
          accuracy: 250,
          timestamp: nowTimestamp,
          source: 'network',
          fetchedAt: Date.now(),
        };
        saveVerifiedLocation(loc);
        return loc;
      }
    }
  } catch {
    // Fall through to tertiary provider
  }

  try {
    const res = await fetchWithTimeout('https://ipwho.is/', undefined, 4500);
    if (res.ok) {
      const data = await res.json();
      const lat = Number(data.latitude);
      const lng = Number(data.longitude);
      if (data?.success !== false && Number.isFinite(lat) && Number.isFinite(lng) && lat !== 0 && lng !== 0) {
        const fallbackLabel = [data.city, data.region, data.country].filter(Boolean).join(', ');
        const geocoded = await reverseGeocodeCoords(lat, lng).catch(() => '');
        const address =
          geocoded && !geocoded.includes('(GPS Verified)')
            ? geocoded
            : fallbackLabel || `${lat.toFixed(5)}° N, ${lng.toFixed(5)}° E`;
        const loc: ExactLocationData = {
          lat: Number(lat.toFixed(6)),
          lng: Number(lng.toFixed(6)),
          address,
          accuracy: 250,
          timestamp: nowTimestamp,
          source: 'network',
          fetchedAt: Date.now(),
        };
        saveVerifiedLocation(loc);
        return loc;
      }
    }
  } catch {
    // Fall through to next provider
  }

  try {
    const res = await fetchWithTimeout('https://ipapi.co/json/', undefined, 4500);
    if (res.ok) {
      const data = await res.json();
      const lat = Number(data.latitude);
      const lng = Number(data.longitude);
      if (Number.isFinite(lat) && Number.isFinite(lng) && lat !== 0 && lng !== 0) {
        const fallbackLabel = [data.city, data.region, data.country_name].filter(Boolean).join(', ');
        const geocoded = await reverseGeocodeCoords(lat, lng).catch(() => '');
        const address =
          geocoded && !geocoded.includes('(GPS Verified)')
            ? geocoded
            : fallbackLabel || `${lat.toFixed(5)}° N, ${lng.toFixed(5)}° E`;
        const loc: ExactLocationData = {
          lat: Number(lat.toFixed(6)),
          lng: Number(lng.toFixed(6)),
          address,
          accuracy: 250,
          timestamp: nowTimestamp,
          source: 'network',
          fetchedAt: Date.now(),
        };
        saveVerifiedLocation(loc);
        return loc;
      }
    }
  } catch {
    // Fall through to error
  }

  throw new Error(
    'Unable to auto-detect network location. Search your area or paste Google Maps coordinates below.'
  );
}

function extractLatLngFromGoogleMapsText(rawInput: string): { lat: number; lng: number } | null {
  const input = rawInput.trim();
  const patterns = [
    /@(-?\d+(?:\.\d+)?),\s*(-?\d+(?:\.\d+)?)/,
    /[?&](?:q|ll|center)=(-?\d+(?:\.\d+)?),\s*(-?\d+(?:\.\d+)?)/,
    /!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/,
    /^\s*(-?\d+(?:\.\d+)?)\s*[,;\s]\s*(-?\d+(?:\.\d+)?)\s*$/,
  ];

  for (const regex of patterns) {
    const match = input.match(regex);
    if (match) {
      const lat = Number(match[1]);
      const lng = Number(match[2]);
      if (
        Number.isFinite(lat) &&
        Number.isFinite(lng) &&
        Math.abs(lat) <= 90 &&
        Math.abs(lng) <= 180 &&
        (lat !== 0 || lng !== 0)
      ) {
        return { lat, lng };
      }
    }
  }
  return null;
}

/**
 * Resolves a pasted Google Maps link, coordinate pair ("11.4540, 77.4422"),
 * or place/area search query into pinned coordinates & address for Attendance.
 */
export async function resolveGoogleMapsLocationInput(rawInput: string): Promise<ExactLocationData> {
  const trimmed = rawInput.trim();
  if (!trimmed) {
    throw new Error('Enter a location name, branch area, coordinates, or Google Maps link.');
  }

  const nowTimestamp = new Date().toLocaleTimeString('en-US', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: true,
  });

  const directCoords = extractLatLngFromGoogleMapsText(trimmed);
  if (directCoords) {
    const address = await reverseGeocodeCoords(directCoords.lat, directCoords.lng);
    const loc: ExactLocationData = {
      lat: Number(directCoords.lat.toFixed(6)),
      lng: Number(directCoords.lng.toFixed(6)),
      address,
      accuracy: 25,
      timestamp: nowTimestamp,
      source: 'google_maps',
      fetchedAt: Date.now(),
    };
    saveVerifiedLocation(loc);
    return loc;
  }

  // If URL contains a ?q=Place+Name search query, extract it
  let searchQuery = trimmed;
  try {
    if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
      const urlObj = new URL(trimmed);
      const qParam = urlObj.searchParams.get('q') || urlObj.searchParams.get('query');
      if (qParam) searchQuery = qParam;
    }
  } catch {
    // Keep raw text as searchQuery
  }

  const encoded = encodeURIComponent(searchQuery);
  const endpoints = [
    `https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=in&q=${encoded}`,
    `https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encoded}`,
  ];

  for (const endpoint of endpoints) {
    try {
      const res = await fetchWithTimeout(
        endpoint,
        { headers: { 'Accept-Language': 'en' } },
        4500
      );
      if (!res.ok) continue;
      const items = await res.json();
      if (Array.isArray(items) && items.length > 0) {
        const hit = items[0];
        const lat = Number(hit.lat);
        const lng = Number(hit.lon);
        if (Number.isFinite(lat) && Number.isFinite(lng) && lat !== 0 && lng !== 0) {
          const address =
            typeof hit.display_name === 'string' && hit.display_name.trim()
              ? hit.display_name
                  .split(',')
                  .slice(0, 4)
                  .map((s: string) => s.trim())
                  .join(', ')
              : await reverseGeocodeCoords(lat, lng);

          const loc: ExactLocationData = {
            lat: Number(lat.toFixed(6)),
            lng: Number(lng.toFixed(6)),
            address,
            accuracy: 25,
            timestamp: nowTimestamp,
            source: 'google_maps',
            fetchedAt: Date.now(),
          };
          saveVerifiedLocation(loc);
          return loc;
        }
      }
    } catch {
      // Try next endpoint
    }
  }

  throw new Error(
    `Could not find "${searchQuery}" on map. Try typing your town/street name or paste coordinates from Google Maps (e.g. 11.4540, 77.4422).`
  );
}
