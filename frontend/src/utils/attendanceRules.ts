// ──────────────────────────────────────────────────
// Golden Leaf Finance — Attendance Rules & Late-Punch Evaluation
// Enforces institutional 9:30 AM cutoff: late punches record exact
// time & GPS for audit while resolving display status to 'Absent'.
// ──────────────────────────────────────────────────

export const ON_TIME_CUTOFF_HOUR = 9;
export const ON_TIME_CUTOFF_MINUTE = 30;

/**
 * Extracts local 24-hour `{ hour, minute }` from either a formatted time string
 * (e.g. "09:30 AM", "03:45 PM", "14:20") or an ISO timestamp.
 */
export function parsePunchHourMinute(
  punchTimeISO?: string | null,
  customTimeStr?: string | null
): { hour: number; minute: number } | null {
  const parseStringTime = (raw: string): { hour: number; minute: number } | null => {
    const match = /^\s*(\d{1,2}):(\d{2})(?::\d{2})?\s*(AM|PM)?\s*$/i.exec(raw);
    if (!match) return null;
    let hour = parseInt(match[1], 10);
    const minute = parseInt(match[2], 10);
    const meridiem = match[3]?.toUpperCase();

    if (Number.isNaN(hour) || Number.isNaN(minute) || minute < 0 || minute > 59) {
      return null;
    }

    if (meridiem) {
      if (hour < 1 || hour > 12) return null;
      if (meridiem === 'AM') {
        hour = hour === 12 ? 0 : hour;
      } else if (meridiem === 'PM') {
        hour = hour === 12 ? 12 : hour + 12;
      }
    } else if (hour < 0 || hour > 23) {
      return null;
    }

    return { hour, minute };
  };

  if (customTimeStr && customTimeStr.trim()) {
    const parsedCustom = parseStringTime(customTimeStr);
    if (parsedCustom) return parsedCustom;
  }

  if (punchTimeISO && punchTimeISO.trim()) {
    const parsedTimeOnly = parseStringTime(punchTimeISO);
    if (parsedTimeOnly) return parsedTimeOnly;

    const d = new Date(punchTimeISO);
    if (!Number.isNaN(d.getTime())) {
      return { hour: d.getHours(), minute: d.getMinutes() };
    }
  }

  return null;
}

/**
 * Returns `true` when the punch time is strictly after 09:30 AM local time.
 */
export function isLatePunchTime(
  punchTimeISO?: string | null,
  customTimeStr?: string | null
): boolean {
  const parsed = parsePunchHourMinute(punchTimeISO, customTimeStr);
  if (!parsed) return false;
  return (
    parsed.hour > ON_TIME_CUTOFF_HOUR ||
    (parsed.hour === ON_TIME_CUTOFF_HOUR && parsed.minute > ON_TIME_CUTOFF_MINUTE)
  );
}

/**
 * Resolves unified storage & display attendance statuses for a punch:
 * - On-time (<= 09:30 AM) within geofence -> Present
 * - Late punch (> 09:30 AM) -> Absent (`isLatePunch: true`)
 * - Outside geofence or explicit absent -> Absent
 */
export function resolveAttendanceStatusForPunch(opts: {
  punchTimeISO?: string | null;
  customTimeStr?: string | null;
  withinGeofence?: boolean;
  existingStatus?: string | null;
  isLatePunch?: boolean;
}): {
  gpsStatus: 'present' | 'absent' | 'outside_location';
  displayStatus: 'Present' | 'Absent';
  isLatePunch: boolean;
} {
  const existingNorm = (opts.existingStatus || '').trim().toLowerCase();
  const isLatePunch =
    opts.isLatePunch === true ||
    existingNorm === 'late' ||
    isLatePunchTime(opts.punchTimeISO, opts.customTimeStr);

  if (opts.withinGeofence === false || existingNorm === 'outside_location') {
    return {
      gpsStatus: 'outside_location',
      displayStatus: 'Absent',
      isLatePunch,
    };
  }

  if (isLatePunch || existingNorm === 'absent') {
    return {
      gpsStatus: 'absent',
      displayStatus: 'Absent',
      isLatePunch,
    };
  }

  return {
    gpsStatus: 'present',
    displayStatus: 'Present',
    isLatePunch: false,
  };
}
