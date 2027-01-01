// ──────────────────────────────────────────────────
// Golden Leaf Finance — Official Offer Letters Dashboard
// Admin: Approve, Auto-Generate, View, Download, Print, Resend, Revise, Revoke, Version/Audit History
// HR: Read-Only View, Download PDF & Offer Acceptance Tracking (no creation/issuance/revocation)
// ──────────────────────────────────────────────────

import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import {
  CheckCircle2,
  Clock,
  Download,
  ExternalLink,
  Eye,
  FileCheck2,
  History,
  Mail,
  Printer,
  QrCode,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  X,
  XCircle,
} from 'lucide-react';
import { useAuthStore, useUIStore } from '../../../store';
import { isAdminOrSuperAdminRole } from '../../../types/auth.types';
import {
  approveOnboardingAndTriggerOffer,
  getCompanySignatoryConfig,
  getOfferLetters,
  getOnboardingAuditLogs,
  getOnboardingOfferMetrics,
  getOnboardingRecords,
  resendOfficialOfferEmail,
  reviseOfficialOfferLetter,
  revokeOfficialOfferLetter,
  saveCompanySignatoryConfig,
  subscribeOnboardingSync,
} from '../../../services/onboardingOfferService';
import type { OfferLetterRecord } from '../../../types/offerLetter.types';
import { HREmployeeHeaderBar, useHREmployeeSync } from './HREmployeeShared';
import type { AppDocLanguage } from '../../../utils/documentLanguage';
import { DocumentLanguageToggle } from '../../../components/common/DocumentLanguageToggle';
import {
  buildOfferLetterPrintHtml,
  downloadBilingualOfferLetterPdf,
  printBilingualOfferLetter,
} from '../../../utils/offerLetterPrintTemplate';

export const AdminOfferLettersPage: React.FC = () => {
  const user = useAuthStore((s) => s.user);
  const { addToast } = useUIStore();
  const actorRole = user?.customClaims?.role;
  const isAdmin = isAdminOrSuperAdminRole(actorRole);

  const { tick, isSyncing, triggerSync } = useHREmployeeSync();
  const [localTick, setLocalTick] = useState(0);
  useEffect(() => subscribeOnboardingSync(() => setLocalTick((c) => c + 1)), []);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [selectedOffer, setSelectedOffer] = useState<OfferLetterRecord | null>(null);
  const [offerLanguage, setOfferLanguage] = useState<AppDocLanguage>('en');
  const [isGeneratingOfferPdf, setIsGeneratingOfferPdf] = useState(false);
  const [reviseTarget, setReviseTarget] = useState<OfferLetterRecord | null>(null);
  const [reviseBase, setReviseBase] = useState('');
  const [reviseDesignation, setReviseDesignation] = useState('');
  const [reviseReason, setReviseReason] = useState('');
  const [revokeTarget, setRevokeTarget] = useState<OfferLetterRecord | null>(null);
  const [revokeReason, setRevokeReason] = useState('');
  const [showAuditModal, setShowAuditModal] = useState(false);
  const [showSignatoryModal, setShowSignatoryModal] = useState(false);

  const config = useMemo(() => {
    void localTick;
    return getCompanySignatoryConfig();
  }, [localTick]);
  const [signatoryName, setSignatoryName] = useState(config.authorizedSignatoryName);
  const [signatoryDesignation, setSignatoryDesignation] = useState(config.authorizedSignatoryDesignation);
  const [registeredOffice, setRegisteredOffice] = useState(config.registeredOfficeAddress);
  const [cinNumber, setCinNumber] = useState(config.cinNumber || '');

  const metrics = useMemo(() => {
    void tick;
    void localTick;
    return getOnboardingOfferMetrics(actorRole);
  }, [actorRole, tick, localTick]);

  const offers = useMemo(() => {
    void tick;
    void localTick;
    return getOfferLetters(actorRole);
  }, [actorRole, tick, localTick]);

  const pendingOnboarding = useMemo(() => {
    void tick;
    void localTick;
    return getOnboardingRecords(actorRole).filter((r) => !r.adminApproved && r.stage !== 'REVOKED');
  }, [actorRole, tick, localTick]);

  const auditLogs = useMemo(() => {
    void localTick;
    return getOnboardingAuditLogs(actorRole);
  }, [actorRole, localTick]);

  const filteredOffers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return offers.filter((o) => {
      if (statusFilter !== 'ALL' && o.status !== statusFilter) return false;
      if (q) {
        return (
          o.offerReference.toLowerCase().includes(q) ||
          o.employeeName.toLowerCase().includes(q) ||
          o.employeeId.toLowerCase().includes(q) ||
          o.branchName.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [offers, search, statusFilter]);

  const kpiCards = [
    { label: 'Total Offers', value: metrics.totalOffers, status: 'ALL', tone: 'bg-slate-50 text-[#0B1F3A] border-slate-200' },
    { label: 'Pending Admin Approval', value: metrics.pendingAdminApproval, status: 'ALL', tone: 'bg-amber-50 text-amber-900 border-amber-200' },
    { label: 'Generated Offers', value: metrics.generatedOffers, status: 'GENERATED', tone: 'bg-sky-50 text-sky-900 border-sky-200' },
    { label: 'Issued Offers', value: metrics.issuedOffers, status: 'ISSUED', tone: 'bg-indigo-50 text-indigo-900 border-indigo-200' },
    { label: 'Pending Acceptance', value: metrics.pendingAcceptance, status: 'ISSUED', tone: 'bg-yellow-50 text-yellow-900 border-yellow-200' },
    { label: 'Accepted Offers', value: metrics.acceptedOffers, status: 'ACCEPTED', tone: 'bg-emerald-50 text-emerald-900 border-emerald-200' },
    { label: 'Declined Offers', value: metrics.declinedOffers, status: 'DECLINED', tone: 'bg-rose-50 text-rose-900 border-rose-200' },
    { label: 'Expired Offers', value: metrics.expiredOffers, status: 'EXPIRED', tone: 'bg-orange-50 text-orange-900 border-orange-200' },
    { label: 'Revoked Offers', value: metrics.revokedOffers, status: 'REVOKED', tone: 'bg-red-50 text-red-900 border-red-200' },
  ];

  const handlePrintPdf = (offer: OfferLetterRecord) => {
    void printBilingualOfferLetter(
      offer,
      config,
      offerLanguage,
      typeof window !== 'undefined' ? window.location.origin : undefined
    );
  };

  const handleDownloadOfferPdf = async (offer: OfferLetterRecord) => {
    setIsGeneratingOfferPdf(true);
    try {
      await downloadBilingualOfferLetterPdf(
        offer,
        config,
        offerLanguage,
        typeof window !== 'undefined' ? window.location.origin : undefined
      );
    } finally {
      setIsGeneratingOfferPdf(false);
    }
  };

  return (
    <div className="space-y-5">
      <HREmployeeHeaderBar
        title={isAdmin ? 'Official Offer Letters — Admin Control Center' : 'Offer Letters — HR Read-Only Tracking'}
        subtitle={
          isAdmin
            ? 'Automated GLF/HR/OL/YYYY/#### offer generation, Annexure A CTC sync, email delivery, QR verification & version governance.'
            : 'View issued Official Offer Letters, track candidate acceptance & email delivery status. Only Admin can generate, revise, or revoke offers.'
        }
        isSyncing={isSyncing}
        onSync={triggerSync}
            actions={
          <div className="flex flex-wrap items-center gap-2">
            <DocumentLanguageToggle language={offerLanguage} onChange={setOfferLanguage} variant="dark" />
            <button
              type="button"
              onClick={() => setShowAuditModal(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-bold cursor-pointer"
            >
              <History size={13} />
              <span>Audit History ({auditLogs.length})</span>
            </button>
            {isAdmin && (
              <>
                <button
                  type="button"
                  onClick={() => setShowSignatoryModal(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-bold cursor-pointer"
                >
                  <ShieldCheck size={13} />
                  <span>Signatory Config</span>
                </button>
                <Link
                  to="/employee-management/onboarding"
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-[#D4AF37] text-[#0B1F3A] text-xs font-extrabold"
                >
                  <FileCheck2 size={13} />
                  <span>New Onboarding</span>
                </Link>
              </>
            )}
          </div>
        }
      />

      {/* 9 KPI Status Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 xl:grid-cols-9 gap-2.5">
        {kpiCards.map((k) => (
          <button
            key={k.label}
            type="button"
            onClick={() => setStatusFilter(k.status)}
            className={`rounded-2xl border p-3 text-left transition-all hover:shadow-sm cursor-pointer ${k.tone}`}
          >
            <p className="text-[10px] font-bold uppercase tracking-wider line-clamp-2 min-h-[28px]">{k.label}</p>
            <p className="text-xl font-extrabold mt-1 tabular-nums">{k.value}</p>
          </button>
        ))}
      </div>

      {/* Pending Admin Approval Queue */}
      {isAdmin && pendingOnboarding.length > 0 && (
        <div className="bg-amber-50/70 rounded-2xl border border-amber-200 p-4 space-y-2.5">
          <h2 className="text-xs font-extrabold text-[#0B1F3A] uppercase tracking-wider flex items-center gap-2">
            <Clock size={14} className="text-amber-600" />
            <span>Awaiting Admin Onboarding Approval ({pendingOnboarding.length})</span>
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            {pendingOnboarding.map((rec) => (
              <div key={rec.id} className="bg-white rounded-xl border border-amber-200 p-3 flex items-center justify-between gap-3 text-xs">
                <div>
                  <p className="font-extrabold text-[#0B1F3A]">{rec.fullName} ({rec.employeeId})</p>
                  <p className="text-[11px] text-slate-600">
                    {rec.designation} • {rec.assignedBranchName} • Annual CTC: ₹{rec.salaryAnnexure.annualCtc.toLocaleString('en-IN')} • KYC: {rec.bgvStatus.toUpperCase()}
                  </p>
                </div>
                {user && (
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        const r = await approveOnboardingAndTriggerOffer(rec.id, user);
                        addToast({
                          type: 'success',
                          title: r.offerGenerated ? 'Approved & Offer Issued' : 'Admin Approval Recorded',
                          message: r.offerGenerated && r.offer
                            ? `Generated ${r.offer.offerReference} and sent email to ${rec.email}.`
                            : `Approval recorded. Waiting for: ${r.waitingReasons?.join(', ')}`,
                        });
                      } catch (err: unknown) {
                        addToast({ type: 'error', title: 'Error', message: err instanceof Error ? err.message : 'Failed' });
                      }
                    }}
                    className="px-3 py-1.5 rounded-lg bg-[#0B1F3A] text-[#F5D061] font-bold cursor-pointer shrink-0"
                  >
                    Approve & Issue Offer
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Search & Filter Toolbar */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="relative flex-1 min-w-[240px]">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search Offer Ref (GLF/HR/OL/...), Employee Name, ID or Branch..."
            className="w-full h-9 pl-9 pr-3 rounded-xl border border-slate-200 text-xs font-medium"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="h-9 px-3 rounded-xl border border-slate-200 text-xs font-bold text-[#0B1F3A]"
        >
          <option value="ALL">All Statuses</option>
          <option value="ISSUED">Issued / Pending Acceptance</option>
          <option value="ACCEPTED">Accepted</option>
          <option value="CLARIFICATION_REQUESTED">Clarification Requested</option>
          <option value="DECLINED">Declined</option>
          <option value="SUPERSEDED">Superseded</option>
          <option value="REVOKED">Revoked</option>
        </select>
      </div>

      {/* Offer Letters Table */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-[10.5px] uppercase tracking-wider text-slate-500 font-bold">
              <tr>
                <th className="py-3 px-4">Offer Reference</th>
                <th className="py-3 px-4">Candidate</th>
                <th className="py-3 px-4">Role & Branch</th>
                <th className="py-3 px-4">Annual CTC</th>
                <th className="py-3 px-4">Email & Auth</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredOffers.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-slate-500">
                    No Official Offer Letters found matching your filter.
                  </td>
                </tr>
              ) : (
                filteredOffers.map((o) => (
                  <tr key={o.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4">
                      <p className="font-extrabold text-[#0B1F3A]">{o.offerReference}</p>
                      <p className="text-[10.5px] text-slate-500">v{o.versionNo} • Valid until {o.expiresAt}</p>
                    </td>
                    <td className="py-3 px-4">
                      <p className="font-bold text-slate-800">{o.employeeName}</p>
                      <p className="text-[10.5px] text-slate-500">{o.employeeId} • {o.candidateEmail}</p>
                    </td>
                    <td className="py-3 px-4">
                      <p className="font-semibold text-slate-800">{o.designation}</p>
                      <p className="text-[10.5px] text-slate-500">{o.branchName} • DOJ {o.joiningDate}</p>
                    </td>
                    <td className="py-3 px-4 font-extrabold text-[#0B1F3A]">
                      ₹{o.salaryAnnexure.annualCtc.toLocaleString('en-IN')}
                      <p className="text-[10px] font-normal text-slate-500">
                        Gross ₹{o.salaryAnnexure.monthlyGross.toLocaleString('en-IN')}/mo
                      </p>
                    </td>
                    <td className="py-3 px-4 text-[10.5px]">
                      <span className="inline-flex items-center gap-1 font-bold text-emerald-700">
                        <CheckCircle2 size={11} /> Email {o.emailDeliveryStatus}
                      </span>
                      <p className="text-slate-500">Auth: {o.adminAuthorizedBy}</p>
                    </td>
                    <td className="py-3 px-4">
                      <span
                        className={`inline-flex px-2.5 py-0.5 rounded-full text-[10px] font-extrabold ${
                          o.status === 'ACCEPTED'
                            ? 'bg-emerald-100 text-emerald-800'
                            : o.status === 'REVOKED' || o.status === 'DECLINED'
                            ? 'bg-rose-100 text-rose-800'
                            : o.status === 'SUPERSEDED'
                            ? 'bg-slate-200 text-slate-700'
                            : 'bg-amber-100 text-amber-900'
                        }`}
                      >
                        {o.status}
                      </span>
                    </td>
                    <td className="py-3 px-4">
                      <div className="flex flex-wrap justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => setSelectedOffer(o)}
                          className="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-100 text-[#0B1F3A] cursor-pointer"
                          title="View Offer Letter & Version History"
                        >
                          <Eye size={13} />
                        </button>
                        {o.pdfDataUrl && (
                          <>
                            <button
                              type="button"
                              onClick={() => void handleDownloadOfferPdf(o)}
                              disabled={isGeneratingOfferPdf}
                              className="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-100 text-[#0B1F3A] cursor-pointer disabled:opacity-60"
                              title={offerLanguage === 'ta' ? 'PDF பதிவிறக்கம் (தமிழ்)' : 'Download Official PDF'}
                            >
                              <Download size={13} />
                            </button>
                            <button
                              type="button"
                              onClick={() => handlePrintPdf(o)}
                              className="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-100 text-[#0B1F3A] cursor-pointer"
                              title="Print Official Offer Letter"
                            >
                              <Printer size={13} />
                            </button>
                          </>
                        )}
                        <Link
                          to={`/verify-offer/${o.verificationToken}`}
                          className="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-100 text-[#0B1F3A]"
                          title="Public QR Verification Status"
                        >
                          <QrCode size={13} />
                        </Link>
                        {isAdmin && user && o.status !== 'REVOKED' && o.status !== 'SUPERSEDED' && (
                          <>
                            <button
                              type="button"
                              onClick={() => {
                                try {
                                  resendOfficialOfferEmail(o.id, user);
                                  addToast({ type: 'success', title: 'Email Resent', message: `Resent ${o.offerReference} to ${o.candidateEmail}.` });
                                } catch (err: unknown) {
                                  addToast({ type: 'error', title: 'Resend Error', message: err instanceof Error ? err.message : 'Failed' });
                                }
                              }}
                              className="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-100 text-indigo-700 cursor-pointer"
                              title="Resend Offer Email"
                            >
                              <Mail size={13} />
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setReviseTarget(o);
                                setReviseBase(String(o.salaryAnnexure.baseMonthly));
                                setReviseDesignation(o.designation);
                                setReviseReason('');
                              }}
                              className="p-1.5 rounded-lg border border-amber-200 bg-amber-50 hover:bg-amber-100 text-amber-800 cursor-pointer"
                              title="Revise & Reissue Offer Letter"
                            >
                              <RefreshCw size={13} />
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setRevokeTarget(o);
                                setRevokeReason('');
                              }}
                              className="p-1.5 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 cursor-pointer"
                              title="Revoke Offer Letter"
                            >
                              <XCircle size={13} />
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Preview Modal */}
      {selectedOffer &&
        typeof document !== 'undefined' &&
        createPortal(
          <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
            <div className="bg-white rounded-2xl border border-slate-200 shadow-xl w-full max-w-4xl max-h-[92vh] overflow-y-auto p-5 space-y-4 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b pb-3">
                <div>
                  <h3 className="text-base font-extrabold text-[#0B1F3A]">
                    {selectedOffer.offerReference} — {selectedOffer.employeeName}
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    Version v{selectedOffer.versionNo} • Status: {selectedOffer.status} • QR Code: {selectedOffer.verificationCode}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <DocumentLanguageToggle
                    language={offerLanguage}
                    onChange={setOfferLanguage}
                    variant="light"
                  />
                  <button
                    type="button"
                    onClick={() => setSelectedOffer(null)}
                    className="p-1.5 rounded-lg hover:bg-slate-100 cursor-pointer"
                  >
                    <X size={16} />
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 bg-slate-50 p-3.5 rounded-xl border border-slate-200">
                <div><span className="text-slate-500 block">Employee ID</span><strong className="text-[#0B1F3A]">{selectedOffer.employeeId}</strong></div>
                <div><span className="text-slate-500 block">Designation</span><strong className="text-[#0B1F3A]">{selectedOffer.designation}</strong></div>
                <div><span className="text-slate-500 block">Branch</span><strong className="text-[#0B1F3A]">{selectedOffer.branchName}</strong></div>
                <div><span className="text-slate-500 block">Joining Date</span><strong className="text-[#0B1F3A]">{selectedOffer.joiningDate}</strong></div>
                <div><span className="text-slate-500 block">Annual CTC</span><strong className="text-emerald-700">₹{selectedOffer.salaryAnnexure.annualCtc.toLocaleString('en-IN')}</strong></div>
                <div><span className="text-slate-500 block">Admin Authorized By</span><strong className="text-[#0B1F3A]">{selectedOffer.adminAuthorizedBy}</strong></div>
              </div>

              {/* Bilingual Offer Letter Preview Frame */}
              <div className="border border-slate-200 rounded-xl overflow-hidden bg-slate-50">
                <iframe
                  title={`Offer Letter Preview ${selectedOffer.offerReference}`}
                  srcDoc={buildOfferLetterPrintHtml(selectedOffer, config, offerLanguage)}
                  className="w-full h-[460px] bg-white border-0"
                />
              </div>

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => void handleDownloadOfferPdf(selectedOffer)}
                  disabled={isGeneratingOfferPdf}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#0B1F3A] text-[#F5D061] font-bold cursor-pointer disabled:opacity-60"
                >
                  <Download size={13} />
                  <span>
                    {isGeneratingOfferPdf
                      ? offerLanguage === 'ta'
                        ? 'PDF உருவாகிறது...'
                        : 'Generating PDF...'
                      : offerLanguage === 'ta'
                        ? 'PDF பதிவிறக்கம் (தமிழ்)'
                        : `Download ${selectedOffer.pdfFileName}`}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => handlePrintPdf(selectedOffer)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-300 font-bold text-[#0B1F3A] cursor-pointer"
                >
                  <Printer size={13} />
                  <span>{offerLanguage === 'ta' ? 'அச்சிடு (தமிழ்)' : 'Print Offer Letter'}</span>
                </button>
                <Link
                  to={`/offer-portal/${selectedOffer.verificationToken}`}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-300 font-bold text-[#0B1F3A]"
                >
                  <ExternalLink size={13} />
                  <span>Open Candidate Acceptance Portal</span>
                </Link>
                <Link
                  to={`/verify-offer/${selectedOffer.verificationToken}`}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-300 font-bold text-[#0B1F3A]"
                >
                  <QrCode size={13} />
                  <span>Verify QR Token</span>
                </Link>
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* Revise Modal (Admin Only) */}
      {reviseTarget && isAdmin && user && typeof document !== 'undefined' &&
        createPortal(
          <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
            <div className="bg-white rounded-2xl border border-slate-200 p-5 w-full max-w-md space-y-3 text-xs">
              <h3 className="text-sm font-extrabold text-[#0B1F3A]">
                Revise & Reissue Offer ({reviseTarget.offerReference})
              </h3>
              <p className="text-slate-600">
                Current version will automatically be marked <strong>SUPERSEDED</strong> and a new sequential reference will be generated.
              </p>
              <div>
                <label className="block font-bold text-slate-600 mb-1">Designation</label>
                <input value={reviseDesignation} onChange={(e) => setReviseDesignation(e.target.value)} className="w-full h-9 px-3 rounded-xl border border-slate-200" />
              </div>
              <div>
                <label className="block font-bold text-slate-600 mb-1">Basic Monthly Salary (INR)</label>
                <input value={reviseBase} onChange={(e) => setReviseBase(e.target.value)} className="w-full h-9 px-3 rounded-xl border border-slate-200" />
              </div>
              <div>
                <label className="block font-bold text-slate-600 mb-1">Revision Reason *</label>
                <input value={reviseReason} onChange={(e) => setReviseReason(e.target.value)} placeholder="e.g. Revised CTC slab approved by Admin" className="w-full h-9 px-3 rounded-xl border border-slate-200" />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setReviseTarget(null)} className="px-3 py-1.5 rounded-xl border border-slate-200 font-bold cursor-pointer">Cancel</button>
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      const nextOffer = await reviseOfficialOfferLetter(
                        reviseTarget.id,
                        {
                          designation: reviseDesignation,
                          baseMonthly: Number(reviseBase || reviseTarget.salaryAnnexure.baseMonthly),
                          reason: reviseReason || 'Admin offer revision',
                        },
                        user
                      );
                      addToast({
                        type: 'success',
                        title: 'Offer Revised & Reissued',
                        message: `Previous version Superseded. New Offer: ${nextOffer.offerReference}`,
                      });
                      setReviseTarget(null);
                    } catch (err: unknown) {
                      addToast({ type: 'error', title: 'Revision Failed', message: err instanceof Error ? err.message : 'Error' });
                    }
                  }}
                  className="px-4 py-1.5 rounded-xl bg-[#0B1F3A] text-[#F5D061] font-bold cursor-pointer"
                >
                  Issue Revised Offer
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* Revoke Modal (Admin Only) */}
      {revokeTarget && isAdmin && user && typeof document !== 'undefined' &&
        createPortal(
          <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
            <div className="bg-white rounded-2xl border border-rose-200 p-5 w-full max-w-md space-y-3 text-xs">
              <div className="flex items-center gap-2 text-rose-700">
                <ShieldAlert size={18} />
                <h3 className="text-sm font-extrabold">Revoke Official Offer ({revokeTarget.offerReference})</h3>
              </div>
              <p className="text-slate-600">
                Revoking immediately invalidates the QR verification token and blocks employee account activation.
              </p>
              <input
                value={revokeReason}
                onChange={(e) => setRevokeReason(e.target.value)}
                placeholder="Reason for revocation *"
                className="w-full h-9 px-3 rounded-xl border border-slate-200"
              />
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setRevokeTarget(null)} className="px-3 py-1.5 rounded-xl border border-slate-200 font-bold cursor-pointer">Cancel</button>
                <button
                  type="button"
                  onClick={() => {
                    try {
                      revokeOfficialOfferLetter(revokeTarget.id, revokeReason || 'Revoked by Admin', user);
                      addToast({ type: 'success', title: 'Offer Revoked', message: `${revokeTarget.offerReference} revoked and blocked from activation.` });
                      setRevokeTarget(null);
                    } catch (err: unknown) {
                      addToast({ type: 'error', title: 'Revoke Failed', message: err instanceof Error ? err.message : 'Error' });
                    }
                  }}
                  className="px-4 py-1.5 rounded-xl bg-rose-600 text-white font-bold cursor-pointer"
                >
                  Confirm Revoke
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* Company Signatory Config Modal (Admin Only) */}
      {showSignatoryModal && isAdmin && user && typeof document !== 'undefined' &&
        createPortal(
          <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
            <div className="bg-white rounded-2xl border border-slate-200 p-5 w-full max-w-md space-y-3 text-xs">
              <h3 className="text-sm font-extrabold text-[#0B1F3A]">Official Letterhead & Signatory Configuration</h3>
              <div>
                <label className="block font-bold text-slate-600 mb-1">Registered Office Address</label>
                <input value={registeredOffice} onChange={(e) => setRegisteredOffice(e.target.value)} className="w-full h-9 px-3 rounded-xl border border-slate-200" />
              </div>
              <div>
                <label className="block font-bold text-slate-600 mb-1">Authorized Signatory Name</label>
                <input value={signatoryName} onChange={(e) => setSignatoryName(e.target.value)} className="w-full h-9 px-3 rounded-xl border border-slate-200" />
              </div>
              <div>
                <label className="block font-bold text-slate-600 mb-1">Authorized Signatory Designation</label>
                <input value={signatoryDesignation} onChange={(e) => setSignatoryDesignation(e.target.value)} className="w-full h-9 px-3 rounded-xl border border-slate-200" />
              </div>
              <div>
                <label className="block font-bold text-slate-600 mb-1">CIN / Registration (optional)</label>
                <input value={cinNumber} onChange={(e) => setCinNumber(e.target.value)} placeholder="Configured by Admin only" className="w-full h-9 px-3 rounded-xl border border-slate-200" />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setShowSignatoryModal(false)} className="px-3 py-1.5 rounded-xl border border-slate-200 font-bold cursor-pointer">Cancel</button>
                <button
                  type="button"
                  onClick={() => {
                    saveCompanySignatoryConfig(
                      {
                        registeredOfficeAddress: registeredOffice,
                        authorizedSignatoryName: signatoryName,
                        authorizedSignatoryDesignation: signatoryDesignation,
                        cinNumber: cinNumber || undefined,
                      },
                      user
                    );
                    addToast({ type: 'success', title: 'Signatory Saved', message: 'Official offer letterhead & signatory updated.' });
                    setShowSignatoryModal(false);
                  }}
                  className="px-4 py-1.5 rounded-xl bg-[#0B1F3A] text-[#F5D061] font-bold cursor-pointer"
                >
                  Save Configuration
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* Audit History Modal */}
      {showAuditModal && typeof document !== 'undefined' &&
        createPortal(
          <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
            <div className="bg-white rounded-2xl border border-slate-200 p-5 w-full max-w-3xl max-h-[85vh] overflow-y-auto space-y-3 text-xs">
              <div className="flex items-center justify-between border-b pb-2">
                <h3 className="text-sm font-extrabold text-[#0B1F3A]">Onboarding & Offer Security Audit Trail</h3>
                <button type="button" onClick={() => setShowAuditModal(false)} className="p-1 rounded-lg hover:bg-slate-100 cursor-pointer"><X size={16} /></button>
              </div>
              <div className="space-y-2">
                {auditLogs.length === 0 ? (
                  <p className="text-slate-500">No audit entries recorded yet.</p>
                ) : (
                  auditLogs.slice(0, 60).map((log) => (
                    <div key={log.id} className="rounded-xl border border-slate-200 p-2.5 flex items-start justify-between gap-3">
                      <div>
                        <p className="font-bold text-[#0B1F3A]">{log.action} • {log.employeeId} {log.offerReference ? `• ${log.offerReference}` : ''}</p>
                        <p className="text-slate-600">{log.summary}</p>
                      </div>
                      <div className="text-right shrink-0">
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${log.outcome === 'BLOCKED' ? 'bg-rose-100 text-rose-800' : 'bg-emerald-100 text-emerald-800'}`}>
                          {log.outcome}
                        </span>
                        <p className="text-[10px] text-slate-400 mt-1">{log.timestamp.slice(0, 19).replace('T', ' ')}</p>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
};

export default AdminOfferLettersPage;
