// ──────────────────────────────────────────────────
// Golden Leaf Finance — Salary Currency Input Helpers
// Pure sanitization & string/number conversion so currency inputs
// let admins cleanly delete "0", avoid leading-zero artifacts, and
// compute live breakdowns safely.
// ──────────────────────────────────────────────────

export const SALARY_AMOUNT_FIELDS = [
  'baseMonthly',
  'hraMonthly',
  'specialAllowance',
  'variablePayMonthly',
  'pfEmployeeMonthly',
  'esiEmployeeMonthly',
  'ptMonthly',
  'tdsMonthly',
] as const;

export type SalaryAmountFieldKey = (typeof SALARY_AMOUNT_FIELDS)[number];
export type SalaryAmountFormStrings = Record<SalaryAmountFieldKey, string>;
export type SalaryAmountFormNumbers = Record<SalaryAmountFieldKey, number>;

/**
 * Sanitizes raw text entered or pasted into a rupee salary input:
 * - Preserves empty string "" so Backspace cleanly clears "0"
 * - Strips non-digit characters (spaces, commas, ₹, signs, letters)
 * - Strips leading zeros before another digit ("05" -> "5", "00" -> "0")
 */
export function sanitizeSalaryInput(raw: string): string {
  if (!raw || !raw.trim()) return '';
  const digitsOnly = raw.replace(/\D/g, '');
  if (!digitsOnly) return '';
  return digitsOnly.replace(/^0+(?=\d)/, '');
}

/**
 * Converts a string/number salary field into a finite non-negative integer.
 */
export function parseSalaryAmount(val: string | number | null | undefined): number {
  if (typeof val === 'number') {
    return Number.isFinite(val) && val > 0 ? Math.floor(val) : 0;
  }
  if (!val) return 0;
  const cleaned = sanitizeSalaryInput(String(val));
  if (!cleaned) return 0;
  const parsed = Number(cleaned);
  return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : 0;
}

/**
 * Converts numeric compensation fields into editable string fields for modal forms.
 */
export function toSalaryStringFields(
  src: Partial<SalaryAmountFormNumbers>
): SalaryAmountFormStrings {
  const result = {} as SalaryAmountFormStrings;
  for (const key of SALARY_AMOUNT_FIELDS) {
    const num = src[key];
    result[key] = typeof num === 'number' && Number.isFinite(num) && num > 0 ? String(num) : '';
  }
  return result;
}

/**
 * Converts editable string salary fields back into non-negative numeric values
 * for live breakdown previews and persistence.
 */
export function toSalaryNumericFields(src: SalaryAmountFormStrings): SalaryAmountFormNumbers {
  const result = {} as SalaryAmountFormNumbers;
  for (const key of SALARY_AMOUNT_FIELDS) {
    result[key] = parseSalaryAmount(src[key]);
  }
  return result;
}
