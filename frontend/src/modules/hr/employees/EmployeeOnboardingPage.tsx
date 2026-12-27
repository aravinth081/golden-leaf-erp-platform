// ──────────────────────────────────────────────────
// Golden Leaf Finance — Admin-Only Employee Onboarding Management
// Strictly enforces Admin-only employee creation, role/branch assignment,
// Payroll-integrated Annexure A salary setup, KYC vault linkage,
// Admin onboarding approval -> Automated Offer Letter generation,
// and Gated Account Activation.
// ──────────────────────────────────────────────────

import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  CheckCircle2,
  Clock,
  Download,
  FileCheck2,
  Lock,
  MailCheck,
  ShieldCheck,
  UserCheck,
  UserPlus,
  AlertCircle,
  ExternalLink,
} from 'lucide-react';
import { useAuthStore, useUIStore } from '../../../store';
import { getStoredBranches } from '../../../services/branchService';
import { getShifts } from '../../../services/hrAttendanceService';
import { isAdminOrSuperAdminRole } from '../../../types/auth.types';
import type { CostCenter, EmploymentType } from '../../../types/hrPayroll.types';
import {
  activateOnboardedEmployeeAccount,
  approveOnboardingAndTriggerOffer,
  computeOfferSalaryAnnexure,
  createAdminOnboardingEmployee,
  generateNextEmployeeIdForOnboarding,
  getOnboardingRecords,
  getOfferLetters,
  getReportingManagersForBranch,
  subscribeOnboardingSync,
  verifyOnboardingKycAndBgv,
} from '../../../services/onboardingOfferService';
import type { OnboardingCandidateRecord } from '../../../types/offerLetter.types';
import { DobInput, LocationPincodeFields, type LocationPatch } from '../../../components/ui';
import { formatDobToIso, parseDobToDate } from '../../../utils/dateUtils';
import { HREmployeeHeaderBar, useHREmployeeSync } from './HREmployeeShared';

export const EmployeeOnboardingPage: React.FC = () => {
  const user = useAuthStore((s) => s.user);
  const { addToast } = useUIStore();
  const actorRole = user?.customClaims?.role;
  const isAdmin = isAdminOrSuperAdminRole(actorRole);

  const { tick, isSyncing, triggerSync } = useHREmployeeSync();
  const [localSync, setLocalSync] = useState(0);
  useEffect(() => subscribeOnboardingSync(() => setLocalSync((c) => c + 1)), []);

  const branches = useMemo(() => {
    void tick;
    void localSync;
    return getStoredBranches();
  }, [tick, localSync]);

  const shifts = useMemo(() => {
    void tick;
    return getShifts();
  }, [tick]);

  const onboardingQueue = useMemo(() => {
    void tick;
    void localSync;
    return getOnboardingRecords(actorRole);
  }, [actorRole, tick, localSync]);

  const offerLetters = useMemo(() => {
    void tick;
    void localSync;
    return getOfferLetters(actorRole);
  }, [actorRole, tick, localSync]);

  // Personal Information
  const [fullName, setFullName] = useState('');
  const [dob, setDob] = useState('');
  const [gender, setGender] = useState<'Male' | 'Female' | 'Other' | ''>('');
  const [mobile, setMobile] = useState('');
  const [email, setEmail] = useState('');
  const [addressLine1, setAddressLine1] = useState('');
  const [addressLine2, setAddressLine2] = useState('');
  const [city, setCity] = useState('');
  const [district, setDistrict] = useState('');
  const [stateName, setStateName] = useState('');
  const [pinCode, setPinCode] = useState('');
  const [emergencyContactName, setEmergencyContactName] = useState('');

  const handleLocationChange = (patch: LocationPatch) => {
    if (patch.city !== undefined) setCity(patch.city);
    if (patch.district !== undefined) setDistrict(patch.district);
    if (patch.state !== undefined) setStateName(patch.state);
    if (patch.pinCode !== undefined) setPinCode(patch.pinCode);
  };
  const [emergencyContactPhone, setEmergencyContactPhone] = useState('');
  const [profilePhotoUrl, setProfilePhotoUrl] = useState('');

  // Employment Information
  const [employeeId, setEmployeeId] = useState(() => generateNextEmployeeIdForOnboarding());
  const [branchId, setBranchId] = useState(() => branches[0]?.id || 'BR-01');
  const [department, setDepartment] = useState('Field Operations & Collections');
  const [designation, setDesignation] = useState('Customer Relationship Officer');
  const [role, setRole] = useState<OnboardingCandidateRecord['assignedRole']>('CRO');
  const initialManagers = useMemo(
    () => getReportingManagersForBranch(branches[0]?.id || 'BR-01'),
    [branches]
  );
  const [reportingManagerName, setReportingManagerName] = useState(() => initialManagers[0]?.name || '');
  const [isCustomReportingManager, setIsCustomReportingManager] = useState(false);

  const selectedBranchManagers = useMemo(() => {
    void tick;
    void localSync;
    return getReportingManagersForBranch(branchId);
  }, [branchId, tick, localSync]);

  const handleBranchChange = (nextBranchId: string) => {
    setBranchId(nextBranchId);
    const nextManagers = getReportingManagersForBranch(nextBranchId);
    if (nextManagers.length > 0) {
      setReportingManagerName(nextManagers[0].name);
      setIsCustomReportingManager(false);
    } else {
      setReportingManagerName('');
      setIsCustomReportingManager(false);
    }
  };
  const [employmentType, setEmploymentType] = useState<EmploymentType>('full_time');
  const [joiningDate, setJoiningDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [workLocation, setWorkLocation] = useState('');
  const [shiftId, setShiftId] = useState(() => shifts[0]?.id || '');
  const [probationMonths, setProbationMonths] = useState('6');
  const [noticePeriodDays, setNoticePeriodDays] = useState('30');
  const [costCenter, setCostCenter] = useState<CostCenter>('Operations');

  // Salary Information
  const [baseMonthly, setBaseMonthly] = useState('20000');
  const [hraMonthly, setHraMonthly] = useState('');
  const [specialAllowanceMonthly, setSpecialAllowanceMonthly] = useState('');
  const [conveyanceAllowanceMonthly, setConveyanceAllowanceMonthly] = useState('1600');
  const [otherAllowancesMonthly, setOtherAllowancesMonthly] = useState('0');
  const [variableIncentiveMonthly, setVariableIncentiveMonthly] = useState('0');
  const [pfApplicable, setPfApplicable] = useState(true);
  const [esiApplicable, setEsiApplicable] = useState(false);
  const [salaryPaymentCycle, setSalaryPaymentCycle] = useState('Monthly (Credit on 1st Working Day)');

  // KYC & Onboarding Authorization
  const [panNumber, setPanNumber] = useState('');
  const [aadhaarNumber, setAadhaarNumber] = useState('');
  const [bankAccountNumber, setBankAccountNumber] = useState('');
  const [bankIfscCode, setBankIfscCode] = useState('');
  const [bankName, setBankName] = useState('');
  const [educationalDocsUploaded, setEducationalDocsUploaded] = useState(true);
  const [previousEmploymentDocsUploaded, setPreviousEmploymentDocsUploaded] = useState(false);
  const [kycVerifiedImmediately, setKycVerifiedImmediately] = useState(false);
  const [approveImmediately, setApproveImmediately] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  const liveAnnexure = useMemo(
    () =>
      computeOfferSalaryAnnexure({
        baseMonthly: Number(baseMonthly || 0),
        hraMonthly: hraMonthly !== '' ? Number(hraMonthly) : undefined,
        specialAllowanceMonthly: specialAllowanceMonthly !== '' ? Number(specialAllowanceMonthly) : undefined,
        conveyanceAllowanceMonthly: Number(conveyanceAllowanceMonthly || 0),
        otherAllowancesMonthly: Number(otherAllowancesMonthly || 0),
        variableIncentiveMonthly: Number(variableIncentiveMonthly || 0),
        pfApplicable,
        esiApplicable,
        salaryPaymentCycle,
      }),
    [
      baseMonthly,
      hraMonthly,
      specialAllowanceMonthly,
      conveyanceAllowanceMonthly,
      otherAllowancesMonthly,
      variableIncentiveMonthly,
      pfApplicable,
      esiApplicable,
      salaryPaymentCycle,
    ]
  );

  // Strict UI + RBAC Guard for non-Admin users
  if (!isAdmin) {
    return (
      <div className="space-y-5">
        <HREmployeeHeaderBar
          title="Employee Onboarding — Admin Authorization Required"
          subtitle="Employee creation, role/branch assignment, offer approval, and account activation are restricted exclusively to Admin."
          isSyncing={isSyncing}
          onSync={triggerSync}
        />
        <div className="bg-white rounded-2xl border border-amber-200 p-6 shadow-xs space-y-4 max-w-3xl">
          <div className="flex items-start gap-3">
            <div className="p-2.5 rounded-xl bg-amber-50 text-amber-700 border border-amber-200 shrink-0">
              <Lock size={20} />
            </div>
            <div className="space-y-1">
              <h2 className="text-base font-extrabold text-[#0B1F3A]">
                Restricted: Admin-Only Employee Onboarding & Offer Authorization
              </h2>
              <p className="text-xs text-slate-600 leading-relaxed">
                HR & branch roles cannot create new employee accounts, assign system roles or branches, approve initial compensation, issue/revoke Offer Letters, or activate login accounts. Once Admin creates a candidate record, HR can verify KYC/BGV in the Digital KYC Vault and track Offer Letter acceptance.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-3 pt-1">
            <Link
              to="/employee-management/master-kyc"
              className="px-4 py-2 rounded-xl bg-[#0B1F3A] text-[#F5D061] text-xs font-bold"
            >
              Open Digital KYC Vault & BGV
            </Link>
            <Link
              to="/employee-management/offer-letters"
              className="px-4 py-2 rounded-xl border border-slate-300 text-[#0B1F3A] text-xs font-bold hover:bg-slate-50"
            >
              Track Issued Offer Letters (Read-Only)
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const sanitizeTenDigitPhone = (raw: string) => raw.replace(/\D/g, '').slice(0, 10);

  const sanitizeAadhaarNumber = (raw: string) => raw.replace(/\D/g, '').slice(0, 12);

  const sanitizePanNumber = (raw: string) => {
    const clean = raw.toUpperCase().replace(/[^A-Z0-9]/g, '');
    let out = '';
    for (let i = 0; i < clean.length && out.length < 10; i++) {
      const ch = clean[i];
      const pos = out.length;
      if (pos < 5 || pos === 9) {
        if (/[A-Z]/.test(ch)) out += ch;
      } else if (/[0-9]/.test(ch)) {
        out += ch;
      }
    }
    return out;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    if (mobile.length !== 10) {
      addToast({
        type: 'error',
        title: 'Invalid Mobile Number',
        message: 'Mobile Number must be exactly 10 digits.',
      });
      return;
    }
    if (emergencyContactPhone && emergencyContactPhone.length !== 10) {
      addToast({
        type: 'error',
        title: 'Invalid Emergency Contact Phone',
        message: 'Emergency Contact Phone must be exactly 10 digits.',
      });
      return;
    }
    if (dob.trim() && !parseDobToDate(dob)) {
      addToast({
        type: 'error',
        title: 'Invalid Date of Birth',
        message: 'Please enter a valid Date of Birth (DD-MM-YYYY) or pick one from the calendar.',
      });
      return;
    }
    if (panNumber && !/^[A-Z]{5}[0-9]{4}[A-Z]$/.test(panNumber)) {
      addToast({
        type: 'error',
        title: 'Invalid PAN Number',
        message: 'PAN Number must follow the 10-character rule: ABCDE1234F (5 letters, 4 digits, 1 letter).',
      });
      return;
    }
    if (aadhaarNumber && !/^\d{12}$/.test(aadhaarNumber)) {
      addToast({
        type: 'error',
        title: 'Invalid Aadhaar Number',
        message: 'Aadhaar Number must be exactly 12 numeric digits.',
      });
      return;
    }
    const cleanLine1 = addressLine1.trim();
    const cleanLine2 = addressLine2.trim();
    const cleanCity = city.trim();
    const cleanDistrict = district.trim();
    const cleanState = stateName.trim();
    const cleanPin = pinCode.replace(/\D/g, '').slice(0, 6);
    if (!cleanLine1) {
      addToast({
        type: 'error',
        title: 'Address Required',
        message: 'Please enter Address Line 1 (Door No / Building / Street).',
      });
      return;
    }
    if (cleanPin.length !== 6) {
      addToast({
        type: 'error',
        title: 'Valid PIN Code Required',
        message: 'Please enter a valid 6-digit PIN Code for the residential address.',
      });
      return;
    }
    if (!cleanCity || !cleanDistrict) {
      addToast({
        type: 'error',
        title: 'City & District Required',
        message: 'Please enter or auto-fill City and District.',
      });
      return;
    }
    const composedResidentialAddress = `${[cleanLine1, cleanLine2, cleanCity, cleanDistrict, cleanState]
      .filter(Boolean)
      .join(', ')} - ${cleanPin}`;
    setSubmitting(true);
    try {
      const res = await createAdminOnboardingEmployee(
        {
          employeeId,
          fullName,
          dob: dob.trim() ? formatDobToIso(dob) || dob.trim() : undefined,
          gender: gender || undefined,
          mobile,
          email,
          residentialAddress: composedResidentialAddress,
          emergencyContactName: emergencyContactName || undefined,
          emergencyContactPhone: emergencyContactPhone || undefined,
          profilePhotoUrl: profilePhotoUrl || undefined,
          branchId,
          department,
          designation,
          role,
          reportingManagerName:
            (isCustomReportingManager
              ? reportingManagerName.trim()
              : (selectedBranchManagers.some((m) => m.name === reportingManagerName)
                  ? reportingManagerName
                  : selectedBranchManagers[0]?.name || reportingManagerName
                ).trim()) || undefined,
          employmentType,
          joiningDate,
          workLocation: workLocation || undefined,
          shiftId: shiftId || undefined,
          probationMonths: Number(probationMonths || 6),
          noticePeriodDays: Number(noticePeriodDays || 30),
          costCenter,
          baseMonthly: Number(baseMonthly || 0),
          hraMonthly: hraMonthly !== '' ? Number(hraMonthly) : undefined,
          specialAllowanceMonthly: specialAllowanceMonthly !== '' ? Number(specialAllowanceMonthly) : undefined,
          conveyanceAllowanceMonthly: Number(conveyanceAllowanceMonthly || 0),
          otherAllowancesMonthly: Number(otherAllowancesMonthly || 0),
          variableIncentiveMonthly: Number(variableIncentiveMonthly || 0),
          pfApplicable,
          esiApplicable,
          salaryPaymentCycle,
          panNumber: panNumber || undefined,
          aadhaarNumber: aadhaarNumber || undefined,
          bankAccountNumber: bankAccountNumber || undefined,
          bankIfscCode: bankIfscCode || undefined,
          bankName: bankName || undefined,
          educationalDocsUploaded,
          previousEmploymentDocsUploaded,
          kycVerifiedImmediately,
          approveImmediately,
        },
        user
      );

      addToast({
        type: 'success',
        title: res.offerGenerated ? 'Onboarded & Official Offer Letter Issued' : 'Admin Onboarding Created',
        message: res.offerGenerated && res.offer
          ? `${res.record.fullName} (${res.record.employeeId}) approved and Offer Letter ${res.offer.offerReference} automatically generated & sent to ${res.record.email}.`
          : `${res.record.fullName} (${res.record.employeeId}) created in inactive onboarding state.${res.waitingReasons?.length ? ` Pending: ${res.waitingReasons.join(', ')}.` : ''}`,
      });

      setFullName('');
      setDob('');
      setEmail('');
      setMobile('');
      setAddressLine1('');
      setAddressLine2('');
      setCity('');
      setDistrict('');
      setStateName('');
      setPinCode('');
      setEmergencyContactName('');
      setEmergencyContactPhone('');
      setPanNumber('');
      setAadhaarNumber('');
      setBankAccountNumber('');
      setBankIfscCode('');
      setBankName('');
      setEmployeeId(generateNextEmployeeIdForOnboarding());
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Unable to create onboarding record.';
      addToast({ type: 'error', title: 'Onboarding Validation Failed', message: msg });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-5">
      <HREmployeeHeaderBar
        title="Admin Employee Onboarding & Automated Offer Engine"
        subtitle="Exclusive Admin control for employee creation, role/branch assignment, Payroll CTC approval, automated Offer Letter generation & gated account activation."
        isSyncing={isSyncing}
        onSync={triggerSync}
        actions={
          <Link
            to="/employee-management/offer-letters"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#D4AF37] text-[#0B1F3A] text-xs font-extrabold hover:bg-[#c5a02c]"
          >
            <FileCheck2 size={14} />
            <span>Offer Letters ({offerLetters.length})</span>
          </Link>
        }
      />

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-5">
        {/* Complete 4-Section Admin Onboarding Form */}
        <form
          onSubmit={handleSubmit}
          className="xl:col-span-2 bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
            <h2 className="text-sm font-extrabold text-[#0B1F3A] flex items-center gap-2">
              <UserPlus size={16} className="text-[#D4AF37]" />
              <span>Admin Employee Onboarding & Terms Approval</span>
            </h2>
            <button
              type="button"
              onClick={() => setEmployeeId(generateNextEmployeeIdForOnboarding())}
              className="text-xs font-bold text-[#0B1F3A] hover:underline cursor-pointer"
            >
              Regenerate Unique ID ({employeeId})
            </button>
          </div>

          {/* Section A: Personal Information */}
          <div className="space-y-3">
            <h3 className="text-[11px] font-extrabold uppercase tracking-wider text-[#0B1F3A] bg-slate-50 px-3 py-1.5 rounded-lg border border-slate-200">
              1. Personal Information
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
              <Field label="Employee Full Name *" value={fullName} onChange={setFullName} placeholder="Full Name" required />
              <Field
                label="Mobile Number *"
                value={mobile}
                onChange={(v) => setMobile(sanitizeTenDigitPhone(v))}
                placeholder="10-digit mobile"
                type="tel"
                inputMode="numeric"
                maxLength={10}
                pattern="[0-9]{10}"
                required
              />
              <Field label="Email Address *" value={email} onChange={setEmail} placeholder="candidate@email.com" type="email" required />
              <div>
                <label className="block font-bold text-slate-600 mb-1">Date of Birth</label>
                <DobInput
                  value={dob}
                  onChange={(e) => setDob(e.target.value)}
                  placeholder="DD-MM-YYYY"
                  className="!h-9 !py-1.5 !px-3 !rounded-xl !border-slate-200 !text-xs !font-semibold !shadow-none"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-600 mb-1">Gender</label>
                <select
                  value={gender}
                  onChange={(e) => setGender(e.target.value as typeof gender)}
                  className="w-full h-9 px-3 rounded-xl border border-slate-200 font-semibold text-[#0B1F3A]"
                >
                  <option value="">Select</option>
                  <option value="Male">Male</option>
                  <option value="Female">Female</option>
                  <option value="Other">Other</option>
                </select>
              </div>
              <Field label="Profile Photograph URL (optional)" value={profilePhotoUrl} onChange={setProfilePhotoUrl} placeholder="https://..." />
              <Field label="Emergency Contact Name" value={emergencyContactName} onChange={setEmergencyContactName} placeholder="Parent / Spouse" />
              <Field
                label="Emergency Contact Phone"
                value={emergencyContactPhone}
                onChange={(v) => setEmergencyContactPhone(sanitizeTenDigitPhone(v))}
                placeholder="10-digit mobile"
                type="tel"
                inputMode="numeric"
                maxLength={10}
              />
              <div className="sm:col-span-2 lg:col-span-3 p-3.5 rounded-xl bg-slate-50/70 border border-slate-200 space-y-2.5">
                <span className="block text-[11px] font-extrabold uppercase tracking-wider text-[#0B1F3A]">
                  Residential Address Details *
                </span>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <Field
                    label="Address Line 1 *"
                    value={addressLine1}
                    onChange={setAddressLine1}
                    placeholder="Door No, Flat / Building, Street Name"
                    required
                  />
                  <Field
                    label="Address Line 2 (Locality / Landmark)"
                    value={addressLine2}
                    onChange={setAddressLine2}
                    placeholder="Area, Colony, Near Landmark"
                  />
                </div>
                <LocationPincodeFields
                  pinFirst
                  required
                  city={city}
                  district={district}
                  state={stateName}
                  pinCode={pinCode}
                  onChange={handleLocationChange}
                />
              </div>
            </div>
          </div>

          {/* Section B: Employment Information */}
          <div className="space-y-3">
            <h3 className="text-[11px] font-extrabold uppercase tracking-wider text-[#0B1F3A] bg-slate-50 px-3 py-1.5 rounded-lg border border-slate-200">
              2. Employment & Branch Role Assignment (Admin-Controlled)
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
              <Field label="Auto-Generated Employee ID *" value={employeeId} onChange={setEmployeeId} required />
              <div>
                <label className="block font-bold text-slate-600 mb-1">Branch *</label>
                <select
                  value={branchId}
                  onChange={(e) => handleBranchChange(e.target.value)}
                  className="w-full h-9 px-3 rounded-xl border border-slate-200 font-semibold text-[#0B1F3A]"
                >
                  {branches.map((b) => (
                    <option key={b.id} value={b.id}>{b.name} ({b.code})</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-bold text-slate-600 mb-1">System Login Role *</label>
                <select
                  value={role}
                  onChange={(e) => setRole(e.target.value as OnboardingCandidateRecord['assignedRole'])}
                  className="w-full h-9 px-3 rounded-xl border border-slate-200 font-semibold text-[#0B1F3A]"
                >
                  <option value="CRO">Customer Relationship Officer (CRO)</option>
                  <option value="CREDIT_MANAGER">Credit Manager</option>
                  <option value="BRANCH_MANAGER">Branch Manager</option>
                  <option value="HR">HR & Payroll Finance Manager</option>
                  <option value="AREA_MANAGER">Area Manager</option>
                  <option value="ACCOUNTANT">Finance & Accounts Officer</option>
                  <option value="AUDITOR">Internal Auditor</option>
                </select>
              </div>
              <Field label="Department *" value={department} onChange={setDepartment} required />
              <Field label="Designation *" value={designation} onChange={setDesignation} required />
              <div>
                <div className="flex items-center justify-between gap-2 mb-1">
                  <label className="block font-bold text-slate-600">Reporting Manager</label>
                  {selectedBranchManagers.length > 0 && (
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                      Branch Manager Found
                    </span>
                  )}
                </div>
                {selectedBranchManagers.length > 0 && !isCustomReportingManager ? (
                  <select
                    value={
                      selectedBranchManagers.some((m) => m.name === reportingManagerName)
                        ? reportingManagerName
                        : selectedBranchManagers[0].name
                    }
                    onChange={(e) => {
                      if (e.target.value === '__CUSTOM__') {
                        setIsCustomReportingManager(true);
                        setReportingManagerName('');
                      } else {
                        setReportingManagerName(e.target.value);
                      }
                    }}
                    className="w-full h-9 px-3 rounded-xl border border-slate-200 font-semibold text-[#0B1F3A]"
                  >
                    {selectedBranchManagers.map((m) => (
                      <option key={m.id} value={m.name}>
                        {m.name} ({m.roleLabel})
                      </option>
                    ))}
                    <option value="__CUSTOM__">+ Enter Custom Manager Name...</option>
                  </select>
                ) : (
                  <div className="space-y-1">
                    <input
                      type="text"
                      value={reportingManagerName}
                      onChange={(e) => setReportingManagerName(e.target.value)}
                      placeholder={
                        selectedBranchManagers.length === 0
                          ? 'No branch manager assigned — enter manually'
                          : 'Enter custom reporting manager name'
                      }
                      className="w-full h-9 px-3 rounded-xl border border-slate-200 font-semibold text-[#0B1F3A]"
                    />
                    {selectedBranchManagers.length > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          setIsCustomReportingManager(false);
                          setReportingManagerName(selectedBranchManagers[0].name);
                        }}
                        className="text-[10px] font-bold text-[#0B1F3A] hover:underline cursor-pointer"
                      >
                        Select Branch Manager ({selectedBranchManagers[0].name})
                      </button>
                    )}
                  </div>
                )}
              </div>
              <Field label="Date of Joining *" value={joiningDate} onChange={setJoiningDate} type="date" required />
              <Field label="Work Location" value={workLocation} onChange={setWorkLocation} placeholder="Branch / Head Office" />
              <div>
                <label className="block font-bold text-slate-600 mb-1">Employment Type *</label>
                <select
                  value={employmentType}
                  onChange={(e) => setEmploymentType(e.target.value as EmploymentType)}
                  className="w-full h-9 px-3 rounded-xl border border-slate-200 font-semibold text-[#0B1F3A]"
                >
                  <option value="full_time">Full-Time</option>
                  <option value="consultant">Consultant</option>
                  <option value="intern">Intern</option>
                </select>
              </div>
              <Field label="Probation Period (Months) *" value={probationMonths} onChange={setProbationMonths} required />
              <Field label="Notice Period (Days) *" value={noticePeriodDays} onChange={setNoticePeriodDays} required />
              <div>
                <label className="block font-bold text-slate-600 mb-1">Shift Assignment</label>
                <select
                  value={shiftId}
                  onChange={(e) => setShiftId(e.target.value)}
                  className="w-full h-9 px-3 rounded-xl border border-slate-200 font-semibold text-[#0B1F3A]"
                >
                  {shifts.map((s) => (
                    <option key={s.id} value={s.id}>{s.name} ({s.startTime}–{s.endTime})</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-bold text-slate-600 mb-1">Cost Center</label>
                <select
                  value={costCenter}
                  onChange={(e) => setCostCenter(e.target.value as CostCenter)}
                  className="w-full h-9 px-3 rounded-xl border border-slate-200 font-semibold text-[#0B1F3A]"
                >
                  {['Operations', 'Credit', 'Collections', 'HR', 'Finance', 'Management', 'Compliance', 'Sales', 'Tech'].map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          {/* Section C: Salary Information (Synchronized with Payroll Engine / Annexure A) */}
          <div className="space-y-3">
            <h3 className="text-[11px] font-extrabold uppercase tracking-wider text-[#0B1F3A] bg-slate-50 px-3 py-1.5 rounded-lg border border-slate-200">
              3. Salary Information (Payroll Engine — Annexure A Source)
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
              <Field label="Basic Salary (Monthly INR) *" value={baseMonthly} onChange={setBaseMonthly} placeholder="20000" required />
              <Field label="HRA (Monthly, Auto 40% if blank)" value={hraMonthly} onChange={setHraMonthly} placeholder="8000" />
              <Field label="Special Allowance (Auto 25%)" value={specialAllowanceMonthly} onChange={setSpecialAllowanceMonthly} placeholder="5000" />
              <Field label="Conveyance Allowance (Monthly)" value={conveyanceAllowanceMonthly} onChange={setConveyanceAllowanceMonthly} placeholder="1600" />
              <Field label="Other Allowances (Monthly)" value={otherAllowancesMonthly} onChange={setOtherAllowancesMonthly} placeholder="0" />
              <Field label="Variable Incentives (Monthly)" value={variableIncentiveMonthly} onChange={setVariableIncentiveMonthly} placeholder="0" />
              <div className="sm:col-span-2">
                <Field label="Salary Payment Cycle" value={salaryPaymentCycle} onChange={setSalaryPaymentCycle} />
              </div>
            </div>

            <div className="flex flex-wrap gap-5 text-xs font-semibold text-slate-700">
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input type="checkbox" checked={pfApplicable} onChange={(e) => setPfApplicable(e.target.checked)} />
                <span>Employer & Employee PF Applicable</span>
              </label>
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input type="checkbox" checked={esiApplicable} onChange={(e) => setEsiApplicable(e.target.checked)} />
                <span>ESI Applicable (Gross ≤ ₹21,000)</span>
              </label>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 bg-[#0B1F3A] text-white rounded-xl p-3 text-xs">
              <div>
                <p className="text-[10px] text-slate-300 uppercase">Monthly Gross</p>
                <p className="font-extrabold text-[#F5D061]">₹{liveAnnexure.monthlyGross.toLocaleString('en-IN')}</p>
              </div>
              <div>
                <p className="text-[10px] text-slate-300 uppercase">Annual CTC (Annexure A)</p>
                <p className="font-extrabold text-emerald-300">₹{liveAnnexure.annualCtc.toLocaleString('en-IN')}</p>
              </div>
              <div>
                <p className="text-[10px] text-slate-300 uppercase">Monthly Deductions</p>
                <p className="font-extrabold text-amber-200">₹{liveAnnexure.totalDeductionsMonthly.toLocaleString('en-IN')}</p>
              </div>
              <div>
                <p className="text-[10px] text-slate-300 uppercase">Est. Net Take-Home</p>
                <p className="font-extrabold text-white">₹{liveAnnexure.netMonthlyTakeHome.toLocaleString('en-IN')}</p>
              </div>
            </div>
          </div>

          {/* Section D: KYC Documentation & Admin Authorization */}
          <div className="space-y-3">
            <h3 className="text-[11px] font-extrabold uppercase tracking-wider text-[#0B1F3A] bg-slate-50 px-3 py-1.5 rounded-lg border border-slate-200">
              4. KYC Documentation (Digital KYC Vault Integration) & Offer Approval
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block font-bold text-slate-600">PAN Number</label>
                  <span className={`text-[10px] font-mono font-bold ${panNumber.length === 10 ? 'text-emerald-700' : 'text-slate-400'}`}>
                    {panNumber.length}/10
                  </span>
                </div>
                <input
                  type="text"
                  maxLength={10}
                  pattern="[A-Z]{5}[0-9]{4}[A-Z]"
                  value={panNumber}
                  onChange={(e) => setPanNumber(sanitizePanNumber(e.target.value))}
                  placeholder="ABCDE1234F"
                  className="w-full h-9 px-3 rounded-xl border border-slate-200 font-semibold font-mono uppercase text-[#0B1F3A]"
                />
              </div>
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block font-bold text-slate-600">Aadhaar Number</label>
                  <span className={`text-[10px] font-mono font-bold ${aadhaarNumber.length === 12 ? 'text-emerald-700' : 'text-slate-400'}`}>
                    {aadhaarNumber.length}/12
                  </span>
                </div>
                <input
                  type="tel"
                  inputMode="numeric"
                  maxLength={12}
                  pattern="[0-9]{12}"
                  value={aadhaarNumber}
                  onChange={(e) => setAadhaarNumber(sanitizeAadhaarNumber(e.target.value))}
                  placeholder="12-digit numeric Aadhaar"
                  className="w-full h-9 px-3 rounded-xl border border-slate-200 font-semibold font-mono text-[#0B1F3A]"
                />
              </div>
              <Field label="Bank Name" value={bankName} onChange={setBankName} placeholder="HDFC / SBI" />
              <Field label="Verified Bank Account No." value={bankAccountNumber} onChange={setBankAccountNumber} placeholder="Account Number" />
              <Field
                label="IFSC Code"
                value={bankIfscCode}
                onChange={(v) => setBankIfscCode(v.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 11))}
                placeholder="HDFC0001234"
                maxLength={11}
              />
            </div>

            <div className="flex flex-wrap gap-4 text-xs font-semibold text-slate-700 pt-1">
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input type="checkbox" checked={educationalDocsUploaded} onChange={(e) => setEducationalDocsUploaded(e.target.checked)} />
                <span>Educational Documents Received</span>
              </label>
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input type="checkbox" checked={previousEmploymentDocsUploaded} onChange={(e) => setPreviousEmploymentDocsUploaded(e.target.checked)} />
                <span>Previous Employment Docs Received</span>
              </label>
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input type="checkbox" checked={kycVerifiedImmediately} onChange={(e) => setKycVerifiedImmediately(e.target.checked)} />
                <span>Mark KYC & BGV Verified (if already checked)</span>
              </label>
            </div>

            <label className="flex items-start gap-2.5 p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs cursor-pointer">
              <input
                type="checkbox"
                checked={approveImmediately}
                onChange={(e) => setApproveImmediately(e.target.checked)}
                className="mt-0.5"
              />
              <div>
                <p className="font-extrabold text-[#0B1F3A]">
                  Approve Onboarding & Auto-Generate Official Offer Letter
                </p>
                <p className="text-slate-600 text-[11px]">
                  If KYC & BGV are already verified, Offer Letter PDF & email dispatch execute automatically under Admin authorization. If KYC/BGV is still pending with HR, Offer Letter auto-triggers as soon as HR completes verification.
                </p>
              </div>
            </label>
          </div>

          <div className="flex justify-end pt-2">
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#0B1F3A] hover:bg-[#13325b] text-[#F5D061] text-xs font-extrabold cursor-pointer disabled:opacity-60"
            >
              <UserCheck size={15} />
              <span>{submitting ? 'Processing Onboarding...' : 'Create Onboarding Record'}</span>
            </button>
          </div>
        </form>

        {/* Automated Onboarding Pipeline & Admin Gated Activation Queue */}
        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-extrabold text-[#0B1F3A] flex items-center gap-2">
              <Clock size={16} className="text-[#D4AF37]" />
              <span>Onboarding Pipeline ({onboardingQueue.length})</span>
            </h2>
          </div>

          <div className="space-y-3 max-h-[820px] overflow-y-auto pr-1">
            {onboardingQueue.length === 0 ? (
              <p className="text-xs text-slate-500">
                No onboarding candidates recorded yet. Fill the Admin Onboarding form to initiate Stage 1.
              </p>
            ) : (
              onboardingQueue.map((rec) => {
                const offer = offerLetters.find((o) => o.id === rec.activeOfferLetterId);
                return (
                  <div key={rec.id} className="rounded-xl border border-slate-200 p-3.5 space-y-2.5 bg-slate-50/70 text-xs">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="font-extrabold text-[#0B1F3A]">{rec.fullName}</p>
                        <p className="text-[11px] text-slate-500">
                          {rec.employeeId} • {rec.assignedBranchName} • {rec.designation}
                        </p>
                      </div>
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-[#0B1F3A] text-[#F5D061]">
                        {rec.stage.replace(/_/g, ' ')}
                      </span>
                    </div>

                    <div className="grid grid-cols-2 gap-1.5 text-[10.5px] text-slate-600">
                      <span className={rec.adminApproved ? 'text-emerald-700 font-bold' : 'text-amber-700 font-semibold'}>
                        {rec.adminApproved ? '✓ Admin Approved' : '• Pending Admin Approval'}
                      </span>
                      <span className={rec.kycVerified ? 'text-emerald-700 font-bold' : 'text-amber-700 font-semibold'}>
                        {rec.kycVerified ? '✓ KYC & BGV Verified' : `• KYC/BGV: ${rec.bgvStatus.toUpperCase()}`}
                      </span>
                      <span className={offer ? 'text-emerald-700 font-bold' : 'text-slate-500'}>
                        {offer ? `✓ Offer: ${offer.offerReference} (${offer.status})` : '• Offer Not Issued'}
                      </span>
                      <span className={rec.accountStatus === 'ACTIVE' ? 'text-emerald-700 font-bold' : 'text-slate-500'}>
                        {rec.accountStatus === 'ACTIVE' ? '✓ Account Active' : `• DOJ: ${rec.joiningDate}`}
                      </span>
                    </div>

                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {!rec.kycVerified && user && (
                        <button
                          type="button"
                          onClick={async () => {
                            try {
                              const r = await verifyOnboardingKycAndBgv(
                                rec.id,
                                { panVerified: true, aadhaarVerified: true, bgvStatus: 'verified' },
                                user
                              );
                              addToast({
                                type: 'success',
                                title: r.offerGenerated ? 'KYC Verified & Offer Auto-Issued' : 'KYC & BGV Verified',
                                message: r.offerGenerated && r.offer
                                  ? `Auto-generated ${r.offer.offerReference} under Admin authorization.`
                                  : 'KYC verified. Awaiting Admin onboarding approval.',
                              });
                            } catch (err: unknown) {
                              addToast({ type: 'error', title: 'KYC Error', message: err instanceof Error ? err.message : 'Failed' });
                            }
                          }}
                          className="px-2.5 py-1 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-[10.5px] font-bold text-[#0B1F3A] cursor-pointer"
                        >
                          Verify KYC & BGV
                        </button>
                      )}

                      {!rec.adminApproved && user && rec.stage !== 'REVOKED' && (
                        <button
                          type="button"
                          onClick={async () => {
                            try {
                              const r = await approveOnboardingAndTriggerOffer(rec.id, user);
                              addToast({
                                type: 'success',
                                title: r.offerGenerated ? 'Approved & Offer Generated' : 'Admin Approval Recorded',
                                message: r.offerGenerated && r.offer
                                  ? `Generated ${r.offer.offerReference} (${r.offer.pdfFileName}).`
                                  : `Pending: ${r.waitingReasons?.join(', ')}`,
                              });
                            } catch (err: unknown) {
                              addToast({ type: 'error', title: 'Approval Blocked', message: err instanceof Error ? err.message : 'Failed' });
                            }
                          }}
                          className="px-2.5 py-1 rounded-lg bg-[#0B1F3A] text-[#F5D061] text-[10.5px] font-bold cursor-pointer"
                        >
                          Approve Onboarding
                        </button>
                      )}

                      {offer?.pdfDataUrl && (
                        <a
                          href={offer.pdfDataUrl}
                          download={offer.pdfFileName}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-200 hover:bg-slate-300 text-[#0B1F3A] text-[10.5px] font-bold"
                        >
                          <Download size={11} />
                          <span>Offer PDF</span>
                        </a>
                      )}

                      {offer && (
                        <Link
                          to={`/offer-portal/${offer.verificationToken}`}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-indigo-200 bg-indigo-50 text-indigo-800 text-[10.5px] font-bold"
                        >
                          <ExternalLink size={11} />
                          <span>Candidate Portal</span>
                        </Link>
                      )}

                      {user && offer?.status === 'ACCEPTED' && rec.accountStatus !== 'ACTIVE' && (
                        <button
                          type="button"
                          onClick={async () => {
                            try {
                              const res = await activateOnboardedEmployeeAccount(rec.id, user, {
                                joiningFormalitiesCompleted: true,
                              });
                              addToast({
                                type: 'success',
                                title: 'Employee Account Activated',
                                message: `${rec.fullName} activated across Directory, Attendance & Payroll. Password setup token ready (${res.passwordSetupToken.slice(0, 12)}...).`,
                              });
                            } catch (err: unknown) {
                              addToast({ type: 'error', title: 'Activation Gated', message: err instanceof Error ? err.message : 'Cannot activate yet' });
                            }
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[10.5px] font-bold cursor-pointer"
                        >
                          <ShieldCheck size={11} />
                          <span>Complete Joining & Activate</span>
                        </button>
                      )}

                      {offer?.emailDeliveryStatus === 'SENT' && (
                        <span className="inline-flex items-center gap-1 text-[10px] text-emerald-700 font-semibold ml-auto">
                          <MailCheck size={11} />
                          Emailed
                        </span>
                      )}
                      {rec.accountStatus === 'ACTIVE' && (
                        <span className="inline-flex items-center gap-1 text-[10px] text-emerald-700 font-bold ml-auto">
                          <CheckCircle2 size={11} />
                          Active Staff
                        </span>
                      )}
                      {rec.stage === 'REVOKED' && (
                        <span className="inline-flex items-center gap-1 text-[10px] text-rose-700 font-bold ml-auto">
                          <AlertCircle size={11} />
                          Revoked
                        </span>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

const Field: React.FC<{
  label: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  type?: string;
  required?: boolean;
  maxLength?: number;
  inputMode?: React.HTMLAttributes<HTMLInputElement>['inputMode'];
  pattern?: string;
}> = ({ label, value, onChange, placeholder, type = 'text', required, maxLength, inputMode, pattern }) => (
  <div>
    <label className="block font-bold text-slate-600 mb-1">{label}</label>
    <input
      type={type}
      required={required}
      value={value}
      maxLength={maxLength}
      inputMode={inputMode}
      pattern={pattern}
      onChange={(e) => onChange(e.target.value)}
      placeholder={placeholder}
      className="w-full h-9 px-3 rounded-xl border border-slate-200 font-semibold text-[#0B1F3A]"
    />
  </div>
);

export default EmployeeOnboardingPage;
