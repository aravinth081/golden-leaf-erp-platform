// ──────────────────────────────────────────────────
// Golden Leaf Finance — Centralized Employee Documents & KYC Repository
// Upload, Authenticated In-App Preview, Download, Verify, Reject, Request Update,
// Expiry Tracking, Vault PAN/Aadhaar/BGV Verification & Immutable Audit Trail
// ──────────────────────────────────────────────────

import React, { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  Eye,
  FileText,
  RotateCcw,
  ShieldCheck,
  Trash2,
  Upload,
  X,
  XCircle,
} from 'lucide-react';
import { useAuthStore, useUIStore } from '../../../store';
import { getEmployeeDocVault, saveEmployeeDocVault } from '../../../services/hrPayrollService';
import {
  canRoleViewSensitivePII,
  deleteEmployeeDocument,
  getUnifiedEmployeeDirectory,
  listEmployeeDocuments,
  maskSensitiveValue,
  reviewEmployeeDocument,
  uploadEmployeeDocument,
} from '../../../services/hrEmployeeManagementService';
import { verifyOnboardingKycAndBgv } from '../../../services/onboardingOfferService';
import type {
  EmployeeDocumentCategory,
  EmployeeDocumentItem,
} from '../../../types/hrEmployeeManagement.types';
import { HREmployeeHeaderBar, KYCStatusBadge, useHREmployeeSync } from './HREmployeeShared';

const DOC_CATEGORIES: EmployeeDocumentCategory[] = [
  'Resume',
  'Offer Letter',
  'Appointment Letter',
  'Joining Documents',
  'Educational Documents',
  'Experience Certificates',
  'Employee ID Card',
  'Aadhaar Proof',
  'PAN Proof',
  'Address Proof',
  'Identity Proof',
  'Other Authorized Document',
];

export const EmployeeDocumentsKYCPage: React.FC<{ initialFocus?: 'kyc' | 'documents' }> = ({
  initialFocus = 'documents',
}) => {
  const user = useAuthStore((s) => s.user);
  const { addToast, selectedBranchId } = useUIStore();
  const actorRole = user?.customClaims?.role;
  const canUnmask = canRoleViewSensitivePII(actorRole);

  const { tick, isSyncing, triggerSync } = useHREmployeeSync();
  const [branchId, setBranchId] = useState(selectedBranchId || 'all');
  const [activeSection, setActiveSection] = useState<'documents' | 'kyc'>(initialFocus);
  const [selectedEmpId, setSelectedEmpId] = useState('all');

  // Upload form state
  const [uploadEmpId, setUploadEmpId] = useState('');
  const [docCategory, setDocCategory] = useState<EmployeeDocumentCategory>('Offer Letter');
  const [docTitle, setDocTitle] = useState('');
  const [expiryDate, setExpiryDate] = useState('');
  const [fileObj, setFileObj] = useState<{ name: string; mime: string; size: number; dataUrl: string } | null>(null);
  const [previewDoc, setPreviewDoc] = useState<EmployeeDocumentItem | null>(null);

  // KYC editor modal state
  const [kycEmpId, setKycEmpId] = useState<string | null>(null);
  const [panInput, setPanInput] = useState('');
  const [aadhaarInput, setAadhaarInput] = useState('');
  const [panVerified, setPanVerified] = useState(false);
  const [aadhaarVerified, setAadhaarVerified] = useState(false);
  const [bgvStatus, setBgvStatus] = useState<'pending' | 'in_progress' | 'verified' | 'failed'>('pending');

  const employees = useMemo(() => {
    void tick;
    return getUnifiedEmployeeDirectory(actorRole, { branchId });
  }, [actorRole, branchId, tick]);

  const docs = useMemo(() => {
    void tick;
    const branchEmpIds = new Set(employees.map((e) => e.id.toLowerCase()));
    return listEmployeeDocuments(actorRole, selectedEmpId).filter((d) =>
      branchEmpIds.has(d.employeeId.toLowerCase())
    );
  }, [actorRole, selectedEmpId, employees, tick]);

  const handleFilePick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    const reader = new FileReader();
    reader.onload = () => {
      setFileObj({
        name: f.name,
        mime: f.type || 'application/octet-stream',
        size: f.size,
        dataUrl: String(reader.result || ''),
      });
      if (!docTitle.trim()) setDocTitle(f.name.replace(/\.[^.]+$/, ''));
    };
    reader.readAsDataURL(f);
  };

  const handleUpload = (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !uploadEmpId || !fileObj) {
      addToast({ type: 'warning', title: 'Missing Fields', message: 'Select an employee and attach a document file.' });
      return;
    }
    try {
      uploadEmployeeDocument(
        {
          employeeId: uploadEmpId,
          category: docCategory,
          title: docTitle || fileObj.name,
          fileName: fileObj.name,
          mimeType: fileObj.mime,
          fileSizeBytes: fileObj.size,
          privateRef: fileObj.dataUrl,
          expiryDate: expiryDate || undefined,
        },
        user
      );
      addToast({ type: 'success', title: 'Uploaded', message: 'Document stored safely in private repository.' });
      setDocTitle('');
      setExpiryDate('');
      setFileObj(null);
    } catch (err: any) {
      addToast({ type: 'error', title: 'Upload Rejected', message: err?.message || 'Could not upload document.' });
    }
  };

  const openKYCEditor = (empId: string) => {
    const v = getEmployeeDocVault(empId, actorRole);
    setKycEmpId(empId);
    setPanInput(v?.panNumber || '');
    setAadhaarInput(v?.aadhaarNumber || '');
    setPanVerified(Boolean(v?.panVerified));
    setAadhaarVerified(Boolean(v?.aadhaarVerified));
    setBgvStatus(v?.bgvStatus || 'pending');
  };

  const handleSaveKYC = () => {
    if (!user || !kycEmpId) return;
    const existing = getEmployeeDocVault(kycEmpId, actorRole);
    const emp = employees.find((e) => e.id === kycEmpId);
    saveEmployeeDocVault(
      kycEmpId,
      {
        employeeId: kycEmpId,
        panNumber: panInput.toUpperCase(),
        panVerified,
        aadhaarNumber: aadhaarInput,
        aadhaarVerified,
        bgvStatus,
        employmentType: existing?.employmentType || emp?.employmentType || 'full_time',
        costCenter: existing?.costCenter || 'Operations',
        bankDetails: existing?.bankDetails || {
          accountNumber: '',
          ifscCode: '',
          bankName: '',
          accountHolderName: emp?.name || '',
          status: 'pending_checker',
        },
      },
      user
    );
    void verifyOnboardingKycAndBgv(
      kycEmpId,
      {
        panNumber: panInput.toUpperCase(),
        panVerified,
        aadhaarNumber: aadhaarInput,
        aadhaarVerified,
        bgvStatus,
      },
      user
    ).catch(() => {});
    addToast({ type: 'success', title: 'KYC Saved', message: `Updated KYC & BGV status for ${emp?.name || kycEmpId}.` });
    setKycEmpId(null);
  };

  const today = new Date().toISOString().slice(0, 10);

  return (
    <div className="space-y-5">
      <HREmployeeHeaderBar
        title={activeSection === 'kyc' ? 'Employee Master & KYC Vault' : 'Employee Documents Repository'}
        subtitle="Authenticated private repository with Aadhaar/PAN/BGV verification, expiry alerts, preview & audit trail."
        branchId={branchId}
        onBranchChange={setBranchId}
        isSyncing={isSyncing}
        onSync={triggerSync}
        actions={
          <div className="flex items-center gap-1 bg-white/10 p-1 rounded-xl">
            <button
              type="button"
              onClick={() => setActiveSection('documents')}
              className={`px-3 py-1 rounded-lg text-xs font-bold cursor-pointer ${
                activeSection === 'documents' ? 'bg-[#D4AF37] text-[#0B1F3A]' : 'text-white'
              }`}
            >
              Documents ({docs.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveSection('kyc')}
              className={`px-3 py-1 rounded-lg text-xs font-bold cursor-pointer ${
                activeSection === 'kyc' ? 'bg-[#D4AF37] text-[#0B1F3A]' : 'text-white'
              }`}
            >
              KYC & Vault ({employees.length})
            </button>
          </div>
        }
      />

      {activeSection === 'documents' ? (
        <div className="grid grid-cols-1 xl:grid-cols-3 gap-5">
          {/* Private Document Upload */}
          <form onSubmit={handleUpload} className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-3 text-xs">
            <h2 className="text-sm font-extrabold text-[#0B1F3A] flex items-center gap-2">
              <Upload size={15} className="text-[#D4AF37]" />
              <span>Upload Authorized Document</span>
            </h2>
            <div>
              <label className="block font-bold text-slate-600 mb-1">Employee *</label>
              <select
                required
                value={uploadEmpId}
                onChange={(e) => setUploadEmpId(e.target.value)}
                className="w-full h-9 px-3 rounded-xl border border-slate-200 font-semibold"
              >
                <option value="">Select Employee</option>
                {employees.map((e) => (
                  <option key={e.id} value={e.id}>{e.name} ({e.id})</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-bold text-slate-600 mb-1">Category *</label>
              <select
                value={docCategory}
                onChange={(e) => setDocCategory(e.target.value as EmployeeDocumentCategory)}
                className="w-full h-9 px-3 rounded-xl border border-slate-200 font-semibold"
              >
                {DOC_CATEGORIES.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-bold text-slate-600 mb-1">Document Title</label>
              <input
                type="text"
                value={docTitle}
                onChange={(e) => setDocTitle(e.target.value)}
                placeholder="e.g. Signed Offer Letter"
                className="w-full h-9 px-3 rounded-xl border border-slate-200 font-semibold"
              />
            </div>
            <div>
              <label className="block font-bold text-slate-600 mb-1">Expiry Date (optional)</label>
              <input
                type="date"
                value={expiryDate}
                onChange={(e) => setExpiryDate(e.target.value)}
                className="w-full h-9 px-3 rounded-xl border border-slate-200 font-semibold"
              />
            </div>
            <div>
              <label className="block font-bold text-slate-600 mb-1">Attach PDF / Image *</label>
              <input type="file" accept=".pdf,image/*" onChange={handleFilePick} className="w-full text-xs" />
            </div>
            <button
              type="submit"
              className="w-full py-2.5 rounded-xl bg-[#0B1F3A] text-[#F5D061] font-extrabold cursor-pointer"
            >
              Store in Private Repository
            </button>
          </form>

          {/* Document Repository List */}
          <div className="xl:col-span-2 bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-extrabold text-[#0B1F3A]">Stored Employee Documents ({docs.length})</span>
              <select
                value={selectedEmpId}
                onChange={(e) => setSelectedEmpId(e.target.value)}
                className="h-8 px-2.5 rounded-lg border border-slate-200 font-semibold"
              >
                <option value="all">All Employees</option>
                {employees.map((e) => (
                  <option key={e.id} value={e.id}>{e.name}</option>
                ))}
              </select>
            </div>
            <div className="overflow-x-auto max-h-[60vh]">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 text-slate-600 sticky top-0">
                  <tr>
                    <th className="p-3">Employee</th>
                    <th className="p-3">Document</th>
                    <th className="p-3">Expiry</th>
                    <th className="p-3">Status</th>
                    <th className="p-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {docs.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="p-8 text-center text-slate-500">
                        No documents uploaded yet. Upload Resume, Offer Letter, Appointment Letter, or KYC proofs on the left.
                      </td>
                    </tr>
                  ) : (
                    docs.map((d) => {
                      const isExpired = Boolean(d.expiryDate && d.expiryDate < today);
                      return (
                        <tr key={d.id} className="hover:bg-slate-50">
                          <td className="p-3">
                            <div className="font-bold text-[#0B1F3A]">{d.employeeName}</div>
                            <div className="text-[11px] text-slate-500">{d.employeeId}</div>
                          </td>
                          <td className="p-3">
                            <div className="font-bold text-slate-800">{d.title}</div>
                            <div className="text-[11px] text-slate-500">{d.category} • {d.fileName}</div>
                          </td>
                          <td className="p-3">
                            {d.expiryDate ? (
                              <span className={`inline-flex items-center gap-1 font-semibold ${isExpired ? 'text-rose-600' : 'text-slate-600'}`}>
                                {isExpired && <AlertTriangle size={12} />}
                                {d.expiryDate}
                              </span>
                            ) : (
                              '—'
                            )}
                          </td>
                          <td className="p-3">
                            <span className="px-2 py-0.5 rounded-full text-[10.5px] font-bold bg-slate-100 border border-slate-200 uppercase">
                              {d.status.replace(/_/g, ' ')}
                            </span>
                          </td>
                          <td className="p-3">
                            <div className="flex items-center justify-end gap-1">
                              <button type="button" onClick={() => setPreviewDoc(d)} title="Preview" className="p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 cursor-pointer"><Eye size={13} /></button>
                              <a href={d.privateRef} download={d.fileName} title="Download" className="p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200"><Download size={13} /></a>
                              {user && (
                                <>
                                  <button type="button" onClick={() => reviewEmployeeDocument(d.id, 'verified', 'Verified by HR', user)} title="Verify" className="p-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 cursor-pointer"><CheckCircle2 size={13} /></button>
                                  <button type="button" onClick={() => reviewEmployeeDocument(d.id, 'rejected', 'Invalid document', user)} title="Reject" className="p-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 cursor-pointer"><XCircle size={13} /></button>
                                  <button type="button" onClick={() => reviewEmployeeDocument(d.id, 'correction_requested', 'Please upload clearer scan', user)} title="Request Update" className="p-1.5 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-700 cursor-pointer"><RotateCcw size={13} /></button>
                                  <button type="button" onClick={() => deleteEmployeeDocument(d.id, user)} title="Delete" className="p-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 cursor-pointer"><Trash2 size={13} /></button>
                                </>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ) : (
        /* Master & KYC Verification Table */
        <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
          <div className="overflow-x-auto max-h-[68vh]">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 text-slate-600 sticky top-0">
                <tr>
                  <th className="p-3">Employee</th>
                  <th className="p-3">Branch & Dept</th>
                  <th className="p-3">PAN</th>
                  <th className="p-3">Aadhaar</th>
                  <th className="p-3">BGV / KYC Status</th>
                  <th className="p-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {employees.map((e) => (
                  <tr key={e.id} className="hover:bg-slate-50">
                    <td className="p-3">
                      <div className="font-bold text-[#0B1F3A]">{e.name}</div>
                      <div className="text-[11px] text-slate-500">{e.id}</div>
                    </td>
                    <td className="p-3">
                      <div className="font-semibold">{e.branchName}</div>
                      <div className="text-[11px] text-slate-500">{e.department}</div>
                    </td>
                    <td className="p-3 font-mono">
                      {maskSensitiveValue(e.docVault?.panNumber, canUnmask, 4) || 'Not Submitted'}
                      {e.docVault?.panVerified && <span className="ml-1 text-emerald-600 font-bold">✓</span>}
                    </td>
                    <td className="p-3 font-mono">
                      {maskSensitiveValue(e.docVault?.aadhaarNumber, canUnmask, 4) || 'Not Submitted'}
                      {e.docVault?.aadhaarVerified && <span className="ml-1 text-emerald-600 font-bold">✓</span>}
                    </td>
                    <td className="p-3"><KYCStatusBadge status={e.kycStatus} /></td>
                    <td className="p-3 text-right">
                      <button
                        type="button"
                        onClick={() => openKYCEditor(e.id)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-[#0B1F3A] text-[#F5D061] font-bold cursor-pointer"
                      >
                        <ShieldCheck size={13} />
                        <span>Verify KYC</span>
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Document Preview Modal */}
      {previewDoc &&
        createPortal(
          <div className="fixed inset-0 z-[120] bg-black/65 flex items-center justify-center p-4">
            <div className="bg-white w-full max-w-3xl max-h-[90vh] rounded-2xl overflow-hidden flex flex-col">
              <div className="bg-[#0B1F3A] text-white px-4 py-3 flex items-center justify-between">
                <div className="flex items-center gap-2 text-xs font-extrabold">
                  <FileText size={15} className="text-[#D4AF37]" />
                  <span>{previewDoc.title} ({previewDoc.employeeName})</span>
                </div>
                <button type="button" onClick={() => setPreviewDoc(null)} className="cursor-pointer"><X size={16} /></button>
              </div>
              <div className="p-4 flex-1 overflow-auto space-y-3 bg-slate-50">
                {previewDoc.mimeType.startsWith('image/') ? (
                  <img src={previewDoc.privateRef} alt={previewDoc.title} className="max-h-[60vh] mx-auto rounded-lg shadow" />
                ) : previewDoc.mimeType === 'application/pdf' ? (
                  <iframe title={previewDoc.title} src={previewDoc.privateRef} className="w-full h-[55vh] rounded-lg border" />
                ) : (
                  <p className="text-xs text-slate-600">Preview unavailable for this file type. Use Download to inspect safely.</p>
                )}
                <div className="bg-white rounded-xl border p-3 text-xs">
                  <p className="font-extrabold text-[#0B1F3A] mb-2">Verification History</p>
                  {previewDoc.history.map((h) => (
                    <div key={h.id} className="flex justify-between py-1 border-b last:border-b-0 text-[11px]">
                      <span><b>{h.action}</b> by {h.actorName} — {h.remarks}</span>
                      <span className="text-slate-400">{h.timestamp.slice(0, 16).replace('T', ' ')}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* KYC Update Modal */}
      {kycEmpId &&
        createPortal(
          <div className="fixed inset-0 z-[120] bg-black/60 flex items-center justify-center p-4">
            <div className="bg-white w-full max-w-md rounded-2xl overflow-hidden border border-slate-200 shadow-2xl">
              <div className="bg-[#0B1F3A] text-white px-4 py-3 flex items-center justify-between text-sm font-extrabold">
                <span>KYC & BGV Verification ({kycEmpId})</span>
                <button type="button" onClick={() => setKycEmpId(null)} className="cursor-pointer"><X size={16} /></button>
              </div>
              <div className="p-4 space-y-3 text-xs">
                <div>
                  <label className="block font-bold text-slate-600 mb-1">PAN Number</label>
                  <input value={panInput} onChange={(e) => setPanInput(e.target.value)} className="w-full h-9 px-3 rounded-xl border" />
                  <label className="inline-flex items-center gap-2 mt-1.5 font-semibold">
                    <input type="checkbox" checked={panVerified} onChange={(e) => setPanVerified(e.target.checked)} />
                    PAN Verified
                  </label>
                </div>
                <div>
                  <label className="block font-bold text-slate-600 mb-1">Aadhaar Number</label>
                  <input value={aadhaarInput} onChange={(e) => setAadhaarInput(e.target.value)} className="w-full h-9 px-3 rounded-xl border" />
                  <label className="inline-flex items-center gap-2 mt-1.5 font-semibold">
                    <input type="checkbox" checked={aadhaarVerified} onChange={(e) => setAadhaarVerified(e.target.checked)} />
                    Aadhaar Verified
                  </label>
                </div>
                <div>
                  <label className="block font-bold text-slate-600 mb-1">BGV Verification Status</label>
                  <select value={bgvStatus} onChange={(e) => setBgvStatus(e.target.value as typeof bgvStatus)} className="w-full h-9 px-3 rounded-xl border font-semibold">
                    <option value="pending">Pending</option>
                    <option value="in_progress">In Progress</option>
                    <option value="verified">Verified</option>
                    <option value="failed">Failed / Rejected</option>
                  </select>
                </div>
                <div className="flex justify-end gap-2 pt-2">
                  <button type="button" onClick={() => setKycEmpId(null)} className="px-3 py-1.5 rounded-xl border font-bold cursor-pointer">Cancel</button>
                  <button type="button" onClick={handleSaveKYC} className="px-4 py-1.5 rounded-xl bg-[#0B1F3A] text-[#F5D061] font-extrabold cursor-pointer">Save Verification</button>
                </div>
              </div>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
};

export default EmployeeDocumentsKYCPage;
