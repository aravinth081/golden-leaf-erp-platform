// ──────────────────────────────────────────────────
// Golden Leaf Finance — Reusable Bilingual Toggle (English | தமிழ்)
// Placed in document toolbars across Bonds, Sanction Letters, Offer Letters & Receipts
// ──────────────────────────────────────────────────

import React from 'react';
import { Languages } from 'lucide-react';
import type { AppDocLanguage } from '../../utils/documentLanguage';

interface DocumentLanguageToggleProps {
  language: AppDocLanguage;
  onChange: (lang: AppDocLanguage) => void;
  variant?: 'dark' | 'light';
  className?: string;
}

export const DocumentLanguageToggle: React.FC<DocumentLanguageToggleProps> = ({
  language,
  onChange,
  variant = 'dark',
  className = '',
}) => {
  const wrapperCls =
    variant === 'dark'
      ? 'inline-flex items-center rounded-lg bg-slate-950/45 border border-white/15 p-0.5 h-9 shrink-0 gap-0.5'
      : 'inline-flex items-center rounded-xl bg-white border border-slate-300 p-0.5 h-9 shrink-0 gap-0.5 shadow-2xs';

  const getBtnCls = (active: boolean) => {
    if (variant === 'dark') {
      return active
        ? 'bg-[#D4AF37] text-[#0B1F3A] border border-[#F5D061]/60 shadow-2xs font-extrabold'
        : 'text-slate-200 hover:text-white border border-transparent font-semibold';
    }
    return active
      ? 'bg-[#0B1F3A] text-[#F5D061] border border-[#0B1F3A] shadow-2xs font-extrabold'
      : 'text-slate-600 hover:text-[#0B1F3A] hover:bg-slate-50 border border-transparent font-semibold';
  };

  return (
    <div
      role="group"
      aria-label="Document Language Toggle"
      className={`${wrapperCls} ${className}`}
    >
      <span
        className={`pl-2 pr-1 flex items-center ${
          variant === 'dark' ? 'text-[#F5D061]' : 'text-[#0B1F3A]'
        }`}
        aria-hidden="true"
      >
        <Languages size={13} />
      </span>
      <button
        type="button"
        onClick={() => onChange('en')}
        aria-pressed={language === 'en'}
        className={`h-full px-2.5 rounded-md text-[11px] transition-all cursor-pointer whitespace-nowrap flex items-center ${getBtnCls(
          language === 'en'
        )}`}
      >
        English
      </button>
      <button
        type="button"
        onClick={() => onChange('ta')}
        aria-pressed={language === 'ta'}
        className={`h-full px-2.5 rounded-md text-[11px] transition-all cursor-pointer whitespace-nowrap flex items-center ${getBtnCls(
          language === 'ta'
        )}`}
      >
        தமிழ்
      </button>
    </div>
  );
};
