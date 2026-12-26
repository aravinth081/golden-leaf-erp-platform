// ──────────────────────────────────────────────────
// Golden Leaf Finance — Public Offer Letter QR Verification Page
// Returns ONLY authenticity state (Valid | Superseded | Revoked | Not Found)
// and non-sensitive employment summary. Strictly NEVER exposes salary,
// PAN, Aadhaar, bank details, or residential address.
// ──────────────────────────────────────────────────

import React, { useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { AlertTriangle, CheckCircle2, QrCode, Search, ShieldCheck, XCircle } from 'lucide-react';
import { verifyOfferByTokenFrontend } from '../../services/onboardingOfferService';

export const VerifyOfferLetterPage: React.FC = () => {
  const { token } = useParams<{ token?: string }>();
  const [manualToken, setManualToken] = useState(token || '');
  const activeToken = (token || manualToken).trim();

  const result = useMemo(() => {
    if (!activeToken) return null;
    return verifyOfferByTokenFrontend(activeToken);
  }, [activeToken]);

  return (
    <div className="min-h-screen bg-[#F5F7FA] py-10 px-4">
      <div className="max-w-xl mx-auto space-y-5">
        <div className="rounded-2xl bg-[#0B1F3A] text-white p-5 border-b-4 border-[#D4AF37] text-center space-y-1">
          <QrCode size={28} className="mx-auto text-[#F5D061]" />
          <p className="text-[11px] font-bold uppercase tracking-widest text-[#F5D061]">
            Golden Leaf Finance Pvt. Ltd.
          </p>
          <h1 className="text-lg font-extrabold">Official Offer Letter Verification</h1>
          <p className="text-xs text-slate-300">
            Instant QR authenticity check. Confidential salary and KYC data are never exposed publicly.
          </p>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-4 flex items-center gap-2 text-xs">
          <Search size={15} className="text-slate-400 shrink-0" />
          <input
            type="text"
            value={manualToken}
            onChange={(e) => setManualToken(e.target.value)}
            placeholder="Paste verification token or GLF-VRF-... code"
            className="flex-1 h-9 px-2 outline-none font-medium"
          />
        </div>

        {result && (
          <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs space-y-4 text-xs">
            <div className="flex items-center gap-3">
              {result.verificationStatus === 'Valid' && <CheckCircle2 size={28} className="text-emerald-600 shrink-0" />}
              {result.verificationStatus === 'Superseded' && <AlertTriangle size={28} className="text-amber-600 shrink-0" />}
              {(result.verificationStatus === 'Revoked' || result.verificationStatus === 'Not Found') && (
                <XCircle size={28} className="text-rose-600 shrink-0" />
              )}
              <div>
                <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Verification Status</p>
                <h2 className="text-lg font-extrabold text-[#0B1F3A]">{result.verificationStatus}</h2>
              </div>
            </div>

            {result.verificationStatus !== 'Not Found' ? (
              <div className="grid grid-cols-2 gap-3 bg-slate-50 rounded-xl p-4 border border-slate-200">
                <div><span className="text-slate-500 block">Offer Reference</span><strong>{result.offerReference}</strong></div>
                <div><span className="text-slate-500 block">Version</span><strong>v{result.versionNo} ({result.offerStatus})</strong></div>
                <div><span className="text-slate-500 block">Candidate Name</span><strong>{result.employeeName}</strong></div>
                <div><span className="text-slate-500 block">Employee ID</span><strong>{result.employeeId}</strong></div>
                <div><span className="text-slate-500 block">Designation</span><strong>{result.designation}</strong></div>
                <div><span className="text-slate-500 block">Branch</span><strong>{result.branchName}</strong></div>
                <div><span className="text-slate-500 block">Issued Date</span><strong>{result.issuedDate}</strong></div>
                <div><span className="text-slate-500 block">Valid Until</span><strong>{result.validUntilDate}</strong></div>
                {result.supersededByReference && (
                  <div className="col-span-2 text-amber-800">
                    Superseded By Official Reference: <strong>{result.supersededByReference}</strong>
                  </div>
                )}
              </div>
            ) : (
              <p className="text-slate-600">
                No matching Official Offer Letter was found for this QR verification token.
              </p>
            )}

            <div className="flex items-center justify-between pt-2 text-[11px] text-slate-500 border-t border-slate-100">
              <span className="inline-flex items-center gap-1"><ShieldCheck size={12} /> Protected Privacy Verification</span>
              <Link to="/login" className="font-bold text-[#0B1F3A] hover:underline">Portal Sign In</Link>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default VerifyOfferLetterPage;
