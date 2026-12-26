// ──────────────────────────────────────────────────
// Golden Leaf Finance — Corporate Session Expiration Modal
// English-only modal displayed when a session expires after 15 minutes of inactivity
// ──────────────────────────────────────────────────

import React, { useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Lock } from 'lucide-react';
import { useAuthStore, useUIStore } from '../../store';
import { SESSION_EXPIRED_POPUP_COPY } from './sessionExpiredCopy';

interface SessionExpiredModalProps {
  onLoginAgain?: () => void;
}

export const SessionExpiredModal: React.FC<SessionExpiredModalProps> = ({ onLoginAgain }) => {
  const isOpen = useUIStore((s) => s.isSessionExpiredModalOpen);
  const setSessionExpiredModalOpen = useUIStore((s) => s.setSessionExpiredModalOpen);
  const logout = useAuthStore((s) => s.logout);

  const handleLoginAgain = useCallback(() => {
    setSessionExpiredModalOpen(false);
    logout();
    if (onLoginAgain) {
      onLoginAgain();
    } else if (typeof window !== 'undefined') {
      window.location.assign('/login');
    }
  }, [setSessionExpiredModalOpen, logout, onLoginAgain]);

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18, ease: 'easeOut' }}
          className="fixed inset-0 z-[10000] flex items-center justify-center p-4 sm:p-6 bg-slate-900/50 backdrop-blur-[2px]"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: 6 }}
            transition={{ duration: 0.2, ease: 'easeOut' }}
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="session-expired-title"
            aria-describedby="session-expired-description"
            className="w-full max-w-[420px] bg-white rounded-2xl border border-slate-200/90 shadow-[0_24px_60px_-15px_rgba(11,31,58,0.24)] overflow-hidden font-sans"
          >
            {/* Subtle Golden Leaf corporate top accent */}
            <div className="h-1 w-full bg-gradient-to-r from-[#0B1F3A] via-[#D4AF37] to-[#0B1F3A]" />

            <div className="px-6 py-7 sm:px-8 sm:py-8 text-center">
              {/* Security Icon */}
              <div className="w-14 h-14 mx-auto mb-5 rounded-full bg-[#F8F6F0] border border-[#E6DEC8] flex items-center justify-center text-[#0B1F3A]">
                <Lock size={22} strokeWidth={1.9} aria-hidden="true" />
              </div>

              {/* Title */}
              <h2
                id="session-expired-title"
                className="text-lg sm:text-xl font-bold text-[#0B1F3A] tracking-tight"
              >
                {SESSION_EXPIRED_POPUP_COPY.title}
              </h2>

              {/* Description */}
              <p
                id="session-expired-description"
                className="mt-3 text-sm text-slate-600 leading-relaxed"
              >
                {SESSION_EXPIRED_POPUP_COPY.description}
              </p>

              {/* Primary CTA */}
              <div className="mt-6">
                <button
                  type="button"
                  autoFocus
                  onClick={handleLoginAgain}
                  className="w-full py-3 px-5 rounded-xl bg-[#0B1F3A] hover:bg-[#143056] active:scale-[0.99] text-white text-sm font-semibold tracking-wide transition-all duration-150 shadow-sm hover:shadow focus:outline-none focus:ring-2 focus:ring-[#D4AF37] focus:ring-offset-2 cursor-pointer"
                >
                  {SESSION_EXPIRED_POPUP_COPY.primaryButton}
                </button>
              </div>

              {/* Optional Secondary Security Notice */}
              <p className="mt-4 text-xs text-slate-400 font-medium">
                {SESSION_EXPIRED_POPUP_COPY.secondaryInfo}
              </p>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};

export default SessionExpiredModal;
