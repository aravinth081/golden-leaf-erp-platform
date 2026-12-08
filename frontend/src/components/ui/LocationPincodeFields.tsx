// ──────────────────────────────────────────────────
// Golden Leaf Finance — Reusable Location & PIN Code Auto-Fill Fields
// Bidirectional searchable dropdowns + automatic India Post PIN resolution
// ──────────────────────────────────────────────────

import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { Loader2, CheckCircle2, MapPin, ChevronDown } from 'lucide-react';
import {
  getPincodeDetailsSync,
  fetchPincodeDetails,
  resolvePincodeByLocationSync,
  fetchPincodeByLocation,
  getCitySuggestions,
  getDistrictSuggestions,
  getStateSuggestions,
  normalizeLocationName,
  type PostOfficeOption,
  type LocationPincodeResult,
} from '../../services/pincodeService';

export interface LocationPatch {
  city?: string;
  district?: string;
  state?: string;
  pinCode?: string;
}

export interface LocationPincodeFieldsProps {
  city: string;
  district: string;
  state: string;
  pinCode: string;
  onChange: (patch: LocationPatch) => void;
  pinFirst?: boolean;
  required?: boolean;
  cityLabel?: string;
  districtLabel?: string;
  stateLabel?: string;
  pinLabel?: string;
  className?: string;
}

type EditSource = 'init' | 'city' | 'district' | 'state' | 'pincode' | 'selection';
type LookupStatus = 'idle' | 'loading' | 'verified' | 'district_hq' | 'not_found';

export const LocationPincodeFields: React.FC<LocationPincodeFieldsProps> = ({
  city,
  district,
  state,
  pinCode,
  onChange,
  pinFirst = false,
  required = true,
  cityLabel = 'Town / City',
  districtLabel = 'District',
  stateLabel = 'State',
  pinLabel = 'PIN Code',
  className = '',
}) => {
  const [openField, setOpenField] = useState<'city' | 'district' | 'state' | null>(null);
  const [lookupStatus, setLookupStatus] = useState<LookupStatus>('idle');
  const [matchedPostOffice, setMatchedPostOffice] = useState<string>('');
  const [postOfficeOptions, setPostOfficeOptions] = useState<PostOfficeOption[]>([]);

  const containerRef = useRef<HTMLDivElement>(null);
  const editSourceRef = useRef<EditSource>('init');
  const requestIdRef = useRef(0);
  const abortControllerRef = useRef<AbortController | null>(null);
  const hydratedRef = useRef(false);

  const latestRef = useRef({ city, district, state, pinCode });
  latestRef.current = { city, district, state, pinCode };

  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  const cancelPending = useCallback(() => {
    requestIdRef.current += 1;
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
  }, []);

  // Close dropdowns on outside click or Escape
  useEffect(() => {
    const handleOutsideClick = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpenField(null);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpenField(null);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('keydown', handleKeyDown);
      cancelPending();
    };
  }, [cancelPending]);

  const applyForwardResult = useCallback(
    (result: LocationPincodeResult, source: EditSource) => {
      const latest = latestRef.current;
      const patch: LocationPatch = {};
      if (result.pincode && latest.pinCode !== result.pincode) {
        patch.pinCode = result.pincode;
      }
      const isExactCity = result.matchLevel === 'exact_city' || result.matchLevel === 'api_exact';

      if (source === 'city') {
        if (
          result.district &&
          (!latest.district.trim() ||
            (result.matchLevel === 'exact_city' &&
              normalizeLocationName(latest.district) !== normalizeLocationName(result.district))) &&
          latest.district !== result.district
        ) {
          patch.district = result.district;
        }
        if (
          result.state &&
          (!latest.state.trim() || normalizeLocationName(latest.state) !== normalizeLocationName(result.state)) &&
          latest.state !== result.state
        ) {
          patch.state = result.state;
        }
      } else if (source === 'district') {
        // Never overwrite district back to an old city's district when user is editing district
        if (
          result.state &&
          (!latest.state.trim() || normalizeLocationName(latest.state) !== normalizeLocationName(result.state)) &&
          latest.state !== result.state
        ) {
          patch.state = result.state;
        }
      } else if (source === 'init') {
        if (!latest.district.trim() && result.district) {
          patch.district = result.district;
        }
        if (!latest.state.trim() && result.state) {
          patch.state = result.state;
        }
      }

      if (Object.keys(patch).length > 0) {
        onChangeRef.current(patch);
      }
      setPostOfficeOptions(result.options || []);
      setMatchedPostOffice(result.postOfficeName || result.city || '');
      setLookupStatus(isExactCity || result.matchLevel === 'nominatim' ? 'verified' : 'district_hq');
    },
    []
  );

  // One-time draft hydration on mount (e.g. if draft already has 6-digit PIN but missing District, or vice versa)
  useEffect(() => {
    if (hydratedRef.current) return;
    hydratedRef.current = true;

    const cleanPin = (pinCode || '').replace(/\D/g, '');
    const hasCity = city.trim().length > 0;
    const hasDistrict = district.trim().length > 0;

    if (cleanPin.length === 6) {
      const local = getPincodeDetailsSync(cleanPin);
      if (local) {
        const patch: LocationPatch = {};
        if (!hasCity && local.city) patch.city = local.city;
        if (!hasDistrict && (local.district || local.city)) patch.district = local.district || local.city;
        if (!state.trim() && local.state) patch.state = local.state;
        if (Object.keys(patch).length > 0) {
          onChangeRef.current(patch);
        }
        setMatchedPostOffice(local.postOfficeName || local.city || '');
        if (local.postOffices) setPostOfficeOptions(local.postOffices);
        setLookupStatus('verified');
      }

      const reqId = ++requestIdRef.current;
      fetchPincodeDetails(cleanPin).then((details) => {
        if (!details || reqId !== requestIdRef.current) return;
        const cur = latestRef.current;
        const patch: LocationPatch = {};
        if (!cur.city.trim() && details.city) patch.city = details.city;
        if (!cur.district.trim() && (details.district || details.city)) {
          patch.district = details.district || details.city;
        }
        if (!cur.state.trim() && details.state) patch.state = details.state;
        if (Object.keys(patch).length > 0) {
          onChangeRef.current(patch);
        }
        setMatchedPostOffice(details.postOfficeName || details.city || '');
        if (details.postOffices && details.postOffices.length > 0) {
          setPostOfficeOptions(details.postOffices);
        }
        setLookupStatus('verified');
      });
      return;
    }

    if (!cleanPin && (city.trim().length >= 3 || district.trim().length >= 3)) {
      const syncMatch = resolvePincodeByLocationSync({
        city,
        district,
        state,
        preferDistrictFallback: !hasCity,
      });
      if (syncMatch) {
        applyForwardResult(syncMatch, 'init');
      }

      const controller = new AbortController();
      abortControllerRef.current = controller;
      const reqId = ++requestIdRef.current;
      setLookupStatus('loading');

      fetchPincodeByLocation({
        city,
        district,
        state,
        signal: controller.signal,
      }).then((res) => {
        if (reqId !== requestIdRef.current || controller.signal.aborted) return;
        if (res) {
          applyForwardResult(res, 'init');
        } else {
          setLookupStatus('not_found');
        }
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Forward lookup effect when user edits City or District
  useEffect(() => {
    const source = editSourceRef.current;
    if (source !== 'city' && source !== 'district') return;

    const cleanCity = city.trim();
    const cleanDistrict = district.trim();

    if (!cleanCity && !cleanDistrict) {
      cancelPending();
      setPostOfficeOptions([]);
      setMatchedPostOffice('');
      setLookupStatus('idle');
      return;
    }

    // Determine effective query parameters depending on which field the user edited
    let queryCity = cleanCity;
    if (source === 'district' && cleanCity) {
      // Check if existing city belongs to the newly edited district; if it conflicts, resolve by district alone
      const conflictCheck = resolvePincodeByLocationSync({
        city: cleanCity,
        district: cleanDistrict,
        state,
        preferDistrictFallback: false,
      });
      if (conflictCheck && normalizeLocationName(conflictCheck.district) !== normalizeLocationName(cleanDistrict)) {
        queryCity = '';
      }
    }

    // 1. Instant 0ms local lookup
    const syncMatch = resolvePincodeByLocationSync({
      city: queryCity,
      district: cleanDistrict,
      state,
      preferDistrictFallback: source === 'district' || !queryCity,
    });

    if (syncMatch) {
      applyForwardResult(syncMatch, source);
    }

    // 2. Debounced live India Post API resolution for sub-offices, villages & multi-PIN options
    if (queryCity.length < 3 && cleanDistrict.length < 3) {
      if (!syncMatch) setLookupStatus('idle');
      return;
    }

    const timer = setTimeout(() => {
      cancelPending();
      const controller = new AbortController();
      abortControllerRef.current = controller;
      const reqId = ++requestIdRef.current;

      if (!syncMatch) {
        setLookupStatus('loading');
      }

      fetchPincodeByLocation({
        city: queryCity,
        district: cleanDistrict,
        state,
        signal: controller.signal,
      }).then((res) => {
        if (reqId !== requestIdRef.current || controller.signal.aborted) return;
        if (res) {
          applyForwardResult(res, source);
        } else if (!syncMatch) {
          setLookupStatus('not_found');
        }
      });
    }, 250);

    return () => clearTimeout(timer);
  }, [city, district, state, cancelPending, applyForwardResult]);

  const handleCityInput = (e: React.ChangeEvent<HTMLInputElement>) => {
    editSourceRef.current = 'city';
    onChange({ city: e.target.value });
    setOpenField('city');
  };

  const handleDistrictInput = (e: React.ChangeEvent<HTMLInputElement>) => {
    editSourceRef.current = 'district';
    onChange({ district: e.target.value });
    setOpenField('district');
  };

  const handleStateInput = (e: React.ChangeEvent<HTMLInputElement>) => {
    editSourceRef.current = 'state';
    onChange({ state: e.target.value });
    setOpenField('state');
  };

  const handlePinInput = (e: React.ChangeEvent<HTMLInputElement>) => {
    const cleanPin = e.target.value.replace(/\D/g, '').slice(0, 6);
    editSourceRef.current = 'pincode';
    cancelPending();
    onChange({ pinCode: cleanPin });

    if (cleanPin.length < 6) {
      setMatchedPostOffice('');
      setLookupStatus('idle');
      return;
    }

    const local = getPincodeDetailsSync(cleanPin);
    if (local) {
      onChange({
        pinCode: cleanPin,
        city: local.city,
        district: local.district || local.city,
        state: local.state || latestRef.current.state,
      });
      setMatchedPostOffice(local.postOfficeName || local.city);
      if (local.postOffices) setPostOfficeOptions(local.postOffices);
      setLookupStatus('verified');
    } else {
      setLookupStatus('loading');
    }

    const reqId = ++requestIdRef.current;
    fetchPincodeDetails(cleanPin).then((details) => {
      if (reqId !== requestIdRef.current || editSourceRef.current !== 'pincode') return;
      if (details) {
        onChange({
          pinCode: cleanPin,
          city: details.city,
          district: details.district || details.city,
          state: details.state || latestRef.current.state,
        });
        setMatchedPostOffice(details.postOfficeName || details.city);
        if (details.postOffices && details.postOffices.length > 0) {
          setPostOfficeOptions(details.postOffices);
        }
        setLookupStatus('verified');
      } else if (!local) {
        setLookupStatus('not_found');
      }
    });
  };

  const handleSelectCityOption = (opt: { city: string; district: string; state: string; pincode: string }) => {
    cancelPending();
    editSourceRef.current = 'selection';
    onChange({
      city: opt.city,
      district: opt.district,
      state: opt.state,
      pinCode: opt.pincode,
    });
    setMatchedPostOffice(opt.city);
    setLookupStatus('verified');
    setOpenField(null);
  };

  const handleSelectDistrictOption = (opt: { district: string; state: string; pincode: string }) => {
    cancelPending();
    editSourceRef.current = 'selection';

    const curCity = latestRef.current.city.trim();
    const cityInNewDistrict = curCity
      ? resolvePincodeByLocationSync({
          city: curCity,
          district: opt.district,
          state: opt.state,
          preferDistrictFallback: true,
        })
      : null;

    if (
      cityInNewDistrict &&
      cityInNewDistrict.matchLevel === 'exact_city' &&
      normalizeLocationName(cityInNewDistrict.district) === normalizeLocationName(opt.district)
    ) {
      onChange({
        district: opt.district,
        state: opt.state,
        pinCode: cityInNewDistrict.pincode,
      });
      setPostOfficeOptions(cityInNewDistrict.options);
      setMatchedPostOffice(cityInNewDistrict.postOfficeName || curCity);
      setLookupStatus('verified');
    } else {
      const distRes = resolvePincodeByLocationSync({
        district: opt.district,
        state: opt.state,
        preferDistrictFallback: true,
      });
      onChange({
        district: opt.district,
        state: opt.state,
        pinCode: opt.pincode,
      });
      setPostOfficeOptions(distRes?.options || []);
      setMatchedPostOffice(`${opt.district} H.O`);
      setLookupStatus('district_hq');
    }
    setOpenField(null);
  };

  const handleSelectStateOption = (pickedState: string) => {
    cancelPending();
    editSourceRef.current = 'selection';
    onChange({ state: pickedState });
    setOpenField(null);
  };

  const handlePickChip = (opt: PostOfficeOption) => {
    cancelPending();
    editSourceRef.current = 'selection';
    const patch: LocationPatch = {
      pinCode: opt.pincode,
      district: opt.district || latestRef.current.district,
      state: opt.state || latestRef.current.state,
    };
    if (!latestRef.current.city.trim() || lookupStatus === 'district_hq') {
      patch.city = opt.city;
    }
    onChange(patch);
    setMatchedPostOffice(opt.name);
    setLookupStatus('verified');
  };

  // Dropdown suggestions combining verified offline dictionary + live API matches
  const cityDropdownOptions = useMemo(() => {
    const localList = getCitySuggestions(city, district, state);
    const seen = new Set(localList.map((i) => `${i.pincode}|${i.city.toLowerCase()}`));
    const merged = [...localList];

    const q = city.trim().toLowerCase();
    for (const po of postOfficeOptions) {
      if (q && !po.name.toLowerCase().includes(q) && !po.city.toLowerCase().includes(q) && !po.pincode.startsWith(q)) {
        continue;
      }
      const key = `${po.pincode}|${po.city.toLowerCase()}`;
      if (seen.has(key)) continue;
      seen.add(key);
      merged.push({
        city: po.city,
        district: po.district,
        state: po.state,
        pincode: po.pincode,
      });
    }
    return merged.slice(0, 30);
  }, [city, district, state, postOfficeOptions]);

  const districtDropdownOptions = useMemo(
    () => getDistrictSuggestions(district, state).slice(0, 38),
    [district, state]
  );

  const stateDropdownOptions = useMemo(
    () => getStateSuggestions(state).slice(0, 36),
    [state]
  );

  const inputBaseClass =
    'w-full px-3 py-2 rounded-xl border border-[#CBD5E1] text-xs text-[#0B1F3A] bg-white outline-none focus:border-[#D4AF37] transition-colors';

  const cityBlock = (
    <div className="relative">
      <label className="block text-[11px] text-[#64748B] mb-1">
        {cityLabel} {required && '*'}
      </label>
      <div className="relative">
        <input
          type="text"
          value={city}
          onChange={handleCityInput}
          onFocus={() => setOpenField('city')}
          placeholder="Select or type city"
          autoComplete="off"
          className={`${inputBaseClass} pr-7`}
          required={required}
        />
        <ChevronDown
          size={13}
          className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#94A3B8] pointer-events-none"
        />
      </div>
      {openField === 'city' && cityDropdownOptions.length > 0 && (
        <div className="absolute left-0 right-0 top-full mt-1 z-50 bg-white border border-[#CBD5E1] rounded-xl shadow-xl max-h-56 overflow-y-auto py-1 min-w-[210px]">
          {cityDropdownOptions.map((opt) => (
            <button
              key={`${opt.pincode}-${opt.city}-${opt.district}`}
              type="button"
              onMouseDown={(e) => {
                e.preventDefault();
                handleSelectCityOption(opt);
              }}
              className="w-full px-3 py-2 text-left hover:bg-[#FAF7F0] flex items-center justify-between gap-2 transition-colors border-b border-[#F1F5F9] last:border-b-0"
            >
              <div className="min-w-0">
                <div className="text-xs font-semibold text-[#0B1F3A] truncate">{opt.city}</div>
                <div className="text-[10px] text-[#64748B] truncate">
                  {opt.district}, {opt.state}
                </div>
              </div>
              <span className="shrink-0 font-mono text-[10px] font-bold px-1.5 py-0.5 rounded bg-[#0B1F3A]/5 text-[#0B1F3A]">
                {opt.pincode}
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );

  const districtBlock = (
    <div className="relative">
      <label className="block text-[11px] text-[#64748B] mb-1">
        {districtLabel} {required && '*'}
      </label>
      <div className="relative">
        <input
          type="text"
          value={district}
          onChange={handleDistrictInput}
          onFocus={() => setOpenField('district')}
          placeholder="Select or type district"
          autoComplete="off"
          className={`${inputBaseClass} pr-7`}
          required={required}
        />
        <ChevronDown
          size={13}
          className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#94A3B8] pointer-events-none"
        />
      </div>
      {openField === 'district' && districtDropdownOptions.length > 0 && (
        <div className="absolute left-0 right-0 top-full mt-1 z-50 bg-white border border-[#CBD5E1] rounded-xl shadow-xl max-h-56 overflow-y-auto py-1 min-w-[210px]">
          {districtDropdownOptions.map((opt) => (
            <button
              key={`${opt.district}-${opt.state}`}
              type="button"
              onMouseDown={(e) => {
                e.preventDefault();
                handleSelectDistrictOption(opt);
              }}
              className="w-full px-3 py-2 text-left hover:bg-[#FAF7F0] flex items-center justify-between gap-2 transition-colors border-b border-[#F1F5F9] last:border-b-0"
            >
              <div className="min-w-0">
                <div className="text-xs font-semibold text-[#0B1F3A] truncate">{opt.district}</div>
                <div className="text-[10px] text-[#64748B] truncate">{opt.state}</div>
              </div>
              <span className="shrink-0 font-mono text-[10px] font-bold px-1.5 py-0.5 rounded bg-[#FAF7F0] text-[#8C6808] border border-[#D4AF37]/30">
                {opt.pincode}
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );

  const stateBlock = (
    <div className="relative">
      <label className="block text-[11px] text-[#64748B] mb-1">
        {stateLabel} {required && '*'}
      </label>
      <div className="relative">
        <input
          type="text"
          value={state}
          onChange={handleStateInput}
          onFocus={() => setOpenField('state')}
          placeholder="State"
          autoComplete="off"
          className={`${inputBaseClass} pr-7`}
          required={required}
        />
        <ChevronDown
          size={13}
          className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#94A3B8] pointer-events-none"
        />
      </div>
      {openField === 'state' && stateDropdownOptions.length > 0 && (
        <div className="absolute left-0 right-0 top-full mt-1 z-50 bg-white border border-[#CBD5E1] rounded-xl shadow-xl max-h-56 overflow-y-auto py-1">
          {stateDropdownOptions.map((st) => (
            <button
              key={st}
              type="button"
              onMouseDown={(e) => {
                e.preventDefault();
                handleSelectStateOption(st);
              }}
              className="w-full px-3 py-1.5 text-left text-xs font-medium text-[#0B1F3A] hover:bg-[#FAF7F0] transition-colors"
            >
              {st}
            </button>
          ))}
        </div>
      )}
    </div>
  );

  const pinBlock = (
    <div>
      <label className="flex items-center justify-between gap-1 text-[11px] text-[#64748B] mb-1">
        <span>
          {pinLabel} {required && '*'}
        </span>
        {lookupStatus === 'loading' && (
          <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-[#8C6808]">
            <Loader2 size={10} className="animate-spin" />
            Finding...
          </span>
        )}
        {lookupStatus === 'verified' && pinCode.length === 6 && (
          <span
            title={matchedPostOffice || 'Verified postal PIN'}
            className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-emerald-700"
          >
            <CheckCircle2 size={10} />
            Auto-filled ✓
          </span>
        )}
        {lookupStatus === 'district_hq' && pinCode.length === 6 && (
          <span
            title={matchedPostOffice || 'District Head Post Office PIN'}
            className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-amber-700"
          >
            <MapPin size={10} />
            District HQ
          </span>
        )}
      </label>
      <input
        type="text"
        maxLength={6}
        value={pinCode}
        onChange={handlePinInput}
        placeholder="6 digits"
        className={`${inputBaseClass} font-mono font-bold`}
        required={required}
      />
    </div>
  );

  return (
    <div ref={containerRef} className={`space-y-2 ${className}`}>
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {pinFirst ? (
          <>
            {pinBlock}
            {cityBlock}
            {districtBlock}
            {stateBlock}
          </>
        ) : (
          <>
            {cityBlock}
            {districtBlock}
            {stateBlock}
            {pinBlock}
          </>
        )}
      </div>

      {postOfficeOptions.length > 1 && (
        <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
          <span className="text-[10px] font-semibold text-[#64748B] mr-0.5">Select exact area PIN:</span>
          {postOfficeOptions.slice(0, 8).map((opt) => {
            const active = pinCode === opt.pincode && (!matchedPostOffice || matchedPostOffice === opt.name || opt.name === opt.city);
            return (
              <button
                key={`${opt.pincode}-${opt.name}`}
                type="button"
                onClick={() => handlePickChip(opt)}
                className={`px-2 py-0.5 rounded-lg text-[10px] font-medium border transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#FAF7F0] border-[#D4AF37] text-[#8C6808] font-bold'
                    : 'bg-white border-[#E2E8F0] text-[#475569] hover:border-[#D4AF37]/60 hover:text-[#0B1F3A]'
                }`}
              >
                {opt.name} · <span className="font-mono font-bold">{opt.pincode}</span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};
