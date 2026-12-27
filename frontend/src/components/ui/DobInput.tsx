// ──────────────────────────────────────────────────
// Golden Leaf Finance — Normal DOB Input Component
// Allows standard text typing (DD-MM-YYYY) without native date-picker
// blue highlight segments or year-editing glitches, with optional calendar picker.
// ──────────────────────────────────────────────────

import React, { useState, useEffect, useRef, forwardRef } from 'react';
import { clsx } from 'clsx';
import { Calendar, AlertCircle, ChevronLeft, ChevronRight } from 'lucide-react';
import {
  parseDobToDate,
  calculateAge,
  formatToStandardDob,
} from '../../utils/dateUtils';

export interface DobInputProps
  extends Omit<React.InputHTMLAttributes<HTMLInputElement>, 'onChange' | 'value'> {
  label?: string;
  error?: string;
  hint?: string;
  value?: string;
  onChange?: (e: { target: { name: string; value: string } }) => void;
  onAgeCalculated?: (age: number) => void;
  containerClassName?: string;
  showCalendarPicker?: boolean;
}

export const DobInput = forwardRef<HTMLInputElement, DobInputProps>(
  (
    {
      label,
      error,
      hint,
      value = '',
      onChange,
      onAgeCalculated,
      containerClassName,
      className,
      name = 'dob',
      id,
      placeholder = 'DD-MM-YYYY',
      showCalendarPicker = true,
      disabled,
      required,
      ...props
    },
    ref
  ) => {
    const inputId = id || `dob-input-${name}`;
    const containerRef = useRef<HTMLDivElement>(null);
    const isDeletingRef = useRef(false);

    // Format display value to DD-MM-YYYY (e.g. if ISO '1980-01-01' is passed in)
    const [displayVal, setDisplayVal] = useState<string>(() => formatToStandardDob(value));
    const [isCalendarOpen, setIsCalendarOpen] = useState(false);
    const [viewMode, setViewMode] = useState<'days' | 'months' | 'years'>('days');

    const now = new Date();
    const maxYear = now.getFullYear();
    const minYear = 1940;
    const initialParsed = parseDobToDate(value);
    const [viewYear, setViewYear] = useState<number>(() => initialParsed?.getFullYear() || 1995);
    const [viewMonth, setViewMonth] = useState<number>(() => initialParsed?.getMonth() ?? 0);

    // Keep internal display synced with external value changes
    useEffect(() => {
      const formatted = formatToStandardDob(value);
      setDisplayVal(formatted);
      const parsed = parseDobToDate(formatted);
      if (parsed) {
        setViewYear(parsed.getFullYear());
        setViewMonth(parsed.getMonth());
      }
      if (formatted && onAgeCalculated) {
        const age = calculateAge(formatted);
        if (age > 0) {
          onAgeCalculated(age);
        }
      }
    }, [value, onAgeCalculated]);

    // Close calendar popover when clicking outside or pressing Escape
    useEffect(() => {
      if (!isCalendarOpen) return;
      const handleOutside = (ev: MouseEvent) => {
        if (containerRef.current && !containerRef.current.contains(ev.target as Node)) {
          setIsCalendarOpen(false);
        }
      };
      const handleEsc = (ev: KeyboardEvent) => {
        if (ev.key === 'Escape') {
          setIsCalendarOpen(false);
        }
      };
      document.addEventListener('mousedown', handleOutside);
      window.addEventListener('keydown', handleEsc);
      return () => {
        document.removeEventListener('mousedown', handleOutside);
        window.removeEventListener('keydown', handleEsc);
      };
    }, [isCalendarOpen]);

    // Track backspace / delete to prevent unwanted auto-dash insertion during deletion
    const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
      props.onKeyDown?.(e);
      if (e.key === 'Backspace' || e.key === 'Delete') {
        isDeletingRef.current = true;
      } else {
        isDeletingRef.current = false;
      }
    };

    // Handle user typing naturally
    const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
      const raw = e.target.value;
      const cursorPos = e.target.selectionStart || raw.length;

      // Allow only digits, dashes, slashes, and dots
      let cleaned = raw.replace(/[^\d\-/. ]/g, '').slice(0, 10);

      // If user typed 8 digits without separator e.g. 15081975
      if (/^\d{8}$/.test(cleaned)) {
        cleaned = `${cleaned.slice(0, 2)}-${cleaned.slice(2, 4)}-${cleaned.slice(4, 8)}`;
      } else if (!isDeletingRef.current && cursorPos === raw.length) {
        // Only auto-add hyphen when typing forward at the end
        if (/^\d{2}$/.test(cleaned)) {
          cleaned = `${cleaned}-`;
        } else if (/^\d{2}[-/.]\d{2}$/.test(cleaned)) {
          cleaned = `${cleaned.replace(/[/. ]/g, '-')}-`;
        }
      }

      setDisplayVal(cleaned);

      // Trigger external onChange
      onChange?.({
        target: {
          name,
          value: cleaned,
        },
      });

      // Calculate age if valid date
      if (onAgeCalculated) {
        const age = calculateAge(cleaned);
        if (age > 0 && age < 120) {
          onAgeCalculated(age);
        }
      }
    };

    // On blur: format cleanly to DD-MM-YYYY if user typed 8 raw digits or slashes
    const handleBlur = (e: React.FocusEvent<HTMLInputElement>) => {
      props.onBlur?.(e);
      if (!displayVal) return;

      const formatted = formatToStandardDob(displayVal);
      if (formatted && formatted !== displayVal) {
        setDisplayVal(formatted);
        onChange?.({
          target: {
            name,
            value: formatted,
          },
        });
        if (onAgeCalculated) {
          const age = calculateAge(formatted);
          if (age > 0 && age < 120) {
            onAgeCalculated(age);
          }
        }
      }
    };

    // Calendar picker toggle: opens custom React calendar with direct Month & Year selection
    const handleOpenCalendar = () => {
      if (disabled) return;
      setIsCalendarOpen((prev) => {
        const next = !prev;
        if (next) {
          const parsed = parseDobToDate(displayVal);
          if (parsed) {
            setViewYear(parsed.getFullYear());
            setViewMonth(parsed.getMonth());
          }
          setViewMode('days');
        }
        return next;
      });
    };

    const handleSelectDay = (day: number) => {
      const formatted = `${String(day).padStart(2, '0')}-${String(viewMonth + 1).padStart(2, '0')}-${viewYear}`;
      setDisplayVal(formatted);
      setIsCalendarOpen(false);
      setViewMode('days');

      onChange?.({
        target: {
          name,
          value: formatted,
        },
      });

      if (onAgeCalculated) {
        const age = calculateAge(formatted);
        if (age > 0 && age < 120) {
          onAgeCalculated(age);
        }
      }
    };

    const handlePrevMonth = () => {
      if (viewMonth === 0) {
        setViewMonth(11);
        setViewYear((y) => Math.max(minYear, y - 1));
      } else {
        setViewMonth((m) => m - 1);
      }
    };

    const handleNextMonth = () => {
      if (viewMonth === 11) {
        setViewMonth(0);
        setViewYear((y) => Math.min(maxYear, y + 1));
      } else {
        setViewMonth((m) => m + 1);
      }
    };

    const monthNames = [
      'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
      'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
    ];
    const yearOptions = Array.from({ length: maxYear - minYear + 1 }, (_, idx) => maxYear - idx);
    const daysInViewMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    const firstWeekday = new Date(viewYear, viewMonth, 1).getDay();
    const selectedDate = parseDobToDate(displayVal);

    return (
      <div ref={containerRef} className={clsx('flex flex-col gap-1.5', containerClassName)}>
        {label && (
          <label
            htmlFor={inputId}
            className="text-xs font-bold text-[#0B1F3A] uppercase tracking-wider font-body"
          >
            {label}
            {required && <span className="text-red-500 ml-0.5">*</span>}
          </label>
        )}

        <div className="relative flex items-center">
          <input
            ref={ref}
            id={inputId}
            name={name}
            type="text"
            inputMode="numeric"
            placeholder={placeholder}
            maxLength={10}
            value={displayVal}
            onChange={handleInputChange}
            onKeyDown={handleKeyDown}
            onBlur={handleBlur}
            disabled={disabled}
            className={clsx(
              'w-full px-3.5 py-2.5 rounded-xl text-sm font-medium transition-all shadow-sm',
              'bg-white border text-[#0B1F3A] placeholder:text-gray-400',
              'focus:outline-none focus:ring-1',
              showCalendarPicker && 'pr-10',
              error
                ? 'border-red-400 focus:border-red-500 focus:ring-red-200 bg-red-50/20'
                : 'border-gray-200 focus:border-[#D4AF37] focus:ring-[#D4AF37]',
              disabled && 'bg-gray-100 cursor-not-allowed opacity-60',
              className
            )}
            {...props}
          />

          {showCalendarPicker && (
            <div className="absolute right-2.5 top-1/2 -translate-y-1/2 flex items-center">
              <button
                type="button"
                tabIndex={-1}
                onClick={handleOpenCalendar}
                disabled={disabled}
                title="Select date from calendar"
                aria-expanded={isCalendarOpen}
                className="p-1 rounded-md text-gray-400 hover:text-[#0B1F3A] hover:bg-gray-100 transition-colors focus:outline-none cursor-pointer"
              >
                <Calendar size={16} />
              </button>
            </div>
          )}

          {showCalendarPicker && isCalendarOpen && (
            <div className="absolute left-0 sm:left-auto sm:right-0 top-full mt-1.5 z-50 w-72 bg-white border border-slate-200 rounded-2xl shadow-xl p-3 text-xs select-none">
              {/* Calendar Header with clickable Month & Year selectors */}
              <div className="flex items-center justify-between gap-1 pb-2 mb-2 border-b border-slate-100">
                <button
                  type="button"
                  onClick={handlePrevMonth}
                  title="Previous Month"
                  className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-600 cursor-pointer"
                >
                  <ChevronLeft size={14} />
                </button>

                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setViewMode((m) => (m === 'months' ? 'days' : 'months'))}
                    className={clsx(
                      'px-2 py-1 rounded-lg font-bold transition-colors cursor-pointer',
                      viewMode === 'months'
                        ? 'bg-[#0B1F3A] text-[#F5D061]'
                        : 'bg-slate-100 text-[#0B1F3A] hover:bg-slate-200'
                    )}
                  >
                    {monthNames[viewMonth]}
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewMode((m) => (m === 'years' ? 'days' : 'years'))}
                    className={clsx(
                      'px-2 py-1 rounded-lg font-bold font-mono transition-colors cursor-pointer',
                      viewMode === 'years'
                        ? 'bg-[#0B1F3A] text-[#F5D061]'
                        : 'bg-amber-50 border border-amber-200 text-[#8C6808] hover:bg-amber-100'
                    )}
                  >
                    {viewYear} ▾
                  </button>
                </div>

                <button
                  type="button"
                  onClick={handleNextMonth}
                  title="Next Month"
                  className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-600 cursor-pointer"
                >
                  <ChevronRight size={14} />
                </button>
              </div>

              {viewMode === 'years' && (
                <div className="max-h-52 overflow-y-auto grid grid-cols-4 gap-1.5 pr-1">
                  {yearOptions.map((yr) => (
                    <button
                      key={yr}
                      type="button"
                      onClick={() => {
                        setViewYear(yr);
                        setViewMode('months');
                      }}
                      className={clsx(
                        'py-1.5 rounded-lg font-mono font-bold transition-colors cursor-pointer',
                        yr === viewYear
                          ? 'bg-[#0B1F3A] text-[#F5D061]'
                          : 'bg-slate-50 text-[#0B1F3A] hover:bg-amber-50 hover:text-[#8C6808]'
                      )}
                    >
                      {yr}
                    </button>
                  ))}
                </div>
              )}

              {viewMode === 'months' && (
                <div className="grid grid-cols-3 gap-1.5 py-1">
                  {monthNames.map((mName, mIdx) => (
                    <button
                      key={mName}
                      type="button"
                      onClick={() => {
                        setViewMonth(mIdx);
                        setViewMode('days');
                      }}
                      className={clsx(
                        'py-2 rounded-lg font-semibold transition-colors cursor-pointer',
                        mIdx === viewMonth
                          ? 'bg-[#0B1F3A] text-[#F5D061]'
                          : 'bg-slate-50 text-[#0B1F3A] hover:bg-amber-50'
                      )}
                    >
                      {mName}
                    </button>
                  ))}
                </div>
              )}

              {viewMode === 'days' && (
                <>
                  <div className="grid grid-cols-7 gap-1 text-center text-[10px] font-bold text-slate-400 mb-1">
                    {['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'].map((wd) => (
                      <span key={wd} className="py-0.5">{wd}</span>
                    ))}
                  </div>
                  <div className="grid grid-cols-7 gap-1 text-center">
                    {Array.from({ length: firstWeekday }).map((_, emptyIdx) => (
                      <span key={`empty-${emptyIdx}`} />
                    ))}
                    {Array.from({ length: daysInViewMonth }, (_, i) => i + 1).map((day) => {
                      const isSelected =
                        selectedDate &&
                        selectedDate.getFullYear() === viewYear &&
                        selectedDate.getMonth() === viewMonth &&
                        selectedDate.getDate() === day;
                      return (
                        <button
                          key={day}
                          type="button"
                          onClick={() => handleSelectDay(day)}
                          className={clsx(
                            'h-7 rounded-lg font-semibold transition-colors cursor-pointer',
                            isSelected
                              ? 'bg-[#0B1F3A] text-[#F5D061] font-bold'
                              : 'text-[#0B1F3A] hover:bg-amber-50 hover:text-[#8C6808]'
                          )}
                        >
                          {day}
                        </button>
                      );
                    })}
                  </div>
                </>
              )}
            </div>
          )}
        </div>

        {error && (
          <p className="flex items-center gap-1 text-xs text-red-500 font-body">
            <AlertCircle size={12} />
            {error}
          </p>
        )}
        {hint && !error && (
          <p className="text-xs text-gray-500 font-body">
            {hint}
          </p>
        )}
      </div>
    );
  }
);

DobInput.displayName = 'DobInput';
