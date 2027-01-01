// ──────────────────────────────────────────────────
// Golden Leaf Finance — Platform-Wide Document Language Helpers
// Bilingual (English & Tamil) formatting + Indian Rupee Tamil word converter
// ──────────────────────────────────────────────────

export type AppDocLanguage = 'en' | 'ta';

const TA_UNITS = [
  '',
  'ஒன்று',
  'இரண்டு',
  'மூன்று',
  'நான்கு',
  'ஐந்து',
  'ஆறு',
  'ஏழு',
  'எட்டு',
  'ஒன்பது',
  'பத்து',
  'பதினொன்று',
  'பன்னிரண்டு',
  'பதிமூன்று',
  'பதினான்கு',
  'பதினைந்து',
  'பதினாறு',
  'பதினேழு',
  'பதினெட்டு',
  'பத்தொன்பது',
];

const TA_TENS = ['', '', 'இருபது', 'முப்பது', 'நாற்பது', 'ஐம்பது', 'அறுபது', 'எழுபது', 'எண்பது', 'தொண்ணூறு'];
const TA_TENS_JOIN = ['', '', 'இருபத்து', 'முப்பத்து', 'நாற்பத்து', 'ஐம்பத்து', 'அறுபத்து', 'எழுபத்து', 'எண்பத்து', 'தொண்ணூற்று'];

const TA_HUNDREDS = [
  '',
  'நூறு',
  'இருநூறு',
  'முந்நூறு',
  'நானூறு',
  'ஐந்நூறு',
  'அறுநூறு',
  'எழுநூறு',
  'எண்ணூறு',
  'தொள்ளாயிரம்',
];

const TA_HUNDREDS_JOIN = [
  '',
  'நூற்று',
  'இருநூற்று',
  'முந்நூற்று',
  'நானூற்று',
  'ஐந்நூற்று',
  'அறுநூற்று',
  'எழுநூற்று',
  'எண்ணூற்று',
  'தொள்ளாயிரத்து',
];

function twoDigitsTa(n: number): string {
  if (n <= 0) return '';
  if (n < 20) return TA_UNITS[n];
  const t = Math.floor(n / 10);
  const u = n % 10;
  return u === 0 ? TA_TENS[t] : `${TA_TENS_JOIN[t]} ${TA_UNITS[u]}`;
}

function threeDigitsTa(n: number): string {
  if (n <= 0) return '';
  const h = Math.floor(n / 100);
  const rem = n % 100;
  if (h === 0) return twoDigitsTa(rem);
  if (rem === 0) return TA_HUNDREDS[h];
  return `${TA_HUNDREDS_JOIN[h]} ${twoDigitsTa(rem)}`;
}

/**
 * Converts an integer INR amount into clean, formal Tamil words using the Indian
 * numbering system (கோடி, இலட்சம், ஆயிரம், நூறு).
 */
export function numberToWordsTa(num: number): string {
  if (!Number.isFinite(num) || num < 0) return '';
  let n = Math.floor(num);
  if (n === 0) return 'பூஜ்ஜியம்';

  const parts: string[] = [];

  const crore = Math.floor(n / 10000000);
  n %= 10000000;
  const lakh = Math.floor(n / 100000);
  n %= 100000;
  const thousand = Math.floor(n / 1000);
  n %= 1000;

  if (crore > 0) parts.push(`${twoDigitsTa(crore)} கோடி`);
  if (lakh > 0) parts.push(`${twoDigitsTa(lakh)} இலட்சம்`);
  if (thousand > 0) parts.push(`${twoDigitsTa(thousand)} ஆயிரம்`);
  if (n > 0) parts.push(threeDigitsTa(n));

  return parts.join(' ').trim();
}

export function translatePayoutFreq(freq: string | undefined, lang: AppDocLanguage): string {
  if (lang === 'en') return freq || 'Monthly';
  switch ((freq || 'Monthly').trim()) {
    case 'Cumulative':
    case 'At Maturity':
      return 'முதிர்வுத் தொகை (Cumulative)';
    case 'Quarterly':
      return 'காலாண்டு (Quarterly)';
    case 'Half-Yearly':
      return 'அரையாண்டு (Half-Yearly)';
    case 'Yearly':
      return 'ஆண்டு (Yearly)';
    case 'Weekly':
      return 'வாராந்திரம் (Weekly)';
    case 'Monthly':
    default:
      return 'மாதாந்திரம் (Monthly)';
  }
}

export function translateInvestorCategory(category: string | undefined, lang: AppDocLanguage): string {
  if (lang === 'en') return category || 'Individual';
  switch ((category || '').trim()) {
    case 'Company Director':
      return 'நிறுவன இயக்குநர் (Company Director)';
    case 'Promoter':
      return 'நிறுவன ஊக்குவிப்பாளர் (Promoter)';
    case 'Shareholder':
      return 'பங்குதாரர் (Shareholder)';
    case 'Partnership Firm':
      return 'கூட்டாண்மை நிறுவனம் (Partnership Firm)';
    case 'HUF':
      return 'கூட்டுக் குடும்பம் (HUF)';
    case 'Senior Citizen':
      return 'மூத்த குடிமகன் (Senior Citizen)';
    default:
      return 'தனிநபர் (Individual)';
  }
}

export function translateTenureDisplay(tenure: string | undefined, lang: AppDocLanguage): string {
  if (lang === 'en' || !tenure) return tenure || '';
  return tenure
    .replace(/\bYears?\b/gi, 'ஆண்டு')
    .replace(/\bMonths?\b/gi, 'மாதங்கள்')
    .replace(/\bWeeks?\b/gi, 'வாரங்கள்')
    .replace(/\bDays?\b/gi, 'நாட்கள்');
}

export function translateHoldingPattern(pattern: string | undefined, lang: AppDocLanguage): string {
  if (lang === 'en') return pattern || 'Single Holder';
  switch ((pattern || '').trim()) {
    case 'Joint (Either or Survivor)':
    case 'Joint':
      return 'கூட்டு கணக்கு (Joint Holder)';
    default:
      return 'தனிநபர் கணக்கு (Single Holder)';
  }
}

export function translateRelationship(rel: string | undefined, lang: AppDocLanguage): string {
  if (lang === 'en' || !rel) return rel || '';
  switch (rel.trim().toLowerCase()) {
    case 'spouse':
    case 'wife':
      return 'மனைவி / கணவர்';
    case 'husband':
      return 'கணவர்';
    case 'father':
      return 'தந்தை';
    case 'mother':
      return 'தாய்';
    case 'son':
      return 'மகன்';
    case 'daughter':
      return 'மகள்';
    case 'brother':
      return 'சகோதரர்';
    case 'sister':
      return 'சகோதரி';
    default:
      return rel;
  }
}
