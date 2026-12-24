// ──────────────────────────────────────────────────
// Golden Leaf Finance — Investment & Deposit Tenure Display Formatter
// Formats tenures as clean Years / Months (no redundant "Year(s)" or equivalent months)
// Preserves all underlying numeric fields and calculations untouched.
// ──────────────────────────────────────────────────

/**
 * Formats a total month count cleanly into Years and remaining Months.
 * Examples:
 * - 60 -> "5 Years"
 * - 36 -> "3 Years"
 * - 24 -> "2 Years"
 * - 12 -> "1 Year"
 * - 22 -> "1 Year 10 Months"
 * - 18 -> "1 Year 6 Months"
 * - 6  -> "6 Months"
 * - 1  -> "1 Month"
 */
export function formatTenureFromMonths(totalMonths: number): string {
  const safeTotal = Math.max(0, Math.round(Number(totalMonths) || 0));
  if (safeTotal === 0) return '0 Months';

  const years = Math.floor(safeTotal / 12);
  const months = safeTotal % 12;

  const parts: string[] = [];
  if (years > 0) {
    parts.push(`${years} ${years === 1 ? 'Year' : 'Years'}`);
  }
  if (months > 0) {
    parts.push(`${months} ${months === 1 ? 'Month' : 'Months'}`);
  }
  return parts.join(' ');
}

/**
 * Formats Investor Capital tenure where `tenureMonths` represents total months
 * (e.g. 60 for 5 Years, 22 for 1 Year 10 Months, 6 for 6 Months).
 * Falls back to `tenureYears * 12` when `tenureMonths` is absent or <= 0.
 */
export function formatInvestorTenure(
  tenureMonths?: number | null,
  tenureYears?: number | null
): string {
  const m = Number(tenureMonths);
  if (Number.isFinite(m) && m > 0) {
    return formatTenureFromMonths(m);
  }
  const y = Number(tenureYears);
  if (Number.isFinite(y) && y > 0) {
    return formatTenureFromMonths(y * 12);
  }
  return formatTenureFromMonths(12);
}

/**
 * Formats Fixed Deposit (FD) additive tenure components (`tenureYears`, `tenureMonths`, `tenureDays`).
 * Normalizes any month totals >= 12 cleanly into years + remainder months,
 * never appends redundant equivalent months/days when years or months are present,
 * and preserves day counts for day-only / mixed-day deposits (e.g. 180 Days).
 */
export function formatFDTenure(input: {
  tenureYears?: number | null;
  tenureMonths?: number | null;
  tenureDays?: number | null;
  totalDays?: number | null;
}): string {
  const years = Math.max(0, Math.round(Number(input.tenureYears) || 0));
  const months = Math.max(0, Math.round(Number(input.tenureMonths) || 0));
  const days = Math.max(0, Math.round(Number(input.tenureDays) || 0));
  const totalDays = Math.max(0, Math.round(Number(input.totalDays) || 0));

  const totalMonths = years * 12 + months;
  const parts: string[] = [];

  if (totalMonths > 0) {
    parts.push(formatTenureFromMonths(totalMonths));
    if (days > 0) {
      parts.push(`${days} ${days === 1 ? 'Day' : 'Days'}`);
    }
    return parts.join(' ');
  }

  const fallbackDays = days > 0 ? days : totalDays;
  if (fallbackDays > 0) {
    return `${fallbackDays} ${fallbackDays === 1 ? 'Day' : 'Days'}`;
  }

  return '0 Days';
}
