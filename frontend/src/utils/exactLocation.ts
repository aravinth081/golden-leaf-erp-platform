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
  source: 'gps';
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

    const failWithError = (err: { code?: number; message?: string }) => {
      if (settled) return;
      if (bestPos && err.code !== 1) {
        void finalizeWithPosition(bestPos);
        return;
      }
      settled = true;
      cleanup();

      let msg = 'Exact live device location is required before continuing.';
      if (err.code === 1) {
        msg =
          'Location permission was denied. Please allow Location access in your browser/device settings and retry.';
      } else if (err.code === 2) {
        msg =
          'GPS signal unavailable. Please turn ON your device Location / GPS service and retry.';
      } else if (err.code === 3) {
        msg =
          'Exact GPS location timed out. Please move near an open area or enable High-Accuracy Location and retry.';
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
