// Shared numeric input & empty-display helpers so controlled inputs
// support immediate text deletion without snapping back to "0"
// and empty fields/cards stay genuinely blank instead of showing "0".

/**
 * Parses an `<input>` string value for numeric state (`number | ''`).
 * Preserves `''` when the user clears/deletes all digits.
 */
export function parseEditableNumber(raw: string): number | '' {
  if (raw.trim() === '') return '';
  const parsed = Number(raw);
  return Number.isFinite(parsed) ? parsed : '';
}

/**
 * Parses an integer input value (`number | ''`), preserving `''` when cleared.
 */
export function parseEditableInt(raw: string): number | '' {
  if (raw.trim() === '') return '';
  const parsed = parseInt(raw, 10);
  return Number.isFinite(parsed) ? parsed : '';
}

/**
 * Converts `number | '' | null | undefined` to a safe finite number (default `0`) for calculations/submit.
 */
export function toNumericValue(val: number | string | null | undefined, fallback = 0): number {
  if (val === '' || val === null || val === undefined) return fallback;
  const num = typeof val === 'number' ? val : Number(val);
  return Number.isFinite(num) ? num : fallback;
}

/**
 * Converts an optional or zero-initialized numeric record value into an editable input state,
 * keeping unset/zero empty so fields don't pre-fill unnecessary "0"s.
 */
export function toOptionalInputNumber(val: number | string | null | undefined): number | '' {
  if (val === '' || val === null || val === undefined) return '';
  const num = typeof val === 'number' ? val : Number(val);
  if (!Number.isFinite(num) || num === 0) return '';
  return num;
}

/**
 * Formats an integer input value for display inside `<input value={...}>` without flashing `NaN` or `0` on empty state.
 */
export function formatNumberInputValue(val: number | string | null | undefined): string | number {
  if (val === '' || val === null || val === undefined) return '';
  if (typeof val === 'number' && !Number.isFinite(val)) return '';
  return val;
}
