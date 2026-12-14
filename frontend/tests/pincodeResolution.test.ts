// ──────────────────────────────────────────────────
// Golden Leaf Finance — Bidirectional Postal PIN Resolution Test Suite
// ──────────────────────────────────────────────────

declare const process: any;

import {
  getPincodeDetailsSync,
  fetchPincodeDetails,
  resolvePincodeByLocationSync,
  fetchPincodeByLocation,
  getCitySuggestions,
  getDistrictSuggestions,
  getStateSuggestions,
} from '../src/services/pincodeService';

let passed = 0;
let failed = 0;

function assert(condition: boolean, testName: string) {
  if (condition) {
    console.log(`  ✓ ${testName}`);
    passed++;
  } else {
    console.error(`  ✗ FAIL: ${testName}`);
    failed++;
  }
}

async function runPincodeResolutionSuite() {
  console.log('\n======================================================');
  console.log(' RUNNING BIDIRECTIONAL PINCODE RESOLUTION TEST SUITE');
  console.log('======================================================\n');

  // 1. Exact City + District -> PIN Code
  console.log('1. EXACT CITY + DISTRICT -> PIN CODE LOOKUPS:');
  const exactCases: Array<[string, string | undefined, string]> = [
    ['Kugalur', 'Erode', '638313'],
    ['Gobichettipalayam', 'Erode', '638452'],
    ['Bhavani', 'Erode', '638301'],
    ['Chennimalai', 'Erode', '638051'],
    ['Perundurai', 'Erode', '638052'],
    ['Nambiyur', 'Erode', '638458'],
    ['Kavindapadi', 'Erode', '638455'],
    ['Sathyamangalam', 'Erode', '638401'],
    ['Anthiyur', 'Erode', '638501'],
    ['Kodumudi', 'Erode', '638151'],
    ['Modakkurichi', 'Erode', '638104'],
    ['Chithode', 'Erode', '638102'],
    ['Anna Nagar', 'Chennai', '600040'],
    ['Anna Nagar East', 'Chennai', '600102'],
    ['T. Nagar', 'Chennai', '600017'],
    ['Tambaram', 'Chengalpattu', '600045'],
    ['Coimbatore', undefined, '641001'],
    ['Pollachi', undefined, '642001'],
    ['Madurai', undefined, '625001'],
    ['Salem', undefined, '636001'],
    ['Tiruchirappalli', undefined, '620001'],
    ['Bengaluru', undefined, '560001'],
    ['Kochi', undefined, '682001'],
    ['Mumbai', undefined, '400001'],
    ['New Delhi', undefined, '110001'],
  ];

  for (const [city, district, expectedPin] of exactCases) {
    const res = resolvePincodeByLocationSync({ city, district, state: 'Tamil Nadu' });
    assert(
      res?.pincode === expectedPin && res?.matchLevel === 'exact_city',
      `${city}${district ? ` (${district})` : ''} -> ${expectedPin} (got ${res?.pincode})`
    );
  }

  // 2. Same-name city disambiguation by district
  console.log('\n2. SAME-NAME CITY DISAMBIGUATION:');
  const sivagiriErode = resolvePincodeByLocationSync({ city: 'Sivagiri', district: 'Erode' });
  const sivagiriTenkasi = resolvePincodeByLocationSync({ city: 'Sivagiri', district: 'Tenkasi' });
  assert(sivagiriErode?.pincode === '638109', `Sivagiri (Erode) -> 638109 (got ${sivagiriErode?.pincode})`);
  assert(sivagiriTenkasi?.pincode === '627757', `Sivagiri (Tenkasi) -> 627757 (got ${sivagiriTenkasi?.pincode})`);

  // 3. All 38 Tamil Nadu Districts HQ PIN lookup
  console.log('\n3. ALL 38 TAMIL NADU DISTRICTS HQ PIN LOOKUPS:');
  const allTnDistricts: Array<[string, string]> = [
    ['Ariyalur', '621713'],
    ['Chengalpattu', '603001'],
    ['Chennai', '600001'],
    ['Coimbatore', '641001'],
    ['Cuddalore', '607001'],
    ['Dharmapuri', '636701'],
    ['Dindigul', '624001'],
    ['Erode', '638001'],
    ['Kallakurichi', '606202'],
    ['Kanchipuram', '631501'],
    ['Kanniyakumari', '629001'],
    ['Karur', '639001'],
    ['Krishnagiri', '635001'],
    ['Madurai', '625001'],
    ['Mayiladuthurai', '609001'],
    ['Nagapattinam', '611001'],
    ['Namakkal', '637001'],
    ['Nilgiris', '643001'],
    ['Perambalur', '621212'],
    ['Pudukkottai', '622001'],
    ['Ramanathapuram', '623501'],
    ['Ranipet', '632401'],
    ['Salem', '636001'],
    ['Sivaganga', '630561'],
    ['Tenkasi', '627811'],
    ['Thanjavur', '613001'],
    ['Theni', '625531'],
    ['Thoothukudi', '628001'],
    ['Tiruchirappalli', '620001'],
    ['Tirunelveli', '627001'],
    ['Tirupattur', '635601'],
    ['Tiruppur', '641601'],
    ['Tiruvallur', '602001'],
    ['Tiruvannamalai', '606601'],
    ['Tiruvarur', '610001'],
    ['Vellore', '632001'],
    ['Villupuram', '605602'],
    ['Virudhunagar', '626001'],
  ];

  for (const [dist, expectedPin] of allTnDistricts) {
    const res = resolvePincodeByLocationSync({ district: dist, state: 'Tamil Nadu' });
    assert(
      res?.pincode === expectedPin && res?.matchLevel === 'district_hq',
      `District ${dist} -> ${expectedPin} (got ${res?.pincode})`
    );
  }

  // 4. Aliases & Normalization
  console.log('\n4. ALIASES & INPUT NORMALIZATION:');
  const aliasCases: Array<[string, string]> = [
    ['Gobi', '638452'],
    ['  sathy  ', '638401'],
    ['KOVAI', '641001'],
    ['Trichy', '620001'],
    ['Ooty', '643001'],
    ['Tuticorin', '628001'],
    ['Bangalore', '560001'],
    ['Pondicherry', '605001'],
    ['T Nagar', '600017'],
  ];
  for (const [input, expectedPin] of aliasCases) {
    const res = resolvePincodeByLocationSync({ city: input });
    assert(res?.pincode === expectedPin, `Alias "${input}" -> ${expectedPin} (got ${res?.pincode})`);
  }

  // 5. Unknown City Fallback Behavior
  console.log('\n5. UNKNOWN CITY FALLBACK GUARD:');
  const noPrematureFallback = resolvePincodeByLocationSync({
    city: 'UnknownVillageXYZ',
    district: 'Erode',
    preferDistrictFallback: false,
  });
  assert(
    noPrematureFallback === null,
    'Unknown city with preferDistrictFallback=false returns null (waits for live API)'
  );
  const withFallback = resolvePincodeByLocationSync({
    city: 'UnknownVillageXYZ',
    district: 'Erode',
    preferDistrictFallback: true,
  });
  assert(
    withFallback?.pincode === '638001' && withFallback?.matchLevel === 'district_hq',
    'Unknown city with preferDistrictFallback=true returns Erode HQ (638001)'
  );

  // 6. Reverse Lookup (PIN -> City/District/State)
  console.log('\n6. REVERSE LOOKUP (PIN -> LOCATION):');
  const revKugalur = getPincodeDetailsSync('638313');
  assert(
    revKugalur?.city === 'Kugalur' && revKugalur?.district === 'Erode' && revKugalur?.state === 'Tamil Nadu',
    `638313 -> Kugalur, Erode, Tamil Nadu (got ${revKugalur?.city}, ${revKugalur?.district})`
  );
  const revGobi = getPincodeDetailsSync('638452');
  assert(
    revGobi?.city === 'Gobichettipalayam' && revGobi?.district === 'Erode',
    `638452 -> Gobichettipalayam, Erode (got ${revGobi?.city}, ${revGobi?.district})`
  );
  const revChenni = getPincodeDetailsSync('638051');
  assert(
    revChenni?.city === 'Chennimalai' && revChenni?.district === 'Erode',
    `638051 -> Chennimalai, Erode (got ${revChenni?.city}, ${revChenni?.district})`
  );

  // 7. Async API Resolution & Sorting & Fallbacks (Mocked fetch)
  console.log('\n7. ASYNC API RESOLUTION, SORTING & FALLBACKS:');
  const originalFetch = globalThis.fetch;
  try {
    // 7a. HPO > SO > BO sorting + Delivery > Non-Delivery + District filtering
    globalThis.fetch = (async (url: string) => {
      if (String(url).includes('api.postalpincode.in/postoffice/')) {
        return {
          ok: true,
          json: async () => [
            {
              Status: 'Success',
              PostOffice: [
                {
                  Name: 'Thuckalay West B.O',
                  BranchType: 'Branch Post Office',
                  DeliveryStatus: 'Non-Delivery',
                  District: 'Kanniyakumari',
                  State: 'Tamil Nadu',
                  Pincode: '629199',
                },
                {
                  Name: 'Thuckalay S.O',
                  BranchType: 'Sub Post Office',
                  DeliveryStatus: 'Delivery',
                  District: 'Kanniyakumari',
                  State: 'Tamil Nadu',
                  Pincode: '629175',
                },
                {
                  Name: 'Thuckalay Other',
                  BranchType: 'Head Post Office',
                  DeliveryStatus: 'Delivery',
                  District: 'OtherDistrict',
                  State: 'Kerala',
                  Pincode: '695999',
                },
              ],
            },
          ],
        } as any;
      }
      throw new Error('Unexpected fetch URL');
    }) as any;

    const apiCityRes = await fetchPincodeByLocation({
      city: 'Thuckalay',
      district: 'Kanniyakumari',
      state: 'Tamil Nadu',
    });
    assert(
      apiCityRes?.pincode === '629175' && apiCityRes?.district === 'Kanniyakumari',
      `API district filter + Delivery SO priority selects 629175 (got ${apiCityRes?.pincode})`
    );

    // 7b. Reverse fetchPincodeDetails sorting (Head/Sub Post Office + Delivery first)
    globalThis.fetch = (async () => {
      return {
        ok: true,
        json: async () => [
          {
            Status: 'Success',
            PostOffice: [
              {
                Name: 'Mevani B.O',
                BranchType: 'Branch Post Office',
                DeliveryStatus: 'Non-Delivery',
                Block: 'Gobichettipalayam',
                District: 'Erode',
                State: 'Tamil Nadu',
                Pincode: '638999',
              },
              {
                Name: 'TestTown S.O',
                BranchType: 'Sub Post Office',
                DeliveryStatus: 'Delivery',
                Block: 'Gobichettipalayam',
                District: 'Erode',
                State: 'Tamil Nadu',
                Pincode: '638999',
              },
            ],
          },
        ],
      } as any;
    }) as any;

    const revApi = await fetchPincodeDetails('638999');
    assert(
      revApi?.city === 'TestTown' && revApi?.postOfficeName === 'TestTown S.O' && revApi?.district === 'Erode',
      `Reverse API sorts SO+Delivery before BO (got city=${revApi?.city}, po=${revApi?.postOfficeName})`
    );

    // 7c. Default state 'Tamil Nadu' overridden when city belongs to another state
    globalThis.fetch = (async () => {
      return {
        ok: true,
        json: async () => [
          {
            Status: 'Success',
            PostOffice: [
              {
                Name: 'Kottayam H.O',
                BranchType: 'Head Post Office',
                DeliveryStatus: 'Delivery',
                District: 'Kottayam',
                State: 'Kerala',
                Pincode: '686001',
              },
            ],
          },
        ],
      } as any;
    }) as any;

    const outOfStateRes = await fetchPincodeByLocation({
      city: 'Kottayam',
      state: 'Tamil Nadu',
    });
    assert(
      outOfStateRes?.pincode === '686001' && outOfStateRes?.state === 'Kerala',
      `Default state Tamil Nadu overridden to Kerala for Kottayam (got ${outOfStateRes?.state}, ${outOfStateRes?.pincode})`
    );

    // 7d. Nominatim fallback when India Post fails
    globalThis.fetch = (async (url: string) => {
      const s = String(url);
      if (s.includes('api.postalpincode.in')) {
        return { ok: true, json: async () => [{ Status: 'Error', PostOffice: null }] } as any;
      }
      if (s.includes('nominatim.openstreetmap.org')) {
        return {
          ok: true,
          json: async () => [
            {
              address: {
                village: 'Athani',
                state_district: 'Erode District',
                state: 'Tamil Nadu',
                postcode: '638502',
              },
            },
          ],
        } as any;
      }
      throw new Error('Unexpected URL');
    }) as any;

    const nomRes = await fetchPincodeByLocation({
      city: 'Athani',
      district: 'Erode',
      state: 'Tamil Nadu',
    });
    assert(
      nomRes?.pincode === '638502' && nomRes?.source === 'nominatim',
      `Nominatim fallback resolves Athani (Erode) -> 638502 (got ${nomRes?.pincode}, source=${nomRes?.source})`
    );

    // 7e. Transliteration retry & Nominatim canonical-place India Post override (prevents stale OSM 607201 bugs)
    globalThis.fetch = (async (url: string) => {
      const s = String(url);
      if (s.includes('api.postalpincode.in/postoffice/')) {
        if (s.toLowerCase().endsWith('/kalvarayan')) {
          return {
            ok: true,
            json: async () => [
              {
                Status: 'Success',
                PostOffice: [
                  {
                    Name: 'Kalvarayan B.O',
                    BranchType: 'Branch Post Office',
                    DeliveryStatus: 'Delivery',
                    District: 'Kallakurichi',
                    State: 'Tamil Nadu',
                    Pincode: '606402',
                  },
                ],
              },
            ],
          } as any;
        }
        if (s.toLowerCase().endsWith('/tiyagadurgam')) {
          return {
            ok: true,
            json: async () => [
              {
                Status: 'Success',
                PostOffice: [
                  {
                    Name: 'Thiyagadurgam S.O',
                    BranchType: 'Sub Post Office',
                    DeliveryStatus: 'Delivery',
                    District: 'Kallakurichi',
                    State: 'Tamil Nadu',
                    Pincode: '606206',
                  },
                ],
              },
            ],
          } as any;
        }
        return { ok: true, json: async () => [{ Status: 'Error', PostOffice: null }] } as any;
      }
      if (s.includes('nominatim.openstreetmap.org')) {
        return {
          ok: true,
          json: async () => [
            {
              address: {
                village: 'Kalvarayan',
                state_district: 'Kallakurichi District',
                state: 'Tamil Nadu',
                postcode: '607201',
              },
            },
          ],
        } as any;
      }
      throw new Error('Unexpected fetch URL');
    }) as any;

    const rishiSync = resolvePincodeByLocationSync({ city: 'rishivandhiyam', state: 'Tamil Nadu' });
    assert(
      rishiSync?.pincode === '606205' && rishiSync?.district === 'Kallakurichi',
      `rishivandhiyam -> 606205 (Kallakurichi) (got ${rishiSync?.pincode}, ${rishiSync?.district})`
    );
    const revRishi = getPincodeDetailsSync('606205');
    assert(
      revRishi?.city === 'Rishivandiyam' && revRishi?.district === 'Kallakurichi',
      `Reverse 606205 -> Rishivandiyam, Kallakurichi (got ${revRishi?.city}, ${revRishi?.district})`
    );
    const nomCrossVerified = await fetchPincodeByLocation({ city: 'kalwarayen', state: 'Tamil Nadu' });
    assert(
      nomCrossVerified?.pincode === '606402' && nomCrossVerified?.source === 'api',
      `Nominatim canonical place verified via India Post overrides stale OSM postcode (got ${nomCrossVerified?.pincode}, source=${nomCrossVerified?.source})`
    );
    const phoneticRetryRes = await fetchPincodeByLocation({ city: 'thiyagadurgam', state: 'Tamil Nadu' });
    assert(
      phoneticRetryRes?.pincode === '606206' && phoneticRetryRes?.district === 'Kallakurichi',
      `Transliteration variant retry resolves thiyagadurgam -> 606206 (got ${phoneticRetryRes?.pincode})`
    );

    // 7f. District HQ fallback when both India Post and Nominatim fail
    globalThis.fetch = (async () => {
      throw new Error('Network offline');
    }) as any;

    const offlineFallback = await fetchPincodeByLocation({
      city: 'NonExistentHamlet999',
      district: 'Salem',
      state: 'Tamil Nadu',
    });
    assert(
      offlineFallback?.pincode === '636001' && offlineFallback?.matchLevel === 'district_hq',
      `Offline fallback returns Salem HQ 636001 (got ${offlineFallback?.pincode}, level=${offlineFallback?.matchLevel})`
    );
  } finally {
    globalThis.fetch = originalFetch;
  }

  // 8. Suggestion Helpers
  console.log('\n8. DROPDOWN SUGGESTION HELPERS:');
  const distSuggestions = getDistrictSuggestions('erode', 'Tamil Nadu');
  assert(
    distSuggestions.some((d) => d.district === 'Erode' && d.pincode === '638001'),
    'getDistrictSuggestions("erode") returns Erode with 638001'
  );
  const erodeCities = getCitySuggestions('', 'Erode');
  assert(
    erodeCities.some((c) => c.city === 'Kugalur' && c.pincode === '638313') &&
      erodeCities.some((c) => c.city === 'Gobichettipalayam' && c.pincode === '638452'),
    'getCitySuggestions("", "Erode") includes Kugalur (638313) & Gobichettipalayam (638452)'
  );
  const stateSuggestions = getStateSuggestions('tamil');
  assert(stateSuggestions.includes('Tamil Nadu'), 'getStateSuggestions("tamil") includes Tamil Nadu');

  console.log('\n------------------------------------------------------');
  console.log(` RESULTS: ${passed} passed, ${failed} failed`);
  console.log('------------------------------------------------------\n');

  if (failed > 0) {
    process.exit(1);
  }
}

runPincodeResolutionSuite();
