// ──────────────────────────────────────────────────
// Golden Leaf Finance — Employee Onboarding Offer Acceptance Portal
// Allows candidates / pending-onboarding employees to review their Official Offer Letter,
// Annexure A compensation breakdown, download PDF, and Accept / Decline / Request Clarification
// without granting access to loan, customer, collection, or financial modules.
// ──────────────────────────────────────────────────

import React, { useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  CheckCircle2,
  Download,
  FileCheck2,
  HelpCircle,
  Lock,
  Printer,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { useAuthStore, useUIStore } from '../../store';
import {
  getCompanySignatoryConfig,
  getOfferLetters,
  respondToOfferAsCandidate,
} from '../../services/onboardingOfferService';
import type { AppDocLanguage } from '../../utils/documentLanguage';
import { DocumentLanguageToggle } from '../../components/common/DocumentLanguageToggle';
import {
  buildOfferLetterPrintHtml,
  downloadBilingualOfferLetterPdf,
  printBilingualOfferLetter,
} from '../../utils/offerLetterPrintTemplate';

export const EmployeeOfferPortalPage: React.FC = () => {
  const { token } = useParams<{ token?: string }>();
  const user = useAuthStore((s) => s.user);
  const { addToast } = useUIStore();

  const [lookupInput, setLookupInput] = useState(token || '');
  const [remarks, setRemarks] = useState('');
  const [refreshTick, setRefreshTick] = useState(0);
  const [language, setLanguage] = useState<AppDocLanguage>('en');
  const [isDownloadingPdf, setIsDownloadingPdf] = useState(false);

  const company = useMemo(() => getCompanySignatoryConfig(), []);
  const allOffers = useMemo(() => {
    void refreshTick;
    return getOfferLetters('admin');
  }, [refreshTick]);

  const offer = useMemo(() => {
    const key = (token || lookupInput || user?.employeeId || '').trim();
    if (!key) return null;
    return (
      allOffers.find(
        (o) =>
          o.verificationToken === key ||
          o.verificationCode.toLowerCase() === key.toLowerCase() ||
          o.offerReference.toLowerCase() === key.toLowerCase() ||
          o.employeeId.toLowerCase() === key.toLowerCase()
      ) || null
    );
  }, [allOffers, lookupInput, token, user?.employeeId]);

  const handleDecision = (action: 'ACCEPT' | 'DECLINE' | 'CLARIFICATION') => {
    if (!offer) return;
    try {
      const updated = respondToOfferAsCandidate({
        tokenOrOfferId: offer.verificationToken,
        action,
        remarks,
        actor: user,
      });
      setRefreshTick((c) => c + 1);
      addToast({
        type: action === 'DECLINE' ? 'warning' : 'success',
        title: `Offer ${updated.status.replace(/_/g, ' ')}`,
        message:
          action === 'ACCEPT'
            ? 'Your acceptance has been recorded. Admin will complete final activation on or after your joining date.'
            : `Your response (${updated.status}) has been sent to Admin & HR.`,
      });
    } catch (err: unknown) {
      addToast({
        type: 'error',
        title: 'Action Blocked',
        message: err instanceof Error ? err.message : 'Unable to submit offer response.',
      });
    }
  };

  return (
    <div className="min-h-screen bg-[#F5F7FA] py-8 px-4">
      <div className="max-w-4xl mx-auto space-y-5">
        {/* Header */}
        <div className="rounded-2xl bg-[#0B1F3A] text-white p-5 border-b-4 border-[#D4AF37] flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-widest text-[#F5D061]">
              {company.companyName} • Secure Candidate Portal
            </p>
            <h1 className="text-xl font-extrabold mt-0.5">Employee Offer Acceptance Portal</h1>
            <p className="text-xs text-slate-300 mt-1">
              Review your Official Offer of Employment and Annexure A CTC Breakdown. Operational modules unlock only after Admin activation.
            </p>
          </div>
          <div className="flex items-center gap-2 text-xs">
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/10 text-amber-200 font-bold">
              <Lock size={13} />
              <span>Operational Access Locked Until Activation</span>
            </span>
          </div>
        </div>

        {!token && (
          <div className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-wrap gap-3 items-center text-xs">
            <input
              type="text"
              value={lookupInput}
              onChange={(e) => setLookupInput(e.target.value)}
              placeholder="Enter Offer Reference (GLF/HR/OL/...), Employee ID, or Verification Token"
              className="flex-1 min-w-[240px] h-10 px-3 rounded-xl border border-slate-200 font-medium"
            />
          </div>
        )}

        {!offer ? (
          <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center space-y-3">
            <FileCheck2 size={36} className="mx-auto text-slate-400" />
            <h2 className="text-base font-extrabold text-[#0B1F3A]">No Offer Letter Loaded</h2>
            <p className="text-xs text-slate-500 max-w-md mx-auto">
              Open the offer link sent in your invitation email, or enter your Offer Reference / Employee ID above.
            </p>
            <Link to="/login" className="inline-flex px-4 py-2 rounded-xl bg-[#0B1F3A] text-[#F5D061] text-xs font-bold">
              Back to Login
            </Link>
          </div>
        ) : (
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden text-xs">
            <div className="p-5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-[11px] font-bold text-slate-500">OFFER REFERENCE</p>
                <p className="text-base font-extrabold text-[#0B1F3A]">{offer.offerReference} (v{offer.versionNo})</p>
                <p className="text-slate-600 mt-0.5">
                  Candidate: <strong>{offer.employeeName}</strong> ({offer.employeeId}) • Valid Until: <strong>{offer.expiresAt}</strong>
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={`px-3 py-1 rounded-full font-extrabold ${
                    offer.status === 'ACCEPTED'
                      ? 'bg-emerald-100 text-emerald-800'
                      : offer.status === 'REVOKED' || offer.status === 'DECLINED'
                      ? 'bg-rose-100 text-rose-800'
                      : offer.status === 'SUPERSEDED'
                      ? 'bg-slate-200 text-slate-700'
                      : 'bg-amber-100 text-amber-900'
                  }`}
                >
                  {offer.status}
                </span>
                <DocumentLanguageToggle language={language} onChange={setLanguage} variant="light" />
                {offer && (
                  <>
                    <button
                      type="button"
                      disabled={isDownloadingPdf}
                      onClick={async () => {
                        setIsDownloadingPdf(true);
                        try {
                          await downloadBilingualOfferLetterPdf(
                            offer,
                            company,
                            language,
                            typeof window !== 'undefined' ? window.location.origin : undefined
                          );
                        } finally {
                          setIsDownloadingPdf(false);
                        }
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#0B1F3A] text-[#F5D061] font-bold cursor-pointer disabled:opacity-60"
                    >
                      <Download size={13} />
                      <span>
                        {isDownloadingPdf
                          ? language === 'ta'
                            ? 'PDF உருவாகிறது...'
                            : 'Generating...'
                          : language === 'ta'
                            ? 'PDF பதிவிறக்கம்'
                            : 'Download PDF'}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        void printBilingualOfferLetter(
                          offer,
                          company,
                          language,
                          typeof window !== 'undefined' ? window.location.origin : undefined
                        )
                      }
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-300 font-bold text-[#0B1F3A] cursor-pointer"
                    >
                      <Printer size={13} />
                      <span>{language === 'ta' ? 'அச்சிடு' : 'Print'}</span>
                    </button>
                  </>
                )}
              </div>
            </div>

            <div className="p-6 space-y-5">
              {/* Official Bilingual Offer Letter Full View */}
              <div className="border border-slate-200 rounded-xl overflow-hidden bg-slate-50">
                <iframe
                  title={`Official Offer Letter ${offer.offerReference}`}
                  srcDoc={buildOfferLetterPrintHtml(offer, company, language)}
                  className="w-full h-[480px] bg-white border-0"
                />
              </div>
              {/* Role & Joining Summary */}
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 bg-[#FAF8F3] border border-[#E6D5A7] rounded-xl p-4">
                <div><span className="text-slate-500 block">Designation</span><strong className="text-[#0B1F3A]">{offer.designation}</strong></div>
                <div><span className="text-slate-500 block">Department</span><strong className="text-[#0B1F3A]">{offer.department}</strong></div>
                <div><span className="text-slate-500 block">Branch / Work Location</span><strong className="text-[#0B1F3A]">{offer.branchName}</strong></div>
                <div><span className="text-slate-500 block">Reporting Manager</span><strong className="text-[#0B1F3A]">{offer.reportingManagerName}</strong></div>
                <div><span className="text-slate-500 block">Date of Joining</span><strong className="text-[#0B1F3A]">{offer.joiningDate}</strong></div>
                <div><span className="text-slate-500 block">Probation / Notice</span><strong className="text-[#0B1F3A]">{offer.probationMonths} Months / {offer.noticePeriodDays} Days</strong></div>
              </div>

              {/* Annexure A Breakdown */}
              <div className="space-y-2">
                <h2 className="text-sm font-extrabold text-[#0B1F3A]">Annexure A — Compensation Structure (CTC Breakdown)</h2>
                <div className="overflow-x-auto border border-slate-200 rounded-xl">
                  <table className="w-full border-collapse">
                    <thead className="bg-[#0B1F3A] text-white">
                      <tr>
                        <th className="py-2 px-3 text-left">Component</th>
                        <th className="py-2 px-3 text-right">Monthly (INR)</th>
                        <th className="py-2 px-3 text-right">Annual (INR)</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      <tr><td className="py-2 px-3">Basic Salary</td><td className="py-2 px-3 text-right">₹{offer.salaryAnnexure.baseMonthly.toLocaleString('en-IN')}</td><td className="py-2 px-3 text-right">₹{(offer.salaryAnnexure.baseMonthly * 12).toLocaleString('en-IN')}</td></tr>
                      <tr><td className="py-2 px-3">House Rent Allowance (HRA)</td><td className="py-2 px-3 text-right">₹{offer.salaryAnnexure.hraMonthly.toLocaleString('en-IN')}</td><td className="py-2 px-3 text-right">₹{(offer.salaryAnnexure.hraMonthly * 12).toLocaleString('en-IN')}</td></tr>
                      <tr><td className="py-2 px-3">Special Allowance</td><td className="py-2 px-3 text-right">₹{offer.salaryAnnexure.specialAllowanceMonthly.toLocaleString('en-IN')}</td><td className="py-2 px-3 text-right">₹{(offer.salaryAnnexure.specialAllowanceMonthly * 12).toLocaleString('en-IN')}</td></tr>
                      <tr><td className="py-2 px-3">Conveyance & Other Allowances</td><td className="py-2 px-3 text-right">₹{(offer.salaryAnnexure.conveyanceAllowanceMonthly + offer.salaryAnnexure.otherAllowancesMonthly).toLocaleString('en-IN')}</td><td className="py-2 px-3 text-right">₹{((offer.salaryAnnexure.conveyanceAllowanceMonthly + offer.salaryAnnexure.otherAllowancesMonthly) * 12).toLocaleString('en-IN')}</td></tr>
                      <tr className="bg-slate-50 font-bold"><td className="py-2 px-3">Total Gross Salary</td><td className="py-2 px-3 text-right">₹{offer.salaryAnnexure.monthlyGross.toLocaleString('en-IN')}</td><td className="py-2 px-3 text-right">₹{(offer.salaryAnnexure.monthlyGross * 12).toLocaleString('en-IN')}</td></tr>
                      <tr><td className="py-2 px-3">Employer PF + ESI Contribution</td><td className="py-2 px-3 text-right">₹{(offer.salaryAnnexure.employerPfMonthly + offer.salaryAnnexure.employerEsiMonthly).toLocaleString('en-IN')}</td><td className="py-2 px-3 text-right">₹{((offer.salaryAnnexure.employerPfMonthly + offer.salaryAnnexure.employerEsiMonthly) * 12).toLocaleString('en-IN')}</td></tr>
                      <tr className="bg-emerald-50 font-extrabold text-emerald-900"><td className="py-2 px-3">Total Cost to Company (CTC)</td><td className="py-2 px-3 text-right">₹{Math.round(offer.salaryAnnexure.annualCtc / 12).toLocaleString('en-IN')}</td><td className="py-2 px-3 text-right">₹{offer.salaryAnnexure.annualCtc.toLocaleString('en-IN')}</td></tr>
                      <tr><td className="py-2 px-3">Employee Statutory Deductions (PF/ESI/PT)</td><td className="py-2 px-3 text-right">₹{offer.salaryAnnexure.totalDeductionsMonthly.toLocaleString('en-IN')}</td><td className="py-2 px-3 text-right">₹{(offer.salaryAnnexure.totalDeductionsMonthly * 12).toLocaleString('en-IN')}</td></tr>
                      <tr className="bg-amber-50 font-extrabold text-[#0B1F3A]"><td className="py-2 px-3">Estimated Net Monthly Take-Home</td><td className="py-2 px-3 text-right">₹{offer.salaryAnnexure.netMonthlyTakeHome.toLocaleString('en-IN')}</td><td className="py-2 px-3 text-right">₹{(offer.salaryAnnexure.netMonthlyTakeHome * 12).toLocaleString('en-IN')}</td></tr>
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Candidate Action Bar */}
              {offer.status !== 'REVOKED' && offer.status !== 'SUPERSEDED' && offer.status !== 'ACCEPTED' && offer.status !== 'DECLINED' && (
                <div className="border-t border-slate-200 pt-4 space-y-3">
                  <textarea
                    value={remarks}
                    onChange={(e) => setRemarks(e.target.value)}
                    placeholder="Optional acceptance note, clarification question, or decline reason..."
                    rows={2}
                    className="w-full p-3 rounded-xl border border-slate-200 text-xs"
                  />
                  <div className="flex flex-wrap gap-2.5">
                    <button
                      type="button"
                      onClick={() => handleDecision('ACCEPT')}
                      className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold cursor-pointer"
                    >
                      <CheckCircle2 size={14} />
                      <span>Accept Offer</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDecision('CLARIFICATION')}
                      className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-900 font-bold cursor-pointer"
                    >
                      <HelpCircle size={14} />
                      <span>Request Clarification</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDecision('DECLINE')}
                      className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-rose-300 bg-rose-50 hover:bg-rose-100 text-rose-700 font-bold cursor-pointer"
                    >
                      <XCircle size={14} />
                      <span>Decline Offer</span>
                    </button>
                  </div>
                </div>
              )}

              {offer.status === 'ACCEPTED' && (
                <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-4 flex items-center gap-3 text-emerald-900">
                  <ShieldCheck size={20} className="shrink-0" />
                  <div>
                    <p className="font-extrabold">Offer Accepted on {offer.acceptedAt?.slice(0, 10)}</p>
                    <p className="text-[11px]">
                      Thank you! Your employment activation is scheduled upon completion of joining formalities on {offer.joiningDate} by Admin authorization.
                    </p>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default EmployeeOfferPortalPage;
