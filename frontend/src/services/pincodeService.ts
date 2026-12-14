// ──────────────────────────────────────────────────
// Golden Leaf Finance — Postal Pincode & City Resolution Service
// Ultra-fast instant offline lookup + Live India Post API & Nominatim fallback
// Supports bidirectional resolution: PIN -> City/District/State and City/District -> PIN
// ──────────────────────────────────────────────────

export interface PostOfficeOption {
  name: string;
  pincode: string;
  city: string;
  district: string;
  state: string;
  branchType?: string;
  deliveryStatus?: string;
}

export interface PincodeDetails {
  city: string;
  state: string;
  district?: string;
  taluk?: string;
  options?: string[];
  postOfficeName?: string;
  postOffices?: PostOfficeOption[];
  source: 'local_exact' | 'local_prefix' | 'api';
}

export interface LocationPincodeResult {
  pincode: string;
  city: string;
  district: string;
  state: string;
  matchLevel: 'exact_city' | 'district_hq' | 'api_exact' | 'api_district' | 'nominatim';
  postOfficeName?: string;
  options: PostOfficeOption[];
  source: 'local' | 'api' | 'nominatim';
}

export interface DistrictDirectoryEntry {
  district: string;
  hqCity: string;
  state: string;
  pincode: string;
}

export interface CityPincodeEntry {
  city: string;
  district: string;
  state: string;
  pincode: string;
  aliases?: string[];
}

export const INDIAN_STATES: string[] = [
  'Tamil Nadu',
  'Puducherry',
  'Kerala',
  'Karnataka',
  'Andhra Pradesh',
  'Telangana',
  'Maharashtra',
  'Goa',
  'Gujarat',
  'Rajasthan',
  'Delhi',
  'Haryana',
  'Punjab',
  'Chandigarh',
  'Himachal Pradesh',
  'Uttarakhand',
  'Uttar Pradesh',
  'Madhya Pradesh',
  'Chhattisgarh',
  'Bihar',
  'Jharkhand',
  'West Bengal',
  'Odisha',
  'Assam',
  'Meghalaya',
  'Tripura',
  'Manipur',
  'Mizoram',
  'Nagaland',
  'Arunachal Pradesh',
  'Sikkim',
  'Jammu and Kashmir',
  'Ladakh',
  'Andaman and Nicobar Islands',
  'Dadra and Nagar Haveli and Daman and Diu',
  'Lakshadweep',
];

const LOCATION_ALIASES: Record<string, string> = {
  gobi: 'gobichettipalayam',
  sathy: 'sathyamangalam',
  kovai: 'coimbatore',
  trichy: 'tiruchirappalli',
  tiruchy: 'tiruchirappalli',
  trichinopoly: 'tiruchirappalli',
  tuticorin: 'thoothukudi',
  ooty: 'udhagamandalam',
  ootacamund: 'udhagamandalam',
  'the nilgiris': 'nilgiris',
  kanyakumari: 'kanniyakumari',
  thiruvallur: 'tiruvallur',
  thiruvarur: 'tiruvarur',
  thiruvannamalai: 'tiruvannamalai',
  viluppuram: 'villupuram',
  kancheepuram: 'kanchipuram',
  tirupur: 'tiruppur',
  tirupathur: 'tirupattur',
  rishivandhiyam: 'rishivandiyam',
  rishivanthiyam: 'rishivandiyam',
  thirukoilur: 'tirukoilur',
  thirukovilur: 'tirukoilur',
  tirukkovilur: 'tirukoilur',
  ulundurpettai: 'ulundurpet',
  shankarapuram: 'sankarapuram',
  madras: 'chennai',
  pondicherry: 'puducherry',
  pondy: 'puducherry',
  bangalore: 'bengaluru',
  'bengaluru urban': 'bengaluru urban',
  mysore: 'mysuru',
  mangalore: 'mangaluru',
  calicut: 'kozhikode',
  cochin: 'kochi',
  trivandrum: 'thiruvananthapuram',
  bombay: 'mumbai',
  calcutta: 'kolkata',
  gurgaon: 'gurugram',
  tnagar: 't nagar',
  't nagar': 't nagar',
  'anna nagar east': 'anna nagar east',
};

const API_QUERY_EXPANSIONS: Record<string, string> = {
  gobi: 'Gobichettipalayam',
  sathy: 'Sathyamangalam',
  kovai: 'Coimbatore',
  trichy: 'Tiruchirappalli',
  tiruchy: 'Tiruchirappalli',
  tuticorin: 'Thoothukudi',
  ooty: 'Udhagamandalam',
  ootacamund: 'Udhagamandalam',
  'the nilgiris': 'Nilgiris',
  thiruvallur: 'Tiruvallur',
  thiruvarur: 'Tiruvarur',
  thiruvannamalai: 'Tiruvannamalai',
  viluppuram: 'Villupuram',
  kancheepuram: 'Kanchipuram',
  tirupur: 'Tiruppur',
  tirupathur: 'Tirupattur',
  rishivandhiyam: 'Rishivandiyam',
  rishivanthiyam: 'Rishivandiyam',
  thirukoilur: 'Tirukoilur',
  thirukovilur: 'Tirukoilur',
  tirukkovilur: 'Tirukoilur',
  ulundurpettai: 'Ulundurpet',
  shankarapuram: 'Sankarapuram',
  madras: 'Chennai',
  pondicherry: 'Puducherry',
  pondy: 'Puducherry',
  bangalore: 'Bengaluru',
  mysore: 'Mysuru',
  mangalore: 'Mangaluru',
  calicut: 'Kozhikode',
  cochin: 'Kochi',
  trivandrum: 'Thiruvananthapuram',
  bombay: 'Mumbai',
  calcutta: 'Kolkata',
  gurgaon: 'Gurugram',
};

export const normalizeLocationName = (value: string): string => {
  const cleaned = (value || '')
    .toLowerCase()
    .replace(/[.,-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return '';
  return LOCATION_ALIASES[cleaned] || cleaned;
};

const expandQueryAlias = (value: string): string => {
  const raw = (value || '').trim();
  if (!raw) return '';
  const basic = raw.toLowerCase().replace(/[.,-]+/g, ' ').replace(/\s+/g, ' ').trim();
  return API_QUERY_EXPANSIONS[basic] || raw;
};

const stripPostOfficeSuffix = (name: string): string => {
  return (name || '')
    .replace(/\s+(H\.?O\.?|S\.?O\.?|B\.?O\.?|G\.?P\.?O\.?|HO|SO|BO|GPO)$/i, '')
    .trim();
};

/** Normalizes common Indian/Tamil English transliteration differences for scoring and matching. */
export const phoneticLocationKey = (value: string): string => {
  const cleaned = stripPostOfficeSuffix(value || '')
    .toLowerCase()
    .replace(/[.,'-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return '';
  return cleaned
    .replace(/chh/g, 'ch')
    .replace(/zh/g, 'l')
    .replace(/sh/g, 's')
    .replace(/ph/g, 'f')
    .replace(/([dtkbg])h/g, '$1')
    .replace(/oo/g, 'u')
    .replace(/ee/g, 'i')
    .replace(/aa/g, 'a')
    .replace(/iy/g, 'i')
    .replace(/w/g, 'v')
    .replace(/([a-z])\1+/g, '$1')
    .replace(/\s+/g, '');
};

const levenshteinDistance = (a: string, b: string): number => {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  const prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let currPrev = i;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      const next = Math.min(prev[j] + 1, currPrev + 1, prev[j - 1] + cost);
      prev[j - 1] = currPrev;
      currPrev = next;
    }
    prev[b.length] = currPrev;
  }
  return prev[b.length];
};

const buildIndiaPostSearchVariants = (term: string): Array<{ query: string; isStem: boolean }> => {
  const clean = (term || '').trim().replace(/\s+/g, ' ');
  if (!clean) return [];

  const seen = new Set<string>();
  const variants: Array<{ query: string; isStem: boolean }> = [];
  const push = (q: string, isStem = false) => {
    const trimmed = q.trim();
    const key = trimmed.toLowerCase();
    if (trimmed.length >= 3 && !seen.has(key)) {
      seen.add(key);
      variants.push({ query: trimmed, isStem });
    }
  };

  push(clean);

  // Variant 2: strip Indian English aspirated 'h' (dh->d, th->t, bh->b, kh->k, gh->g) & zh->l
  const deAspirated = clean.replace(/zh/gi, 'l').replace(/([dtkbg])h/gi, '$1');
  push(deAspirated);

  // Variant 3: long vowels + double consonants + sh->s simplified
  const vowelSimplified = deAspirated
    .replace(/sh/gi, 's')
    .replace(/oo/gi, 'u')
    .replace(/ee/gi, 'i')
    .replace(/aa/gi, 'a')
    .replace(/([a-z])\1+/gi, '$1');
  push(vowelSimplified);

  // Variant 4: prefix stem for longer single-word village names (validated strictly with phonetic similarity)
  if (!clean.includes(' ') && deAspirated.length >= 9) {
    push(deAspirated.slice(0, Math.min(7, deAspirated.length - 2)), true);
  }

  return variants.slice(0, 4);
};

// 1. High-precision exact PIN code dictionary (Tamil Nadu & major nodes)
const EXACT_PINCODE_MAP: Record<string, { city: string; state: string; district: string; taluk?: string }> = {
  // Erode District — Gobichettipalayam Region
  '638313': { city: 'Kugalur', state: 'Tamil Nadu', district: 'Erode', taluk: 'Gobichettipalayam' },
  '638451': { city: 'Bhavanisagar', state: 'Tamil Nadu', district: 'Erode', taluk: 'Sathyamangalam' },
  '638452': { city: 'Gobichettipalayam', state: 'Tamil Nadu', district: 'Erode', taluk: 'Gobichettipalayam' },
  '638453': { city: 'Karattadipalayam', state: 'Tamil Nadu', district: 'Erode', taluk: 'Gobichettipalayam' },
  '638454': { city: 'Akkaraikodiveri', state: 'Tamil Nadu', district: 'Erode', taluk: 'Gobichettipalayam' },
  '638455': { city: 'Kavindapadi', state: 'Tamil Nadu', district: 'Erode', taluk: 'Bhavani' },
  '638456': { city: 'Kolappalur', state: 'Tamil Nadu', district: 'Erode', taluk: 'Gobichettipalayam' },
  '638457': { city: 'Kurumandur', state: 'Tamil Nadu', district: 'Erode', taluk: 'Gobichettipalayam' },
  '638458': { city: 'Nambiyur', state: 'Tamil Nadu', district: 'Erode', taluk: 'Nambiyur' },
  '638459': { city: 'Punjai Puliampatti', state: 'Tamil Nadu', district: 'Erode', taluk: 'Sathyamangalam' },
  '638476': { city: 'Pudupalayam', state: 'Tamil Nadu', district: 'Erode', taluk: 'Gobichettipalayam' },

  // Erode District — Sathyamangalam Region
  '638401': { city: 'Sathyamangalam', state: 'Tamil Nadu', district: 'Erode', taluk: 'Sathyamangalam' },
  '638402': { city: 'Sathyamangalam', state: 'Tamil Nadu', district: 'Erode', taluk: 'Sathyamangalam' },
  '638403': { city: 'Sathyamangalam', state: 'Tamil Nadu', district: 'Erode', taluk: 'Sathyamangalam' },
  '638503': { city: 'Sathyamangalam', state: 'Tamil Nadu', district: 'Erode', taluk: 'Sathyamangalam' },

  // Erode District — Bhavani & Anthiyur
  '638301': { city: 'Bhavani', state: 'Tamil Nadu', district: 'Erode', taluk: 'Bhavani' },
  '638302': { city: 'Bhavani', state: 'Tamil Nadu', district: 'Erode', taluk: 'Bhavani' },
  '638314': { city: 'Bhavani', state: 'Tamil Nadu', district: 'Erode', taluk: 'Bhavani' },
  '638315': { city: 'Appakudal', state: 'Tamil Nadu', district: 'Erode', taluk: 'Bhavani' },
  '638316': { city: 'Bhavani', state: 'Tamil Nadu', district: 'Erode', taluk: 'Bhavani' },
  '638501': { city: 'Anthiyur', state: 'Tamil Nadu', district: 'Erode', taluk: 'Anthiyur' },
  '638502': { city: 'Anthiyur', state: 'Tamil Nadu', district: 'Erode', taluk: 'Anthiyur' },
  '638504': { city: 'Anthiyur', state: 'Tamil Nadu', district: 'Erode', taluk: 'Anthiyur' },

  // Erode District — Perundurai, Chennimalai, Modakkurichi & Kodumudi
  '638051': { city: 'Chennimalai', state: 'Tamil Nadu', district: 'Erode', taluk: 'Perundurai' },
  '638052': { city: 'Perundurai', state: 'Tamil Nadu', district: 'Erode', taluk: 'Perundurai' },
  '638053': { city: 'Perundurai', state: 'Tamil Nadu', district: 'Erode', taluk: 'Perundurai' },
  '638056': { city: 'Perundurai', state: 'Tamil Nadu', district: 'Erode', taluk: 'Perundurai' },
  '638102': { city: 'Chithode', state: 'Tamil Nadu', district: 'Erode', taluk: 'Erode' },
  '638104': { city: 'Modakkurichi', state: 'Tamil Nadu', district: 'Erode', taluk: 'Modakkurichi' },
  '638109': { city: 'Sivagiri', state: 'Tamil Nadu', district: 'Erode', taluk: 'Modakkurichi' },
  '638151': { city: 'Kodumudi', state: 'Tamil Nadu', district: 'Erode', taluk: 'Kodumudi' },
  '638152': { city: 'Kodumudi', state: 'Tamil Nadu', district: 'Erode', taluk: 'Kodumudi' },

  // Erode City
  '638001': { city: 'Erode', state: 'Tamil Nadu', district: 'Erode', taluk: 'Erode' },
  '638002': { city: 'Erode', state: 'Tamil Nadu', district: 'Erode', taluk: 'Erode' },
  '638003': { city: 'Erode', state: 'Tamil Nadu', district: 'Erode', taluk: 'Erode' },
  '638004': { city: 'Erode', state: 'Tamil Nadu', district: 'Erode', taluk: 'Erode' },
  '638009': { city: 'Erode', state: 'Tamil Nadu', district: 'Erode', taluk: 'Erode' },
  '638011': { city: 'Erode', state: 'Tamil Nadu', district: 'Erode', taluk: 'Erode' },
  '638012': { city: 'Erode', state: 'Tamil Nadu', district: 'Erode', taluk: 'Erode' },

  // Coimbatore & Tiruppur Hubs
  '641001': { city: 'Coimbatore', state: 'Tamil Nadu', district: 'Coimbatore' },
  '641002': { city: 'Coimbatore', state: 'Tamil Nadu', district: 'Coimbatore' },
  '641018': { city: 'Coimbatore', state: 'Tamil Nadu', district: 'Coimbatore' },
  '641028': { city: 'Coimbatore', state: 'Tamil Nadu', district: 'Coimbatore' },
  '641035': { city: 'Coimbatore', state: 'Tamil Nadu', district: 'Coimbatore' },
  '641301': { city: 'Mettupalayam', state: 'Tamil Nadu', district: 'Coimbatore', taluk: 'Mettupalayam' },
  '641305': { city: 'Mettupalayam', state: 'Tamil Nadu', district: 'Coimbatore', taluk: 'Mettupalayam' },
  '642001': { city: 'Pollachi', state: 'Tamil Nadu', district: 'Coimbatore', taluk: 'Pollachi' },
  '642002': { city: 'Pollachi', state: 'Tamil Nadu', district: 'Coimbatore', taluk: 'Pollachi' },
  '638103': { city: 'Kunnathur', state: 'Tamil Nadu', district: 'Tiruppur', taluk: 'Uthukuli' },
  '638656': { city: 'Dharapuram', state: 'Tamil Nadu', district: 'Tiruppur', taluk: 'Dharapuram' },
  '638701': { city: 'Kangeyam', state: 'Tamil Nadu', district: 'Tiruppur', taluk: 'Kangeyam' },
  '641601': { city: 'Tiruppur', state: 'Tamil Nadu', district: 'Tiruppur' },
  '641602': { city: 'Tiruppur', state: 'Tamil Nadu', district: 'Tiruppur' },
  '641604': { city: 'Tiruppur', state: 'Tamil Nadu', district: 'Tiruppur' },
  '641654': { city: 'Avinashi', state: 'Tamil Nadu', district: 'Tiruppur', taluk: 'Avinashi' },
  '641664': { city: 'Palladam', state: 'Tamil Nadu', district: 'Tiruppur', taluk: 'Palladam' },
  '642126': { city: 'Udumalpet', state: 'Tamil Nadu', district: 'Tiruppur', taluk: 'Udumalpet' },
  '642128': { city: 'Udumalpet', state: 'Tamil Nadu', district: 'Tiruppur', taluk: 'Udumalpet' },

  // Salem, Namakkal & Karur Hubs
  '636001': { city: 'Salem', state: 'Tamil Nadu', district: 'Salem' },
  '636002': { city: 'Salem', state: 'Tamil Nadu', district: 'Salem' },
  '636004': { city: 'Salem', state: 'Tamil Nadu', district: 'Salem' },
  '636007': { city: 'Salem', state: 'Tamil Nadu', district: 'Salem' },
  '636102': { city: 'Attur', state: 'Tamil Nadu', district: 'Salem', taluk: 'Attur' },
  '636401': { city: 'Mettur', state: 'Tamil Nadu', district: 'Salem', taluk: 'Mettur' },
  '637301': { city: 'Sankagiri', state: 'Tamil Nadu', district: 'Salem', taluk: 'Sankagiri' },
  '637001': { city: 'Namakkal', state: 'Tamil Nadu', district: 'Namakkal' },
  '637002': { city: 'Namakkal', state: 'Tamil Nadu', district: 'Namakkal' },
  '637211': { city: 'Tiruchengode', state: 'Tamil Nadu', district: 'Namakkal', taluk: 'Tiruchengode' },
  '637408': { city: 'Rasipuram', state: 'Tamil Nadu', district: 'Namakkal', taluk: 'Rasipuram' },
  '638183': { city: 'Komarapalayam', state: 'Tamil Nadu', district: 'Namakkal', taluk: 'Komarapalayam' },
  '639001': { city: 'Karur', state: 'Tamil Nadu', district: 'Karur' },
  '639002': { city: 'Karur', state: 'Tamil Nadu', district: 'Karur' },

  // Madurai, Dindigul & Theni
  '625001': { city: 'Madurai', state: 'Tamil Nadu', district: 'Madurai' },
  '625002': { city: 'Madurai', state: 'Tamil Nadu', district: 'Madurai' },
  '625020': { city: 'Madurai', state: 'Tamil Nadu', district: 'Madurai' },
  '624001': { city: 'Dindigul', state: 'Tamil Nadu', district: 'Dindigul' },
  '624601': { city: 'Palani', state: 'Tamil Nadu', district: 'Dindigul', taluk: 'Palani' },
  '624101': { city: 'Kodaikanal', state: 'Tamil Nadu', district: 'Dindigul', taluk: 'Kodaikanal' },
  '625531': { city: 'Theni', state: 'Tamil Nadu', district: 'Theni' },
  '625516': { city: 'Cumbum', state: 'Tamil Nadu', district: 'Theni', taluk: 'Cumbum' },

  // Trichy, Thanjavur & Central TN
  '620001': { city: 'Tiruchirappalli', state: 'Tamil Nadu', district: 'Tiruchirappalli' },
  '620002': { city: 'Tiruchirappalli', state: 'Tamil Nadu', district: 'Tiruchirappalli' },
  '620006': { city: 'Srirangam', state: 'Tamil Nadu', district: 'Tiruchirappalli' },
  '613001': { city: 'Thanjavur', state: 'Tamil Nadu', district: 'Thanjavur' },
  '612001': { city: 'Kumbakonam', state: 'Tamil Nadu', district: 'Thanjavur', taluk: 'Kumbakonam' },
  '610001': { city: 'Tiruvarur', state: 'Tamil Nadu', district: 'Tiruvarur' },
  '611001': { city: 'Nagapattinam', state: 'Tamil Nadu', district: 'Nagapattinam' },
  '609001': { city: 'Mayiladuthurai', state: 'Tamil Nadu', district: 'Mayiladuthurai' },
  '622001': { city: 'Pudukkottai', state: 'Tamil Nadu', district: 'Pudukkottai' },
  '621212': { city: 'Perambalur', state: 'Tamil Nadu', district: 'Perambalur' },
  '621704': { city: 'Ariyalur', state: 'Tamil Nadu', district: 'Ariyalur' },
  '621713': { city: 'Ariyalur', state: 'Tamil Nadu', district: 'Ariyalur', taluk: 'Ariyalur' },

  // South TN
  '627001': { city: 'Tirunelveli', state: 'Tamil Nadu', district: 'Tirunelveli' },
  '627002': { city: 'Palayamkottai', state: 'Tamil Nadu', district: 'Tirunelveli' },
  '627757': { city: 'Sivagiri', state: 'Tamil Nadu', district: 'Tenkasi', taluk: 'Sivagiri' },
  '627811': { city: 'Tenkasi', state: 'Tamil Nadu', district: 'Tenkasi' },
  '628001': { city: 'Thoothukudi', state: 'Tamil Nadu', district: 'Thoothukudi' },
  '628501': { city: 'Kovilpatti', state: 'Tamil Nadu', district: 'Thoothukudi', taluk: 'Kovilpatti' },
  '629001': { city: 'Nagercoil', state: 'Tamil Nadu', district: 'Kanniyakumari' },
  '629702': { city: 'Kanyakumari', state: 'Tamil Nadu', district: 'Kanniyakumari' },
  '626001': { city: 'Virudhunagar', state: 'Tamil Nadu', district: 'Virudhunagar' },
  '626123': { city: 'Sivakasi', state: 'Tamil Nadu', district: 'Virudhunagar', taluk: 'Sivakasi' },
  '626117': { city: 'Rajapalayam', state: 'Tamil Nadu', district: 'Virudhunagar', taluk: 'Rajapalayam' },
  '630001': { city: 'Karaikudi', state: 'Tamil Nadu', district: 'Sivaganga', taluk: 'Karaikudi' },
  '630561': { city: 'Sivaganga', state: 'Tamil Nadu', district: 'Sivaganga' },
  '623501': { city: 'Ramanathapuram', state: 'Tamil Nadu', district: 'Ramanathapuram' },
  '623526': { city: 'Rameswaram', state: 'Tamil Nadu', district: 'Ramanathapuram' },

  // North TN & Chennai Metropolitan Areas
  '600001': { city: 'Chennai', state: 'Tamil Nadu', district: 'Chennai' },
  '600002': { city: 'Anna Road', state: 'Tamil Nadu', district: 'Chennai' },
  '600003': { city: 'Park Town', state: 'Tamil Nadu', district: 'Chennai' },
  '600004': { city: 'Mylapore', state: 'Tamil Nadu', district: 'Chennai' },
  '600017': { city: 'T. Nagar', state: 'Tamil Nadu', district: 'Chennai' },
  '600020': { city: 'Adyar', state: 'Tamil Nadu', district: 'Chennai' },
  '600028': { city: 'Chennai', state: 'Tamil Nadu', district: 'Chennai' },
  '600032': { city: 'Guindy', state: 'Tamil Nadu', district: 'Chennai' },
  '600040': { city: 'Anna Nagar', state: 'Tamil Nadu', district: 'Chennai' },
  '600042': { city: 'Velachery', state: 'Tamil Nadu', district: 'Chennai' },
  '600044': { city: 'Chromepet', state: 'Tamil Nadu', district: 'Chengalpattu' },
  '600045': { city: 'Tambaram', state: 'Tamil Nadu', district: 'Chengalpattu' },
  '600053': { city: 'Ambattur', state: 'Tamil Nadu', district: 'Tiruvallur' },
  '600054': { city: 'Avadi', state: 'Tamil Nadu', district: 'Tiruvallur' },
  '600102': { city: 'Anna Nagar East', state: 'Tamil Nadu', district: 'Chennai' },
  '600116': { city: 'Porur', state: 'Tamil Nadu', district: 'Chennai' },
  '600119': { city: 'Sholinganallur', state: 'Tamil Nadu', district: 'Chennai' },
  '602001': { city: 'Tiruvallur', state: 'Tamil Nadu', district: 'Tiruvallur' },
  '603001': { city: 'Chengalpattu', state: 'Tamil Nadu', district: 'Chengalpattu' },
  '631501': { city: 'Kanchipuram', state: 'Tamil Nadu', district: 'Kanchipuram' },
  '632001': { city: 'Vellore', state: 'Tamil Nadu', district: 'Vellore' },
  '632401': { city: 'Ranipet', state: 'Tamil Nadu', district: 'Ranipet' },
  '635601': { city: 'Tirupattur', state: 'Tamil Nadu', district: 'Tirupattur' },
  '635001': { city: 'Krishnagiri', state: 'Tamil Nadu', district: 'Krishnagiri' },
  '635109': { city: 'Hosur', state: 'Tamil Nadu', district: 'Krishnagiri', taluk: 'Hosur' },
  '636701': { city: 'Dharmapuri', state: 'Tamil Nadu', district: 'Dharmapuri' },
  '606601': { city: 'Tiruvannamalai', state: 'Tamil Nadu', district: 'Tiruvannamalai' },
  '605601': { city: 'Villupuram', state: 'Tamil Nadu', district: 'Villupuram' },
  '605602': { city: 'Villupuram', state: 'Tamil Nadu', district: 'Villupuram', taluk: 'Villupuram' },
  '605757': { city: 'Tirukoilur', state: 'Tamil Nadu', district: 'Kallakurichi', taluk: 'Tirukoilur' },
  '606107': { city: 'Ulundurpet', state: 'Tamil Nadu', district: 'Kallakurichi', taluk: 'Ulundurpet' },
  '606201': { city: 'Chinnasalem', state: 'Tamil Nadu', district: 'Kallakurichi', taluk: 'Chinnasalem' },
  '606202': { city: 'Kallakurichi', state: 'Tamil Nadu', district: 'Kallakurichi' },
  '606205': { city: 'Rishivandiyam', state: 'Tamil Nadu', district: 'Kallakurichi', taluk: 'Vanapuram' },
  '606401': { city: 'Sankarapuram', state: 'Tamil Nadu', district: 'Kallakurichi', taluk: 'Sankarapuram' },
  '607001': { city: 'Cuddalore', state: 'Tamil Nadu', district: 'Cuddalore' },
  '607801': { city: 'Neyveli', state: 'Tamil Nadu', district: 'Cuddalore' },
  '608001': { city: 'Chidambaram', state: 'Tamil Nadu', district: 'Cuddalore' },
  '605001': { city: 'Puducherry', state: 'Puducherry', district: 'Puducherry' },

  // Nilgiris
  '643001': { city: 'Udhagamandalam', state: 'Tamil Nadu', district: 'Nilgiris' },
  '643101': { city: 'Coonoor', state: 'Tamil Nadu', district: 'Nilgiris' },
  '643217': { city: 'Kotagiri', state: 'Tamil Nadu', district: 'Nilgiris' },

  // National Key Cities
  '560001': { city: 'Bengaluru', state: 'Karnataka', district: 'Bengaluru Urban' },
  '570001': { city: 'Mysuru', state: 'Karnataka', district: 'Mysuru' },
  '575001': { city: 'Mangaluru', state: 'Karnataka', district: 'Dakshina Kannada' },
  '500001': { city: 'Hyderabad', state: 'Telangana', district: 'Hyderabad' },
  '520001': { city: 'Vijayawada', state: 'Andhra Pradesh', district: 'Krishna' },
  '530001': { city: 'Visakhapatnam', state: 'Andhra Pradesh', district: 'Visakhapatnam' },
  '682001': { city: 'Kochi', state: 'Kerala', district: 'Ernakulam' },
  '695001': { city: 'Thiruvananthapuram', state: 'Kerala', district: 'Thiruvananthapuram' },
  '400001': { city: 'Mumbai', state: 'Maharashtra', district: 'Mumbai' },
  '411001': { city: 'Pune', state: 'Maharashtra', district: 'Pune' },
  '440001': { city: 'Nagpur', state: 'Maharashtra', district: 'Nagpur' },
  '380001': { city: 'Ahmedabad', state: 'Gujarat', district: 'Ahmedabad' },
  '395001': { city: 'Surat', state: 'Gujarat', district: 'Surat' },
  '302001': { city: 'Jaipur', state: 'Rajasthan', district: 'Jaipur' },
  '110001': { city: 'New Delhi', state: 'Delhi', district: 'New Delhi' },
  '122001': { city: 'Gurugram', state: 'Haryana', district: 'Gurugram' },
  '201301': { city: 'Noida', state: 'Uttar Pradesh', district: 'Gautam Buddha Nagar' },
  '226001': { city: 'Lucknow', state: 'Uttar Pradesh', district: 'Lucknow' },
  '700001': { city: 'Kolkata', state: 'West Bengal', district: 'Kolkata' },
  '800001': { city: 'Patna', state: 'Bihar', district: 'Patna' },
  '160001': { city: 'Chandigarh', state: 'Chandigarh', district: 'Chandigarh' },
};

// Verified District HQ directory (All 38 Tamil Nadu districts + major national districts)
export const DISTRICT_HQ_DIRECTORY: DistrictDirectoryEntry[] = [
  // All 38 Tamil Nadu Districts
  { district: 'Ariyalur', hqCity: 'Ariyalur', state: 'Tamil Nadu', pincode: '621713' },
  { district: 'Chengalpattu', hqCity: 'Chengalpattu', state: 'Tamil Nadu', pincode: '603001' },
  { district: 'Chennai', hqCity: 'Chennai', state: 'Tamil Nadu', pincode: '600001' },
  { district: 'Coimbatore', hqCity: 'Coimbatore', state: 'Tamil Nadu', pincode: '641001' },
  { district: 'Cuddalore', hqCity: 'Cuddalore', state: 'Tamil Nadu', pincode: '607001' },
  { district: 'Dharmapuri', hqCity: 'Dharmapuri', state: 'Tamil Nadu', pincode: '636701' },
  { district: 'Dindigul', hqCity: 'Dindigul', state: 'Tamil Nadu', pincode: '624001' },
  { district: 'Erode', hqCity: 'Erode', state: 'Tamil Nadu', pincode: '638001' },
  { district: 'Kallakurichi', hqCity: 'Kallakurichi', state: 'Tamil Nadu', pincode: '606202' },
  { district: 'Kanchipuram', hqCity: 'Kanchipuram', state: 'Tamil Nadu', pincode: '631501' },
  { district: 'Kanniyakumari', hqCity: 'Nagercoil', state: 'Tamil Nadu', pincode: '629001' },
  { district: 'Karur', hqCity: 'Karur', state: 'Tamil Nadu', pincode: '639001' },
  { district: 'Krishnagiri', hqCity: 'Krishnagiri', state: 'Tamil Nadu', pincode: '635001' },
  { district: 'Madurai', hqCity: 'Madurai', state: 'Tamil Nadu', pincode: '625001' },
  { district: 'Mayiladuthurai', hqCity: 'Mayiladuthurai', state: 'Tamil Nadu', pincode: '609001' },
  { district: 'Nagapattinam', hqCity: 'Nagapattinam', state: 'Tamil Nadu', pincode: '611001' },
  { district: 'Namakkal', hqCity: 'Namakkal', state: 'Tamil Nadu', pincode: '637001' },
  { district: 'Nilgiris', hqCity: 'Udhagamandalam', state: 'Tamil Nadu', pincode: '643001' },
  { district: 'Perambalur', hqCity: 'Perambalur', state: 'Tamil Nadu', pincode: '621212' },
  { district: 'Pudukkottai', hqCity: 'Pudukkottai', state: 'Tamil Nadu', pincode: '622001' },
  { district: 'Ramanathapuram', hqCity: 'Ramanathapuram', state: 'Tamil Nadu', pincode: '623501' },
  { district: 'Ranipet', hqCity: 'Ranipet', state: 'Tamil Nadu', pincode: '632401' },
  { district: 'Salem', hqCity: 'Salem', state: 'Tamil Nadu', pincode: '636001' },
  { district: 'Sivaganga', hqCity: 'Sivaganga', state: 'Tamil Nadu', pincode: '630561' },
  { district: 'Tenkasi', hqCity: 'Tenkasi', state: 'Tamil Nadu', pincode: '627811' },
  { district: 'Thanjavur', hqCity: 'Thanjavur', state: 'Tamil Nadu', pincode: '613001' },
  { district: 'Theni', hqCity: 'Theni', state: 'Tamil Nadu', pincode: '625531' },
  { district: 'Thoothukudi', hqCity: 'Thoothukudi', state: 'Tamil Nadu', pincode: '628001' },
  { district: 'Tiruchirappalli', hqCity: 'Tiruchirappalli', state: 'Tamil Nadu', pincode: '620001' },
  { district: 'Tirunelveli', hqCity: 'Tirunelveli', state: 'Tamil Nadu', pincode: '627001' },
  { district: 'Tirupattur', hqCity: 'Tirupattur', state: 'Tamil Nadu', pincode: '635601' },
  { district: 'Tiruppur', hqCity: 'Tiruppur', state: 'Tamil Nadu', pincode: '641601' },
  { district: 'Tiruvallur', hqCity: 'Tiruvallur', state: 'Tamil Nadu', pincode: '602001' },
  { district: 'Tiruvannamalai', hqCity: 'Tiruvannamalai', state: 'Tamil Nadu', pincode: '606601' },
  { district: 'Tiruvarur', hqCity: 'Tiruvarur', state: 'Tamil Nadu', pincode: '610001' },
  { district: 'Vellore', hqCity: 'Vellore', state: 'Tamil Nadu', pincode: '632001' },
  { district: 'Villupuram', hqCity: 'Villupuram', state: 'Tamil Nadu', pincode: '605602' },
  { district: 'Virudhunagar', hqCity: 'Virudhunagar', state: 'Tamil Nadu', pincode: '626001' },

  // Puducherry
  { district: 'Puducherry', hqCity: 'Puducherry', state: 'Puducherry', pincode: '605001' },
  { district: 'Karaikal', hqCity: 'Karaikal', state: 'Puducherry', pincode: '609602' },

  // Kerala
  { district: 'Ernakulam', hqCity: 'Kochi', state: 'Kerala', pincode: '682001' },
  { district: 'Thiruvananthapuram', hqCity: 'Thiruvananthapuram', state: 'Kerala', pincode: '695001' },
  { district: 'Kozhikode', hqCity: 'Kozhikode', state: 'Kerala', pincode: '673001' },
  { district: 'Thrissur', hqCity: 'Thrissur', state: 'Kerala', pincode: '680001' },
  { district: 'Palakkad', hqCity: 'Palakkad', state: 'Kerala', pincode: '678001' },
  { district: 'Kannur', hqCity: 'Kannur', state: 'Kerala', pincode: '670001' },
  { district: 'Kottayam', hqCity: 'Kottayam', state: 'Kerala', pincode: '686001' },
  { district: 'Kollam', hqCity: 'Kollam', state: 'Kerala', pincode: '691001' },
  { district: 'Malappuram', hqCity: 'Malappuram', state: 'Kerala', pincode: '676505' },
  { district: 'Alappuzha', hqCity: 'Alappuzha', state: 'Kerala', pincode: '688001' },

  // Karnataka
  { district: 'Bengaluru Urban', hqCity: 'Bengaluru', state: 'Karnataka', pincode: '560001' },
  { district: 'Bengaluru Rural', hqCity: 'Bengaluru Rural', state: 'Karnataka', pincode: '562110' },
  { district: 'Mysuru', hqCity: 'Mysuru', state: 'Karnataka', pincode: '570001' },
  { district: 'Dakshina Kannada', hqCity: 'Mangaluru', state: 'Karnataka', pincode: '575001' },
  { district: 'Dharwad', hqCity: 'Hubballi', state: 'Karnataka', pincode: '580001' },
  { district: 'Belagavi', hqCity: 'Belagavi', state: 'Karnataka', pincode: '590001' },
  { district: 'Udupi', hqCity: 'Udupi', state: 'Karnataka', pincode: '576101' },
  { district: 'Tumakuru', hqCity: 'Tumakuru', state: 'Karnataka', pincode: '572101' },

  // Telangana & Andhra Pradesh
  { district: 'Hyderabad', hqCity: 'Hyderabad', state: 'Telangana', pincode: '500001' },
  { district: 'Rangareddy', hqCity: 'Rangareddy', state: 'Telangana', pincode: '501510' },
  { district: 'Warangal', hqCity: 'Warangal', state: 'Telangana', pincode: '506002' },
  { district: 'Krishna', hqCity: 'Vijayawada', state: 'Andhra Pradesh', pincode: '520001' },
  { district: 'Visakhapatnam', hqCity: 'Visakhapatnam', state: 'Andhra Pradesh', pincode: '530001' },
  { district: 'Tirupati', hqCity: 'Tirupati', state: 'Andhra Pradesh', pincode: '517501' },
  { district: 'Guntur', hqCity: 'Guntur', state: 'Andhra Pradesh', pincode: '522001' },

  // Maharashtra & Goa
  { district: 'Mumbai', hqCity: 'Mumbai', state: 'Maharashtra', pincode: '400001' },
  { district: 'Pune', hqCity: 'Pune', state: 'Maharashtra', pincode: '411001' },
  { district: 'Nagpur', hqCity: 'Nagpur', state: 'Maharashtra', pincode: '440001' },
  { district: 'Thane', hqCity: 'Thane', state: 'Maharashtra', pincode: '400601' },
  { district: 'Nashik', hqCity: 'Nashik', state: 'Maharashtra', pincode: '422001' },
  { district: 'North Goa', hqCity: 'Panaji', state: 'Goa', pincode: '403001' },

  // Gujarat & Rajasthan
  { district: 'Ahmedabad', hqCity: 'Ahmedabad', state: 'Gujarat', pincode: '380001' },
  { district: 'Surat', hqCity: 'Surat', state: 'Gujarat', pincode: '395001' },
  { district: 'Vadodara', hqCity: 'Vadodara', state: 'Gujarat', pincode: '390001' },
  { district: 'Rajkot', hqCity: 'Rajkot', state: 'Gujarat', pincode: '360001' },
  { district: 'Jaipur', hqCity: 'Jaipur', state: 'Rajasthan', pincode: '302001' },
  { district: 'Jodhpur', hqCity: 'Jodhpur', state: 'Rajasthan', pincode: '342001' },
  { district: 'Udaipur', hqCity: 'Udaipur', state: 'Rajasthan', pincode: '313001' },

  // North, Central & East India
  { district: 'New Delhi', hqCity: 'New Delhi', state: 'Delhi', pincode: '110001' },
  { district: 'Central Delhi', hqCity: 'New Delhi', state: 'Delhi', pincode: '110001' },
  { district: 'Gurugram', hqCity: 'Gurugram', state: 'Haryana', pincode: '122001' },
  { district: 'Faridabad', hqCity: 'Faridabad', state: 'Haryana', pincode: '121001' },
  { district: 'Gautam Buddha Nagar', hqCity: 'Noida', state: 'Uttar Pradesh', pincode: '201301' },
  { district: 'Lucknow', hqCity: 'Lucknow', state: 'Uttar Pradesh', pincode: '226001' },
  { district: 'Kanpur Nagar', hqCity: 'Kanpur', state: 'Uttar Pradesh', pincode: '208001' },
  { district: 'Varanasi', hqCity: 'Varanasi', state: 'Uttar Pradesh', pincode: '221001' },
  { district: 'Agra', hqCity: 'Agra', state: 'Uttar Pradesh', pincode: '282001' },
  { district: 'Kolkata', hqCity: 'Kolkata', state: 'West Bengal', pincode: '700001' },
  { district: 'Howrah', hqCity: 'Howrah', state: 'West Bengal', pincode: '711101' },
  { district: 'Patna', hqCity: 'Patna', state: 'Bihar', pincode: '800001' },
  { district: 'Indore', hqCity: 'Indore', state: 'Madhya Pradesh', pincode: '452001' },
  { district: 'Bhopal', hqCity: 'Bhopal', state: 'Madhya Pradesh', pincode: '462001' },
  { district: 'Khordha', hqCity: 'Bhubaneswar', state: 'Odisha', pincode: '751001' },
  { district: 'Ludhiana', hqCity: 'Ludhiana', state: 'Punjab', pincode: '141001' },
  { district: 'Amritsar', hqCity: 'Amritsar', state: 'Punjab', pincode: '143001' },
  { district: 'Chandigarh', hqCity: 'Chandigarh', state: 'Chandigarh', pincode: '160001' },
  { district: 'Kamrup Metropolitan', hqCity: 'Guwahati', state: 'Assam', pincode: '781001' },
  { district: 'Ranchi', hqCity: 'Ranchi', state: 'Jharkhand', pincode: '834001' },
  { district: 'Raipur', hqCity: 'Raipur', state: 'Chhattisgarh', pincode: '492001' },
  { district: 'Dehradun', hqCity: 'Dehradun', state: 'Uttarakhand', pincode: '248001' },
  { district: 'Shimla', hqCity: 'Shimla', state: 'Himachal Pradesh', pincode: '171001' },
  { district: 'Jammu', hqCity: 'Jammu', state: 'Jammu and Kashmir', pincode: '180001' },
  { district: 'Srinagar', hqCity: 'Srinagar', state: 'Jammu and Kashmir', pincode: '190001' },
];

// Verified primary City / Town / Taluk -> PIN Code dictionary (array preserves same-name cities in distinct districts)
export const CITY_PINCODE_DIRECTORY: CityPincodeEntry[] = [
  // Erode District (complete towns & major post offices)
  { city: 'Erode', district: 'Erode', state: 'Tamil Nadu', pincode: '638001' },
  { city: 'Gobichettipalayam', district: 'Erode', state: 'Tamil Nadu', pincode: '638452', aliases: ['Gobi'] },
  { city: 'Kugalur', district: 'Erode', state: 'Tamil Nadu', pincode: '638313' },
  { city: 'Bhavani', district: 'Erode', state: 'Tamil Nadu', pincode: '638301' },
  { city: 'Sathyamangalam', district: 'Erode', state: 'Tamil Nadu', pincode: '638401', aliases: ['Sathy'] },
  { city: 'Perundurai', district: 'Erode', state: 'Tamil Nadu', pincode: '638052' },
  { city: 'Chennimalai', district: 'Erode', state: 'Tamil Nadu', pincode: '638051' },
  { city: 'Anthiyur', district: 'Erode', state: 'Tamil Nadu', pincode: '638501' },
  { city: 'Kodumudi', district: 'Erode', state: 'Tamil Nadu', pincode: '638151' },
  { city: 'Nambiyur', district: 'Erode', state: 'Tamil Nadu', pincode: '638458' },
  { city: 'Kavindapadi', district: 'Erode', state: 'Tamil Nadu', pincode: '638455' },
  { city: 'Modakkurichi', district: 'Erode', state: 'Tamil Nadu', pincode: '638104' },
  { city: 'Sivagiri', district: 'Erode', state: 'Tamil Nadu', pincode: '638109' },
  { city: 'Chithode', district: 'Erode', state: 'Tamil Nadu', pincode: '638102' },
  { city: 'Punjai Puliampatti', district: 'Erode', state: 'Tamil Nadu', pincode: '638459' },
  { city: 'Appakudal', district: 'Erode', state: 'Tamil Nadu', pincode: '638315' },
  { city: 'Bhavanisagar', district: 'Erode', state: 'Tamil Nadu', pincode: '638451' },
  { city: 'Karattadipalayam', district: 'Erode', state: 'Tamil Nadu', pincode: '638453' },
  { city: 'Akkaraikodiveri', district: 'Erode', state: 'Tamil Nadu', pincode: '638454' },
  { city: 'Kolappalur', district: 'Erode', state: 'Tamil Nadu', pincode: '638456' },
  { city: 'Kurumandur', district: 'Erode', state: 'Tamil Nadu', pincode: '638457' },
  { city: 'Pudupalayam', district: 'Erode', state: 'Tamil Nadu', pincode: '638476' },

  // Chennai & Suburban Hubs
  { city: 'Chennai', district: 'Chennai', state: 'Tamil Nadu', pincode: '600001', aliases: ['Madras'] },
  { city: 'Anna Nagar', district: 'Chennai', state: 'Tamil Nadu', pincode: '600040' },
  { city: 'Anna Nagar East', district: 'Chennai', state: 'Tamil Nadu', pincode: '600102' },
  { city: 'T. Nagar', district: 'Chennai', state: 'Tamil Nadu', pincode: '600017', aliases: ['T Nagar', 'TNagar', 'Thyagaraya Nagar'] },
  { city: 'Adyar', district: 'Chennai', state: 'Tamil Nadu', pincode: '600020' },
  { city: 'Velachery', district: 'Chennai', state: 'Tamil Nadu', pincode: '600042' },
  { city: 'Guindy', district: 'Chennai', state: 'Tamil Nadu', pincode: '600032' },
  { city: 'Porur', district: 'Chennai', state: 'Tamil Nadu', pincode: '600116' },
  { city: 'Sholinganallur', district: 'Chennai', state: 'Tamil Nadu', pincode: '600119' },
  { city: 'Mylapore', district: 'Chennai', state: 'Tamil Nadu', pincode: '600004' },
  { city: 'Anna Road', district: 'Chennai', state: 'Tamil Nadu', pincode: '600002' },
  { city: 'Park Town', district: 'Chennai', state: 'Tamil Nadu', pincode: '600003' },
  { city: 'Chromepet', district: 'Chengalpattu', state: 'Tamil Nadu', pincode: '600044' },
  { city: 'Tambaram', district: 'Chengalpattu', state: 'Tamil Nadu', pincode: '600045' },
  { city: 'Chengalpattu', district: 'Chengalpattu', state: 'Tamil Nadu', pincode: '603001' },
  { city: 'Ambattur', district: 'Tiruvallur', state: 'Tamil Nadu', pincode: '600053' },
  { city: 'Avadi', district: 'Tiruvallur', state: 'Tamil Nadu', pincode: '600054' },
  { city: 'Tiruvallur', district: 'Tiruvallur', state: 'Tamil Nadu', pincode: '602001' },

  // Coimbatore & Tiruppur
  { city: 'Coimbatore', district: 'Coimbatore', state: 'Tamil Nadu', pincode: '641001', aliases: ['Kovai'] },
  { city: 'Mettupalayam', district: 'Coimbatore', state: 'Tamil Nadu', pincode: '641301' },
  { city: 'Pollachi', district: 'Coimbatore', state: 'Tamil Nadu', pincode: '642001' },
  { city: 'Tiruppur', district: 'Tiruppur', state: 'Tamil Nadu', pincode: '641601', aliases: ['Tirupur'] },
  { city: 'Avinashi', district: 'Tiruppur', state: 'Tamil Nadu', pincode: '641654' },
  { city: 'Palladam', district: 'Tiruppur', state: 'Tamil Nadu', pincode: '641664' },
  { city: 'Kangeyam', district: 'Tiruppur', state: 'Tamil Nadu', pincode: '638701' },
  { city: 'Dharapuram', district: 'Tiruppur', state: 'Tamil Nadu', pincode: '638656' },
  { city: 'Udumalpet', district: 'Tiruppur', state: 'Tamil Nadu', pincode: '642126' },
  { city: 'Kunnathur', district: 'Tiruppur', state: 'Tamil Nadu', pincode: '638103' },

  // Salem, Namakkal, Karur, Dharmapuri, Krishnagiri
  { city: 'Salem', district: 'Salem', state: 'Tamil Nadu', pincode: '636001' },
  { city: 'Attur', district: 'Salem', state: 'Tamil Nadu', pincode: '636102' },
  { city: 'Mettur', district: 'Salem', state: 'Tamil Nadu', pincode: '636401' },
  { city: 'Sankagiri', district: 'Salem', state: 'Tamil Nadu', pincode: '637301' },
  { city: 'Namakkal', district: 'Namakkal', state: 'Tamil Nadu', pincode: '637001' },
  { city: 'Tiruchengode', district: 'Namakkal', state: 'Tamil Nadu', pincode: '637211' },
  { city: 'Rasipuram', district: 'Namakkal', state: 'Tamil Nadu', pincode: '637408' },
  { city: 'Komarapalayam', district: 'Namakkal', state: 'Tamil Nadu', pincode: '638183' },
  { city: 'Karur', district: 'Karur', state: 'Tamil Nadu', pincode: '639001' },
  { city: 'Dharmapuri', district: 'Dharmapuri', state: 'Tamil Nadu', pincode: '636701' },
  { city: 'Krishnagiri', district: 'Krishnagiri', state: 'Tamil Nadu', pincode: '635001' },
  { city: 'Hosur', district: 'Krishnagiri', state: 'Tamil Nadu', pincode: '635109' },

  // Madurai, Dindigul, Theni, Trichy & Central TN
  { city: 'Madurai', district: 'Madurai', state: 'Tamil Nadu', pincode: '625001' },
  { city: 'Dindigul', district: 'Dindigul', state: 'Tamil Nadu', pincode: '624001' },
  { city: 'Palani', district: 'Dindigul', state: 'Tamil Nadu', pincode: '624601' },
  { city: 'Kodaikanal', district: 'Dindigul', state: 'Tamil Nadu', pincode: '624101' },
  { city: 'Theni', district: 'Theni', state: 'Tamil Nadu', pincode: '625531' },
  { city: 'Cumbum', district: 'Theni', state: 'Tamil Nadu', pincode: '625516' },
  { city: 'Tiruchirappalli', district: 'Tiruchirappalli', state: 'Tamil Nadu', pincode: '620001', aliases: ['Trichy', 'Tiruchy'] },
  { city: 'Srirangam', district: 'Tiruchirappalli', state: 'Tamil Nadu', pincode: '620006' },
  { city: 'Thanjavur', district: 'Thanjavur', state: 'Tamil Nadu', pincode: '613001' },
  { city: 'Kumbakonam', district: 'Thanjavur', state: 'Tamil Nadu', pincode: '612001' },
  { city: 'Tiruvarur', district: 'Tiruvarur', state: 'Tamil Nadu', pincode: '610001' },
  { city: 'Nagapattinam', district: 'Nagapattinam', state: 'Tamil Nadu', pincode: '611001' },
  { city: 'Mayiladuthurai', district: 'Mayiladuthurai', state: 'Tamil Nadu', pincode: '609001' },
  { city: 'Pudukkottai', district: 'Pudukkottai', state: 'Tamil Nadu', pincode: '622001' },
  { city: 'Perambalur', district: 'Perambalur', state: 'Tamil Nadu', pincode: '621212' },
  { city: 'Ariyalur', district: 'Ariyalur', state: 'Tamil Nadu', pincode: '621713' },

  // South TN
  { city: 'Tirunelveli', district: 'Tirunelveli', state: 'Tamil Nadu', pincode: '627001' },
  { city: 'Palayamkottai', district: 'Tirunelveli', state: 'Tamil Nadu', pincode: '627002' },
  { city: 'Tenkasi', district: 'Tenkasi', state: 'Tamil Nadu', pincode: '627811' },
  { city: 'Sivagiri', district: 'Tenkasi', state: 'Tamil Nadu', pincode: '627757' },
  { city: 'Thoothukudi', district: 'Thoothukudi', state: 'Tamil Nadu', pincode: '628001', aliases: ['Tuticorin'] },
  { city: 'Kovilpatti', district: 'Thoothukudi', state: 'Tamil Nadu', pincode: '628501' },
  { city: 'Nagercoil', district: 'Kanniyakumari', state: 'Tamil Nadu', pincode: '629001' },
  { city: 'Kanyakumari', district: 'Kanniyakumari', state: 'Tamil Nadu', pincode: '629702' },
  { city: 'Virudhunagar', district: 'Virudhunagar', state: 'Tamil Nadu', pincode: '626001' },
  { city: 'Sivakasi', district: 'Virudhunagar', state: 'Tamil Nadu', pincode: '626123' },
  { city: 'Rajapalayam', district: 'Virudhunagar', state: 'Tamil Nadu', pincode: '626117' },
  { city: 'Sivaganga', district: 'Sivaganga', state: 'Tamil Nadu', pincode: '630561' },
  { city: 'Karaikudi', district: 'Sivaganga', state: 'Tamil Nadu', pincode: '630001' },
  { city: 'Ramanathapuram', district: 'Ramanathapuram', state: 'Tamil Nadu', pincode: '623501' },
  { city: 'Rameswaram', district: 'Ramanathapuram', state: 'Tamil Nadu', pincode: '623526' },

  // North & Coastal TN + Nilgiris
  { city: 'Kanchipuram', district: 'Kanchipuram', state: 'Tamil Nadu', pincode: '631501' },
  { city: 'Vellore', district: 'Vellore', state: 'Tamil Nadu', pincode: '632001' },
  { city: 'Ranipet', district: 'Ranipet', state: 'Tamil Nadu', pincode: '632401' },
  { city: 'Tirupattur', district: 'Tirupattur', state: 'Tamil Nadu', pincode: '635601' },
  { city: 'Tiruvannamalai', district: 'Tiruvannamalai', state: 'Tamil Nadu', pincode: '606601' },
  { city: 'Villupuram', district: 'Villupuram', state: 'Tamil Nadu', pincode: '605602' },
  { city: 'Kallakurichi', district: 'Kallakurichi', state: 'Tamil Nadu', pincode: '606202' },
  { city: 'Rishivandiyam', district: 'Kallakurichi', state: 'Tamil Nadu', pincode: '606205', aliases: ['Rishivandhiyam', 'Rishivanthiyam'] },
  { city: 'Sankarapuram', district: 'Kallakurichi', state: 'Tamil Nadu', pincode: '606401', aliases: ['Shankarapuram'] },
  { city: 'Chinnasalem', district: 'Kallakurichi', state: 'Tamil Nadu', pincode: '606201' },
  { city: 'Tirukoilur', district: 'Kallakurichi', state: 'Tamil Nadu', pincode: '605757', aliases: ['Thirukoilur', 'Thirukovilur', 'Tirukkovilur'] },
  { city: 'Ulundurpet', district: 'Kallakurichi', state: 'Tamil Nadu', pincode: '606107', aliases: ['Ulundurpettai'] },
  { city: 'Cuddalore', district: 'Cuddalore', state: 'Tamil Nadu', pincode: '607001' },
  { city: 'Neyveli', district: 'Cuddalore', state: 'Tamil Nadu', pincode: '607801' },
  { city: 'Chidambaram', district: 'Cuddalore', state: 'Tamil Nadu', pincode: '608001' },
  { city: 'Udhagamandalam', district: 'Nilgiris', state: 'Tamil Nadu', pincode: '643001', aliases: ['Ooty', 'Ootacamund'] },
  { city: 'Coonoor', district: 'Nilgiris', state: 'Tamil Nadu', pincode: '643101' },
  { city: 'Kotagiri', district: 'Nilgiris', state: 'Tamil Nadu', pincode: '643217' },

  // Puducherry & National Hubs
  { city: 'Puducherry', district: 'Puducherry', state: 'Puducherry', pincode: '605001', aliases: ['Pondicherry', 'Pondy'] },
  { city: 'Karaikal', district: 'Karaikal', state: 'Puducherry', pincode: '609602' },
  { city: 'Bengaluru', district: 'Bengaluru Urban', state: 'Karnataka', pincode: '560001', aliases: ['Bangalore'] },
  { city: 'Mysuru', district: 'Mysuru', state: 'Karnataka', pincode: '570001', aliases: ['Mysore'] },
  { city: 'Mangaluru', district: 'Dakshina Kannada', state: 'Karnataka', pincode: '575001', aliases: ['Mangalore'] },
  { city: 'Hubballi', district: 'Dharwad', state: 'Karnataka', pincode: '580001' },
  { city: 'Belagavi', district: 'Belagavi', state: 'Karnataka', pincode: '590001' },
  { city: 'Kochi', district: 'Ernakulam', state: 'Kerala', pincode: '682001', aliases: ['Cochin'] },
  { city: 'Thiruvananthapuram', district: 'Thiruvananthapuram', state: 'Kerala', pincode: '695001', aliases: ['Trivandrum'] },
  { city: 'Kozhikode', district: 'Kozhikode', state: 'Kerala', pincode: '673001', aliases: ['Calicut'] },
  { city: 'Thrissur', district: 'Thrissur', state: 'Kerala', pincode: '680001' },
  { city: 'Palakkad', district: 'Palakkad', state: 'Kerala', pincode: '678001' },
  { city: 'Kannur', district: 'Kannur', state: 'Kerala', pincode: '670001' },
  { city: 'Hyderabad', district: 'Hyderabad', state: 'Telangana', pincode: '500001' },
  { city: 'Vijayawada', district: 'Krishna', state: 'Andhra Pradesh', pincode: '520001' },
  { city: 'Visakhapatnam', district: 'Visakhapatnam', state: 'Andhra Pradesh', pincode: '530001' },
  { city: 'Tirupati', district: 'Tirupati', state: 'Andhra Pradesh', pincode: '517501' },
  { city: 'Mumbai', district: 'Mumbai', state: 'Maharashtra', pincode: '400001', aliases: ['Bombay'] },
  { city: 'Pune', district: 'Pune', state: 'Maharashtra', pincode: '411001' },
  { city: 'Nagpur', district: 'Nagpur', state: 'Maharashtra', pincode: '440001' },
  { city: 'Ahmedabad', district: 'Ahmedabad', state: 'Gujarat', pincode: '380001' },
  { city: 'Surat', district: 'Surat', state: 'Gujarat', pincode: '395001' },
  { city: 'Jaipur', district: 'Jaipur', state: 'Rajasthan', pincode: '302001' },
  { city: 'New Delhi', district: 'New Delhi', state: 'Delhi', pincode: '110001', aliases: ['Delhi'] },
  { city: 'Gurugram', district: 'Gurugram', state: 'Haryana', pincode: '122001', aliases: ['Gurgaon'] },
  { city: 'Noida', district: 'Gautam Buddha Nagar', state: 'Uttar Pradesh', pincode: '201301' },
  { city: 'Lucknow', district: 'Lucknow', state: 'Uttar Pradesh', pincode: '226001' },
  { city: 'Kolkata', district: 'Kolkata', state: 'West Bengal', pincode: '700001', aliases: ['Calcutta'] },
  { city: 'Patna', district: 'Patna', state: 'Bihar', pincode: '800001' },
  { city: 'Chandigarh', district: 'Chandigarh', state: 'Chandigarh', pincode: '160001' },
  { city: 'Indore', district: 'Indore', state: 'Madhya Pradesh', pincode: '452001' },
  { city: 'Bhopal', district: 'Bhopal', state: 'Madhya Pradesh', pincode: '462001' },
  { city: 'Bhubaneswar', district: 'Khordha', state: 'Odisha', pincode: '751001' },
  { city: 'Guwahati', district: 'Kamrup Metropolitan', state: 'Assam', pincode: '781001' },
  { city: 'Ranchi', district: 'Ranchi', state: 'Jharkhand', pincode: '834001' },
  { city: 'Raipur', district: 'Raipur', state: 'Chhattisgarh', pincode: '492001' },
  { city: 'Panaji', district: 'North Goa', state: 'Goa', pincode: '403001' },
];

// 2. Comprehensive 3-digit prefix mapping (covers all postal divisions)
const PREFIX_MAP_3DIGIT: Record<string, { city: string; state: string }> = {
  // Tamil Nadu
  '600': { city: 'Chennai', state: 'Tamil Nadu' },
  '601': { city: 'Tiruvallur', state: 'Tamil Nadu' },
  '602': { city: 'Tiruvallur', state: 'Tamil Nadu' },
  '603': { city: 'Chengalpattu', state: 'Tamil Nadu' },
  '604': { city: 'Tindivanam', state: 'Tamil Nadu' },
  '605': { city: 'Puducherry', state: 'Puducherry' },
  '606': { city: 'Tiruvannamalai', state: 'Tamil Nadu' },
  '607': { city: 'Cuddalore', state: 'Tamil Nadu' },
  '608': { city: 'Chidambaram', state: 'Tamil Nadu' },
  '609': { city: 'Mayiladuthurai', state: 'Tamil Nadu' },
  '610': { city: 'Tiruvarur', state: 'Tamil Nadu' },
  '611': { city: 'Nagapattinam', state: 'Tamil Nadu' },
  '612': { city: 'Kumbakonam', state: 'Tamil Nadu' },
  '613': { city: 'Thanjavur', state: 'Tamil Nadu' },
  '614': { city: 'Pattukkottai', state: 'Tamil Nadu' },
  '620': { city: 'Tiruchirappalli', state: 'Tamil Nadu' },
  '621': { city: 'Tiruchirappalli', state: 'Tamil Nadu' },
  '622': { city: 'Pudukkottai', state: 'Tamil Nadu' },
  '623': { city: 'Ramanathapuram', state: 'Tamil Nadu' },
  '624': { city: 'Dindigul', state: 'Tamil Nadu' },
  '625': { city: 'Madurai', state: 'Tamil Nadu' },
  '626': { city: 'Virudhunagar', state: 'Tamil Nadu' },
  '627': { city: 'Tirunelveli', state: 'Tamil Nadu' },
  '628': { city: 'Thoothukudi', state: 'Tamil Nadu' },
  '629': { city: 'Kanniyakumari', state: 'Tamil Nadu' },
  '630': { city: 'Sivaganga', state: 'Tamil Nadu' },
  '631': { city: 'Kanchipuram', state: 'Tamil Nadu' },
  '632': { city: 'Vellore', state: 'Tamil Nadu' },
  '635': { city: 'Krishnagiri', state: 'Tamil Nadu' },
  '636': { city: 'Salem', state: 'Tamil Nadu' },
  '637': { city: 'Namakkal', state: 'Tamil Nadu' },
  '638': { city: 'Erode', state: 'Tamil Nadu' },
  '639': { city: 'Karur', state: 'Tamil Nadu' },
  '641': { city: 'Coimbatore', state: 'Tamil Nadu' },
  '642': { city: 'Pollachi', state: 'Tamil Nadu' },
  '643': { city: 'Udhagamandalam', state: 'Tamil Nadu' },

  // Kerala
  '670': { city: 'Kannur', state: 'Kerala' },
  '671': { city: 'Kasaragod', state: 'Kerala' },
  '673': { city: 'Kozhikode', state: 'Kerala' },
  '676': { city: 'Malappuram', state: 'Kerala' },
  '678': { city: 'Palakkad', state: 'Kerala' },
  '679': { city: 'Shoranur', state: 'Kerala' },
  '680': { city: 'Thrissur', state: 'Kerala' },
  '682': { city: 'Kochi', state: 'Kerala' },
  '683': { city: 'Aluva', state: 'Kerala' },
  '685': { city: 'Idukki', state: 'Kerala' },
  '686': { city: 'Kottayam', state: 'Kerala' },
  '688': { city: 'Alappuzha', state: 'Kerala' },
  '689': { city: 'Pathanamthitta', state: 'Kerala' },
  '691': { city: 'Kollam', state: 'Kerala' },
  '695': { city: 'Thiruvananthapuram', state: 'Kerala' },

  // Karnataka
  '560': { city: 'Bengaluru', state: 'Karnataka' },
  '561': { city: 'Chikkaballapur', state: 'Karnataka' },
  '562': { city: 'Bengaluru Rural', state: 'Karnataka' },
  '563': { city: 'Kolar', state: 'Karnataka' },
  '570': { city: 'Mysuru', state: 'Karnataka' },
  '571': { city: 'Mandya', state: 'Karnataka' },
  '572': { city: 'Tumakuru', state: 'Karnataka' },
  '573': { city: 'Hassan', state: 'Karnataka' },
  '574': { city: 'Udupi', state: 'Karnataka' },
  '575': { city: 'Mangaluru', state: 'Karnataka' },
  '576': { city: 'Kundapura', state: 'Karnataka' },
  '577': { city: 'Shivamogga', state: 'Karnataka' },
  '580': { city: 'Hubballi', state: 'Karnataka' },
  '581': { city: 'Karwar', state: 'Karnataka' },
  '583': { city: 'Ballari', state: 'Karnataka' },
  '585': { city: 'Kalaburagi', state: 'Karnataka' },
  '590': { city: 'Belagavi', state: 'Karnataka' },

  // Telangana & Andhra Pradesh
  '500': { city: 'Hyderabad', state: 'Telangana' },
  '501': { city: 'Ranga Reddy', state: 'Telangana' },
  '502': { city: 'Sangareddy', state: 'Telangana' },
  '503': { city: 'Nizamabad', state: 'Telangana' },
  '505': { city: 'Karimnagar', state: 'Telangana' },
  '506': { city: 'Warangal', state: 'Telangana' },
  '515': { city: 'Anantapur', state: 'Andhra Pradesh' },
  '516': { city: 'Kadapa', state: 'Andhra Pradesh' },
  '517': { city: 'Tirupati', state: 'Andhra Pradesh' },
  '518': { city: 'Kurnool', state: 'Andhra Pradesh' },
  '520': { city: 'Vijayawada', state: 'Andhra Pradesh' },
  '522': { city: 'Guntur', state: 'Andhra Pradesh' },
  '524': { city: 'Nellore', state: 'Andhra Pradesh' },
  '530': { city: 'Visakhapatnam', state: 'Andhra Pradesh' },
  '533': { city: 'Kakinada', state: 'Andhra Pradesh' },
  '534': { city: 'Eluru', state: 'Andhra Pradesh' },

  // Maharashtra & Goa
  '400': { city: 'Mumbai', state: 'Maharashtra' },
  '401': { city: 'Thane', state: 'Maharashtra' },
  '403': { city: 'Panaji', state: 'Goa' },
  '410': { city: 'Lonavala', state: 'Maharashtra' },
  '411': { city: 'Pune', state: 'Maharashtra' },
  '413': { city: 'Solapur', state: 'Maharashtra' },
  '414': { city: 'Ahmednagar', state: 'Maharashtra' },
  '415': { city: 'Satara', state: 'Maharashtra' },
  '416': { city: 'Kolhapur', state: 'Maharashtra' },
  '421': { city: 'Kalyan', state: 'Maharashtra' },
  '422': { city: 'Nashik', state: 'Maharashtra' },
  '424': { city: 'Dhule', state: 'Maharashtra' },
  '425': { city: 'Jalgaon', state: 'Maharashtra' },
  '431': { city: 'Chhatrapati Sambhajinagar', state: 'Maharashtra' },
  '440': { city: 'Nagpur', state: 'Maharashtra' },
  '444': { city: 'Amravati', state: 'Maharashtra' },

  // Gujarat
  '360': { city: 'Rajkot', state: 'Gujarat' },
  '361': { city: 'Jamnagar', state: 'Gujarat' },
  '364': { city: 'Bhavnagar', state: 'Gujarat' },
  '370': { city: 'Bhuj', state: 'Gujarat' },
  '380': { city: 'Ahmedabad', state: 'Gujarat' },
  '382': { city: 'Gandhinagar', state: 'Gujarat' },
  '384': { city: 'Mehsana', state: 'Gujarat' },
  '388': { city: 'Anand', state: 'Gujarat' },
  '390': { city: 'Vadodara', state: 'Gujarat' },
  '392': { city: 'Bharuch', state: 'Gujarat' },
  '395': { city: 'Surat', state: 'Gujarat' },
  '396': { city: 'Valsad', state: 'Gujarat' },

  // Rajasthan
  '301': { city: 'Alwar', state: 'Rajasthan' },
  '302': { city: 'Jaipur', state: 'Rajasthan' },
  '305': { city: 'Ajmer', state: 'Rajasthan' },
  '311': { city: 'Bhilwara', state: 'Rajasthan' },
  '313': { city: 'Udaipur', state: 'Rajasthan' },
  '324': { city: 'Kota', state: 'Rajasthan' },
  '334': { city: 'Bikaner', state: 'Rajasthan' },
  '342': { city: 'Jodhpur', state: 'Rajasthan' },

  // North India
  '110': { city: 'New Delhi', state: 'Delhi' },
  '121': { city: 'Faridabad', state: 'Haryana' },
  '122': { city: 'Gurugram', state: 'Haryana' },
  '131': { city: 'Sonipat', state: 'Haryana' },
  '132': { city: 'Panipat', state: 'Haryana' },
  '141': { city: 'Ludhiana', state: 'Punjab' },
  '143': { city: 'Amritsar', state: 'Punjab' },
  '144': { city: 'Jalandhar', state: 'Punjab' },
  '160': { city: 'Chandigarh', state: 'Chandigarh' },
  '171': { city: 'Shimla', state: 'Himachal Pradesh' },
  '180': { city: 'Jammu', state: 'Jammu and Kashmir' },
  '190': { city: 'Srinagar', state: 'Jammu and Kashmir' },

  // Uttar Pradesh & Uttarakhand
  '201': { city: 'Noida / Ghaziabad', state: 'Uttar Pradesh' },
  '208': { city: 'Kanpur', state: 'Uttar Pradesh' },
  '221': { city: 'Varanasi', state: 'Uttar Pradesh' },
  '226': { city: 'Lucknow', state: 'Uttar Pradesh' },
  '248': { city: 'Dehradun', state: 'Uttarakhand' },
  '249': { city: 'Haridwar', state: 'Uttarakhand' },
  '250': { city: 'Meerut', state: 'Uttar Pradesh' },
  '282': { city: 'Agra', state: 'Uttar Pradesh' },

  // Eastern & Central India
  '452': { city: 'Indore', state: 'Madhya Pradesh' },
  '462': { city: 'Bhopal', state: 'Madhya Pradesh' },
  '474': { city: 'Gwalior', state: 'Madhya Pradesh' },
  '482': { city: 'Jabalpur', state: 'Madhya Pradesh' },
  '492': { city: 'Raipur', state: 'Chhattisgarh' },
  '700': { city: 'Kolkata', state: 'West Bengal' },
  '711': { city: 'Howrah', state: 'West Bengal' },
  '734': { city: 'Siliguri', state: 'West Bengal' },
  '751': { city: 'Bhubaneswar', state: 'Odisha' },
  '753': { city: 'Cuttack', state: 'Odisha' },
  '800': { city: 'Patna', state: 'Bihar' },
  '834': { city: 'Ranchi', state: 'Jharkhand' },
  '831': { city: 'Jamshedpur', state: 'Jharkhand' },
  '781': { city: 'Guwahati', state: 'Assam' },
};

// 3. Fallback 2-digit state resolver
const STATE_2DIGIT_MAP: Record<string, { city: string; state: string }> = {
  '11': { city: 'New Delhi', state: 'Delhi' },
  '12': { city: 'Haryana City', state: 'Haryana' },
  '13': { city: 'Haryana City', state: 'Haryana' },
  '14': { city: 'Punjab City', state: 'Punjab' },
  '15': { city: 'Punjab City', state: 'Punjab' },
  '16': { city: 'Chandigarh', state: 'Chandigarh' },
  '17': { city: 'Himachal City', state: 'Himachal Pradesh' },
  '18': { city: 'Jammu', state: 'Jammu and Kashmir' },
  '19': { city: 'Srinagar', state: 'Jammu and Kashmir' },
  '20': { city: 'UP West City', state: 'Uttar Pradesh' },
  '21': { city: 'UP Central City', state: 'Uttar Pradesh' },
  '22': { city: 'Lucknow', state: 'Uttar Pradesh' },
  '23': { city: 'UP City', state: 'Uttar Pradesh' },
  '24': { city: 'Uttarakhand City', state: 'Uttarakhand' },
  '25': { city: 'Meerut', state: 'Uttar Pradesh' },
  '26': { city: 'Bareilly', state: 'Uttar Pradesh' },
  '27': { city: 'Gorakhpur', state: 'Uttar Pradesh' },
  '28': { city: 'Agra', state: 'Uttar Pradesh' },
  '30': { city: 'Jaipur', state: 'Rajasthan' },
  '31': { city: 'Udaipur', state: 'Rajasthan' },
  '32': { city: 'Kota', state: 'Rajasthan' },
  '33': { city: 'Bikaner', state: 'Rajasthan' },
  '34': { city: 'Jodhpur', state: 'Rajasthan' },
  '36': { city: 'Rajkot', state: 'Gujarat' },
  '37': { city: 'Bhuj', state: 'Gujarat' },
  '38': { city: 'Ahmedabad', state: 'Gujarat' },
  '39': { city: 'Surat', state: 'Gujarat' },
  '40': { city: 'Mumbai', state: 'Maharashtra' },
  '41': { city: 'Pune', state: 'Maharashtra' },
  '42': { city: 'Nashik', state: 'Maharashtra' },
  '43': { city: 'Aurangabad', state: 'Maharashtra' },
  '44': { city: 'Nagpur', state: 'Maharashtra' },
  '45': { city: 'Indore', state: 'Madhya Pradesh' },
  '46': { city: 'Bhopal', state: 'Madhya Pradesh' },
  '47': { city: 'Gwalior', state: 'Madhya Pradesh' },
  '48': { city: 'Jabalpur', state: 'Madhya Pradesh' },
  '49': { city: 'Raipur', state: 'Chhattisgarh' },
  '50': { city: 'Hyderabad', state: 'Telangana' },
  '51': { city: 'Tirupati', state: 'Andhra Pradesh' },
  '52': { city: 'Vijayawada', state: 'Andhra Pradesh' },
  '53': { city: 'Visakhapatnam', state: 'Andhra Pradesh' },
  '56': { city: 'Bengaluru', state: 'Karnataka' },
  '57': { city: 'Mysuru', state: 'Karnataka' },
  '58': { city: 'Hubballi', state: 'Karnataka' },
  '59': { city: 'Belagavi', state: 'Karnataka' },
  '60': { city: 'Chennai', state: 'Tamil Nadu' },
  '61': { city: 'Thanjavur', state: 'Tamil Nadu' },
  '62': { city: 'Madurai', state: 'Tamil Nadu' },
  '63': { city: 'Salem', state: 'Tamil Nadu' },
  '64': { city: 'Coimbatore', state: 'Tamil Nadu' },
  '67': { city: 'Kozhikode', state: 'Kerala' },
  '68': { city: 'Kochi', state: 'Kerala' },
  '69': { city: 'Thiruvananthapuram', state: 'Kerala' },
  '70': { city: 'Kolkata', state: 'West Bengal' },
  '71': { city: 'Howrah', state: 'West Bengal' },
  '72': { city: 'Kharagpur', state: 'West Bengal' },
  '73': { city: 'Siliguri', state: 'West Bengal' },
  '74': { city: 'Asansol', state: 'West Bengal' },
  '75': { city: 'Bhubaneswar', state: 'Odisha' },
  '76': { city: 'Rourkela', state: 'Odisha' },
  '77': { city: 'Sambalpur', state: 'Odisha' },
  '78': { city: 'Guwahati', state: 'Assam' },
  '79': { city: 'Shillong', state: 'Meghalaya' },
  '80': { city: 'Patna', state: 'Bihar' },
  '81': { city: 'Deoghar', state: 'Jharkhand' },
  '82': { city: 'Dhanbad', state: 'Jharkhand' },
  '83': { city: 'Ranchi', state: 'Jharkhand' },
  '84': { city: 'Muzaffarpur', state: 'Bihar' },
  '85': { city: 'Bhagalpur', state: 'Bihar' },
};

// In-memory lookup caches (cleared cleanly when cache exceeds threshold)
const pincodeCache = new Map<string, PincodeDetails>();
const locationCache = new Map<string, LocationPincodeResult>();

const createTimedAbort = (timeoutMs: number, externalSignal?: AbortSignal) => {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const onExternalAbort = () => controller.abort();
  if (externalSignal) {
    if (externalSignal.aborted) {
      controller.abort();
    } else {
      externalSignal.addEventListener('abort', onExternalAbort, { once: true });
    }
  }
  const cleanup = () => {
    clearTimeout(timer);
    if (externalSignal) {
      externalSignal.removeEventListener('abort', onExternalAbort);
    }
  };
  return { signal: controller.signal, cleanup };
};

const getBranchTypeScore = (branchType?: string): number => {
  const bt = (branchType || '').toLowerCase();
  if (bt.includes('head')) return 40;
  if (bt.includes('sub')) return 25;
  if (bt.includes('branch')) return 10;
  return 0;
};

const getDeliveryScore = (deliveryStatus?: string): number => {
  const ds = (deliveryStatus || '').toLowerCase().trim();
  if (ds === 'delivery') return 20;
  return 0;
};

const deduplicatePostOfficeOptions = (items: PostOfficeOption[], max = 12): PostOfficeOption[] => {
  const seen = new Set<string>();
  const out: PostOfficeOption[] = [];
  for (const item of items) {
    if (!/^\d{6}$/.test(item.pincode)) continue;
    const key = `${item.pincode}|${item.name.toLowerCase()}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(item);
    if (out.length >= max) break;
  }
  return out;
};

const getLocalOptionsForDistrict = (districtNorm: string): PostOfficeOption[] => {
  if (!districtNorm) return [];
  const opts: PostOfficeOption[] = [];
  for (const entry of CITY_PINCODE_DIRECTORY) {
    if (normalizeLocationName(entry.district) === districtNorm) {
      opts.push({
        name: entry.city,
        pincode: entry.pincode,
        city: entry.city,
        district: entry.district,
        state: entry.state,
      });
    }
  }
  return opts;
};

/**
 * Synchronous local resolver — returns immediately in 0ms.
 */
export const getPincodeDetailsSync = (pincode: string): PincodeDetails | null => {
  const cleanPin = (pincode || '').replace(/\D/g, '').trim();
  if (cleanPin.length !== 6) return null;

  // 1. Check exact match
  if (EXACT_PINCODE_MAP[cleanPin]) {
    const entry = EXACT_PINCODE_MAP[cleanPin];
    const opts = Array.from(new Set([entry.city, entry.district, entry.taluk].filter(Boolean) as string[]));
    return {
      city: entry.city,
      state: entry.state,
      district: entry.district,
      taluk: entry.taluk,
      options: opts,
      postOfficeName: entry.city,
      postOffices: [
        {
          name: entry.city,
          pincode: cleanPin,
          city: entry.city,
          district: entry.district,
          state: entry.state,
        },
      ],
      source: 'local_exact',
    };
  }

  // 2. Check 3-digit prefix
  const prefix3 = cleanPin.slice(0, 3);
  if (PREFIX_MAP_3DIGIT[prefix3]) {
    const entry = PREFIX_MAP_3DIGIT[prefix3];
    return {
      city: entry.city,
      state: entry.state,
      options: [entry.city],
      source: 'local_prefix',
    };
  }

  // 3. Check 2-digit prefix
  const prefix2 = cleanPin.slice(0, 2);
  if (STATE_2DIGIT_MAP[prefix2]) {
    const entry = STATE_2DIGIT_MAP[prefix2];
    return {
      city: entry.city,
      state: entry.state,
      options: [entry.city],
      source: 'local_prefix',
    };
  }

  return null;
};

export const lookupPincode = getPincodeDetailsSync;

/**
 * Asynchronous resolver — checks India Post API for complete authoritative details.
 * Falls back to sync local resolver on failure or timeout.
 */
export const fetchPincodeDetails = async (
  pincode: string,
  timeoutMs = 6000
): Promise<PincodeDetails | null> => {
  const cleanPin = (pincode || '').replace(/\D/g, '').trim();
  if (cleanPin.length !== 6) return null;

  const cached = pincodeCache.get(cleanPin);
  if (cached) return cached;

  const localSync = getPincodeDetailsSync(cleanPin);
  const { signal, cleanup } = createTimedAbort(timeoutMs);

  try {
    const res = await fetch(`https://api.postalpincode.in/pincode/${cleanPin}`, { signal });
    cleanup();

    if (!res.ok) {
      return localSync;
    }

    const json = await res.json();
    if (Array.isArray(json) && json.length > 0 && json[0].Status === 'Success' && Array.isArray(json[0].PostOffice)) {
      const offices = [...json[0].PostOffice].filter(Boolean);
      if (offices.length > 0) {
        // Sort so Head Post Office / Sub Post Office & Delivery office appear first
        offices.sort((a: any, b: any) => {
          const scoreA = getBranchTypeScore(a.BranchType) + getDeliveryScore(a.DeliveryStatus);
          const scoreB = getBranchTypeScore(b.BranchType) + getDeliveryScore(b.DeliveryStatus);
          return scoreB - scoreA;
        });

        const first = offices[0];
        const cleanedFirstName = stripPostOfficeSuffix(first.Name || '');
        const block = first.Block && first.Block !== 'NA' && first.Block !== 'N/A' ? first.Block.trim() : '';
        const district =
          first.District && first.District !== 'NA' && first.District !== 'N/A'
            ? first.District.trim()
            : localSync?.district || '';
        const state =
          first.State && first.State !== 'NA' && first.State !== 'N/A'
            ? first.State.trim()
            : localSync?.state || 'Tamil Nadu';

        // Prefer exact local city name if present; otherwise prefer clean S.O./H.O. name over generic block/district
        let resolvedCity = '';
        if (localSync?.source === 'local_exact') {
          resolvedCity = localSync.city;
        } else {
          const bt = (first.BranchType || '').toLowerCase();
          if ((bt.includes('head') || bt.includes('sub')) && cleanedFirstName) {
            resolvedCity = cleanedFirstName;
          } else {
            resolvedCity = block || cleanedFirstName || district || localSync?.city || '';
          }
        }

        const candidateOptions = new Set<string>();
        if (localSync?.city) candidateOptions.add(localSync.city);
        if (cleanedFirstName) candidateOptions.add(cleanedFirstName);
        if (block) candidateOptions.add(block);
        if (district) candidateOptions.add(district);

        const postOffices: PostOfficeOption[] = offices.map((o: any) => {
          const oName = (o.Name || '').trim();
          const cleanName = stripPostOfficeSuffix(oName);
          if (o.Block && o.Block !== 'NA' && o.Block !== 'N/A') candidateOptions.add(o.Block.trim());
          if (o.District && o.District !== 'NA' && o.District !== 'N/A') candidateOptions.add(o.District.trim());
          return {
            name: oName || cleanName,
            pincode: cleanPin,
            city: cleanName || resolvedCity,
            district: (o.District && o.District !== 'NA' ? o.District : district) || '',
            state: (o.State && o.State !== 'NA' ? o.State : state) || 'Tamil Nadu',
            branchType: o.BranchType || undefined,
            deliveryStatus: o.DeliveryStatus || undefined,
          };
        });

        const result: PincodeDetails = {
          city: resolvedCity,
          state,
          district: district || localSync?.district,
          taluk: block || localSync?.taluk,
          options: Array.from(candidateOptions),
          postOfficeName: (first.Name || '').trim() || resolvedCity,
          postOffices: deduplicatePostOfficeOptions(postOffices, 12),
          source: 'api',
        };
        if (pincodeCache.size > 500) pincodeCache.clear();
        pincodeCache.set(cleanPin, result);
        return result;
      }
    }
    return localSync;
  } catch {
    cleanup();
    return localSync;
  }
};

/**
 * Suggestion helpers for searchable dropdowns
 */
export const getStateSuggestions = (query = ''): string[] => {
  const q = normalizeLocationName(query);
  if (!q) return INDIAN_STATES;
  return INDIAN_STATES.filter(
    (s) => s.toLowerCase().includes(query.trim().toLowerCase()) || normalizeLocationName(s).includes(q)
  );
};

export const getDistrictSuggestions = (
  query = '',
  stateFilter = ''
): Array<{ district: string; state: string; pincode: string }> => {
  const qRaw = (query || '').trim().toLowerCase();
  const qNorm = normalizeLocationName(query);
  const sNorm = normalizeLocationName(stateFilter);

  const matchesQuery = (d: DistrictDirectoryEntry) => {
    if (!qRaw) return true;
    const distLower = d.district.toLowerCase();
    const distNorm = normalizeLocationName(d.district);
    const hqLower = d.hqCity.toLowerCase();
    return (
      distLower.includes(qRaw) ||
      distNorm.includes(qNorm) ||
      hqLower.includes(qRaw) ||
      d.pincode.startsWith(qRaw)
    );
  };

  let pool = DISTRICT_HQ_DIRECTORY.filter(matchesQuery);

  // If state filter is active and produces matches, prioritize / narrow by state unless user searched out-of-state district
  if (sNorm) {
    const statePool = pool.filter((d) => normalizeLocationName(d.state) === sNorm);
    if (statePool.length > 0) {
      pool = statePool;
    }
  }

  return pool
    .slice()
    .sort((a, b) => {
      if (qNorm) {
        const aExact = normalizeLocationName(a.district) === qNorm ? 0 : normalizeLocationName(a.district).startsWith(qNorm) ? 1 : 2;
        const bExact = normalizeLocationName(b.district) === qNorm ? 0 : normalizeLocationName(b.district).startsWith(qNorm) ? 1 : 2;
        if (aExact !== bExact) return aExact - bExact;
      }
      return a.district.localeCompare(b.district);
    })
    .map((d) => ({ district: d.district, state: d.state, pincode: d.pincode }));
};

export const getCitySuggestions = (
  query = '',
  districtFilter = '',
  stateFilter = ''
): Array<{ city: string; district: string; state: string; pincode: string }> => {
  const qRaw = (query || '').trim().toLowerCase();
  const qNorm = normalizeLocationName(query);
  const dNorm = normalizeLocationName(districtFilter);
  const sNorm = normalizeLocationName(stateFilter);

  const matchesCity = (entry: CityPincodeEntry) => {
    if (!qRaw) return true;
    const cityLower = entry.city.toLowerCase();
    const cityNorm = normalizeLocationName(entry.city);
    if (cityLower.includes(qRaw) || cityNorm.includes(qNorm) || entry.pincode.startsWith(qRaw)) {
      return true;
    }
    return (entry.aliases || []).some(
      (al) => al.toLowerCase().includes(qRaw) || normalizeLocationName(al).includes(qNorm)
    );
  };

  let pool = CITY_PINCODE_DIRECTORY.filter(matchesCity);

  if (dNorm) {
    const distPool = pool.filter((c) => normalizeLocationName(c.district) === dNorm);
    if (distPool.length > 0 || !qRaw) {
      pool = distPool;
    }
  } else if (sNorm) {
    const statePool = pool.filter((c) => normalizeLocationName(c.state) === sNorm);
    if (statePool.length > 0) {
      pool = statePool;
    }
  }

  return pool
    .slice()
    .sort((a, b) => {
      if (qNorm) {
        const aNorm = normalizeLocationName(a.city);
        const bNorm = normalizeLocationName(b.city);
        const aRank = aNorm === qNorm ? 0 : aNorm.startsWith(qNorm) ? 1 : 2;
        const bRank = bNorm === qNorm ? 0 : bNorm.startsWith(qNorm) ? 1 : 2;
        if (aRank !== bRank) return aRank - bRank;
      }
      return a.city.localeCompare(b.city);
    })
    .map((c) => ({ city: c.city, district: c.district, state: c.state, pincode: c.pincode }));
};

const buildCityEntryMatches = (cityNorm: string): CityPincodeEntry[] => {
  if (!cityNorm) return [];
  return CITY_PINCODE_DIRECTORY.filter((entry) => {
    if (normalizeLocationName(entry.city) === cityNorm) return true;
    return (entry.aliases || []).some((al) => normalizeLocationName(al) === cityNorm);
  });
};

const pickBestStateMatch = <T extends { state: string }>(items: T[], stateNorm: string): T => {
  if (!stateNorm || items.length <= 1) return items[0];
  return items.find((item) => normalizeLocationName(item.state) === stateNorm) || items[0];
};

/**
 * Synchronous forward resolver: City + District + State -> PIN Code (0ms).
 * Returns null for unknown cities unless `preferDistrictFallback` is explicitly true.
 */
export const resolvePincodeByLocationSync = (params: {
  city?: string;
  district?: string;
  state?: string;
  preferDistrictFallback?: boolean;
}): LocationPincodeResult | null => {
  const cityNorm = normalizeLocationName(params.city || '');
  const distNorm = normalizeLocationName(params.district || '');
  const stateNorm = normalizeLocationName(params.state || '');
  const preferDistrictFallback = Boolean(params.preferDistrictFallback);

  if (cityNorm) {
    const cityMatches = buildCityEntryMatches(cityNorm);
    if (cityMatches.length > 0) {
      if (distNorm) {
        const distFiltered = cityMatches.filter((m) => normalizeLocationName(m.district) === distNorm);
        if (distFiltered.length > 0) {
          const winner = pickBestStateMatch(distFiltered, stateNorm);
          const options = deduplicatePostOfficeOptions([
            {
              name: winner.city,
              pincode: winner.pincode,
              city: winner.city,
              district: winner.district,
              state: winner.state,
            },
            ...getLocalOptionsForDistrict(normalizeLocationName(winner.district)),
          ]);
          return {
            pincode: winner.pincode,
            city: winner.city,
            district: winner.district,
            state: winner.state,
            matchLevel: 'exact_city',
            postOfficeName: winner.city,
            options,
            source: 'local',
          };
        }

        // District didn't match any city entry: if preferDistrictFallback is true, use District HQ
        if (preferDistrictFallback) {
          const hqMatches = DISTRICT_HQ_DIRECTORY.filter((d) => normalizeLocationName(d.district) === distNorm);
          if (hqMatches.length > 0) {
            const hq = pickBestStateMatch(hqMatches, stateNorm);
            return {
              pincode: hq.pincode,
              city: hq.hqCity,
              district: hq.district,
              state: hq.state,
              matchLevel: 'district_hq',
              postOfficeName: `${hq.hqCity} H.O`,
              options: deduplicatePostOfficeOptions(getLocalOptionsForDistrict(distNorm)),
              source: 'local',
            };
          }
        }

        // Unambiguous city (single entry nationwide) overrides stale/mismatched district when editing city
        if (cityMatches.length === 1) {
          const winner = cityMatches[0];
          return {
            pincode: winner.pincode,
            city: winner.city,
            district: winner.district,
            state: winner.state,
            matchLevel: 'exact_city',
            postOfficeName: winner.city,
            options: deduplicatePostOfficeOptions([
              {
                name: winner.city,
                pincode: winner.pincode,
                city: winner.city,
                district: winner.district,
                state: winner.state,
              },
              ...getLocalOptionsForDistrict(normalizeLocationName(winner.district)),
            ]),
            source: 'local',
          };
        }

        // Ambiguous city with non-matching district -> let live API resolve
        return null;
      }

      // No district entered yet -> resolve by city (disambiguated by state if needed)
      const winner = pickBestStateMatch(cityMatches, stateNorm);
      const options = deduplicatePostOfficeOptions([
        ...cityMatches.map((m) => ({
          name: `${m.city} (${m.district})`,
          pincode: m.pincode,
          city: m.city,
          district: m.district,
          state: m.state,
        })),
        ...getLocalOptionsForDistrict(normalizeLocationName(winner.district)),
      ]);
      return {
        pincode: winner.pincode,
        city: winner.city,
        district: winner.district,
        state: winner.state,
        matchLevel: 'exact_city',
        postOfficeName: winner.city,
        options,
        source: 'local',
      };
    }

    // City not in local dictionary -> return null unless district fallback explicitly requested
    if (!preferDistrictFallback) {
      return null;
    }
  }

  // District-only lookup or explicit district fallback
  if (distNorm) {
    const hqMatches = DISTRICT_HQ_DIRECTORY.filter((d) => normalizeLocationName(d.district) === distNorm);
    if (hqMatches.length > 0) {
      const hq = pickBestStateMatch(hqMatches, stateNorm);
      return {
        pincode: hq.pincode,
        city: hq.hqCity,
        district: hq.district,
        state: hq.state,
        matchLevel: 'district_hq',
        postOfficeName: `${hq.hqCity} H.O`,
        options: deduplicatePostOfficeOptions([
          {
            name: `${hq.hqCity} H.O`,
            pincode: hq.pincode,
            city: hq.hqCity,
            district: hq.district,
            state: hq.state,
            branchType: 'Head Post Office',
          },
          ...getLocalOptionsForDistrict(distNorm),
        ]),
        source: 'local',
      };
    }
  }

  return null;
};

/**
 * Asynchronous forward resolver: City / District / State -> Verified PIN Code.
 * Combines instant local dictionary, live India Post API (/postoffice/{name}),
 * OpenStreetMap Nominatim fallback, and verified District HQ fallback.
 */
export const fetchPincodeByLocation = async (params: {
  city?: string;
  district?: string;
  state?: string;
  signal?: AbortSignal;
  timeoutMs?: number;
}): Promise<LocationPincodeResult | null> => {
  const cleanCity = (params.city || '').trim();
  const cleanDistrict = (params.district || '').trim();
  const cleanState = (params.state || '').trim();
  const cityNorm = normalizeLocationName(cleanCity);
  const distNorm = normalizeLocationName(cleanDistrict);
  const stateNorm = normalizeLocationName(cleanState);

  if (!cityNorm && !distNorm) return null;

  const cacheKey = `${cityNorm}|${distNorm}|${stateNorm}`;
  const cached = locationCache.get(cacheKey);
  if (cached) return cached;

  const localExact = resolvePincodeByLocationSync({
    city: cleanCity,
    district: cleanDistrict,
    state: cleanState,
    preferDistrictFallback: false,
  });

  const apiSearchTerm =
    cleanCity.length >= 3
      ? expandQueryAlias(cleanCity)
      : cleanDistrict.length >= 3
        ? expandQueryAlias(cleanDistrict)
        : '';

  if (!apiSearchTerm) {
    return localExact || resolvePincodeByLocationSync({ district: cleanDistrict, state: cleanState, preferDistrictFallback: true });
  }

  const targetCityNorm = cityNorm || normalizeLocationName(apiSearchTerm);
  const targetPhonetic = phoneticLocationKey(targetCityNorm || apiSearchTerm);
  const queriedTerms = new Set<string>();

  const queryIndiaPostScored = async (
    searchTerm: string,
    isStem: boolean,
    timeoutMs: number
  ): Promise<{ result?: LocationPincodeResult; networkError?: boolean; aborted?: boolean }> => {
    const cleanTerm = searchTerm.trim();
    if (!cleanTerm) return {};
    queriedTerms.add(cleanTerm.toLowerCase());

    const { signal, cleanup } = createTimedAbort(timeoutMs, params.signal);
    try {
      const res = await fetch(`https://api.postalpincode.in/postoffice/${encodeURIComponent(cleanTerm)}`, {
        signal,
      });
      cleanup();

      if (params.signal?.aborted) return { aborted: true };
      if (!res.ok) return {};

      const json = await res.json();
      if (!Array.isArray(json) || json.length === 0 || json[0].Status !== 'Success' || !Array.isArray(json[0].PostOffice)) {
        return {};
      }

      const validOffices = json[0].PostOffice.filter(
        (o: any) => o && /^\d{6}$/.test(String(o.Pincode || '').trim())
      );
      if (validOffices.length === 0) return {};

      let candidates = validOffices;
      if (distNorm) {
        const distMatched = validOffices.filter(
          (o: any) => normalizeLocationName(o.District || '') === distNorm
        );
        if (distMatched.length > 0) {
          candidates = distMatched;
        }
      }

      const scored = candidates
        .map((o: any) => {
          const rawName = String(o.Name || '').trim();
          const cleanName = stripPostOfficeSuffix(rawName);
          const nameNorm = normalizeLocationName(cleanName);
          const namePhonetic = phoneticLocationKey(cleanName);
          const blockRaw = o.Block && o.Block !== 'NA' ? String(o.Block) : '';
          const blockNorm = normalizeLocationName(blockRaw);
          const blockPhonetic = phoneticLocationKey(blockRaw);
          const oDistNorm = normalizeLocationName(o.District || '');
          const oStateNorm = normalizeLocationName(o.State || '');

          let cityMatchScore = 0;
          if (targetCityNorm) {
            if (nameNorm === targetCityNorm) cityMatchScore += 140;
            else if (targetPhonetic && namePhonetic === targetPhonetic) cityMatchScore += 125;
            else if (nameNorm.startsWith(targetCityNorm)) cityMatchScore += 70;
            else if (targetPhonetic && namePhonetic && namePhonetic.startsWith(targetPhonetic)) cityMatchScore += 60;
            else if (nameNorm.includes(targetCityNorm)) cityMatchScore += 35;
            else if (targetPhonetic && namePhonetic && targetPhonetic.includes(namePhonetic) && namePhonetic.length >= 4) cityMatchScore += 30;
            else if (targetPhonetic && namePhonetic && levenshteinDistance(namePhonetic, targetPhonetic) <= 2) cityMatchScore += 95;
            if (blockNorm && blockNorm === targetCityNorm) cityMatchScore += 45;
            else if (targetPhonetic && blockPhonetic && blockPhonetic === targetPhonetic) cityMatchScore += 35;
          }

          let score = cityMatchScore;
          if (distNorm && oDistNorm === distNorm) score += 100;
          if (stateNorm && oStateNorm === stateNorm) score += 25;
          score += getBranchTypeScore(o.BranchType);
          score += getDeliveryScore(o.DeliveryStatus);

          return {
            raw: o,
            cityMatchScore,
            score,
            option: {
              name: rawName || cleanName,
              pincode: String(o.Pincode).trim(),
              city: cleanName || cleanCity || String(o.District || '').trim(),
              district: String(o.District || cleanDistrict || '').trim(),
              state: String(o.State || cleanState || 'Tamil Nadu').trim(),
              branchType: o.BranchType ? String(o.BranchType) : undefined,
              deliveryStatus: o.DeliveryStatus ? String(o.DeliveryStatus) : undefined,
            } as PostOfficeOption,
          };
        })
        .filter((item: { cityMatchScore: number }) => (!isStem || item.cityMatchScore >= 60))
        .sort((a: { score: number; option: PostOfficeOption }, b: { score: number; option: PostOfficeOption }) => {
          if (b.score !== a.score) return b.score - a.score;
          return Number(a.option.pincode) - Number(b.option.pincode);
        });

      if (scored.length === 0) return {};

      const best = scored[0].option;
      const apiOptions = scored.map((s: { option: PostOfficeOption }) => s.option);

      const districtFallback =
        !cleanCity && distNorm
          ? resolvePincodeByLocationSync({ district: cleanDistrict, state: cleanState, preferDistrictFallback: true })
          : null;

      let result: LocationPincodeResult | undefined;
      if (localExact) {
        const localPinInApi = apiOptions.find((o: PostOfficeOption) => o.pincode === localExact.pincode);
        const primaryOption: PostOfficeOption = localPinInApi || {
          name: localExact.postOfficeName || localExact.city,
          pincode: localExact.pincode,
          city: localExact.city,
          district: localExact.district,
          state: localExact.state,
        };
        result = {
          pincode: localExact.pincode,
          city: localExact.city,
          district: localExact.district,
          state: localExact.state,
          matchLevel: 'exact_city',
          postOfficeName: localPinInApi?.name || localExact.postOfficeName,
          options: deduplicatePostOfficeOptions([primaryOption, ...apiOptions, ...localExact.options], 12),
          source: 'api',
        };
      } else if (districtFallback) {
        const primaryOption: PostOfficeOption = {
          name: districtFallback.postOfficeName || best.name,
          pincode: districtFallback.pincode,
          city: districtFallback.city,
          district: districtFallback.district,
          state: districtFallback.state,
          branchType: 'Head Post Office',
        };
        result = {
          pincode: districtFallback.pincode,
          city: districtFallback.city,
          district: districtFallback.district,
          state: districtFallback.state,
          matchLevel: 'api_district',
          postOfficeName: districtFallback.postOfficeName || best.name,
          options: deduplicatePostOfficeOptions([primaryOption, ...apiOptions, ...districtFallback.options], 12),
          source: 'api',
        };
      } else {
        const matchesEnteredDistrict = !distNorm || normalizeLocationName(best.district) === distNorm;
        if (matchesEnteredDistrict || !cleanCity) {
          result = {
            pincode: best.pincode,
            city: cleanCity ? best.city : best.district,
            district: best.district || cleanDistrict,
            state: best.state || cleanState || 'Tamil Nadu',
            matchLevel: cleanCity ? 'api_exact' : 'api_district',
            postOfficeName: best.name,
            options: deduplicatePostOfficeOptions(apiOptions, 12),
            source: 'api',
          };
        }
      }

      return { result };
    } catch {
      cleanup();
      if (params.signal?.aborted) return { aborted: true };
      return { networkError: true };
    }
  };

  const searchVariants = buildIndiaPostSearchVariants(apiSearchTerm);
  for (const variant of searchVariants) {
    const attempt = await queryIndiaPostScored(variant.query, variant.isStem, params.timeoutMs ?? 6000);
    if (attempt.aborted) return null;
    if (attempt.result) {
      if (locationCache.size > 500) locationCache.clear();
      locationCache.set(cacheKey, attempt.result);
      return attempt.result;
    }
    if (attempt.networkError) break;
  }

  // Fallback 1: verified local exact city match
  if (localExact) {
    if (locationCache.size > 500) locationCache.clear();
    locationCache.set(cacheKey, localExact);
    return localExact;
  }

  // Fallback 2: OpenStreetMap Nominatim for towns/villages (prefer canonical place -> India Post verification first)
  if (cleanCity.length >= 3 && !params.signal?.aborted) {
    const nomAbort = createTimedAbort(params.timeoutMs ?? 5000, params.signal);
    try {
      const qParts = [expandQueryAlias(cleanCity), cleanDistrict, cleanState, 'India'].filter(Boolean).join(', ');
      const nomRes = await fetch(
        `https://nominatim.openstreetmap.org/search?format=json&addressdetails=1&countrycodes=in&limit=5&q=${encodeURIComponent(qParts)}`,
        {
          headers: { 'Accept-Language': 'en' },
          signal: nomAbort.signal,
        }
      );
      nomAbort.cleanup();
      if (params.signal?.aborted) return null;

      if (nomRes.ok) {
        const nomJson = await nomRes.json();
        if (Array.isArray(nomJson) && nomJson.length > 0) {
          const scoredNom = nomJson
            .map((item: any) => {
              const addr = item?.address;
              const rawPin = String(addr?.postcode || '').replace(/\D/g, '');
              const nomDistRaw = String(addr?.state_district || addr?.county || '').replace(/\s+District$/i, '').trim();
              const nomDistNorm = normalizeLocationName(nomDistRaw);
              if (distNorm && nomDistNorm && nomDistNorm !== distNorm) return null;

              const nomState = String(addr?.state || cleanState || 'Tamil Nadu').trim();
              const nomStateNorm = normalizeLocationName(nomState);
              const nomPlace = String(
                addr?.village || addr?.town || addr?.city || addr?.hamlet || addr?.suburb || item?.name || ''
              ).trim();
              const nomPlaceNorm = normalizeLocationName(nomPlace);
              const nomPlacePhonetic = phoneticLocationKey(nomPlace);

              let placeScore = 0;
              if (nomPlaceNorm && targetCityNorm) {
                if (nomPlaceNorm === targetCityNorm) placeScore += 120;
                else if (targetPhonetic && nomPlacePhonetic === targetPhonetic) placeScore += 105;
                else if (nomPlaceNorm.startsWith(targetCityNorm) || targetCityNorm.startsWith(nomPlaceNorm)) placeScore += 60;
                else if (targetPhonetic && nomPlacePhonetic && levenshteinDistance(nomPlacePhonetic, targetPhonetic) <= 2) placeScore += 80;
                else if (nomPlaceNorm.includes(targetCityNorm)) placeScore += 30;
              }

              const addressType = String(item?.addresstype || item?.type || '').toLowerCase();
              const isLocalityNode = ['village', 'town', 'city', 'suburb', 'hamlet', 'municipality'].includes(addressType) ||
                Boolean(addr?.village || addr?.town || addr?.city || addr?.hamlet);

              let totalScore = placeScore;
              if (stateNorm && nomStateNorm) {
                totalScore += nomStateNorm === stateNorm ? 45 : -45;
              }
              if (distNorm && nomDistNorm === distNorm) totalScore += 40;
              if (isLocalityNode) totalScore += 25;

              return {
                rawPin,
                nomPlace,
                nomDistrict: nomDistRaw || cleanDistrict || nomPlace || cleanCity,
                nomState,
                placeScore,
                isLocalityNode,
                totalScore,
              };
            })
            .filter((entry): entry is NonNullable<typeof entry> => entry !== null)
            .sort((a, b) => b.totalScore - a.totalScore);

          // Step 2a: If Nominatim gave us a canonical village/town spelling not yet tried on India Post,
          // resolve via India Post first so we get the official India Post PIN instead of stale OSM postcodes.
          for (const candidate of scoredNom.slice(0, 2)) {
            if (candidate.nomPlace.length >= 3 && !queriedTerms.has(candidate.nomPlace.toLowerCase())) {
              const apiFromNom = await queryIndiaPostScored(candidate.nomPlace, false, params.timeoutMs ?? 4000);
              if (apiFromNom.aborted) return null;
              if (apiFromNom.result) {
                if (locationCache.size > 500) locationCache.clear();
                locationCache.set(cacheKey, apiFromNom.result);
                return apiFromNom.result;
              }
              if (apiFromNom.networkError) break;
            }
          }

          // Step 2b: Fall back to highest-scored Nominatim result with valid 6-digit postcode & place match
          const bestNom = scoredNom.find(
            (c) => c.rawPin.length === 6 && (c.placeScore > 0 || c.isLocalityNode)
          );
          if (bestNom) {
            const nomCity = bestNom.nomPlace || cleanCity;
            const nomResult: LocationPincodeResult = {
              pincode: bestNom.rawPin,
              city: nomCity,
              district: bestNom.nomDistrict,
              state: bestNom.nomState,
              matchLevel: 'nominatim',
              postOfficeName: nomCity,
              options: [
                {
                  name: nomCity,
                  pincode: bestNom.rawPin,
                  city: nomCity,
                  district: bestNom.nomDistrict,
                  state: bestNom.nomState,
                },
              ],
              source: 'nominatim',
            };
            if (locationCache.size > 500) locationCache.clear();
            locationCache.set(cacheKey, nomResult);
            return nomResult;
          }
        }
      }
    } catch {
      nomAbort.cleanup();
      if (params.signal?.aborted) return null;
    }
  }

  // Fallback 3: Verified District HQ PIN
  if (distNorm) {
    const distFallback = resolvePincodeByLocationSync({
      district: cleanDistrict,
      state: cleanState,
      preferDistrictFallback: true,
    });
    if (distFallback) {
      if (locationCache.size > 500) locationCache.clear();
      locationCache.set(cacheKey, distFallback);
      return distFallback;
    }
  }

  return null;
};
