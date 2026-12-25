// ──────────────────────────────────────────────────
// Golden Leaf Finance — Complete Multi-Step Customer Registration
// Enterprise Microfinance Onboarding with Full Step Validation, 
// Live EMI Calculation, KYC Uploads, Bank Details & Verification
// ──────────────────────────────────────────────────

import React, { useState, useMemo, useEffect, useRef } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import {
  ArrowRight, ArrowLeft, CheckCircle2, User, Shield, Users,
  UploadCloud, FileText, Check, RotateCcw, Save, Lock, AlertCircle,
  CreditCard, Landmark, DollarSign, Calculator, Eye, Trash2, CheckCircle,
  ChevronDown, Loader2, FileSpreadsheet, FileCheck2, Paperclip, Home
} from 'lucide-react';
import { clsx } from 'clsx';
import { useUIStore, useAuthStore } from '../../store';
import { createClientEnrollment } from '../../services/clientService';
import { creditManagerService, matchBranchId } from '../../services/creditManagerService';
import { getCenters } from '../../services/centerService';
import { getStoredBranches } from '../../services/branchService';
import {
  getBranchCollectionGroups,
  refreshMonitoringDataFromCloud,
  type BranchCollectionGroup,
} from '../../services/monitoringDataService';
import { filterGroupsForActor } from '../../utils/croAccessScope';
import { GroupEnrollmentHub } from './components/GroupEnrollmentHub';
import {
  buildEnrollmentFormPatchFromMember,
  type EnrolledGroupMember,
} from '../../utils/groupEnrollmentHelpers';
import { GOLDEN_LEAF_LOGO_DATA_URL } from '../../utils/logoDataUrl';
import { uploadCustomerPhoto, uploadKYCDocument, uploadImage } from '../../services/cloudinary';
import { DobInput, Modal } from '../../components/ui';
import { calculateAge, parseDobToDate } from '../../utils/dateUtils';
import { calculateGroupLoanFees, getGroupLoanSlabForWeeks } from '../../services/groupLoanSlabService';
import {
  getCyclePerInstallmentSuffix,
  getCycleUnitLabel,
  normalizeLoanCycle,
  type LoanCollectionCycle,
} from '../../utils/loanCycleRules';
import { checkAllKycDuplicates, type DuplicateCheckResult } from '../../services/kycDuplicateCheckService';
import {
  getPincodeDetailsSync,
  fetchPincodeDetails,
  resolvePincodeByLocationSync,
  fetchPincodeByLocation,
} from '../../services/pincodeService';
import { extractGroupCode } from '../../utils/groupEnrollmentHelpers';
import { getMonitoredCustomers } from '../../services/monitoringDataService';
import {
  type CustomerRegistrationDraft,
  type CustomerRegistrationDraftDocs,
  hasMeaningfulDraftContent,
  saveCustomerRegistrationDraft,
  loadCustomerRegistrationDraft,
  clearCustomerRegistrationDraft,
  saveBackupCustomerDraft,
  loadBackupCustomerDraft,
  clearBackupCustomerDraft,
} from '../../utils/customerRegistrationDraft';

interface StepDef {
  id: string;
  label: string;
  subtitle: string;
  icon: React.ReactNode;
}

const steps: StepDef[] = [
  { id: 'personal', label: '1. PERSONAL INFO', subtitle: 'Identity, Govt IDs & address', icon: <User size={15} /> },
  { id: 'kyc_bank', label: '2. KYC & BANK DETAILS', subtitle: 'Bank A/C & KYC document uploads', icon: <Shield size={15} /> },
  { id: 'nominee_guarantor', label: '3. NOMINEE DETAILS', subtitle: 'Family nominee particulars', icon: <Users size={15} /> },
  { id: 'loan_setup', label: '4. LOAN & EMI SETUP', subtitle: 'Product, principal & EMI schedule', icon: <Calculator size={15} /> },
  { id: 'review_submit', label: '5. REVIEW & SUBMIT', subtitle: 'Compliance check & enrollment', icon: <CheckCircle2 size={15} /> },
];

const QUICK_AMOUNTS = [15000, 20000, 25000, 30000, 40000, 50000, 75000, 100000];

export const TENOR_PRESETS = [
  { value: '15', label: '15 Weeks (~3.5 Months)' },
  { value: '18', label: '18 Weeks (~4.2 Months)' },
  { value: '20', label: '20 Weeks (~4.5 Months)' },
  { value: '25', label: '25 Weeks (~6 Months)' },
  { value: '28', label: '28 Weeks (~6.5 Months)' },
  { value: '30', label: '30 Weeks (~7 Months)' },
  { value: '50', label: '50 Weeks (~12 Months)' },
];

export const OCCUPATION_OPTIONS = [
  { value: 'Agri & Dairy Livestock', label: 'Agri & Dairy Livestock', icon: '🌾' },
  { value: 'Petty Grocery / Kirana Shop', label: 'Petty Grocery / Kirana Shop', icon: '🛒' },
  { value: 'Tailoring & Garment Works', label: 'Tailoring & Garment Works', icon: '🧵' },
  { value: 'Street Vending / Vegetable Sales', label: 'Street Vending / Vegetable Sales', icon: '🍎' },
  { value: 'Small Eatery / Tea Stall', label: 'Small Eatery / Tea Stall', icon: '☕' },
  { value: 'Handicrafts & Handloom', label: 'Handicrafts & Handloom', icon: '🧶' },
  { value: 'Electrician / Plumber / Mechanic', label: 'Electrician / Plumber / Mechanic', icon: '⚡' },
  { value: 'Auto / Cab / Commercial Driver', label: 'Auto / Cab / Commercial Driver', icon: '🛺' },
  { value: 'Construction & Daily Wage Worker', label: 'Construction & Daily Wage Worker', icon: '🧱' },
  { value: 'Salaried Worker / Domestic Help', label: 'Salaried Worker / Domestic Help', icon: '🧹' },
  { value: 'Beauty Parlour / Wellness', label: 'Beauty Parlour / Wellness', icon: '💇' },
  { value: 'Carpentry & Woodwork', label: 'Carpentry & Woodwork', icon: '🪚' },
  { value: 'Fisheries & Meat Vending', label: 'Fisheries & Meat Vending', icon: '🐟' },
  { value: 'Other Self-Employed', label: 'Other Self-Employed / Business', icon: '💼' },
];

export const HOUSE_OWNERSHIP_OPTIONS = [
  { value: 'Own House', label: 'Own House' },
  { value: 'Rented House', label: 'Rented House' },
  { value: 'Family / Ancestral Property', label: 'Family / Ancestral Property' },
  { value: 'Lease Agreement', label: 'Lease Agreement' },
  { value: 'Company / Staff Quarters', label: 'Company / Staff Quarters' },
];

export const CENTER_OPTIONS: Array<{ value: string; label: string }> = [];

export const GROUP_OPTIONS: Array<{ value: string; label: string }> = [];

export const BANK_OPTIONS = [
  { value: 'State Bank of India (SBI)', label: 'State Bank of India (SBI)' },
  { value: 'Indian Bank', label: 'Indian Bank' },
  { value: 'Canara Bank', label: 'Canara Bank' },
  { value: 'Bank of Baroda', label: 'Bank of Baroda' },
  { value: 'HDFC Bank', label: 'HDFC Bank' },
  { value: 'ICICI Bank', label: 'ICICI Bank' },
  { value: 'Tamilnad Mercantile Bank (TMB)', label: 'Tamilnad Mercantile Bank (TMB)' },
  { value: 'Axis Bank', label: 'Axis Bank' },
  { value: 'Punjab National Bank (PNB)', label: 'Punjab National Bank (PNB)' },
  { value: 'Union Bank of India', label: 'Union Bank of India' },
  { value: 'Tamil Nadu Grama Bank', label: 'Tamil Nadu Grama Bank' },
  { value: 'City Union Bank (CUB)', label: 'City Union Bank (CUB)' },
  { value: 'Karur Vysya Bank (KVB)', label: 'Karur Vysya Bank (KVB)' },
  { value: 'Equitas Small Finance Bank', label: 'Equitas Small Finance Bank' },
  { value: 'Ujjivan Small Finance Bank', label: 'Ujjivan Small Finance Bank' },
  { value: 'Other Scheduled Bank', label: 'Other Scheduled Bank' },
];

export const NOMINEE_RELATION_OPTIONS = [
  { value: 'Spouse', label: 'Spouse (Husband / Wife)' },
  { value: 'Husband', label: 'Husband' },
  { value: 'Wife', label: 'Wife' },
  { value: 'Mother', label: 'Mother' },
  { value: 'Father', label: 'Father' },
  { value: 'Son', label: 'Son' },
  { value: 'Daughter', label: 'Daughter' },
  { value: 'Brother', label: 'Brother' },
  { value: 'Sister', label: 'Sister' },
  { value: 'Uncle', label: 'Uncle' },
  { value: 'Aunt', label: 'Aunt' },
  { value: 'Other Relative', label: 'Other Relative' },
];

export const GUARANTOR_RELATION_OPTIONS = [
  { value: 'Husband', label: 'Husband' },
  { value: 'Father', label: 'Father' },
  { value: 'Brother', label: 'Brother' },
  { value: 'Adult Son', label: 'Adult Son' },
  { value: 'JLG Center Leader', label: 'JLG Center Leader' },
  { value: 'Mother', label: 'Mother' },
  { value: 'Sister', label: 'Sister' },
  { value: 'Adult Daughter', label: 'Adult Daughter' },
  { value: 'Spouse', label: 'Spouse' },
  { value: 'Uncle', label: 'Uncle' },
  { value: 'Friend / Neighbor', label: 'Friend / Neighbor' },
  { value: 'Relative / Other', label: 'Relative / Other' },
];

export const LOAN_PURPOSE_OPTIONS = [
  { value: 'Working capital for small trade / retail shop', label: 'Working capital for small trade / retail shop' },
  { value: 'Dairy livestock & cattle fodder purchase', label: 'Dairy livestock & cattle fodder purchase' },
  { value: 'Kirana / provision grocery stock purchase', label: 'Kirana / provision grocery stock purchase' },
  { value: 'Agriculture inputs, seeds & seasonal farming', label: 'Agriculture inputs, seeds & seasonal farming' },
  { value: 'Tailoring & garment manufacturing equipment', label: 'Tailoring & garment manufacturing equipment' },
  { value: 'Vegetable & fruit market vending capital', label: 'Vegetable & fruit market vending capital' },
  { value: 'Handicrafts, pottery & raw materials', label: 'Handicrafts, pottery & raw materials' },
  { value: 'Children school / college educational expenses', label: 'Children school / college educational expenses' },
  { value: 'Home renovation & roof / sanitation repair', label: 'Home renovation & roof / sanitation repair' },
  { value: 'Medical & emergency family needs', label: 'Medical & emergency family needs' },
  { value: 'Other micro-business / livelihood activity', label: 'Other micro-business / livelihood activity' },
];

export const LOAN_PRODUCT_OPTIONS = [
  { value: 'Weekly Micro-Loan (JLG / SHG Standard)', label: 'Weekly Micro-Loan (JLG / SHG Standard)' },
  { value: 'Daily Business Trader Loan (Kirana / Market)', label: 'Daily Business Trader Loan (Kirana / Market)' },
  { value: 'Agri & Livestock Term Loan', label: 'Agri & Livestock Term Loan' },
  { value: 'Women Entrepreneur Emergency Loan', label: 'Women Entrepreneur Emergency Loan' },
  { value: 'Micro-Enterprise Growth Loan', label: 'Micro-Enterprise Growth Loan' },
  { value: 'Seasonal Festive Merchant Loan', label: 'Seasonal Festive Merchant Loan' },
  { value: 'Other Loan Product Scheme', label: 'Other Loan Product Scheme' },
];

const CustomerRegistrationPage: React.FC = () => {
  const navigate = useNavigate();
  const { addToast } = useUIStore();
  const currentUser = useAuthStore((s) => s.user);
  const rawRole = (currentUser?.customClaims?.role || (currentUser as any)?.role || 'cro').toString().toLowerCase();
  const userRole = rawRole === 'bm' ? 'branch_manager' : rawRole === 'cm' ? 'credit_manager' : rawRole;
  const isCRE = userRole === 'cro' || userRole === 'collection_agent' || userRole === 'agent' || userRole === 'field_officer';
  const canFixInterest = userRole === 'admin' || userRole === 'branch_manager' || userRole === 'credit_manager' || userRole === 'area_manager';
  const canViewCustomers = userRole === 'admin' || userRole === 'branch_manager' || userRole === 'credit_manager' || userRole === 'area_manager';

  interface EnrolledSuccessDetails {
    clientId: string;
    fullName: string;
    centerName: string;
    groupId: string;
    loanAmount: number;
    weeklyEMI: number;
    tenorWeeks: number;
    repaymentFrequency: string;
    isBmGroupPlan?: boolean;
  }

  const [enrolledSuccessData, setEnrolledSuccessData] = useState<EnrolledSuccessDetails | null>(null);
  const [duplicateKycMatch, setDuplicateKycMatch] = useState<DuplicateCheckResult | null>(null);
  const [duplicateNomineeMatch, setDuplicateNomineeMatch] = useState<DuplicateCheckResult | null>(null);
  const [currentStep, setCurrentStep] = useState(0);
  const [maxCompletedStep, setMaxCompletedStep] = useState(-1);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isRegisteredCompleted, setIsRegisteredCompleted] = useState(false);
  const submitLockRef = useRef(false);

  // Combobox states for Dropdown + Manual Entry
  const [isOccupationOpen, setIsOccupationOpen] = useState(false);
  const [isHouseOpen, setIsHouseOpen] = useState(false);
  const [isGroupOpen, setIsGroupOpen] = useState(false);
  const [isBankOpen, setIsBankOpen] = useState(false);
  const [isNomineeRelationOpen, setIsNomineeRelationOpen] = useState(false);
  const [isGuarantorRelationOpen, setIsGuarantorRelationOpen] = useState(false);
  const [isLoanPurposeOpen, setIsLoanPurposeOpen] = useState(false);
  const [isLoanProductOpen, setIsLoanProductOpen] = useState(false);
  const [isCustomTenor, setIsCustomTenor] = useState(false);

  const occupationRef = useRef<HTMLDivElement>(null);
  const houseRef = useRef<HTMLDivElement>(null);
  const groupRef = useRef<HTMLDivElement>(null);
  const bankRef = useRef<HTMLDivElement>(null);
  const nomineeRelationRef = useRef<HTMLDivElement>(null);
  const guarantorRelationRef = useRef<HTMLDivElement>(null);
  const loanPurposeRef = useRef<HTMLDivElement>(null);
  const loanProductRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (occupationRef.current && !occupationRef.current.contains(e.target as Node)) {
        setIsOccupationOpen(false);
      }
      if (houseRef.current && !houseRef.current.contains(e.target as Node)) {
        setIsHouseOpen(false);
      }
      if (groupRef.current && !groupRef.current.contains(e.target as Node)) {
        setIsGroupOpen(false);
      }
      if (bankRef.current && !bankRef.current.contains(e.target as Node)) {
        setIsBankOpen(false);
      }
      if (nomineeRelationRef.current && !nomineeRelationRef.current.contains(e.target as Node)) {
        setIsNomineeRelationOpen(false);
      }
      if (guarantorRelationRef.current && !guarantorRelationRef.current.contains(e.target as Node)) {
        setIsGuarantorRelationOpen(false);
      }
      if (loanPurposeRef.current && !loanPurposeRef.current.contains(e.target as Node)) {
        setIsLoanPurposeOpen(false);
      }
      if (loanProductRef.current && !loanProductRef.current.contains(e.target as Node)) {
        setIsLoanProductOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
  return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Active branch context for group enrollment & persistence
  const selectedStoreBranchId = useUIStore((s) => s.selectedBranchId);
  const { activeBranchId, activeBranchName } = useMemo(() => {
    const list = getStoredBranches();
    const claimId = currentUser?.customClaims?.branchId || (currentUser as any)?.branchId;
    const claimName = currentUser?.customClaims?.branchName || (currentUser as any)?.branchName;
    const targetToken =
      (selectedStoreBranchId && selectedStoreBranchId !== 'all' ? selectedStoreBranchId : '') ||
      claimId ||
      claimName ||
      '';
    const clean = targetToken.trim().toLowerCase();
    const matched = targetToken
      ? list.find(
          (b) =>
            b.id.toLowerCase() === clean ||
            (b.code || '').toLowerCase() === clean ||
            b.name.toLowerCase() === clean
        ) ||
        list.find(
          (b) =>
            matchBranchId(targetToken, b.id) ||
            (b.code ? matchBranchId(targetToken, b.code) : false) ||
            matchBranchId(targetToken, b.name)
        )
      : list[0];
    return {
      activeBranchId: matched?.id || claimId || list[0]?.id || 'BR-01',
      activeBranchName: matched?.name || claimName || list[0]?.name || 'Assigned Branch',
    };
  }, [currentUser, selectedStoreBranchId]);

  // Group Enrollment Hub state (selected group + member being modified)
  const location = useLocation();
  const [selectedEnrollmentGroup, setSelectedEnrollmentGroup] =
    useState<BranchCollectionGroup | null>(null);
  const [editingMember, setEditingMember] = useState<EnrolledGroupMember | null>(null);
  const [hubRefreshRev, setHubRefreshRev] = useState(0);
  const formCardRef = useRef<HTMLDivElement>(null);

  // Auto-select group if navigated from CRO Dashboard / Collection Groups with ?groupId=
  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const groupIdParam = params.get('groupId');
    if (!groupIdParam) return;
    const rawGroups = getBranchCollectionGroups(activeBranchId || null);
    const allGroups = isCRE ? filterGroupsForActor(rawGroups, currentUser) : rawGroups;
    const matched = allGroups.find(
      (g) => g.id.toLowerCase() === groupIdParam.trim().toLowerCase()
    );
    if (matched) {
      setSelectedEnrollmentGroup(matched);
      if (matched.tenorWeeks && !TENOR_PRESETS.some((t) => t.value === String(matched.tenorWeeks))) {
        setIsCustomTenor(true);
      }
      setFormData((prev) => ({
        ...prev,
        branchId: matched.branchId || activeBranchId,
        centerName: `${matched.id} - ${matched.name}`,
        groupId: `${matched.id} (${matched.name})`,
        ...(matched.loanAmount ? { requestedAmount: String(matched.loanAmount) } : {}),
        ...(matched.tenorWeeks ? { tenorWeeks: String(matched.tenorWeeks) } : {}),
        ...(matched.collectionFrequency ? { repaymentFrequency: matched.collectionFrequency } : {}),
        ...(matched.interestRateAnnual ? { interestRateAnnual: String(matched.interestRateAnnual) } : {}),
      }));
    }
  }, [location.search, activeBranchId]);

  // Resilient official Golden Leaf logo src
  const [logoSrc, setLogoSrc] = useState<string>('/logo-icon.png');
  const handleLogoError = () => {
    if (logoSrc === '/logo-icon.png') {
      setLogoSrc('/logo.png');
    } else if (logoSrc !== GOLDEN_LEAF_LOGO_DATA_URL) {
      setLogoSrc(GOLDEN_LEAF_LOGO_DATA_URL);
    }
  };

  // Dynamically loaded collection groups (CROs only see groups assigned to them)
  const [branchGroups, setBranchGroups] = useState<BranchCollectionGroup[]>(() => {
    const raw = getBranchCollectionGroups(activeBranchId || null);
    return isCRE ? filterGroupsForActor(raw, currentUser) : raw;
  });
  const [groupOptions, setGroupOptions] = useState<Array<{ value: string; label: string }>>([]);

  useEffect(() => {
    const syncCentersAndGroups = () => {
      const rawGroups = getBranchCollectionGroups(activeBranchId || null);
      const groups = isCRE ? filterGroupsForActor(rawGroups, currentUser) : rawGroups;
      setBranchGroups(Array.isArray(groups) ? groups : []);
      if (Array.isArray(groups) && groups.length > 0) {
        setGroupOptions(
          groups.map((g) => ({
            value: `${g.id} (${g.name})`,
            label: `${g.id} (${g.name})`,
          }))
        );
      } else {
        setGroupOptions([]);
      }
    };

    syncCentersAndGroups();
    void refreshMonitoringDataFromCloud(false);
    const handleFocus = () => {
      void refreshMonitoringDataFromCloud(false);
    };
    window.addEventListener('glf-collection-groups-updated', syncCentersAndGroups);
    window.addEventListener('storage', syncCentersAndGroups);
    window.addEventListener('focus', handleFocus);
  return () => {
      window.removeEventListener('glf-collection-groups-updated', syncCentersAndGroups);
      window.removeEventListener('storage', syncCentersAndGroups);
      window.removeEventListener('focus', handleFocus);
    };
  }, [activeBranchId, hubRefreshRev]);

  // Auto-generate client ID
  const [generatedClientId] = useState(() => `GLF-C-${Math.floor(10000 + Math.random() * 90000)}`);

  // Document Upload State & Previews
  const [photoPreview, setPhotoPreview] = useState<string | null>(null);
  const [aadhaarDocName, setAadhaarDocName] = useState<string | null>(null);
  const [aadhaarPreview, setAadhaarPreview] = useState<string | null>(null);
  const [aadhaarBackDocName, setAadhaarBackDocName] = useState<string | null>(null);
  const [aadhaarBackPreview, setAadhaarBackPreview] = useState<string | null>(null);
  const [isUploadingAadhaarBack, setIsUploadingAadhaarBack] = useState(false);
  const [panDocName, setPanDocName] = useState<string | null>(null);
  const [panPreview, setPanPreview] = useState<string | null>(null);
  const [voterDocName, setVoterDocName] = useState<string | null>(null);
  const [voterPreview, setVoterPreview] = useState<string | null>(null);
  const [smartCardDocName, setSmartCardDocName] = useState<string | null>(null);
  const [smartCardPreview, setSmartCardPreview] = useState<string | null>(null);
  const [passbookDocName, setPassbookDocName] = useState<string | null>(null);
  const [passbookPreview, setPassbookPreview] = useState<string | null>(null);
  const [otherDocName, setOtherDocName] = useState<string | null>(null);
  const [otherDocTitle, setOtherDocTitle] = useState<string>('');
  const [otherPreview, setOtherPreview] = useState<string | null>(null);

  // Nominee Photo & KYC Document Upload State & Previews
  const [nomineePhotoPreview, setNomineePhotoPreview] = useState<string | null>(null);
  const [nomineeAadhaarDocName, setNomineeAadhaarDocName] = useState<string | null>(null);
  const [nomineeAadhaarPreview, setNomineeAadhaarPreview] = useState<string | null>(null);
  const [nomineeAadhaarBackDocName, setNomineeAadhaarBackDocName] = useState<string | null>(null);
  const [nomineeAadhaarBackPreview, setNomineeAadhaarBackPreview] = useState<string | null>(null);
  const [isUploadingNomineeAadhaarBack, setIsUploadingNomineeAadhaarBack] = useState(false);
  const [nomineePanDocName, setNomineePanDocName] = useState<string | null>(null);
  const [nomineePanPreview, setNomineePanPreview] = useState<string | null>(null);
  const [nomineeVoterDocName, setNomineeVoterDocName] = useState<string | null>(null);
  const [nomineeVoterPreview, setNomineeVoterPreview] = useState<string | null>(null);

  // Cloudinary upload status indicators
  const [isUploadingPhoto, setIsUploadingPhoto] = useState(false);
  const [isUploadingAadhaar, setIsUploadingAadhaar] = useState(false);
  const [isUploadingPan, setIsUploadingPan] = useState(false);
  const [isUploadingVoter, setIsUploadingVoter] = useState(false);
  const [isUploadingSmartCard, setIsUploadingSmartCard] = useState(false);
  const [isUploadingPassbook, setIsUploadingPassbook] = useState(false);
  const [isUploadingOther, setIsUploadingOther] = useState(false);
  const [isUploadingNomineePhoto, setIsUploadingNomineePhoto] = useState(false);
  const [isUploadingNomineeAadhaar, setIsUploadingNomineeAadhaar] = useState(false);
  const [isUploadingNomineePan, setIsUploadingNomineePan] = useState(false);
  const [isUploadingNomineeVoter, setIsUploadingNomineeVoter] = useState(false);

  // Form State - Starts completely empty so all data is entered manually
  const [formData, setFormData] = useState({
    clientId: generatedClientId,
    // Step 1: Personal & Socio-Economic Info
    fullName: '',
    guardianName: '',
    phone: '',
    alternatePhone: '',
    email: '',
    dob: '',
    age: '',
    gender: '',
    maritalStatus: '',
    occupation: '',
    monthlyIncome: '',
    monthlyExpenses: '',
    houseOwnership: '',
    yearsInResidence: '',
    address: '',
    addressLine2: '',
    landmark: '',
    village: '',
    city: '',
    district: '',
    state: '',
    pincode: '',
    branchId: '',
    centerName: '',
    groupId: '',

    // Step 2: KYC & Bank Info
    aadhaarNumber: '',
    panNumber: '',
    voterId: '',
    rationCard: '',
    bankName: '',
    accountNumber: '',
    confirmAccountNumber: '',
    ifscCode: '',
    accountHolderName: '',

    // Step 3: Nominee & Guarantor Info
    nomineeName: '',
    nomineeRelation: '',
    nomineePhone: '',
    nomineeAadhaar: '',
    nomineeDob: '',
    nomineeAge: '',
    nomineePanNumber: '',
    nomineeVoterId: '',
    nomineeRationCard: '',
    nomineeSameAddress: false,
    nomineeAddress: '',
    guarantorName: '',
    guarantorRelation: '',
    guarantorPhone: '',
    guarantorAadhaar: '',
    guarantorIncome: '',
    groupGuaranteeConsent: false,

    // Step 4: Loan Requirements & Repayment Setup
    loanProduct: '',
    requestedAmount: '',
    tenorWeeks: '',
    repaymentFrequency: '',
    interestRateAnnual: '',
    loanPurpose: '',

    // Step 5: Officer Declaration
    physicalVisitDone: false,
    originalDocsVerified: false,
    groupConsentVerified: false,
    officerRemarks: '',
  });
  const [manualProposedEmi, setManualProposedEmi] = useState<string | null>(null);

  // Draft Auto-Save & Restore (survives accidental navigation to other sections)
  const draftUserKey = currentUser?.uid || (currentUser as any)?.id || currentUser?.email || 'default';
  const [lastDraftSavedAt, setLastDraftSavedAt] = useState<string | null>(null);
  const [restoredFromDraftAt, setRestoredFromDraftAt] = useState<string | null>(null);
  const [availableRestoreDraft, setAvailableRestoreDraft] = useState<CustomerRegistrationDraft | null>(null);
  const draftInitializedRef = useRef(false);
  const latestDraftRef = useRef<{
    draftUserKey: string;
    isRegisteredCompleted: boolean;
    hasContent: boolean;
    snapshot: CustomerRegistrationDraft;
  } | null>(null);

  const buildDraftSnapshot = (): CustomerRegistrationDraft => ({
    savedAt: new Date().toISOString(),
    branchId: formData.branchId || activeBranchId,
    currentStep,
    maxCompletedStep,
    isCustomTenor,
    selectedGroupId: selectedEnrollmentGroup?.id || '',
    editingMemberClientId: editingMember?.clientId || null,
    formData: { ...formData },
    docs: {
      photoPreview,
      aadhaarDocName,
      aadhaarPreview,
      aadhaarBackDocName,
      aadhaarBackPreview,
      panDocName,
      panPreview,
      voterDocName,
      voterPreview,
      smartCardDocName,
      smartCardPreview,
      passbookDocName,
      passbookPreview,
      otherDocName,
      otherDocTitle,
      otherPreview,
      nomineePhotoPreview,
      nomineeAadhaarDocName,
      nomineeAadhaarPreview,
      nomineeAadhaarBackDocName,
      nomineeAadhaarBackPreview,
      nomineePanDocName,
      nomineePanPreview,
      nomineeVoterDocName,
      nomineeVoterPreview,
    },
  });

  const applyDraftSnapshot = (draft: CustomerRegistrationDraft, toastTitle?: string) => {
    lastLocEditRef.current = 'auto';
    setFormData((prev) => ({
      ...prev,
      ...draft.formData,
      clientId: draft.formData?.clientId || prev.clientId,
    }));

    const docs: Partial<CustomerRegistrationDraftDocs> = draft.docs || {};
    setPhotoPreview(docs.photoPreview ?? null);
    setAadhaarDocName(docs.aadhaarDocName ?? null);
    setAadhaarPreview(docs.aadhaarPreview ?? null);
    setAadhaarBackDocName(docs.aadhaarBackDocName ?? null);
    setAadhaarBackPreview(docs.aadhaarBackPreview ?? null);
    setPanDocName(docs.panDocName ?? null);
    setPanPreview(docs.panPreview ?? null);
    setVoterDocName(docs.voterDocName ?? null);
    setVoterPreview(docs.voterPreview ?? null);
    setSmartCardDocName(docs.smartCardDocName ?? null);
    setSmartCardPreview(docs.smartCardPreview ?? null);
    setPassbookDocName(docs.passbookDocName ?? null);
    setPassbookPreview(docs.passbookPreview ?? null);
    setOtherDocName(docs.otherDocName ?? null);
    setOtherDocTitle(docs.otherDocTitle ?? '');
    setOtherPreview(docs.otherPreview ?? null);
    setNomineePhotoPreview(docs.nomineePhotoPreview ?? null);
    setNomineeAadhaarDocName(docs.nomineeAadhaarDocName ?? null);
    setNomineeAadhaarPreview(docs.nomineeAadhaarPreview ?? null);
    setNomineeAadhaarBackDocName(docs.nomineeAadhaarBackDocName ?? null);
    setNomineeAadhaarBackPreview(docs.nomineeAadhaarBackPreview ?? null);
    setNomineePanDocName(docs.nomineePanDocName ?? null);
    setNomineePanPreview(docs.nomineePanPreview ?? null);
    setNomineeVoterDocName(docs.nomineeVoterDocName ?? null);
    setNomineeVoterPreview(docs.nomineeVoterPreview ?? null);

    setIsCustomTenor(Boolean(draft.isCustomTenor));
    const safeMax = Math.max(-1, Math.min(steps.length - 1, Number(draft.maxCompletedStep ?? -1)));
    const safeStep = Math.max(0, Math.min(steps.length - 1, Number(draft.currentStep ?? 0)));
    setMaxCompletedStep(safeMax);
    setCurrentStep(safeStep);

    if (draft.selectedGroupId) {
      const branchGroups = getBranchCollectionGroups(draft.branchId || activeBranchId || null);
      const matched = branchGroups.find(
        (g) => g.id.toLowerCase() === draft.selectedGroupId.trim().toLowerCase()
      );
      if (matched) {
        setSelectedEnrollmentGroup(matched);
      }
    }

    setErrors({});
    setIsRegisteredCompleted(false);
    setRestoredFromDraftAt(draft.savedAt || new Date().toISOString());
    setLastDraftSavedAt(draft.savedAt || new Date().toISOString());
    setAvailableRestoreDraft(null);
    if (draft.formData?.pincode && String(draft.formData.pincode).length === 6) {
      setPincodeAutoStatus('verified');
    }

    if (toastTitle) {
      addToast({
        type: 'info',
        title: toastTitle,
        message: draft.formData?.fullName
          ? `Restored details for "${draft.formData.fullName}". You can continue filling or discard the draft.`
          : 'Your previously entered registration details have been restored.',
      });
    }
  };

  // Auto-restore saved draft on mount so accidental section switches never lose entered data
  useEffect(() => {
    if (draftInitializedRef.current) return;
    draftInitializedRef.current = true;

    const saved = loadCustomerRegistrationDraft(draftUserKey);
    const backup = loadBackupCustomerDraft(draftUserKey);
    const params = new URLSearchParams(location.search);
    const urlGroupId = (params.get('groupId') || '').trim().toLowerCase();

    if (saved && hasMeaningfulDraftContent(saved.formData, saved.docs)) {
      const sameGroupOrFree =
        !urlGroupId ||
        !saved.selectedGroupId ||
        saved.selectedGroupId.toLowerCase() === urlGroupId;
      if (sameGroupOrFree) {
        applyDraftSnapshot(saved, 'Draft Restored');
        return;
      }
      setAvailableRestoreDraft(saved);
      return;
    }

    if (backup && hasMeaningfulDraftContent(backup.formData, backup.docs)) {
      setAvailableRestoreDraft(backup);
    }
  }, [draftUserKey]);

  // Keep latest draft ref synced for immediate flush on route unmount or tab close
  const docsSnapshot: CustomerRegistrationDraftDocs = {
    photoPreview,
    aadhaarDocName,
    aadhaarPreview,
    aadhaarBackDocName,
    aadhaarBackPreview,
    panDocName,
    panPreview,
    voterDocName,
    voterPreview,
    smartCardDocName,
    smartCardPreview,
    passbookDocName,
    passbookPreview,
    otherDocName,
    otherDocTitle,
    otherPreview,
    nomineePhotoPreview,
    nomineeAadhaarDocName,
    nomineeAadhaarPreview,
    nomineeAadhaarBackDocName,
    nomineeAadhaarBackPreview,
    nomineePanDocName,
    nomineePanPreview,
    nomineeVoterDocName,
    nomineeVoterPreview,
  };
  const hasDraftContent = hasMeaningfulDraftContent(formData, docsSnapshot);

  latestDraftRef.current = {
    draftUserKey,
    isRegisteredCompleted,
    hasContent: hasDraftContent,
    snapshot: buildDraftSnapshot(),
  };

  // Debounced live auto-save while typing
  useEffect(() => {
    if (!draftInitializedRef.current || isRegisteredCompleted || !hasDraftContent) return;
    const timer = window.setTimeout(() => {
      const snap = buildDraftSnapshot();
      if (saveCustomerRegistrationDraft(draftUserKey, snap)) {
        setLastDraftSavedAt(snap.savedAt);
      }
    }, 300);
  return () => window.clearTimeout(timer);
  }, [
    draftUserKey,
    isRegisteredCompleted,
    hasDraftContent,
    formData,
    currentStep,
    maxCompletedStep,
    isCustomTenor,
    selectedEnrollmentGroup?.id,
    photoPreview,
    aadhaarDocName,
    aadhaarPreview,
    aadhaarBackDocName,
    aadhaarBackPreview,
    panDocName,
    panPreview,
    voterDocName,
    voterPreview,
    smartCardDocName,
    smartCardPreview,
    passbookDocName,
    passbookPreview,
    otherDocName,
    otherDocTitle,
    otherPreview,
    nomineePhotoPreview,
    nomineeAadhaarDocName,
    nomineeAadhaarPreview,
    nomineeAadhaarBackDocName,
    nomineeAadhaarBackPreview,
    nomineePanDocName,
    nomineePanPreview,
    nomineeVoterDocName,
    nomineeVoterPreview,
  ]);

  // Immediate synchronous flush if user clicks another sidebar section or refreshes page
  useEffect(() => {
    const flushNow = () => {
      const latest = latestDraftRef.current;
      if (!latest || latest.isRegisteredCompleted || !latest.hasContent) return;
      saveCustomerRegistrationDraft(latest.draftUserKey, {
        ...latest.snapshot,
        savedAt: new Date().toISOString(),
      });
    };
    window.addEventListener('beforeunload', flushNow);
    window.addEventListener('pagehide', flushNow);
  return () => {
      window.removeEventListener('beforeunload', flushNow);
      window.removeEventListener('pagehide', flushNow);
      flushNow();
    };
  }, []);

  const handleManualSaveDraft = () => {
    if (!hasDraftContent) {
      addToast({
        type: 'warning',
        title: 'Nothing to Save Yet',
        message: 'Enter customer details first to save a draft.',
      });
      return;
    }
    const snap = buildDraftSnapshot();
    saveCustomerRegistrationDraft(draftUserKey, snap);
    saveBackupCustomerDraft(draftUserKey, snap);
    setLastDraftSavedAt(snap.savedAt);
    setAvailableRestoreDraft(null);
    addToast({
      type: 'success',
      title: 'Draft Saved',
      message: 'All entered customer details are saved safely in Draft. You can restore them anytime.',
    });
  };

  const handleRestoreDraftClick = () => {
    const target = availableRestoreDraft || loadBackupCustomerDraft(draftUserKey) || loadCustomerRegistrationDraft(draftUserKey);
    if (!target || !hasMeaningfulDraftContent(target.formData, target.docs)) {
      addToast({ type: 'info', title: 'No Saved Draft', message: 'No saved draft details were found.' });
      return;
    }
    saveCustomerRegistrationDraft(draftUserKey, target);
    applyDraftSnapshot(target, 'Draft Details Restored');
  };

  const handleDiscardDraft = () => {
    clearCustomerRegistrationDraft(draftUserKey);
    clearBackupCustomerDraft(draftUserKey);
    setLastDraftSavedAt(null);
    setRestoredFromDraftAt(null);
    setAvailableRestoreDraft(null);
    // Reset active form & uploads and clear pending draft ref so auto-save/unmount never re-persists it
    latestDraftRef.current = null;
    setFormData({
      clientId: `GLF-C-${Math.floor(10000 + Math.random() * 90000)}`,
      fullName: '', guardianName: '', phone: '', alternatePhone: '', email: '', dob: '', age: '',
      gender: '', maritalStatus: '', occupation: '', monthlyIncome: '',
      monthlyExpenses: '', houseOwnership: '', yearsInResidence: '', address: '', addressLine2: '',
      landmark: '', village: '', city: '', district: '', state: '', pincode: '',
      branchId: '', centerName: '', groupId: '',
      aadhaarNumber: '', panNumber: '', voterId: '', rationCard: '', bankName: '',
      accountNumber: '', confirmAccountNumber: '', ifscCode: '', accountHolderName: '',
      nomineeName: '', nomineeRelation: '', nomineePhone: '', nomineeAadhaar: '', nomineeDob: '', nomineeAge: '', nomineePanNumber: '', nomineeVoterId: '', nomineeRationCard: '',
      nomineeSameAddress: false, nomineeAddress: '', guarantorName: '', guarantorRelation: '',
      guarantorPhone: '', guarantorAadhaar: '', guarantorIncome: '', groupGuaranteeConsent: false,
      loanProduct: '', requestedAmount: '', tenorWeeks: '', repaymentFrequency: '',
      interestRateAnnual: '', loanPurpose: '',
      physicalVisitDone: false, originalDocsVerified: false, groupConsentVerified: false,
      officerRemarks: '',
    });
    clearAllDocumentUploads();
    setErrors({});
    setIsCustomTenor(false);
    setManualProposedEmi(null);
    setMaxCompletedStep(-1);
    setCurrentStep(0);
    setDuplicateKycMatch(null);
    setDuplicateNomineeMatch(null);
    setIsRegisteredCompleted(false);
    lastLocEditRef.current = 'init';
    setPincodeAutoStatus('idle');
    addToast({
      type: 'info',
      title: 'Draft Cleared',
      message: 'Saved draft has been removed from storage.',
    });
  };

  const lastLocEditRef = useRef<'init' | 'city' | 'pincode' | 'auto'>('init');
  const locRequestIdRef = useRef(0);
  const locAbortRef = useRef<AbortController | null>(null);
  const latestStateRef = useRef(formData.state);
  latestStateRef.current = formData.state;
  const [pincodeAutoStatus, setPincodeAutoStatus] = useState<'idle' | 'loading' | 'verified'>('idle');
  const [villageOptions, setVillageOptions] = useState<string[]>([]);

  // Bidirectional City <-> Pincode auto-fill
  useEffect(() => {
    const mode = lastLocEditRef.current;
    if (mode === 'city') {
      const cleanCity = formData.city.trim();
      if (!cleanCity) {
        locAbortRef.current?.abort();
        setPincodeAutoStatus('idle');
        return;
      }

      const syncMatch = resolvePincodeByLocationSync({
        city: cleanCity,
        state: latestStateRef.current,
        preferDistrictFallback: false,
      });

      if (syncMatch) {
        lastLocEditRef.current = 'auto';
        setFormData(prev => ({
          ...prev,
          pincode: syncMatch.pincode,
          district: syncMatch.district || prev.district,
          state: syncMatch.state || prev.state,
        }));
        setErrors(prev => {
          if (!prev.pincode) return prev;
          const next = { ...prev };
          delete next.pincode;
          return next;
        });
        setPincodeAutoStatus('verified');
        return;
      }

      if (cleanCity.length < 3) {
        setPincodeAutoStatus('idle');
        return;
      }

      const timer = setTimeout(() => {
        locAbortRef.current?.abort();
        const controller = new AbortController();
        locAbortRef.current = controller;
        const reqId = ++locRequestIdRef.current;
        setPincodeAutoStatus('loading');

        fetchPincodeByLocation({
          city: cleanCity,
          state: latestStateRef.current,
          signal: controller.signal,
        }).then((res) => {
          if (reqId !== locRequestIdRef.current || controller.signal.aborted) return;
          if (res) {
            lastLocEditRef.current = 'auto';
            setFormData(prev => ({
              ...prev,
              pincode: res.pincode,
              district: res.district || prev.district,
              state: res.state || prev.state,
            }));
            setErrors(prev => {
              if (!prev.pincode) return prev;
              const next = { ...prev };
              delete next.pincode;
              return next;
            });
            setPincodeAutoStatus('verified');
          } else {
            setPincodeAutoStatus('idle');
          }
        });
      }, 250);

  return () => {
        clearTimeout(timer);
        locAbortRef.current?.abort();
      };
    }

    if (mode === 'pincode') {
      const cleanPin = formData.pincode.replace(/\D/g, '');
      if (cleanPin.length < 6) {
        setPincodeAutoStatus('idle');
        return;
      }

      const local = getPincodeDetailsSync(cleanPin);
      if (local) {
        lastLocEditRef.current = 'auto';
        const localVillage = local.postOfficeName || local.options?.[0] || '';
        if (local.options && local.options.length > 0) {
          setVillageOptions(local.options);
        }
        setFormData(prev => ({
          ...prev,
          village: localVillage || prev.village,
          city: local.city || prev.city,
          district: local.district || local.city || prev.district,
          state: local.state || prev.state,
        }));
        setErrors(prev => {
          if (!prev.city) return prev;
          const next = { ...prev };
          delete next.city;
          return next;
        });
        setPincodeAutoStatus('verified');
      } else {
        setPincodeAutoStatus('loading');
      }

      const reqId = ++locRequestIdRef.current;
      fetchPincodeDetails(cleanPin).then((details) => {
        if (reqId !== locRequestIdRef.current) return;
        if (details) {
          lastLocEditRef.current = 'auto';
          const apiVillage = details.postOfficeName || details.options?.[0] || '';
          if (details.options && details.options.length > 0) {
            setVillageOptions(details.options);
          }
          setFormData(prev => ({
            ...prev,
            village: apiVillage || prev.village,
            city: details.city || prev.city,
            district: details.district || details.city || prev.district,
            state: details.state || prev.state,
          }));
          setErrors(prev => {
            if (!prev.city) return prev;
            const next = { ...prev };
            delete next.city;
            return next;
          });
          setPincodeAutoStatus('verified');
        } else if (!local) {
          setPincodeAutoStatus('idle');
        }
      });
    }
  }, [formData.city, formData.pincode]);

  // Calculate Age from DOB
  const handleDobChange = (e: { target: { name: string; value: string } } | React.ChangeEvent<HTMLInputElement>) => {
    const dobVal = e.target.value;
    let computedAge = formData.age;
    if (dobVal) {
      const calc = calculateAge(dobVal);
      if (!isNaN(calc) && calc > 0 && calc < 120) {
        computedAge = String(calc);
      }
    }
    setFormData(prev => ({ ...prev, dob: dobVal, age: computedAge }));
  };

  // Bidirectional: manual Age input automatically updates DOB
  const handleAgeChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const ageVal = e.target.value.replace(/\D/g, '').slice(0, 3);
    const numAge = parseInt(ageVal, 10);
    let newDob = formData.dob;

    if (!isNaN(numAge) && numAge >= 18 && numAge <= 100) {
      const currentYear = new Date().getFullYear();
      const targetYear = currentYear - numAge;
      const parsed = parseDobToDate(formData.dob);
      if (parsed) {
        const d = String(parsed.getDate()).padStart(2, '0');
        const m = String(parsed.getMonth() + 1).padStart(2, '0');
        newDob = `${d}-${m}-${targetYear}`;
      } else {
        newDob = `01-01-${targetYear}`;
      }
    }

    setFormData(prev => ({ ...prev, age: ageVal, dob: newDob }));
  };

  const handleNomineeDobChange = (
    e: { target: { name: string; value: string } } | React.ChangeEvent<HTMLInputElement>
  ) => {
    const dobVal = e.target.value;
    let computedAge = formData.nomineeAge;
    if (dobVal) {
      const calc = calculateAge(dobVal);
      if (!isNaN(calc) && calc > 0 && calc < 120) {
        computedAge = String(calc);
      }
    }
    setFormData(prev => ({ ...prev, nomineeDob: dobVal, nomineeAge: computedAge }));
  };

  const handleNomineeAgeChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const ageVal = e.target.value.replace(/\D/g, '').slice(0, 3);
    const numAge = parseInt(ageVal, 10);
    let newDob = formData.nomineeDob;

    if (!isNaN(numAge) && numAge >= 1 && numAge <= 110) {
      const currentYear = new Date().getFullYear();
      const targetYear = currentYear - numAge;
      const parsed = parseDobToDate(formData.nomineeDob);
      if (parsed) {
        const d = String(parsed.getDate()).padStart(2, '0');
        const m = String(parsed.getMonth() + 1).padStart(2, '0');
        newDob = `${d}-${m}-${targetYear}`;
      } else {
        newDob = `01-01-${targetYear}`;
      }
    }

    setFormData(prev => ({ ...prev, nomineeAge: ageVal, nomineeDob: newDob }));
  };

  const CUSTOMER_UNIQUE_FIELDS = new Set([
    'aadhaarNumber',
    'panNumber',
    'voterId',
    'rationCard',
    'phone',
  ]);
  const NOMINEE_UNIQUE_FIELDS = new Set([
    'nomineeAadhaar',
    'nomineePanNumber',
    'nomineeVoterId',
    'nomineeRationCard',
    'nomineePhone',
  ]);

  const runLiveDuplicateChecks = (nextForm: typeof formData): {
    customerDup: DuplicateCheckResult | null;
    nomineeDup: DuplicateCheckResult | null;
    fieldErrors: Record<string, string>;
  } => {
    const allMatches = checkAllKycDuplicates({
      aadhaarNumber: nextForm.aadhaarNumber,
      panNumber: nextForm.panNumber,
      voterId: nextForm.voterId,
      rationCard: nextForm.rationCard,
      phone: nextForm.phone,
      nomineeAadhaar: nextForm.nomineeAadhaar,
      nomineePanNumber: nextForm.nomineePanNumber,
      nomineeVoterId: nextForm.nomineeVoterId,
      nomineeRationCard: nextForm.nomineeRationCard,
      nomineePhone: nextForm.nomineePhone,
      currentClientId: nextForm.clientId,
    });

    const fieldErrors: Record<string, string> = {};
    let customerDup: DuplicateCheckResult | null = null;
    let nomineeDup: DuplicateCheckResult | null = null;

    for (const match of allMatches) {
      if (match.matchedField) {
        fieldErrors[match.matchedField] = match.message || 'Already exists data! Duplicate entry is not allowed.';
        if (CUSTOMER_UNIQUE_FIELDS.has(match.matchedField) && !customerDup) {
          customerDup = match;
        }
        if (NOMINEE_UNIQUE_FIELDS.has(match.matchedField) && !nomineeDup) {
          nomineeDup = match;
        }
      }
    }

    return { customerDup, nomineeDup, fieldErrors };
  };

  const renderDuplicateAlertBanner = (match: DuplicateCheckResult | null, colSpanClass: string) => {
    if (!match || !match.isDuplicate) return null;
    return (
      <div className={`${colSpanClass} p-4 rounded-2xl bg-red-50 border-2 border-red-300 text-red-950 shadow-sm space-y-3 mt-2`}>
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <span className="flex items-center gap-2 font-black text-xs uppercase tracking-wider text-red-700">
            <AlertCircle size={18} className="text-red-600 shrink-0" />
            Already Exists Data — Duplicate ID / Phone Not Allowed
          </span>
          <span className="text-[10px] font-black px-2.5 py-0.5 rounded-full bg-red-200 text-red-900 border border-red-300">
            Next Step Blocked
          </span>
        </div>
        <p className="text-xs text-red-800 font-semibold">
          {match.message}
        </p>
        {match.existingRecord && (
          <div className="bg-white p-3.5 rounded-xl border border-red-200 text-xs flex flex-wrap items-center justify-between gap-3 shadow-xs">
            <div>
              <span className="text-gray-400 block text-[10px] font-bold uppercase tracking-wider">
                {match.matchedAgainstRole === 'nominee' ? 'Linked Existing Registration (Nominee)' : 'Existing Borrower'}
              </span>
              <strong className="text-[#0B1F3A] font-bold text-sm">
                {match.existingRecord.customerName}
              </strong>
              <span className="ml-2 font-mono text-blue-700 font-bold bg-blue-50 px-2 py-0.5 rounded border border-blue-200">
                {match.existingRecord.customerId}
              </span>
            </div>
            <div>
              <span className="text-gray-400 block text-[10px] font-bold uppercase tracking-wider">Center / Group</span>
              <span className="font-semibold text-gray-800">
                {match.existingRecord.centerName} ({match.existingRecord.groupName})
              </span>
            </div>
            <div>
              <span className="text-gray-400 block text-[10px] font-bold uppercase tracking-wider">Status</span>
              <span className="font-bold text-emerald-700">
                {match.existingRecord.status || 'Active'}
              </span>
            </div>
            <button
              type="button"
              onClick={() => navigate(`/customers/${match.existingRecord?.customerId}`)}
              className="px-3.5 py-2 rounded-xl bg-[#0B1F3A] hover:bg-[#162D4A] text-white text-xs font-bold transition-all shadow-sm cursor-pointer flex items-center gap-1.5 active:scale-95"
            >
              <span>View / Edit Existing Record →</span>
            </button>
          </div>
        )}
      </div>
    );
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => {
    const { name, value, type } = e.target;
    let val: any = type === 'checkbox' ? (e.target as HTMLInputElement).checked : value;

    if (typeof val === 'string') {
      if (name === 'aadhaarNumber' || name === 'nomineeAadhaar') {
        val = val.replace(/\D/g, '').slice(0, 12);
      } else if (name === 'panNumber' || name === 'nomineePanNumber' || name === 'voterId' || name === 'nomineeVoterId') {
        val = val.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 10);
      } else if (name === 'rationCard' || name === 'nomineeRationCard') {
        val = val.toUpperCase().replace(/[^A-Z0-9/]/g, '').slice(0, 12);
      } else if (name === 'phone' || name === 'nomineePhone' || name === 'guarantorPhone') {
        val = val.replace(/\D/g, '').slice(0, 10);
      } else if (name === 'pincode') {
        val = val.replace(/\D/g, '').slice(0, 6);
        lastLocEditRef.current = 'pincode';
      } else if (name === 'city') {
        lastLocEditRef.current = 'city';
      }
    }

    const nextForm = { ...formData, [name]: val };
    setFormData(nextForm);

    if (CUSTOMER_UNIQUE_FIELDS.has(name) || NOMINEE_UNIQUE_FIELDS.has(name)) {
      const { customerDup, nomineeDup, fieldErrors } = runLiveDuplicateChecks(nextForm);
      setDuplicateKycMatch(customerDup);
      setDuplicateNomineeMatch(nomineeDup);

      setErrors(prev => {
        const next = { ...prev };
        for (const f of [...CUSTOMER_UNIQUE_FIELDS, ...NOMINEE_UNIQUE_FIELDS]) {
          if (fieldErrors[f]) {
            next[f] = fieldErrors[f];
          } else if (next[f]?.toLowerCase().includes('already exists') || next[f]?.toLowerCase().includes('already registered')) {
            delete next[f];
          }
        }
        if (
          (name === 'panNumber' || name === 'voterId' || name === 'rationCard') &&
          next.aadhaarNumber?.includes('Enter Aadhaar / PAN')
        ) {
          delete next.aadhaarNumber;
        }
        if (name in next && !fieldErrors[name] && !next[name]?.toLowerCase().includes('already')) {
          delete next[name];
        }
        return next;
      });
    } else if (errors[name]) {
      setErrors(prev => {
        const n = { ...prev };
        delete n[name];
        return n;
      });
    }

    if (name === 'groupId' && typeof val === 'string') {
      const clean = val.trim().toLowerCase();
      const matched = clean
        ? branchGroups.find(
            (g) =>
              g.id.toLowerCase() === clean ||
              g.name.toLowerCase() === clean ||
              `${g.id} (${g.name})`.toLowerCase() === clean ||
              `${g.id} - ${g.name}`.toLowerCase() === clean
          ) || null
        : null;
      if (matched) {
        handleSelectEnrollmentGroup(matched);
      } else if (!clean) {
        setSelectedEnrollmentGroup(null);
      }
    }
  };

  // Customer Photo Upload handler — Direct Cloudinary Upload
  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setIsUploadingPhoto(true);
    try {
      const targetId = formData.clientId || generatedClientId;
      const resUrl = await uploadCustomerPhoto(file, targetId);
      if (resUrl) {
        setPhotoPreview(resUrl);
        addToast({
          type: 'success',
          title: 'Photo Uploaded to Cloudinary',
          message: `${file.name} uploaded and secured.`,
        });
      }
    } catch (err: any) {
      console.error('Customer photo upload error:', err);
      addToast({
        type: 'error',
        title: 'Upload Failed',
        message: err.message || 'Could not upload photo to Cloudinary. Please try again.',
      });
    } finally {
      setIsUploadingPhoto(false);
      e.target.value = '';
    }
  };

  const handleDocUpload = async (
    type: 'aadhaar' | 'aadhaar_back' | 'pan' | 'voter' | 'smart_card' | 'passbook' | 'other' | 'nominee_aadhaar_back',
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const targetId = formData.clientId || generatedClientId;

    if (type === 'aadhaar_back') {
      setIsUploadingAadhaarBack(true);
      setAadhaarBackDocName(file.name);
      try {
        const resUrl = await uploadKYCDocument(file, targetId, 'aadhaar_back');
        if (resUrl) {
          setAadhaarBackPreview(resUrl);
          addToast({
            type: 'success',
            title: 'Aadhaar Back Uploaded',
            message: `${file.name} uploaded and secured.`,
          });
        }
      } catch (err: any) {
        console.error('Aadhaar back upload error:', err);
        addToast({
          type: 'error',
          title: 'Upload Failed',
          message: err.message || 'Could not upload Aadhaar Back document.',
        });
      } finally {
        setIsUploadingAadhaarBack(false);
        e.target.value = '';
      }
      return;
    }

    if (type === 'nominee_aadhaar_back') {
      setIsUploadingNomineeAadhaarBack(true);
      setNomineeAadhaarBackDocName(file.name);
      try {
        const resUrl = await uploadKYCDocument(file, targetId, 'aadhaar_back');
        if (resUrl) {
          setNomineeAadhaarBackPreview(resUrl);
          addToast({
            type: 'success',
            title: 'Nominee Aadhaar Back Uploaded',
            message: `${file.name} uploaded and secured.`,
          });
        }
      } catch (err: any) {
        console.error('Nominee Aadhaar back upload error:', err);
        addToast({
          type: 'error',
          title: 'Upload Failed',
          message: err.message || 'Could not upload Nominee Aadhaar Back document.',
        });
      } finally {
        setIsUploadingNomineeAadhaarBack(false);
        e.target.value = '';
      }
      return;
    }

    if (type === 'aadhaar') {
      setIsUploadingAadhaar(true);
      setAadhaarDocName(file.name);
      try {
        const resUrl = await uploadKYCDocument(file, targetId, 'aadhaar_front');
        if (resUrl) {
          setAadhaarPreview(resUrl);
          addToast({
            type: 'success',
            title: 'Aadhaar Uploaded to Cloudinary',
            message: `${file.name} uploaded and secured.`,
          });
        }
      } catch (err: any) {
        console.error('Aadhaar upload error:', err);
        addToast({
          type: 'error',
          title: 'Upload Failed',
          message: err.message || 'Could not upload Aadhaar to Cloudinary. Please try again.',
        });
      } finally {
        setIsUploadingAadhaar(false);
        e.target.value = '';
      }
    } else if (type === 'pan') {
      setIsUploadingPan(true);
      setPanDocName(file.name);
      try {
        const resUrl = await uploadKYCDocument(file, targetId, 'pan');
        if (resUrl) {
          setPanPreview(resUrl);
          addToast({
            type: 'success',
            title: 'PAN Card Uploaded to Cloudinary',
            message: `${file.name} uploaded and secured.`,
          });
        }
      } catch (err: any) {
        console.error('PAN upload error:', err);
        addToast({
          type: 'error',
          title: 'Upload Failed',
          message: err.message || 'Could not upload PAN card to Cloudinary. Please try again.',
        });
      } finally {
        setIsUploadingPan(false);
        e.target.value = '';
      }
    } else if (type === 'voter') {
      setIsUploadingVoter(true);
      setVoterDocName(file.name);
      try {
        const resUrl = await uploadKYCDocument(file, targetId, 'voter_id');
        if (resUrl) {
          setVoterPreview(resUrl);
          addToast({
            type: 'success',
            title: 'Voter ID Uploaded to Cloudinary',
            message: `${file.name} uploaded and secured.`,
          });
        }
      } catch (err: any) {
        console.error('Voter ID upload error:', err);
        addToast({
          type: 'error',
          title: 'Upload Failed',
          message: err.message || 'Could not upload Voter ID to Cloudinary. Please try again.',
        });
      } finally {
        setIsUploadingVoter(false);
        e.target.value = '';
      }
    } else if (type === 'smart_card') {
      setIsUploadingSmartCard(true);
      setSmartCardDocName(file.name);
      try {
        const resUrl = await uploadKYCDocument(file, targetId, 'smart_card');
        if (resUrl) {
          setSmartCardPreview(resUrl);
          addToast({
            type: 'success',
            title: 'Smart Card Uploaded to Cloudinary',
            message: `${file.name} uploaded and secured.`,
          });
        }
      } catch (err: any) {
        console.error('Smart Card upload error:', err);
        addToast({
          type: 'error',
          title: 'Upload Failed',
          message: err.message || 'Could not upload Smart Card to Cloudinary. Please try again.',
        });
      } finally {
        setIsUploadingSmartCard(false);
        e.target.value = '';
      }
    } else if (type === 'passbook') {
      setIsUploadingPassbook(true);
      setPassbookDocName(file.name);
      try {
        const resUrl = await uploadKYCDocument(file, targetId, 'passbook');
        if (resUrl) {
          setPassbookPreview(resUrl);
          addToast({
            type: 'success',
            title: 'Passbook Uploaded to Cloudinary',
            message: `${file.name} uploaded and secured.`,
          });
        }
      } catch (err: any) {
        console.error('Passbook upload error:', err);
        addToast({
          type: 'error',
          title: 'Upload Failed',
          message: err.message || 'Could not upload passbook to Cloudinary. Please try again.',
        });
      } finally {
        setIsUploadingPassbook(false);
        e.target.value = '';
      }
    } else if (type === 'other') {
      setIsUploadingOther(true);
      setOtherDocName(file.name);
      try {
        const resUrl = await uploadKYCDocument(file, targetId, 'other');
        if (resUrl) {
          setOtherPreview(resUrl);
          addToast({
            type: 'success',
            title: `${otherDocTitle.trim() || 'Supporting Document'} Uploaded to Cloudinary`,
            message: `${file.name} uploaded and secured.`,
          });
        }
      } catch (err: any) {
        console.error('Other document upload error:', err);
        addToast({
          type: 'error',
          title: 'Upload Failed',
          message: err.message || 'Could not upload document to Cloudinary. Please try again.',
        });
      } finally {
        setIsUploadingOther(false);
        e.target.value = '';
      }
    }
  };

  const handleNomineePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setIsUploadingNomineePhoto(true);
    try {
      const targetId = formData.clientId || generatedClientId;
      const resUrl = await uploadCustomerPhoto(file, `${targetId}_nominee`);
      if (resUrl) {
        setNomineePhotoPreview(resUrl);
        addToast({
          type: 'success',
          title: 'Nominee Photo Uploaded',
          message: `${file.name} uploaded and secured.`,
        });
      }
    } catch (err: any) {
      console.error('Nominee photo upload error:', err);
      addToast({
        type: 'error',
        title: 'Upload Failed',
        message: err.message || 'Could not upload nominee photo. Please try again.',
      });
    } finally {
      setIsUploadingNomineePhoto(false);
      e.target.value = '';
    }
  };

  const handleNomineeDocUpload = async (
    type: 'nominee_aadhaar' | 'nominee_pan' | 'nominee_voter',
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const targetId = formData.clientId || generatedClientId;

    if (type === 'nominee_aadhaar') {
      setIsUploadingNomineeAadhaar(true);
      setNomineeAadhaarDocName(file.name);
      try {
        const resUrl = await uploadKYCDocument(file, `${targetId}_nominee`, 'aadhaar_front');
        if (resUrl) {
          setNomineeAadhaarPreview(resUrl);
          addToast({ type: 'success', title: 'Nominee Aadhaar Uploaded', message: `${file.name} saved.` });
        }
      } catch (err: any) {
        addToast({ type: 'error', title: 'Upload Failed', message: err.message || 'Could not upload nominee Aadhaar.' });
      } finally {
        setIsUploadingNomineeAadhaar(false);
        e.target.value = '';
      }
    } else if (type === 'nominee_pan') {
      setIsUploadingNomineePan(true);
      setNomineePanDocName(file.name);
      try {
        const resUrl = await uploadKYCDocument(file, `${targetId}_nominee`, 'pan');
        if (resUrl) {
          setNomineePanPreview(resUrl);
          addToast({ type: 'success', title: 'Nominee PAN Card Uploaded', message: `${file.name} saved.` });
        }
      } catch (err: any) {
        addToast({ type: 'error', title: 'Upload Failed', message: err.message || 'Could not upload nominee PAN.' });
      } finally {
        setIsUploadingNomineePan(false);
        e.target.value = '';
      }
    } else if (type === 'nominee_voter') {
      setIsUploadingNomineeVoter(true);
      setNomineeVoterDocName(file.name);
      try {
        const resUrl = await uploadKYCDocument(file, `${targetId}_nominee`, 'voter_id');
        if (resUrl) {
          setNomineeVoterPreview(resUrl);
          addToast({ type: 'success', title: 'Nominee Voter ID Uploaded', message: `${file.name} saved.` });
        }
      } catch (err: any) {
        addToast({ type: 'error', title: 'Upload Failed', message: err.message || 'Could not upload nominee Voter ID.' });
      } finally {
        setIsUploadingNomineeVoter(false);
        e.target.value = '';
      }
    }
  };

  // Resolve active BranchCollectionGroup across hub selection, Step 1 input, or restored draft
  const resolvedEnrollmentGroup = useMemo(() => {
    const rawAllGroups = getBranchCollectionGroups(null);
    const fallbackPool = isCRE ? filterGroupsForActor(rawAllGroups, currentUser) : rawAllGroups;
    const allGroupsPool = branchGroups.length > 0 ? branchGroups : fallbackPool;
    const matchToken = (token: string, pool: BranchCollectionGroup[]) => {
      const clean = (token || '').trim().toLowerCase();
      if (!clean) return null;
      const codeMatch = /\b(GRP-[A-Z0-9]+|CTR-[A-Z0-9]+)\b/i.exec(clean);
      const codeToken = codeMatch ? codeMatch[1].toLowerCase() : '';
      return (
        pool.find(
          (g) =>
            g.id.toLowerCase() === clean ||
            (codeToken && g.id.toLowerCase() === codeToken) ||
            g.name.toLowerCase() === clean ||
            `${g.id} (${g.name})`.toLowerCase() === clean ||
            `${g.id} - ${g.name}`.toLowerCase() === clean
        ) || null
      );
    };

    if (formData.groupId) {
      const matched =
        matchToken(formData.groupId, allGroupsPool) ||
        matchToken(formData.groupId, fallbackPool);
      if (matched) return matched;
    }
    if (formData.centerName) {
      const matched =
        matchToken(formData.centerName, allGroupsPool) ||
        matchToken(formData.centerName, fallbackPool);
      if (matched) return matched;
    }
    return selectedEnrollmentGroup;
  }, [formData.groupId, formData.centerName, branchGroups, selectedEnrollmentGroup]);

  const hasBmGroupLoanPlan = Boolean(
    resolvedEnrollmentGroup &&
      ((Number(resolvedEnrollmentGroup.installmentAmount) || 0) > 0 ||
        ((Number(resolvedEnrollmentGroup.loanAmount) || 0) > 0 &&
          (Number(resolvedEnrollmentGroup.tenorWeeks) || 0) > 0))
  );

  // Lock CRO loan terms when BM has already configured a group loan plan on the selected group
  const isLockedToBmGroup = Boolean(isCRE && hasBmGroupLoanPlan);

  // Keep Step 4 loan terms synchronized whenever a BM-configured group is active for CRO (or missing loan fields)
  useEffect(() => {
    if (!resolvedEnrollmentGroup || !hasBmGroupLoanPlan || editingMember) return;
    const gAmt = resolvedEnrollmentGroup.loanAmount ? String(resolvedEnrollmentGroup.loanAmount) : '';
    const gTenor = resolvedEnrollmentGroup.tenorWeeks ? String(resolvedEnrollmentGroup.tenorWeeks) : '';
    const gFreq = resolvedEnrollmentGroup.collectionFrequency || '';
    const gRate = resolvedEnrollmentGroup.interestRateAnnual
      ? String(resolvedEnrollmentGroup.interestRateAnnual)
      : '';
    const gCenter = `${resolvedEnrollmentGroup.id} - ${resolvedEnrollmentGroup.name}`;

    if (gTenor && !TENOR_PRESETS.some((t) => t.value === gTenor)) {
      setIsCustomTenor(true);
    }

    setFormData((prev) => {
      const nextAmount =
        isCRE && gAmt ? gAmt : !prev.requestedAmount && gAmt ? gAmt : prev.requestedAmount;
      const nextTenor =
        isCRE && gTenor ? gTenor : !prev.tenorWeeks && gTenor ? gTenor : prev.tenorWeeks;
      const nextFreq =
        isCRE && gFreq ? gFreq : !prev.repaymentFrequency && gFreq ? gFreq : prev.repaymentFrequency;
      const nextRate =
        isCRE && gRate ? gRate : !prev.interestRateAnnual && gRate ? gRate : prev.interestRateAnnual;
      const nextCenter = prev.centerName || gCenter;

      if (
        nextAmount === prev.requestedAmount &&
        nextTenor === prev.tenorWeeks &&
        nextFreq === prev.repaymentFrequency &&
        nextRate === prev.interestRateAnnual &&
        nextCenter === prev.centerName
      ) {
        return prev;
      }

      return {
        ...prev,
        branchId: resolvedEnrollmentGroup.branchId || prev.branchId,
        centerName: nextCenter,
        requestedAmount: nextAmount,
        tenorWeeks: nextTenor,
        repaymentFrequency: nextFreq,
        interestRateAnnual: nextRate,
      };
    });
  }, [resolvedEnrollmentGroup, hasBmGroupLoanPlan, isCRE, editingMember]);

  // Dynamic Loan, EMI & Fee Slabs Calculation (Honors BM's configured Group Installment EMI verbatim)
  const loanCalculations = useMemo(() => {
    const P = Number(formData.requestedAmount) || Number(resolvedEnrollmentGroup?.loanAmount) || 0;
    const weeks = Number(formData.tenorWeeks) || Number(resolvedEnrollmentGroup?.tenorWeeks) || 0;
    const cycle: LoanCollectionCycle = formData.repaymentFrequency
      ? normalizeLoanCycle(formData.repaymentFrequency)
      : resolvedEnrollmentGroup?.collectionFrequency
        ? normalizeLoanCycle(resolvedEnrollmentGroup.collectionFrequency)
        : 'Weekly';
    // For CRE: interest rate is strictly derived from policy slab (cannot override)
    // For Admin/BM/CM: allow custom rate override if entered in formData.interestRateAnnual
    const customRate = isCRE ? undefined : formData.interestRateAnnual;
    const baseCalc = calculateGroupLoanFees(P, weeks, customRate, cycle);

    const bmInstallment = Number(resolvedEnrollmentGroup?.installmentAmount || 0);
    const matchesGroupPrincipal =
      !resolvedEnrollmentGroup?.loanAmount || Number(resolvedEnrollmentGroup.loanAmount) === P;
    const matchesGroupTenor =
      !resolvedEnrollmentGroup?.tenorWeeks || Number(resolvedEnrollmentGroup.tenorWeeks) === weeks;

    const hasManualEmi =
      !isLockedToBmGroup &&
      manualProposedEmi !== null &&
      manualProposedEmi.trim() !== '';

    if (hasManualEmi) {
      const weeklyEMI = Math.max(0, Math.round(Number(manualProposedEmi) || 0));
      const totalPayable = weeklyEMI * Math.max(1, weeks);
      const totalInterest = Math.max(0, totalPayable - P);
      return {
        ...baseCalc,
        weeklyEMI,
        totalPayable,
        totalInterest,
        isBmGroupPlan: Boolean(bmInstallment > 0 && matchesGroupPrincipal && matchesGroupTenor),
        isManualEmi: true,
      };
    }

    if (bmInstallment > 0 && matchesGroupPrincipal && matchesGroupTenor) {
      const weeklyEMI = Math.round(bmInstallment);
      const bmTotalPayable = Number(resolvedEnrollmentGroup?.totalPayable || 0);
      const totalPayable =
        bmTotalPayable > 0 && matchesGroupTenor
          ? Math.round(bmTotalPayable)
          : weeklyEMI * Math.max(1, weeks);
      const totalInterest = Math.max(0, totalPayable - P);
      return {
        ...baseCalc,
        weeklyEMI,
        totalPayable,
        totalInterest,
        isBmGroupPlan: true,
        isManualEmi: false,
      };
    }

    return {
      ...baseCalc,
      isBmGroupPlan: false,
      isManualEmi: false,
    };
  }, [
    formData.requestedAmount,
    formData.tenorWeeks,
    formData.repaymentFrequency,
    formData.interestRateAnnual,
    resolvedEnrollmentGroup,
    isCRE,
    isLockedToBmGroup,
    manualProposedEmi,
  ]);

  // Automatically adjust interest rate based on loan tenor weeks according to Admin Slabs
  useEffect(() => {
    const weeks = Number(formData.tenorWeeks);
    if (weeks > 0) {
      const slab = getGroupLoanSlabForWeeks(weeks);
      if (isCRE || !formData.interestRateAnnual) {
        setFormData(prev => ({
          ...prev,
          interestRateAnnual: String(slab.interestRate),
        }));
      }
    }
  }, [formData.tenorWeeks, isCRE]);

  // Real-time listener for slab changes configured in Admin console
  useEffect(() => {
    const handleSlabsUpdated = () => {
      const weeks = Number(formData.tenorWeeks);
      if (weeks > 0) {
        const slab = getGroupLoanSlabForWeeks(weeks);
        if (isCRE) {
          setFormData(prev => ({
            ...prev,
            interestRateAnnual: String(slab.interestRate),
          }));
        }
      }
    };
    window.addEventListener('glf-group-loan-slabs-updated', handleSlabsUpdated);
  return () => window.removeEventListener('glf-group-loan-slabs-updated', handleSlabsUpdated);
  }, [formData.tenorWeeks, isCRE]);

  const coreSupportingDocsCount = [
    Boolean(panPreview || panDocName),
    Boolean(voterPreview || voterDocName),
    Boolean(smartCardPreview || smartCardDocName),
    Boolean(passbookPreview || passbookDocName),
  ].filter(Boolean).length;

  const hasNomineePhotoUploaded = Boolean(nomineePhotoPreview);
  const hasNomineeAadhaarUploaded = Boolean(nomineeAadhaarPreview || nomineeAadhaarDocName);
  const hasNomineeVoterOrPanUploaded = Boolean(
    nomineeVoterPreview || nomineeVoterDocName || nomineePanPreview || nomineePanDocName
  );
  const hasAllRequiredNomineeDocs =
    hasNomineePhotoUploaded && hasNomineeAadhaarUploaded && hasNomineeVoterOrPanUploaded;

  useEffect(() => {
    if (coreSupportingDocsCount >= 2 && errors.kycDocs) {
      setErrors((prev) => {
        const next = { ...prev };
        delete next.kycDocs;
        return next;
      });
    }
  }, [coreSupportingDocsCount, errors.kycDocs]);

  useEffect(() => {
    if (hasAllRequiredNomineeDocs && errors.nomineeDocs) {
      setErrors((prev) => {
        const next = { ...prev };
        delete next.nomineeDocs;
        return next;
      });
    }
  }, [hasAllRequiredNomineeDocs, errors.nomineeDocs]);

  // Step Validation Logic
  const validateStep = (stepIdx: number): boolean => {
    const newErrors: Record<string, string> = {};

    // ── STEP 1: PERSONAL INFO VALIDATION ──
    if (stepIdx === 0) {
      if (!formData.fullName.trim() || formData.fullName.trim().length < 3) {
        newErrors.fullName = 'Full Name is required (minimum 3 characters)';
      }
      if (!formData.guardianName.trim() || formData.guardianName.trim().length < 3) {
        newErrors.guardianName = "Father's / Spouse name is required";
      }
      const cleanPhone = formData.phone.replace(/\D/g, '');
      if (!cleanPhone || cleanPhone.length < 10) {
        newErrors.phone = 'Valid 10-digit primary phone number is required';
      }
      if (!formData.address.trim() || formData.address.trim().length < 5) {
        newErrors.address = 'Residential street address is required';
      }
      if (!formData.city.trim()) {
        newErrors.city = 'City / Village is required';
      }
      const cleanPin = formData.pincode.replace(/\D/g, '');
      if (!cleanPin || cleanPin.length !== 6) {
        newErrors.pincode = 'Valid 6-digit Pincode is required';
      }
      if (!formData.monthlyIncome || Number(formData.monthlyIncome) <= 0) {
        newErrors.monthlyIncome = 'Monthly household income is required';
      }
      if (!formData.occupation || !formData.occupation.trim()) {
        newErrors.occupation = 'Primary Occupation is required (select or enter manually)';
      }

      // Government Identification: Aadhaar OR PAN is enough, or Voter ID OR Smart Card is enough
      const cleanAadhaar = formData.aadhaarNumber.replace(/\D/g, '');
      const cleanPan = formData.panNumber.trim();
      const cleanVoter = formData.voterId.trim();
      const cleanRation = formData.rationCard.trim();
      const hasAnyGovtId = Boolean(cleanAadhaar || cleanPan || cleanVoter || cleanRation);

      if (!hasAnyGovtId) {
        newErrors.aadhaarNumber = 'Enter Aadhaar / PAN or Voter ID / Smart Card to proceed';
      }
      if (cleanAadhaar && cleanAadhaar.length !== 12) {
        newErrors.aadhaarNumber = 'Aadhaar UID must be exactly 12 digits';
      }
      if (cleanPan && cleanPan.length !== 10) {
        newErrors.panNumber = 'PAN Card must be exactly 10 alphanumeric characters';
      }
      if (cleanVoter && cleanVoter.length !== 10) {
        newErrors.voterId = 'Voter ID must be exactly 10 alphanumeric characters (e.g. ZVA0547372)';
      }
      if (cleanRation && (cleanRation.length < 10 || cleanRation.length > 12)) {
        newErrors.rationCard = 'Smart Card / Ration Card must be 10–12 characters (max 12)';
      }

      // Strict 1-time uniqueness check across Aadhaar, PAN, Voter ID, Smart Card & Phone (against all registered customers & nominees)
      const { customerDup, fieldErrors: dupFieldErrors } = runLiveDuplicateChecks(formData);
      setDuplicateKycMatch(customerDup);
      for (const f of CUSTOMER_UNIQUE_FIELDS) {
        if (dupFieldErrors[f]) {
          newErrors[f] = dupFieldErrors[f];
        }
      }
    }

    // ── STEP 2: BANK & KYC DOCUMENTS VALIDATION ──
    else if (stepIdx === 1) {
      if (!formData.accountNumber.trim() || formData.accountNumber.trim().length < 8) {
        newErrors.accountNumber = 'Valid Bank Account Number is required';
      }
      if (formData.accountNumber !== formData.confirmAccountNumber) {
        newErrors.confirmAccountNumber = 'Account Number and Confirm Account Number must match';
      }
      if (!formData.ifscCode.trim() || formData.ifscCode.trim().length < 8) {
        newErrors.ifscCode = 'Valid Bank IFSC Code is required';
      }
      if (!formData.bankName || !formData.bankName.trim()) {
        newErrors.bankName = 'Bank Name is required (select from dropdown or type)';
      }
      if (!formData.accountHolderName.trim()) {
        newErrors.accountHolderName = 'Account Holder Name is required';
      }
      if (coreSupportingDocsCount < 2) {
        newErrors.kycDocs = `Upload at least 2 documents from PAN Card, Voter ID, Smart Card, or Bank Passbook (${coreSupportingDocsCount}/2 uploaded)`;
      }
      if (!hasNomineePhotoUploaded) {
        newErrors.nomineeDocs = 'Upload Nominee Passport Photo to proceed to the next step';
      } else if (!hasNomineeAadhaarUploaded) {
        newErrors.nomineeDocs = 'Upload Nominee Aadhaar Card Scan to proceed to the next step';
      } else if (!hasNomineeVoterOrPanUploaded) {
        newErrors.nomineeDocs = 'Upload Nominee Voter ID or Nominee PAN Card (at least 1 of the 2 required) to proceed';
      }
    }

    // ── STEP 3: NOMINEE DETAILS VALIDATION ──
    else if (stepIdx === 2) {
      if (!formData.nomineeName.trim() || formData.nomineeName.trim().length < 3) {
        newErrors.nomineeName = 'Nominee Full Name is required';
      }
      const cleanNomineePhone = formData.nomineePhone.replace(/\D/g, '');
      if (formData.nomineePhone && cleanNomineePhone.length < 10) {
        newErrors.nomineePhone = 'Nominee phone must be 10 digits';
      }
      const cleanNomAadhaar = formData.nomineeAadhaar.replace(/\D/g, '');
      if (cleanNomAadhaar && cleanNomAadhaar.length !== 12) {
        newErrors.nomineeAadhaar = 'Nominee Aadhaar UID must be 12 digits';
      }
      const cleanNomPan = formData.nomineePanNumber.trim();
      if (cleanNomPan && cleanNomPan.length !== 10) {
        newErrors.nomineePanNumber = 'Nominee PAN Card must be 10 alphanumeric characters';
      }
      const cleanNomVoter = formData.nomineeVoterId.trim();
      if (cleanNomVoter && cleanNomVoter.length !== 10) {
        newErrors.nomineeVoterId = 'Nominee Voter ID must be 10 alphanumeric characters';
      }
      const cleanNomRation = (formData.nomineeRationCard || '').trim();
      if (cleanNomRation && (cleanNomRation.length < 10 || cleanNomRation.length > 12)) {
        newErrors.nomineeRationCard = 'Nominee Smart Card / Ration Card must be 10–12 characters (max 12)';
      }

      // Strict 1-time uniqueness check across Nominee Aadhaar, PAN, Voter ID, Smart Card & Phone
      const { nomineeDup, fieldErrors: nomDupErrors } = runLiveDuplicateChecks(formData);
      setDuplicateNomineeMatch(nomineeDup);
      for (const f of NOMINEE_UNIQUE_FIELDS) {
        if (nomDupErrors[f]) {
          newErrors[f] = nomDupErrors[f];
        }
      }

      if (!hasNomineePhotoUploaded) {
        newErrors.nomineeDocs = 'Upload Nominee Passport Photo to proceed';
      } else if (!hasNomineeAadhaarUploaded) {
        newErrors.nomineeDocs = 'Upload Nominee Aadhaar Card Scan to proceed';
      } else if (!hasNomineeVoterOrPanUploaded) {
        newErrors.nomineeDocs = 'Upload Nominee Voter ID or Nominee PAN Card (at least 1 of the 2 required)';
      }
    }

    // ── STEP 4: LOAN SETUP VALIDATION ──
    else if (stepIdx === 3) {
      if (!formData.loanProduct || !formData.loanProduct.trim()) {
        newErrors.loanProduct = 'Loan Product Scheme is required (select from dropdown or type)';
      }
      if (!formData.requestedAmount || Number(formData.requestedAmount) < 5000) {
        newErrors.requestedAmount = 'Requested loan amount must be at least ₹5,000';
      }
      if (!formData.tenorWeeks || Number(formData.tenorWeeks) <= 0) {
        newErrors.tenorWeeks = 'Valid loan tenor is required';
      }
    }

    // ── STEP 5: REVIEW VALIDATION ──
    else if (stepIdx === 4) {
      if (!formData.physicalVisitDone || !formData.originalDocsVerified) {
        newErrors.compliance = 'Please confirm all compliance checklists before submission';
      }
    }

    setErrors(newErrors);

    if (Object.keys(newErrors).length > 0) {
      const firstKey = Object.keys(newErrors)[0];
      const firstError = Object.values(newErrors)[0];
      const isDuplicateBlock = Object.values(newErrors).some((msg) =>
        msg.toLowerCase().includes('already exists') || msg.toLowerCase().includes('already registered')
      );
      addToast({
        type: isDuplicateBlock ? 'error' : 'warning',
        title: isDuplicateBlock ? 'Already Exists Data — Cannot Proceed' : `${steps[stepIdx].label} Incomplete`,
        message: firstError,
      });
      setTimeout(() => {
        const el = document.querySelector(`[name="${firstKey}"]`) as HTMLElement | null;
        if (el) {
          el.scrollIntoView({ behavior: 'smooth', block: 'center' });
          el.focus?.();
        }
      }, 50);
      return false;
    }

    return true;
  };

  const nextStep = () => {
    if (!validateStep(currentStep)) return;
    setMaxCompletedStep(prev => Math.max(prev, currentStep));
    setCurrentStep(prev => Math.min(prev + 1, steps.length - 1));
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const prevStep = () => {
    setCurrentStep(prev => Math.max(prev - 1, 0));
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleStepClick = (targetIndex: number) => {
    if (targetIndex === currentStep) return;

    // Jumping backward is always free
    if (targetIndex < currentStep) {
      setCurrentStep(targetIndex);
      return;
    }

    // Validate current step before advancing
    if (!validateStep(currentStep)) return;

    // Check if target step is unlocked
    if (targetIndex > maxCompletedStep + 1 && targetIndex > currentStep + 1) {
      addToast({
        type: 'warning',
        title: 'Step Locked',
        message: `Please complete Step ${currentStep + 1} (${steps[currentStep].label}) first before moving ahead.`,
      });
      return;
    }

    setMaxCompletedStep(prev => Math.max(prev, currentStep));
    setCurrentStep(targetIndex);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  /** Clears all uploaded customer and nominee document previews and file names. */
  const clearAllDocumentUploads = () => {
    setPhotoPreview(null);
    setAadhaarDocName(null);
    setAadhaarPreview(null);
    setAadhaarBackDocName(null);
    setAadhaarBackPreview(null);
    setPanDocName(null);
    setPanPreview(null);
    setVoterDocName(null);
    setVoterPreview(null);
    setSmartCardDocName(null);
    setSmartCardPreview(null);
    setPassbookDocName(null);
    setPassbookPreview(null);
    setOtherDocName(null);
    setOtherDocTitle('');
    setOtherPreview(null);
    setNomineePhotoPreview(null);
    setNomineeAadhaarDocName(null);
    setNomineeAadhaarPreview(null);
    setNomineeAadhaarBackDocName(null);
    setNomineeAadhaarBackPreview(null);
    setNomineePanDocName(null);
    setNomineePanPreview(null);
    setNomineeVoterDocName(null);
    setNomineeVoterPreview(null);
  };

  const handleReset = () => {
    if (window.confirm("Are you sure you want to clear all registration fields?")) {
      if (hasDraftContent) {
        const backup = buildDraftSnapshot();
        saveBackupCustomerDraft(draftUserKey, backup);
        setAvailableRestoreDraft(backup);
      }
      clearCustomerRegistrationDraft(draftUserKey);
      setLastDraftSavedAt(null);
      setRestoredFromDraftAt(null);
      setFormData({
        clientId: `GLF-C-${Math.floor(10000 + Math.random() * 90000)}`,
        fullName: '', guardianName: '', phone: '', alternatePhone: '', email: '', dob: '', age: '',
        gender: '', maritalStatus: '', occupation: '', monthlyIncome: '',
        monthlyExpenses: '', houseOwnership: '', yearsInResidence: '', address: '', addressLine2: '',
        landmark: '', village: '', city: '', district: '', state: '', pincode: '',
        branchId: '', centerName: '', groupId: '',
        aadhaarNumber: '', panNumber: '', voterId: '', rationCard: '', bankName: '',
        accountNumber: '', confirmAccountNumber: '', ifscCode: '', accountHolderName: '',
        nomineeName: '', nomineeRelation: '', nomineePhone: '', nomineeAadhaar: '', nomineeDob: '', nomineeAge: '', nomineePanNumber: '', nomineeVoterId: '', nomineeRationCard: '',
        nomineeSameAddress: false, nomineeAddress: '', guarantorName: '', guarantorRelation: '',
        guarantorPhone: '', guarantorAadhaar: '', guarantorIncome: '', groupGuaranteeConsent: false,
        loanProduct: '', requestedAmount: '', tenorWeeks: '', repaymentFrequency: '',
        interestRateAnnual: '', loanPurpose: '',
        physicalVisitDone: false, originalDocsVerified: false, groupConsentVerified: false,
        officerRemarks: '',
      });
      clearAllDocumentUploads();
      setErrors({});
      setManualProposedEmi(null);
      setIsCustomTenor(false);
      setMaxCompletedStep(-1);
      setCurrentStep(0);
      setDuplicateKycMatch(null);
      setDuplicateNomineeMatch(null);
      setIsRegisteredCompleted(false);
      lastLocEditRef.current = 'init';
      setPincodeAutoStatus('idle');
      submitLockRef.current = false;
      addToast({ type: 'info', title: 'Form Reset', message: 'All inputs have been cleared.' });
    }
  };

  // Clean reset for next customer registration process (generates new ID and preserves active selected group)
  const resetForNextCustomer = (targetGroup?: BranchCollectionGroup | null | React.MouseEvent) => {
    if (!isRegisteredCompleted && hasDraftContent) {
      const backup = buildDraftSnapshot();
      saveBackupCustomerDraft(draftUserKey, backup);
      setAvailableRestoreDraft(backup);
    }
    clearCustomerRegistrationDraft(draftUserKey);
    setLastDraftSavedAt(null);
    setRestoredFromDraftAt(null);
    const grp =
      targetGroup && typeof targetGroup === 'object' && 'id' in targetGroup && 'name' in targetGroup
        ? (targetGroup as BranchCollectionGroup)
        : targetGroup === null
        ? null
        : selectedEnrollmentGroup;
    setFormData({
      clientId: `GLF-C-${Math.floor(10000 + Math.random() * 90000)}`,
      fullName: '', guardianName: '', phone: '', alternatePhone: '', email: '', dob: '', age: '',
      gender: '', maritalStatus: '', occupation: '', monthlyIncome: '',
      monthlyExpenses: '', houseOwnership: '', yearsInResidence: '', address: '', addressLine2: '',
      landmark: '', village: '', city: '', district: '', state: '', pincode: '',
      branchId: grp?.branchId || activeBranchId || '',
      centerName: grp ? `${grp.id} - ${grp.name}` : '',
      groupId: grp ? `${grp.id} (${grp.name})` : '',
      aadhaarNumber: '', panNumber: '', voterId: '', rationCard: '', bankName: '',
      accountNumber: '', confirmAccountNumber: '', ifscCode: '', accountHolderName: '',
      nomineeName: '', nomineeRelation: '', nomineePhone: '', nomineeAadhaar: '', nomineeDob: '', nomineeAge: '', nomineePanNumber: '', nomineeVoterId: '', nomineeRationCard: '',
      nomineeSameAddress: false, nomineeAddress: '', guarantorName: '', guarantorRelation: '',
      guarantorPhone: '', guarantorAadhaar: '', guarantorIncome: '', groupGuaranteeConsent: false,
      loanProduct: '',
      requestedAmount: grp?.loanAmount ? String(grp.loanAmount) : '',
      tenorWeeks: grp?.tenorWeeks ? String(grp.tenorWeeks) : '',
      repaymentFrequency: grp?.collectionFrequency || '',
      interestRateAnnual: grp?.interestRateAnnual ? String(grp.interestRateAnnual) : '',
      loanPurpose: '',
      physicalVisitDone: false, originalDocsVerified: false, groupConsentVerified: false,
      officerRemarks: '',
    });
    clearAllDocumentUploads();
    setErrors({});
    setManualProposedEmi(null);
    setIsCustomTenor(
      Boolean(
        grp?.tenorWeeks &&
          !TENOR_PRESETS.some((t) => t.value === String(grp.tenorWeeks))
      )
    );
    setMaxCompletedStep(-1);
    setCurrentStep(0);
    setEnrolledSuccessData(null);
    setDuplicateKycMatch(null);
    setDuplicateNomineeMatch(null);
    setIsRegisteredCompleted(false);
    setEditingMember(null);
    lastLocEditRef.current = 'init';
    setPincodeAutoStatus('idle');
    submitLockRef.current = false;
    window.scrollTo({ top: 0, behavior: 'smooth' });
    addToast({
      type: 'info',
      title: grp ? `Ready for Next Member in ${grp.name}` : 'Ready for Next Customer',
      message: grp
        ? `Registration form is fresh and pre-assigned to ${grp.id} (${grp.name}).`
        : 'Registration form is fresh and ready for the next applicant.',
    });
  };

  // Group Enrollment Hub handlers
  const handleSelectEnrollmentGroup = (group: BranchCollectionGroup | null) => {
    setSelectedEnrollmentGroup(group);
    setEditingMember(null);
    if (group) {
      if (group.tenorWeeks && !TENOR_PRESETS.some((t) => t.value === String(group.tenorWeeks))) {
        setIsCustomTenor(true);
      }
      setFormData((prev) => ({
        ...prev,
        branchId: group.branchId || activeBranchId,
        centerName: `${group.id} - ${group.name}`,
        groupId: `${group.id} (${group.name})`,
        ...(group.loanAmount ? { requestedAmount: String(group.loanAmount) } : {}),
        ...(group.tenorWeeks ? { tenorWeeks: String(group.tenorWeeks) } : {}),
        ...(group.collectionFrequency ? { repaymentFrequency: group.collectionFrequency } : {}),
        ...(group.interestRateAnnual ? { interestRateAnnual: String(group.interestRateAnnual) } : {}),
      }));
      setErrors((prev) => {
        const next = { ...prev };
        delete next.centerName;
        delete next.groupId;
        delete next.requestedAmount;
        delete next.tenorWeeks;
        return next;
      });
    }
  };

  const handleStartNewMemberInGroup = (group: BranchCollectionGroup) => {
    setSelectedEnrollmentGroup(group);
    resetForNextCustomer(group);
    setTimeout(() => {
      formCardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 60);
  };

  const handleModifyGroupMember = (
    member: EnrolledGroupMember,
    group: BranchCollectionGroup
  ) => {
    setSelectedEnrollmentGroup(group);
    setEditingMember(member);
    if (member.creditApplicant?.manualEmiOverride && member.creditApplicant?.proposedEmi) {
      setManualProposedEmi(String(member.creditApplicant.proposedEmi));
    } else {
      setManualProposedEmi(null);
    }
    const patch = buildEnrollmentFormPatchFromMember(member, group);
    lastLocEditRef.current = 'auto';
    setFormData((prev) => ({
      ...prev,
      ...patch,
    }));
    setPhotoPreview(member.kycData?.photoUrl || member.monitoredCustomer?.customerPhotoUrl || null);
    setAadhaarDocName(null);
    setAadhaarPreview(member.kycData?.aadhaarUrl || member.monitoredCustomer?.aadhaarFrontUrl || null);
    setAadhaarBackDocName(null);
    setAadhaarBackPreview(
      member.kycData?.aadhaarBackUrl ||
        member.monitoredCustomer?.aadhaarBackUrl ||
        member.creditApplicant?.aadhaarBackUrl ||
        null,
    );
    setPanDocName(null);
    setPanPreview(member.kycData?.panUrl || null);
    setVoterDocName(null);
    setVoterPreview(member.kycData?.voterUrl || null);
    setSmartCardDocName(null);
    setSmartCardPreview(member.kycData?.smartCardUrl || null);
    setPassbookDocName(null);
    setPassbookPreview(member.kycData?.passbookUrl || null);
    setOtherDocName(null);
    setOtherDocTitle('');
    setOtherPreview(member.kycData?.otherDocUrl || null);
    setNomineePhotoPreview(member.kycData?.nomineePhotoUrl || member.creditApplicant?.nomineePhotoUrl || null);
    setNomineeAadhaarDocName(null);
    setNomineeAadhaarPreview(member.kycData?.nomineeAadhaarUrl || member.creditApplicant?.nomineeAadhaarUrl || null);
    setNomineeAadhaarBackDocName(null);
    setNomineeAadhaarBackPreview(
      member.kycData?.nomineeAadhaarBackUrl || member.creditApplicant?.nomineeAadhaarBackUrl || null,
    );
    setNomineePanDocName(null);
    setNomineePanPreview(member.kycData?.nomineePanUrl || member.creditApplicant?.nomineePanUrl || null);
    setNomineeVoterDocName(null);
    setNomineeVoterPreview(member.kycData?.nomineeVoterUrl || member.creditApplicant?.nomineeVoterUrl || null);
    setErrors({});
    setDuplicateKycMatch(null);
    setDuplicateNomineeMatch(null);
    setIsRegisteredCompleted(false);
    setEnrolledSuccessData(null);
    submitLockRef.current = false;
    setMaxCompletedStep(4);
    setCurrentStep(0);

    addToast({
      type: 'info',
      title: `Loaded ${member.clientName} (Client ${member.slotId})`,
      message: `Full profile loaded for ${member.clientName} in ${group.name}. Review or modify any step and save.`,
    });

    setTimeout(() => {
      formCardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 60);
  };

  // Submit and Store Registration
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitLockRef.current || isSubmitting || isRegisteredCompleted) {
      return;
    }
    submitLockRef.current = true;

    if (!validateStep(0) || !validateStep(1) || !validateStep(2) || !validateStep(3) || !validateStep(4)) {
      submitLockRef.current = false;
      return;
    }

    // Strict KYC & Phone duplicate validation across both Customer and Nominee
    const { customerDup, nomineeDup, fieldErrors: submitDupErrors } = runLiveDuplicateChecks(formData);
    if (Object.keys(submitDupErrors).length > 0) {
      submitLockRef.current = false;
      setDuplicateKycMatch(customerDup);
      setDuplicateNomineeMatch(nomineeDup);
      setErrors((prev) => ({ ...prev, ...submitDupErrors }));
      if (customerDup) {
        setCurrentStep(0);
      } else if (nomineeDup) {
        setCurrentStep(2);
      }
      addToast({
        type: 'error',
        title: 'Already Exists Data — Registration Blocked',
        message: (customerDup || nomineeDup)?.message || 'This ID or phone number is already registered. Duplicate entries are blocked.',
      });
      return;
    }

    setIsSubmitting(true);
    try {
      // Preserve valid HTTP/HTTPS Cloudinary URLs and safe data URIs (for offline/local image fallback)
      const sanitizeCloudUrl = (url: string | null | undefined): string | undefined => {
        if (!url) return undefined;
        if (url.startsWith('https://') || url.startsWith('http://') || url.startsWith('data:')) return url;
        return undefined;
      };

      const cloudPhotoUrl = sanitizeCloudUrl(photoPreview);
      const cloudAadhaarUrl = sanitizeCloudUrl(aadhaarPreview);
      const cloudAadhaarBackUrl = sanitizeCloudUrl(aadhaarBackPreview);
      const cloudPanUrl = sanitizeCloudUrl(panPreview);
      const cloudVoterUrl = sanitizeCloudUrl(voterPreview);
      const cloudSmartCardUrl = sanitizeCloudUrl(smartCardPreview);
      const cloudPassbookUrl = sanitizeCloudUrl(passbookPreview);
      const cloudOtherUrl = sanitizeCloudUrl(otherPreview);
      const cloudNomineePhotoUrl = sanitizeCloudUrl(nomineePhotoPreview);
      const cloudNomineeAadhaarUrl = sanitizeCloudUrl(nomineeAadhaarPreview);
      const cloudNomineeAadhaarBackUrl = sanitizeCloudUrl(nomineeAadhaarBackPreview);
      const cloudNomineePanUrl = sanitizeCloudUrl(nomineePanPreview);
      const cloudNomineeVoterUrl = sanitizeCloudUrl(nomineeVoterPreview);

      const kycData = {
        aadhaarNumber: formData.aadhaarNumber,
        panNumber: formData.panNumber,
        voterId: formData.voterId,
        rationCard: formData.rationCard,
        status: 'verified',
        isMobileVerified: true,
        photoUrl: cloudPhotoUrl,
        aadhaarUrl: cloudAadhaarUrl,
        aadhaarBackUrl: cloudAadhaarBackUrl,
        panUrl: cloudPanUrl,
        voterUrl: cloudVoterUrl,
        smartCardUrl: cloudSmartCardUrl,
        passbookUrl: cloudPassbookUrl,
        otherDocUrl: cloudOtherUrl,
        otherDocTitle: otherDocTitle || 'Supporting Document',
        nomineePhotoUrl: cloudNomineePhotoUrl,
        nomineeAadhaarUrl: cloudNomineeAadhaarUrl,
        nomineeAadhaarBackUrl: cloudNomineeAadhaarBackUrl,
        nomineePanUrl: cloudNomineePanUrl,
        nomineeVoterUrl: cloudNomineeVoterUrl,
      };

      const resolvedCenterLabel =
        formData.centerName ||
        (resolvedEnrollmentGroup
          ? `${resolvedEnrollmentGroup.id} - ${resolvedEnrollmentGroup.name}`
          : 'Assigned Center');

      await createClientEnrollment(kycData, {
        ...formData,
        centerName: resolvedCenterLabel,
        branchId: formData.branchId || resolvedEnrollmentGroup?.branchId || activeBranchId,
        branchName: activeBranchName,
        groupCode: resolvedEnrollmentGroup?.id || '',
        interestRateAnnual: loanCalculations.interestRate,
        insuranceFee: loanCalculations.insuranceFee,
        documentFee: loanCalculations.documentFee,
        totalDeductions: loanCalculations.totalDeductions,
        netDisbursement: loanCalculations.netDisbursement,
        calculatedEMI: loanCalculations.weeklyEMI,
        totalPayable: loanCalculations.totalPayable,
        registeredBy: currentUser?.displayName || 'Field Officer',
        enrolledDate: new Date().toISOString(),
      });

      // Synchronize seamlessly & instantaneously into Credit Manager's appraisal queue
      creditManagerService.addApplicant({
        customerId: formData.clientId,
        customerName: formData.fullName,
        fatherOrSpouseName: formData.guardianName || 'Guardian',
        phone: formData.phone,
        alternatePhone: formData.alternatePhone,
        address: formData.addressLine2 ? `${formData.address}, ${formData.addressLine2}` : (formData.address || 'Chennai'),
        city: formData.city,
        branchId: formData.branchId || resolvedEnrollmentGroup?.branchId || activeBranchId,
        centerName: resolvedCenterLabel,
        groupName: formData.groupId,
        occupation: formData.occupation,
        monthlyIncome: Number(formData.monthlyIncome) || 25000,
        monthlyExpenses: Number(formData.monthlyExpenses) || 12000,
        existingLoans: 0,
        existingMonthlyEmi: 0,
        loanAmount: Number(formData.requestedAmount) || 25000,
        loanProduct: formData.loanProduct,
        tenorWeeks: Number(formData.tenorWeeks) || 25,
        repaymentFrequency: normalizeLoanCycle(formData.repaymentFrequency || 'Weekly'),
        proposedEmi: loanCalculations.weeklyEMI,
        manualEmiOverride: loanCalculations.isManualEmi,
        loanPurpose: formData.loanPurpose,
        interestRateAnnual: loanCalculations.interestRate,
        insuranceFee: loanCalculations.insuranceFee,
        documentFee: loanCalculations.documentFee,
        totalDeductions: loanCalculations.totalDeductions,
        netDisbursement: loanCalculations.netDisbursement,
        totalPayable: loanCalculations.totalPayable,
        dob: formData.dob,
        age: formData.age,
        gender: formData.gender,
        maritalStatus: formData.maritalStatus,
        district: formData.district,
        village: formData.village,
        state: formData.state,
        pincode: formData.pincode,
        bankName: formData.bankName,
        accountNumber: formData.accountNumber,
        ifscCode: formData.ifscCode,
        accountHolderName: formData.accountHolderName,
        nomineePhone: formData.nomineePhone,
        nomineeAadhaar: formData.nomineeAadhaar,
        nomineeDob: formData.nomineeDob,
        nomineeAge: formData.nomineeAge,
        nomineePanNumber: formData.nomineePanNumber,
        nomineeVoterId: formData.nomineeVoterId,
        nomineeRationCard: formData.nomineeRationCard,
        registeredBy: currentUser?.displayName || 'Field Officer',
        aadhaarNumber: formData.aadhaarNumber,
        panNumber: formData.panNumber,
        voterId: formData.voterId,
        rationCard: formData.rationCard,
        nomineeName: formData.nomineeName,
        nomineeRelation: formData.nomineeRelation,
        nomineePhotoUrl: cloudNomineePhotoUrl,
        nomineeAadhaarUrl: cloudNomineeAadhaarUrl,
        nomineeAadhaarBackUrl: cloudNomineeAadhaarBackUrl,
        nomineePanUrl: cloudNomineePanUrl,
        nomineeVoterUrl: cloudNomineeVoterUrl,
        customerPhotoUrl: cloudPhotoUrl,
        aadhaarFrontUrl: cloudAadhaarUrl,
        aadhaarBackUrl: cloudAadhaarBackUrl,
        panCardUrl: cloudPanUrl,
        voterIdUrl: cloudVoterUrl,
        smartCardUrl: cloudSmartCardUrl,
        passbookUrl: cloudPassbookUrl,
        otherDocUrl: cloudOtherUrl,
        otherDocTitle: otherDocTitle || 'Supporting Document',
      });

      const enrolledInfo: EnrolledSuccessDetails = {
        clientId: formData.clientId,
        fullName: formData.fullName,
        centerName: resolvedCenterLabel,
        groupId: formData.groupId || 'Group',
        loanAmount: loanCalculations.principal,
        weeklyEMI: loanCalculations.weeklyEMI,
        tenorWeeks: Number(formData.tenorWeeks) || 0,
        repaymentFrequency: formData.repaymentFrequency || 'Weekly',
        isBmGroupPlan: loanCalculations.isBmGroupPlan,
      };

      clearCustomerRegistrationDraft(draftUserKey);
      clearBackupCustomerDraft(draftUserKey);
      clearAllDocumentUploads();
      setLastDraftSavedAt(null);
      setRestoredFromDraftAt(null);
      setAvailableRestoreDraft(null);
      setEnrolledSuccessData(enrolledInfo);
      setIsRegisteredCompleted(true);
      setHubRefreshRev((n) => n + 1);

      addToast({
        type: 'success',
        title: editingMember ? 'Member Details Updated!' : 'Customer Onboarded Successfully!',
        message: `${formData.fullName} (ID: ${formData.clientId}) ${
          editingMember ? 'updated' : 'enrolled'
        } in ${formData.centerName || 'Assigned Center'}!`,
      });
    } catch (err: any) {
      submitLockRef.current = false;
      console.error('Registration failed:', err);
      addToast({
        type: 'error',
        title: 'Registration Error',
        message: 'Could not complete registration. Please check inputs and try again.',
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const renderNomineeUploadSection = (sectionHeading: string) => (
    <div className="pt-6 border-t border-gray-100">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4">
        <div>
          <h4 className="text-xs font-bold text-[#0B1F3A] uppercase tracking-wider flex items-center gap-2">
            <UploadCloud size={14} className="text-[#D4AF37]" /> {sectionHeading}
          </h4>
          <p className="text-[11px] text-gray-500 mt-0.5">
            Upload Nominee Photo, Nominee Aadhaar Card, and at least 1 of Nominee Voter ID or Nominee PAN Card to move to the next step
          </p>
        </div>
        <span
          className={`text-[10px] font-bold px-2.5 py-1 rounded-full border self-start sm:self-auto ${
            hasAllRequiredNomineeDocs
              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
              : 'bg-amber-50 text-amber-800 border-amber-200'
          }`}
        >
          {hasAllRequiredNomineeDocs
            ? 'Nominee Proofs Uploaded ✓'
            : 'Required: Photo + Aadhaar + (Voter ID or PAN)'}
        </span>
      </div>

      {errors.nomineeDocs && (
        <div className="mb-4 p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 font-semibold flex items-center gap-2">
          <AlertCircle size={15} className="shrink-0 text-red-600" />
          <span>{errors.nomineeDocs}</span>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {/* 1. Nominee Passport Photo */}
        <div className="border-2 border-dashed border-gray-200 hover:border-[#D4AF37] rounded-2xl p-5 text-center bg-[#FAFBFD] hover:bg-white transition-all flex flex-col items-center justify-between shadow-sm min-h-[210px]">
          <div className="flex flex-col items-center w-full">
            {nomineePhotoPreview ? (
              <div className="relative mb-2">
                <img src={nomineePhotoPreview} alt="Nominee" className="w-20 h-20 object-cover rounded-xl border-2 border-[#D4AF37] shadow-sm" />
                <button
                  type="button"
                  onClick={() => setNomineePhotoPreview(null)}
                  className="absolute -top-1.5 -right-1.5 bg-red-500 text-white p-1 rounded-full text-[10px] hover:bg-red-600 transition-colors shadow-md"
                  title="Remove nominee photo"
                >
                  <Trash2 size={11} />
                </button>
                <span className="absolute bottom-1 right-1 bg-emerald-600 text-white p-0.5 rounded-full shadow">
                  <Check size={10} />
                </span>
              </div>
            ) : (
              <div className="w-12 h-12 rounded-2xl bg-amber-50 flex items-center justify-center text-[#D4AF37] mb-2 border border-amber-200/60 shadow-inner">
                <UploadCloud size={24} />
              </div>
            )}
            <p className="text-xs font-bold text-[#0B1F3A] uppercase tracking-wide">1. Nominee Passport Photo</p>
            <p className="text-[10px] text-gray-400 mt-0.5">JPEG / PNG under 5MB • Face Portrait</p>
          </div>
          <label className={`mt-3 w-full max-w-[220px] px-4 py-2.5 rounded-xl bg-[#0B1F3A] text-white hover:bg-[#162D4A] text-xs font-bold cursor-pointer transition-all flex items-center justify-center gap-1.5 shadow-sm ${isUploadingNomineePhoto ? 'opacity-70 pointer-events-none' : ''}`}>
            {isUploadingNomineePhoto ? (
              <>
                <Loader2 size={13} className="animate-spin text-[#D4AF37]" />
                <span>Uploading...</span>
              </>
            ) : (
              <span>{nomineePhotoPreview ? 'Change Nominee Photo' : 'Upload Nominee Photo'}</span>
            )}
            <input type="file" accept="image/*" onChange={handleNomineePhotoUpload} className="hidden" disabled={isUploadingNomineePhoto} />
          </label>
        </div>

        {/* 2. Nominee Aadhaar Scan */}
        <div className="border-2 border-dashed border-gray-200 hover:border-[#D4AF37] rounded-2xl p-5 text-center bg-[#FAFBFD] hover:bg-white transition-all flex flex-col items-center justify-between shadow-sm min-h-[210px]">
          <div className="flex flex-col items-center w-full">
            {nomineeAadhaarPreview ? (
              <div className="relative mb-2">
                <img src={nomineeAadhaarPreview} alt="Nominee Aadhaar" className="w-20 h-20 object-cover rounded-xl border-2 border-[#D4AF37] shadow-sm" />
                <button
                  type="button"
                  onClick={() => {
                    setNomineeAadhaarPreview(null);
                    setNomineeAadhaarDocName(null);
                  }}
                  className="absolute -top-1.5 -right-1.5 bg-red-500 text-white p-1 rounded-full text-[10px] hover:bg-red-600 transition-colors shadow-md"
                  title="Remove nominee Aadhaar"
                >
                  <Trash2 size={11} />
                </button>
                <span className="absolute bottom-1 right-1 bg-emerald-600 text-white p-0.5 rounded-full shadow">
                  <Check size={10} />
                </span>
              </div>
            ) : (
              <div className="w-12 h-12 rounded-2xl bg-blue-50 flex items-center justify-center text-[#0B1F3A] mb-2 border border-blue-200/60 shadow-inner">
                <FileText size={24} />
              </div>
            )}
            <p className="text-xs font-bold text-[#0B1F3A] uppercase tracking-wide">2. Nominee Aadhaar Scan</p>
            <p className="text-[10px] text-gray-400 mt-0.5 truncate max-w-[200px]">{nomineeAadhaarDocName || '12-digit UID • PDF or Image'}</p>
          </div>
          <label className={`mt-3 w-full max-w-[220px] px-4 py-2.5 rounded-xl bg-[#0B1F3A] text-white hover:bg-[#162D4A] text-xs font-bold cursor-pointer transition-all flex items-center justify-center gap-1.5 shadow-sm ${isUploadingNomineeAadhaar ? 'opacity-70 pointer-events-none' : ''}`}>
            {isUploadingNomineeAadhaar ? (
              <>
                <Loader2 size={13} className="animate-spin text-[#D4AF37]" />
                <span>Uploading...</span>
              </>
            ) : (
              <span>{nomineeAadhaarPreview || nomineeAadhaarDocName ? 'Change Nominee Aadhaar Front' : 'Upload Nominee Aadhaar Front'}</span>
            )}
            <input type="file" accept="image/*,.pdf" onChange={(e) => handleNomineeDocUpload('nominee_aadhaar', e)} className="hidden" disabled={isUploadingNomineeAadhaar} />
          </label>
        </div>

        {/* 2b. Nominee Aadhaar Back Scan */}
        <div className="border-2 border-dashed border-gray-200 hover:border-[#D4AF37] rounded-2xl p-5 text-center bg-[#FAFBFD] hover:bg-white transition-all flex flex-col items-center justify-between shadow-sm min-h-[210px]">
          <div className="flex flex-col items-center w-full">
            {nomineeAadhaarBackPreview ? (
              <div className="relative mb-2">
                <img src={nomineeAadhaarBackPreview} alt="Nominee Aadhaar Back" className="w-20 h-20 object-cover rounded-xl border-2 border-[#D4AF37] shadow-sm" />
                <button
                  type="button"
                  onClick={() => {
                    setNomineeAadhaarBackPreview(null);
                    setNomineeAadhaarBackDocName(null);
                  }}
                  className="absolute -top-1.5 -right-1.5 bg-red-500 text-white p-1 rounded-full text-[10px] hover:bg-red-600 transition-colors shadow-md"
                  title="Remove Nominee Aadhaar Back"
                >
                  <Trash2 size={11} />
                </button>
                <span className="absolute bottom-1 right-1 bg-emerald-600 text-white p-0.5 rounded-full shadow">
                  <Check size={10} />
                </span>
              </div>
            ) : (
              <div className="w-12 h-12 rounded-2xl bg-blue-50 flex items-center justify-center text-[#0B1F3A] mb-2 border border-blue-200/60 shadow-inner">
                <FileText size={24} />
              </div>
            )}
            <p className="text-xs font-bold text-[#0B1F3A] uppercase tracking-wide">Nominee Aadhaar (Back)</p>
            <p className="text-[10px] text-gray-400 mt-0.5 truncate max-w-[200px]">{nomineeAadhaarBackDocName || 'Address side • PDF or Image'}</p>
          </div>
          <label className={`mt-3 w-full max-w-[220px] px-4 py-2.5 rounded-xl bg-[#0B1F3A] text-white hover:bg-[#162D4A] text-xs font-bold cursor-pointer transition-all flex items-center justify-center gap-1.5 shadow-sm ${isUploadingNomineeAadhaarBack ? 'opacity-70 pointer-events-none' : ''}`}>
            {isUploadingNomineeAadhaarBack ? (
              <>
                <Loader2 size={13} className="animate-spin text-[#D4AF37]" />
                <span>Uploading...</span>
              </>
            ) : (
              <span>{nomineeAadhaarBackPreview || nomineeAadhaarBackDocName ? 'Change Nominee Aadhaar Back' : 'Upload Nominee Aadhaar Back'}</span>
            )}
            <input type="file" accept="image/*,.pdf" onChange={(e) => handleDocUpload('nominee_aadhaar_back' as any, e)} className="hidden" disabled={isUploadingNomineeAadhaarBack} />
          </label>
        </div>

        {/* 3. Nominee Voter ID Scan (Or PAN Card) */}
        <div className="border-2 border-dashed border-gray-200 hover:border-[#D4AF37] rounded-2xl p-5 text-center bg-[#FAFBFD] hover:bg-white transition-all flex flex-col items-center justify-between shadow-sm min-h-[210px]">
          <div className="flex flex-col items-center w-full">
            {nomineeVoterPreview ? (
              <div className="relative mb-2">
                <img src={nomineeVoterPreview} alt="Nominee Voter ID" className="w-20 h-20 object-cover rounded-xl border-2 border-[#D4AF37] shadow-sm" />
                <button
                  type="button"
                  onClick={() => {
                    setNomineeVoterPreview(null);
                    setNomineeVoterDocName(null);
                  }}
                  className="absolute -top-1.5 -right-1.5 bg-red-500 text-white p-1 rounded-full text-[10px] hover:bg-red-600 transition-colors shadow-md"
                  title="Remove nominee Voter ID"
                >
                  <Trash2 size={11} />
                </button>
                <span className="absolute bottom-1 right-1 bg-emerald-600 text-white p-0.5 rounded-full shadow">
                  <Check size={10} />
                </span>
              </div>
            ) : (
              <div className="w-12 h-12 rounded-2xl bg-emerald-50 flex items-center justify-center text-emerald-700 mb-2 border border-emerald-200/60 shadow-inner">
                <Shield size={24} />
              </div>
            )}
            <p className="text-xs font-bold text-[#0B1F3A] uppercase tracking-wide">3. Nominee Voter ID Scan</p>
            <p className="text-[10px] text-gray-400 mt-0.5 truncate max-w-[200px]">{nomineeVoterDocName || 'EPIC Card (or upload PAN below)'}</p>
          </div>
          <label className={`mt-3 w-full max-w-[220px] px-4 py-2.5 rounded-xl bg-[#0B1F3A] text-white hover:bg-[#162D4A] text-xs font-bold cursor-pointer transition-all flex items-center justify-center gap-1.5 shadow-sm ${isUploadingNomineeVoter ? 'opacity-70 pointer-events-none' : ''}`}>
            {isUploadingNomineeVoter ? (
              <>
                <Loader2 size={13} className="animate-spin text-[#D4AF37]" />
                <span>Uploading...</span>
              </>
            ) : (
              <span>{nomineeVoterPreview || nomineeVoterDocName ? 'Change Nominee Voter ID' : 'Upload Nominee Voter ID'}</span>
            )}
            <input type="file" accept="image/*,.pdf" onChange={(e) => handleNomineeDocUpload('nominee_voter', e)} className="hidden" disabled={isUploadingNomineeVoter} />
          </label>
        </div>

        {/* 4. Nominee PAN Card Scan (Or Voter ID) */}
        <div className="border-2 border-dashed border-gray-200 hover:border-[#D4AF37] rounded-2xl p-5 text-center bg-[#FAFBFD] hover:bg-white transition-all flex flex-col items-center justify-between shadow-sm min-h-[210px]">
          <div className="flex flex-col items-center w-full">
            {nomineePanPreview ? (
              <div className="relative mb-2">
                <img src={nomineePanPreview} alt="Nominee PAN" className="w-20 h-20 object-cover rounded-xl border-2 border-[#D4AF37] shadow-sm" />
                <button
                  type="button"
                  onClick={() => {
                    setNomineePanPreview(null);
                    setNomineePanDocName(null);
                  }}
                  className="absolute -top-1.5 -right-1.5 bg-red-500 text-white p-1 rounded-full text-[10px] hover:bg-red-600 transition-colors shadow-md"
                  title="Remove nominee PAN"
                >
                  <Trash2 size={11} />
                </button>
                <span className="absolute bottom-1 right-1 bg-emerald-600 text-white p-0.5 rounded-full shadow">
                  <Check size={10} />
                </span>
              </div>
            ) : (
              <div className="w-12 h-12 rounded-2xl bg-indigo-50 flex items-center justify-center text-indigo-700 mb-2 border border-indigo-200/60 shadow-inner">
                <CreditCard size={24} />
              </div>
            )}
            <p className="text-xs font-bold text-[#0B1F3A] uppercase tracking-wide">4. Nominee PAN Card Scan</p>
            <p className="text-[10px] text-gray-400 mt-0.5 truncate max-w-[200px]">{nomineePanDocName || '10-char PAN (or upload Voter ID)'}</p>
          </div>
          <label className={`mt-3 w-full max-w-[220px] px-4 py-2.5 rounded-xl bg-[#0B1F3A] text-white hover:bg-[#162D4A] text-xs font-bold cursor-pointer transition-all flex items-center justify-center gap-1.5 shadow-sm ${isUploadingNomineePan ? 'opacity-70 pointer-events-none' : ''}`}>
            {isUploadingNomineePan ? (
              <>
                <Loader2 size={13} className="animate-spin text-[#D4AF37]" />
                <span>Uploading...</span>
              </>
            ) : (
              <span>{nomineePanPreview || nomineePanDocName ? 'Change Nominee PAN' : 'Upload Nominee PAN'}</span>
            )}
            <input type="file" accept="image/*,.pdf" onChange={(e) => handleNomineeDocUpload('nominee_pan', e)} className="hidden" disabled={isUploadingNomineePan} />
          </label>
        </div>
      </div>
    </div>
  );

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      className="flex flex-col gap-5 pb-16 font-body pr-1"
    >
      {/* Top Header Card + Multi-Step Enrollment Form */}
      <div
        ref={formCardRef}
        className="bg-[#FFFFFF] rounded-2xl border border-[#E5E7EB] shadow-[0_2px_10px_rgba(11,31,58,0.04)] overflow-hidden"
      >
        <div className="bg-[#0B1F3A] px-4 sm:px-6 lg:px-8 py-4 sm:py-5 border-b border-[#E5E7EB]/10 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="w-11 h-11 rounded-xl bg-white border border-[#D4AF37]/80 p-1 flex items-center justify-center shrink-0 shadow-xs">
              <img
                src={logoSrc}
                alt="Golden Leaf Finance Logo"
                onError={handleLogoError}
                className="w-full h-full object-contain"
              />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2.5 flex-wrap">
                <button
                  type="button"
                  onClick={() => navigate('/dashboard')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white text-xs font-semibold tracking-wide transition-colors border border-white/15 cursor-pointer shadow-xs active:scale-95"
                  title="Return to Main Dashboard"
                >
                  <Home size={14} className="text-[#D4AF37]" />
                  <span>Main Page</span>
                </button>
                <h1 className="text-base font-bold !text-white text-white tracking-wide uppercase font-display">
                  Group &amp; Customer Enrollment Portal
                </h1>
              </div>
              <p className="text-xs text-gray-300 mt-1">
                Golden Leaf Finance • {activeBranchName} • End-to-end verified microfinance group &amp; applicant enrollment
              </p>
            </div>
          </div>

          <div className="flex items-center gap-4 shrink-0">
            <div className="text-right">
              <span className="text-[10px] uppercase font-bold text-gray-400 tracking-wider block">Workflow Progress</span>
              <span className="text-xs font-bold text-[#D4AF37]">
                Step {currentStep + 1} of {steps.length} ({Math.round(((currentStep + 1) / steps.length) * 100)}%)
              </span>
            </div>
            <div className="w-28 bg-white/10 h-2.5 rounded-full overflow-hidden border border-white/10">
              <div
                className="bg-[#D4AF37] h-full rounded-full transition-all duration-300 shadow-[0_0_8px_rgba(212,175,55,0.6)]"
                style={{ width: `${((currentStep + 1) / steps.length) * 100}%` }}
              />
            </div>
          </div>
        </div>

        {/* Active Draft Auto-Save & Restore Bar */}
        {!isRegisteredCompleted && (hasDraftContent || availableRestoreDraft) && (
          <div className="px-4 sm:px-6 py-2.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2 text-[#0B1F3A]">
              {hasDraftContent ? (
                <>
                  <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 font-bold text-[10px] uppercase tracking-wider">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-600 animate-pulse" />
                    Draft Auto-Saved
                  </span>
                  <span className="text-slate-600 font-medium">
                    {restoredFromDraftAt
                      ? `Restored previous entries`
                      : `Your entered details are safely kept in draft even if you switch sections`}
                    {lastDraftSavedAt &&
                      ` • ${new Date(lastDraftSavedAt).toLocaleTimeString('en-IN', {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}`}
                  </span>
                </>
              ) : availableRestoreDraft ? (
                <>
                  <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 font-bold text-[10px] uppercase tracking-wider">
                    Saved Draft Available
                  </span>
                  <span className="text-slate-700 font-medium">
                    {availableRestoreDraft.formData?.fullName
                      ? `${availableRestoreDraft.formData.fullName}${
                          availableRestoreDraft.formData.phone
                            ? ` (${availableRestoreDraft.formData.phone})`
                            : ''
                        }`
                      : 'Previously entered customer details'}{' '}
                    • Saved{' '}
                    {new Date(availableRestoreDraft.savedAt).toLocaleTimeString('en-IN', {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </span>
                </>
              ) : null}
            </div>
            <div className="flex items-center gap-2">
              {availableRestoreDraft && (
                <button
                  type="button"
                  onClick={handleRestoreDraftClick}
                  className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-[#0B1F3A] hover:bg-[#132C50] text-white font-bold text-[11px] cursor-pointer transition-colors"
                >
                  <RotateCcw size={12} /> Restore Draft Details
                </button>
              )}
              {hasDraftContent && (
                <button
                  type="button"
                  onClick={handleManualSaveDraft}
                  className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-white border border-slate-300 hover:bg-slate-100 text-[#0B1F3A] font-bold text-[11px] cursor-pointer transition-colors"
                >
                  <Save size={12} /> Save Draft
                </button>
              )}
              {(lastDraftSavedAt || availableRestoreDraft) && (
                <button
                  type="button"
                  onClick={handleDiscardDraft}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-red-600 hover:bg-red-50 font-semibold text-[11px] cursor-pointer transition-colors"
                >
                  <Trash2 size={12} /> Discard Draft
                </button>
              )}
            </div>
          </div>
        )}

        {/* Active Modify Member Banner */}
        {editingMember && selectedEnrollmentGroup && (
          <div className="px-4 sm:px-6 py-3 bg-amber-50 border-b border-amber-200 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2 text-[#0B1F3A]">
              <span className="px-2 py-0.5 rounded-md bg-[#D4AF37] text-[#0B1F3A] font-bold font-manrope tabular-nums text-[11px]">
                Client {editingMember.slotId}
              </span>
              <span className="font-bold">
                Modifying Enrolled Member: {editingMember.clientName.toUpperCase()} ({editingMember.clientId})
              </span>
              <span className="text-slate-600 hidden sm:inline">
                • Group: {selectedEnrollmentGroup.id} — {selectedEnrollmentGroup.name}
              </span>
            </div>
            <button
              type="button"
              onClick={() => handleStartNewMemberInGroup(selectedEnrollmentGroup)}
              className="px-3 py-1.5 rounded-lg bg-[#0B1F3A] hover:bg-[#132C50] text-white font-bold text-[11px] cursor-pointer transition-colors"
            >
              + Switch to New Member
            </button>
          </div>
        )}

        {/* Multi-Step Stepper Navigation Bar */}
        <div className="p-3 sm:p-5 lg:p-6 bg-[#FAFBFD] border-b border-[#E5E7EB]">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            {steps.map((step, index) => {
              const isActive = index === currentStep;
              const isPast = index < currentStep || index <= maxCompletedStep;
              const isLocked = index > currentStep && index > maxCompletedStep + 1;

  return (
                <button
                  key={step.id}
                  type="button"
                  onClick={() => handleStepClick(index)}
                  className={`flex items-center gap-2.5 p-3 rounded-xl border transition-all text-left relative ${
                    isActive
                      ? 'bg-[#0B1F3A] text-white border-[#0B1F3A] shadow-md ring-2 ring-[#D4AF37]/50'
                      : isPast
                      ? 'bg-[#ECFDF5] text-[#059669] border-[#059669]/30 hover:border-[#059669] cursor-pointer'
                      : isLocked
                      ? 'bg-gray-50 text-gray-400 border-gray-200 cursor-not-allowed opacity-70'
                      : 'bg-white text-[#6B7280] border-[#E5E7EB] hover:border-[#D4AF37]/50 cursor-pointer'
                  }`}
                >
                  <div
                    className={`w-7 h-7 rounded-lg flex items-center justify-center text-xs font-bold shrink-0 ${
                      isActive
                        ? 'bg-[#D4AF37] text-[#0B1F3A]'
                        : isPast
                        ? 'bg-[#059669] text-white'
                        : isLocked
                        ? 'bg-gray-200 text-gray-500'
                        : 'bg-[#F3F4F6] text-[#6B7280]'
                    }`}
                  >
                    {isPast && !isActive ? (
                      <Check size={14} />
                    ) : isLocked ? (
                      <Lock size={12} />
                    ) : (
                      index + 1
                    )}
                  </div>
                  <div className="truncate flex-1">
                    <p className={`text-[11px] font-bold font-body uppercase tracking-wider truncate ${isActive ? 'text-white' : ''}`}>
                      {step.label.replace(/^\d+\.\s*/, '')}
                    </p>
                    <p className={`text-[9px] truncate ${isActive ? 'text-gray-300' : 'text-gray-400'}`}>
                      {isLocked ? 'Complete prior step' : step.subtitle}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Step Body */}
        <div className="p-4 sm:p-6 lg:p-8">
          <AnimatePresence mode="wait">
            {/* ══════════════════════════════════════════════════════ */}
            {/* STEP 1: PERSONAL & RESIDENTIAL INFORMATION */}
            {/* ══════════════════════════════════════════════════════ */}
            {currentStep === 0 && (
              <motion.div
                key="step-0"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
                className="space-y-8"
              >
                {/* Section Header */}
                <div className="border-b border-gray-100 pb-3 flex items-center justify-between">
                  <div>
                    <h3 className="text-base font-bold text-[#0B1F3A] font-body tracking-tight">
                      Section 1: Basic Borrower Identity & Family Profile
                    </h3>
                    <p className="text-xs text-gray-500 mt-0.5">
                      Enter personal identification, phone contacts, socio-economic profile, and branch assignment
                    </p>
                  </div>
                  <span className="text-xs font-semibold px-2.5 py-1 bg-amber-50 text-amber-800 rounded-lg border border-amber-200">
                    * Mandatory Fields
                  </span>
                </div>

                {/* Sub-section A: Identity, Contact & Govt Identification */}
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
                    <h4 className="text-xs font-bold text-[#0B1F3A] uppercase tracking-wider flex items-center gap-2">
                      <User size={14} className="text-[#D4AF37]" /> A. Borrower Particulars, Contact &amp; Govt Identification
                    </h4>
                    <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-amber-50 text-amber-900 border border-amber-200">
                      Any 1 Govt ID required (Aadhaar / PAN / Voter ID / Smart Card) — or enter multiple
                    </span>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
                    {/* Full Name */}
                    <div className="flex flex-col gap-1.5">
                      <label className="text-xs font-bold text-[#0B1F3A] uppercase tracking-wider">
                        Full Name (as per Aadhaar) *
                      </label>
                      <input
                        type="text"
                        name="fullName"
                        value={formData.fullName}
                        onChange={handleChange}
                        placeholder="e.g. Meera Devi"
                        className={`w-full px-4 py-3 rounded-xl bg-white border text-sm text-[#0B1F3A] font-body focus:outline-none focus:ring-1 shadow-sm ${
                          errors.fullName ? 'border-red-400 focus:ring-red-200 bg-red-50/20' : 'border-gray-200 focus:border-[#D4AF37] focus:ring-[#D4AF37]'
                        }`}
                      />
                      {errors.fullName && <span className="text-[11px] text-red-500 font-semibold flex items-center gap-1"><AlertCircle size={12} /> {errors.fullName}</span>}
                    </div>

                    {/* Father / Husband Name */}
                    <div className="flex flex-col gap-1.5">
                      <label className="text-xs font-bold text-[#0B1F3A] uppercase tracking-wider">
                        Father's / Husband's Name *
                      </label>
                      <input
                        type="text"
                        name="guardianName"
                        value={formData.guardianName}
                        onChange={handleChange}
                        placeholder="e.g. Ramanathan K"
                        className={`w-full px-4 py-3 rounded-xl bg-white border text-sm text-[#0B1F3A] font-body focus:outline-none focus:ring-1 shadow-sm ${
                          errors.guardianName ? 'border-red-400 focus:ring-red-200 bg-red-50/20' : 'border-gray-200 focus:border-[#D4AF37] focus:ring-[#D4AF37]'
                        }`}
                      />
                      {errors.guardianName && <span className="text-[11px] text-red-500 font-semibold flex items-center gap-1"><AlertCircle size={12} /> {errors.guardianName}</span>}
                    </div>

                    {/* Primary Phone */}
                    <div className="flex flex-col gap-1.5">
                      <label className="text-xs font-bold text-[#0B1F3A] uppercase tracking-wider">
                        Primary Mobile Number *
                      </label>
                      <input
                        type="tel"
                        name="phone"
                        value={formData.phone}
                        onChange={handleChange}
                        placeholder="9840123456"
                        maxLength={10}
                        className={`w-full px-4 py-3 rounded-xl bg-white border text-sm text-[#0B1F3A] font-body focus:outline-none focus:ring-1 shadow-sm ${
                          errors.phone ? 'border-red-400 focus:ring-red-200 bg-red-50/20' : 'border-gray-200 focus:border-[#D4AF37] focus:ring-[#D4AF37]'
                        }`}
                      />
                      {errors.phone && <span className="text-[11px] text-red-500 font-semibold flex items-center gap-1"><AlertCircle size={12} /> {errors.phone}</span>}
                    </div>

                    {/* Alternate Phone */}
                    <div className="flex flex-col gap-1.5">
                      <label className="text-xs font-bold text-[#0B1F3A] uppercase tracking-wider">
                        Alternate / WhatsApp Phone
                      </label>
                      <input
                        type="tel"
                        name="alternatePhone"
                        value={formData.alternatePhone}
                        onChange={handleChange}
                        placeholder="Optional contact"
                        maxLength={10}
                        className="w-full px-4 py-3 rounded-xl bg-white border border-gray-200 text-sm text-[#0B1F3A] font-body focus:outline-none focus:border-[#D4AF37] focus:ring-1 focus:ring-[#D4AF37] shadow-sm"
                      />
                    </div>

                    {/* DOB & Age */}
                    <div className="flex flex-col gap-1.5">
                      <label className="text-xs font-bold text-[#0B1F3A] uppercase tracking-wider">
                        Date of Birth / Age
                      </label>
                      <div className="grid grid-cols-3 gap-2">
                        <DobInput
                          name="dob"
                          value={formData.dob}
                          onChange={handleDobChange}
                          onAgeCalculated={(age) => setFormData(prev => ({ ...prev, age: String(age) }))}
                          containerClassName="col-span-2 !gap-0"
                          className="!py-3 !text-xs sm:!text-sm"
                          placeholder="DD-MM-YYYY"
                        />
                        <input
                          type="number"
                          name="age"
                          min={18}
                          max={100}
                          value={formData.age}
                          onChange={handleAgeChange}
                          placeholder="Age"
                          className="px-3 py-3 rounded-xl bg-white border border-gray-200 text-sm text-[#0B1F3A] font-body text-center focus:outline-none focus:border-[#D4AF37] focus:ring-1 focus:ring-[#D4AF37] shadow-sm"
                        />
                      </div>
                    </div>

                    {/* Gender */}
                    <div className="flex flex-col gap-1.5">
                      <label className="text-xs font-bold text-[#0B1F3A] uppercase tracking-wider">
                        Gender *
                      </label>
                      <select
                        name="gender"
                        value={formData.gender}
                        onChange={handleChange}
                        className="w-full px-4 py-3 rounded-xl bg-white border border-gray-200 text-sm text-[#0B1F3A] font-body focus:outline-none focus:border-[#D4AF37] focus:ring-1 focus:ring-[#D4AF37] shadow-sm"
                      >
                        <option value="">-- Select Gender --</option>
                        <option value="female">Female (SHG / JLG Borrower)</option>
                        <option value="male">Male</option>
                        <option value="other">Other</option>
                      </select>
                    </div>

                    {/* Marital Status */}
                    <div className="flex flex-col gap-1.5">
                      <label className="text-xs font-bold text-[#0B1F3A] uppercase tracking-wider">
                        Marital Status
                      </label>
                      <select
                        name="maritalStatus"
                        value={formData.maritalStatus}
                        onChange={handleChange}
                        className="w-full px-4 py-3 rounded-xl bg-white border border-gray-200 text-sm text-[#0B1F3A] font-body focus:outline-none focus:border-[#D4AF37] focus:ring-1 focus:ring-[#D4AF37] shadow-sm"
                      >
                        <option value="">-- Select Marital Status --</option>
                        <option value="married">Married</option>
                        <option value="single">Single</option>
                        <option value="widowed">Widowed</option>
                        <option value="divorced">Divorced</option>
                      </select>
                    </div>

                    {/* Email */}
                    <div className="flex flex-col gap-1.5 md:col-span-2">
                      <label className="text-xs font-bold text-[#0B1F3A] uppercase tracking-wider">
                        Email Address (Optional)
                      </label>
                      <input
                        type="email"
                        name="email"
                        value={formData.email}
                        onChange={handleChange}
                        placeholder="borrower@example.com"
                        className="w-full px-4 py-3 rounded-xl bg-white border border-gray-200 text-sm text-[#0B1F3A] font-body focus:outline-none focus:border-[#D4AF37] focus:ring-1 focus:ring-[#D4AF37] shadow-sm"
                      />
                    </div>
                  </div>

                  {/* Connected Govt Identification Fields inside Section A */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-5 mt-5 pt-5 border-t border-gray-100">
                    {/* Aadhaar Number */}
                    <div className="flex flex-col gap-1.5">
                      <div className="flex items-center justify-between">
                        <label className="text-xs font-bold text-[#0B1F3A] uppercase tracking-wider">
                          Aadhaar Number (UIDAI)
                        </label>
                        <span className={`text-[10px] font-mono ${formData.aadhaarNumber?.length === 12 ? 'text-emerald-600 font-bold' : 'text-slate-400'}`}>
                          {formData.aadhaarNumber?.length ? `${formData.aadhaarNumber.length}/12` : ''}
                        </span>
                      </div>
                      <input
                        type="text"
                        name="aadhaarNumber"
                        value={formData.aadhaarNumber}
                        onChange={handleChange}
                        placeholder="12-digit UID (e.g. 984012345678)"
                        maxLength={12}
                        inputMode="numeric"
                        className={`w-full px-4 py-3 rounded-xl bg-white border text-sm text-[#0B1F3A] font-body focus:outline-none focus:ring-1 shadow-sm ${
                          errors.aadhaarNumber ? 'border-red-400 focus:ring-red-200 bg-red-50/20' : 'border-gray-200 focus:border-[#D4AF37] focus:ring-[#D4AF37]'
                        }`}
                      />
                      {errors.aadhaarNumber && <span className="text-[11px] text-red-500 font-semibold flex items-center gap-1"><AlertCircle size={12} /> {errors.aadhaarNumber}</span>}
                    </div>

                    {/* PAN Card */}
                    <div className="flex flex-col gap-1.5">
                      <div className="flex items-center justify-between">
                        <label className="text-xs font-bold text-[#0B1F3A] uppercase tracking-wider">
                          PAN Card Number
                        </label>
                        <span className={`text-[10px] font-mono ${formData.panNumber?.length === 10 ? 'text-emerald-600 font-bold' : 'text-slate-400'}`}>
                          {formData.panNumber?.length ? `${formData.panNumber.length}/10` : ''}
                        </span>
                      </div>
                      <input
                        type="text"
                        name="panNumber"
                        value={formData.panNumber}
                        onChange={handleChange}
                        placeholder="ABCDE1234F"
                        maxLength={10}
                        className={`w-full px-4 py-3 rounded-xl bg-white border text-sm text-[#0B1F3A] uppercase font-body focus:outline-none focus:ring-1 shadow-sm ${
                          errors.panNumber ? 'border-red-400 focus:ring-red-200 bg-red-50/20' : 'border-gray-200 focus:border-[#D4AF37] focus:ring-[#D4AF37]'
                        }`}
                      />
                      {errors.panNumber && <span className="text-[11px] text-red-500 font-semibold flex items-center gap-1"><AlertCircle size={12} /> {errors.panNumber}</span>}
                    </div>

                    {/* Voter ID */}
                    <div className="flex flex-col gap-1.5">
                      <div className="flex items-center justify-between">
                        <label className="text-xs font-bold text-[#0B1F3A] uppercase tracking-wider">
                          Voter ID / EPIC Number
                        </label>
                        <span className={`text-[10px] font-mono ${formData.voterId?.length === 10 ? 'text-emerald-600 font-bold' : 'text-slate-400'}`}>
                          {formData.voterId?.length ? `${formData.voterId.length}/10` : ''}
                        </span>
                      </div>
                      <input
                        type="text"
                        name="voterId"
                        value={formData.voterId}
                        onChange={handleChange}
                        placeholder="e.g. ZVA0547372"
                        maxLength={10}
                        className={`w-full px-4 py-3 rounded-xl bg-white border text-sm text-[#0B1F3A] uppercase font-body focus:outline-none focus:ring-1 shadow-sm ${
                          errors.voterId ? 'border-red-400 focus:ring-red-200 bg-red-50/20' : 'border-gray-200 focus:border-[#D4AF37] focus:ring-[#D4AF37]'
                        }`}
                      />
                      {errors.voterId && <span className="text-[11px] text-red-500 font-semibold flex items-center gap-1"><AlertCircle size={12} /> {errors.voterId}</span>}
                    </div>

                    {/* Ration Card */}
                    <div className="flex flex-col gap-1.5">
                      <div className="flex items-center justify-between">
                        <label className="text-xs font-bold text-[#0B1F3A] uppercase tracking-wider">
                          Smart Card / Ration Card Number
                        </label>
                        <span className={`text-[10px] font-mono ${(formData.rationCard?.length || 0) >= 11 ? 'text-emerald-600 font-bold' : 'text-slate-400'}`}>
                          {formData.rationCard?.length ? `${formData.rationCard.length}/12` : ''}
                        </span>
                      </div>
                      <input
                        type="text"
                        name="rationCard"
                        value={formData.rationCard}
                        onChange={handleChange}
                        placeholder="e.g. 333761284758 or 02/G/0123456"
                        maxLength={12}
                        className={`w-full px-4 py-3 rounded-xl bg-white border text-sm text-[#0B1F3A] uppercase font-body focus:outline-none focus:ring-1 shadow-sm ${
                          errors.rationCard ? 'border-red-400 focus:ring-red-200 bg-red-50/20' : 'border-gray-200 focus:border-[#D4AF37] focus:ring-[#D4AF37]'
                        }`}
                      />
                      {errors.rationCard && <span className="text-[11px] text-red-500 font-semibold flex items-center gap-1"><AlertCircle size={12} /> {errors.rationCard}</span>}
                    </div>

                    {/* Duplicate KYC Record Warning Banner */}
                    {renderDuplicateAlertBanner(duplicateKycMatch, 'md:col-span-2')}
                  </div>
                </div>

                {/* Sub-section B: Socio-Economic Profile */}
                <div className="pt-4 border-t border-gray-100">
                  <h4 className="text-xs font-bold text-[#0B1F3A] uppercase tracking-wider mb-4 flex items-center gap-2">
                    <DollarSign size={14} className="text-[#D4AF37]" /> B. Socio-Economic Profile & Income
                  </h4>
                  <div className="grid grid-cols-1 md:grid-cols-4 gap-5">
                    {/* Occupation */}
                    <div className="flex flex-col gap-1.5 relative" ref={occupationRef}>
                      <label className="text-xs font-bold text-[#0B1F3A] uppercase tracking-wider">
                        Primary Occupation *
                      </label>
                      
                      <div className="relative">
                        <input
                          type="text"
                          name="occupation"
                          id="primary-occupation-input"
                          list="occupation-presets"
                          value={formData.occupation}
                          onChange={handleChange}
                          onFocus={() => setIsOccupationOpen(true)}
                          placeholder="Select or enter occupation..."
                          autoComplete="off"
                          className={clsx(
                            "w-full pl-3.5 pr-10 py-3 rounded-xl bg-white border text-sm text-[#0B1F3A] font-body transition-all shadow-sm",
                            "focus:outline-none focus:border-[#D4AF37] focus:ring-1 focus:ring-[#D4AF37]",
                            errors.occupation ? 'border-red-400 focus:ring-red-200 bg-red-50/20' : 'border-gray-200 hover:border-gray-300'
                          )}
                        />
                        <button
                          type="button"
                          id="occupation-dropdown-toggle"
                          tabIndex={-1}
                          onClick={() => setIsOccupationOpen(prev => !prev)}
                          className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 rounded-lg text-gray-400 hover:text-[#0B1F3A] hover:bg-gray-100 transition-colors"
                          title="Click to view all occupations"
                        >
                          <ChevronDown size={17} className={clsx("transition-transform duration-200", isOccupationOpen && "rotate-180 text-[#D4AF37]")} />
                        </button>
                      </div>

                      {/* Datalist for native autocomplete suggestion */}
                      <datalist id="occupation-presets">
                        {OCCUPATION_OPTIONS.map(opt => (
                          <option key={opt.value} value={opt.value} />
                        ))}
                      </datalist>

                      {/* Dropdown Floating Options Menu */}
                      <AnimatePresence>
                        {isOccupationOpen && (
                          <motion.div
                            initial={{ opacity: 0, y: -4, scale: 0.98 }}
                            animate={{ opacity: 1, y: 0, scale: 1 }}
                            exit={{ opacity: 0, y: -4, scale: 0.98 }}
                            transition={{ duration: 0.15 }}
                            className="absolute left-0 right-0 top-full mt-1.5 z-50 bg-white rounded-xl shadow-2xl border border-amber-100/90 overflow-hidden py-1 max-h-64 overflow-y-auto"
                          >
                            <div className="px-3 py-1.5 bg-amber-50/70 border-b border-amber-100 flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-amber-900">
                              <span>Standard Occupations</span>
                              <span className="text-[9px] font-medium text-amber-700/80">Click to pick or type above</span>
                            </div>
                            <div className="p-1 space-y-0.5">
                              {OCCUPATION_OPTIONS.map((opt) => {
                                const isSelected = formData.occupation?.trim().toLowerCase() === opt.value.toLowerCase();
  return (
                                  <button
                                    key={opt.value}
                                    type="button"
                                    onClick={() => {
                                      setFormData(prev => ({ ...prev, occupation: opt.value }));
                                      setIsOccupationOpen(false);
                                      if (errors.occupation) {
                                        setErrors(prev => {
                                          const n = { ...prev };
                                          delete n.occupation;
                                          return n;
                                        });
                                      }
                                    }}
                                    className={clsx(
                                      "w-full text-left px-3 py-2 rounded-lg text-xs font-medium flex items-center justify-between transition-colors",
                                      isSelected
                                        ? "bg-[#D4AF37]/15 text-[#0B1F3A] font-bold"
                                        : "text-gray-700 hover:bg-amber-50 hover:text-[#0B1F3A]"
                                    )}
                                  >
                                    <span className="flex items-center gap-2">
                                      <span className="text-sm">{opt.icon}</span>
                                      <span>{opt.label}</span>
                                    </span>
                                    {isSelected && <Check size={14} className="text-[#D4AF37] shrink-0" />}
                                  </button>
                                );
                              })}
                            </div>
                          </motion.div>
                        )}
                      </AnimatePresence>
                      {errors.occupation && (
                        <p className="text-[11px] text-red-500 mt-0.5">{errors.occupation}</p>
                      )}
                    </div>

                    {/* Monthly Income */}
                    <div className="flex flex-col gap-1.5">
                      <label className="text-xs font-bold text-[#0B1F3A] uppercase tracking-wider">
                        Monthly Income (₹) *
                      </label>
                      <input
                        type="number"
                        name="monthlyIncome"
                        value={formData.monthlyIncome}
                        onChange={handleChange}
                        placeholder="25000"
                        className={`w-full px-4 py-3 rounded-xl bg-white border text-sm text-[#0B1F3A] font-body focus:outline-none focus:ring-1 shadow-sm ${
                          errors.monthlyIncome ? 'border-red-400 focus:ring-red-200 bg-red-50/20' : 'border-gray-200 focus:border-[#D4AF37] focus:ring-[#D4AF37]'
                        }`}
                      />
                    </div>

                    {/* Monthly Expenses */}
                    <div className="flex flex-col gap-1.5">
                      <label className="text-xs font-bold text-[#0B1F3A] uppercase tracking-wider">
                        Monthly Expenses (₹)
                      </label>
                      <input
                        type="number"
                        name="monthlyExpenses"
                        value={formData.monthlyExpenses}
                        onChange={handleChange}
                        placeholder="12000"
                        className="w-full px-4 py-3 rounded-xl bg-white border border-gray-200 text-sm text-[#0B1F3A] font-body focus:outline-none focus:border-[#D4AF37] focus:ring-1 focus:ring-[#D4AF37] shadow-sm"
                      />
                    </div>

                    {/* House Ownership */}
                    <div className="flex flex-col gap-1.5 relative" ref={houseRef}>
                      <label className="text-xs font-bold text-[#0B1F3A] uppercase tracking-wider">
                        House Ownership
                      </label>

                      <div className="relative">
                        <input
                          type="text"
                          name="houseOwnership"
                          id="house-ownership-input"
                          list="house-presets"
                          value={formData.houseOwnership}
                          onChange={handleChange}
                          onFocus={() => setIsHouseOpen(true)}
                          placeholder="Select or enter ownership..."
                          autoComplete="off"
                          className="w-full pl-3.5 pr-10 py-3 rounded-xl bg-white border border-gray-200 hover:border-gray-300 text-sm text-[#0B1F3A] font-body transition-all shadow-sm focus:outline-none focus:border-[#D4AF37] focus:ring-1 focus:ring-[#D4AF37]"
                        />
                        <button
                          type="button"
                          id="house-dropdown-toggle"
                          tabIndex={-1}
                          onClick={() => setIsHouseOpen(prev => !prev)}
                          className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 rounded-lg text-gray-400 hover:text-[#0B1F3A] hover:bg-gray-100 transition-colors"
                          title="Click to view all ownership types"
                        >
                          <ChevronDown size={17} className={clsx("transition-transform duration-200", isHouseOpen && "rotate-180 text-[#D4AF37]")} />
                        </button>
                      </div>

                      {/* Datalist */}
                      <datalist id="house-presets">
                        {HOUSE_OWNERSHIP_OPTIONS.map(opt => (
                          <option key={opt.value} value={opt.value} />
                        ))}
                      </datalist>

                      {/* Dropdown Floating Options Menu */}
                      <AnimatePresence>
                        {isHouseOpen && (
                          <motion.div
                            initial={{ opacity: 0, y: -4, scale: 0.98 }}
                            animate={{ opacity: 1, y: 0, scale: 1 }}
                            exit={{ opacity: 0, y: -4, scale: 0.98 }}
                            transition={{ duration: 0.15 }}
                            className="absolute left-0 right-0 top-full mt-1.5 z-50 bg-white rounded-xl shadow-2xl border border-gray-100 overflow-hidden py-1 max-h-56 overflow-y-auto"
                          >
                            <div className="px-3 py-1.5 bg-gray-50 border-b border-gray-100 flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-gray-600">
                              <span>Standard Ownership Types</span>
                              <span className="text-[9px] font-medium text-gray-400">Click to pick or type above</span>
                            </div>
                            <div className="p-1 space-y-0.5">
                              {HOUSE_OWNERSHIP_OPTIONS.map((opt) => {
                                const isSelected = formData.houseOwnership?.trim().toLowerCase() === opt.value.toLowerCase();
  return (
                                  <button
                                    key={opt.value}
                                    type="button"
                                    onClick={() => {
                                      setFormData(prev => ({ ...prev, houseOwnership: opt.value }));
                                      setIsHouseOpen(false);
                                    }}
                                    className={clsx(
                                      "w-full text-left px-3 py-2 rounded-lg text-xs font-medium flex items-center justify-between transition-colors",
                                      isSelected
                                        ? "bg-[#D4AF37]/15 text-[#0B1F3A] font-bold"
                                        : "text-gray-700 hover:bg-amber-50 hover:text-[#0B1F3A]"
                                    )}
                                  >
                                    <span>{opt.label}</span>
                                    {isSelected && <Check size={14} className="text-[#D4AF37] shrink-0" />}
                                  </button>
                                );
                              })}
                            </div>
                          </motion.div>
                        )}
                      </AnimatePresence>
                    </div>
                  </div>
                </div>

                {/* Sub-section C: Residential Address & Center Allocation */}
                <div className="pt-4 border-t border-gray-100">
                  <h4 className="text-xs font-bold text-[#0B1F3A] uppercase tracking-wider mb-4 flex items-center gap-2">
                    <Landmark size={14} className="text-[#D4AF37]" /> C. Residential Address & Center Allocation
                  </h4>
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
                    {/* Street Address Line 1 */}
                    <div className="flex flex-col gap-1.5 md:col-span-2">
                      <label className="text-xs font-bold text-[#0B1F3A] uppercase tracking-wider">
                        Residential Door No & Street Address (Line 1) *
                      </label>
                      <input
                        type="text"
                        name="address"
                        value={formData.address}
                        onChange={handleChange}
                        placeholder="Door No. 14, 2nd Street"
                        className={`w-full px-4 py-3 rounded-xl bg-white border text-sm text-[#0B1F3A] font-body focus:outline-none focus:ring-1 shadow-sm ${
                          errors.address ? 'border-red-400 focus:ring-red-200 bg-red-50/20' : 'border-gray-200 focus:border-[#D4AF37] focus:ring-[#D4AF37]'
                        }`}
                      />
                      {errors.address && <span className="text-[11px] text-red-500 font-semibold flex items-center gap-1"><AlertCircle size={12} /> {errors.address}</span>}
                    </div>

                    {/* Landmark */}
                    <div className="flex flex-col gap-1.5">
                      <label className="text-xs font-bold text-[#0B1F3A] uppercase tracking-wider">
                        Nearby Landmark
                      </label>
                      <input
                        type="text"
                        name="landmark"
                        value={formData.landmark}
                        onChange={handleChange}
                        placeholder="Near Mariamman Temple"
                        className="w-full px-4 py-3 rounded-xl bg-white border border-gray-200 text-sm text-[#0B1F3A] font-body focus:outline-none focus:border-[#D4AF37] focus:ring-1 focus:ring-[#D4AF37] shadow-sm"
                      />
                    </div>

                    {/* Village */}
                    <div className="flex flex-col gap-1.5">
                      <label className="text-xs font-bold text-[#0B1F3A] uppercase tracking-wider">
                        Village
                      </label>
                      <input
                        type="text"
                        name="village"
                        list="village-pincode-options"
                        value={formData.village}
                        onChange={handleChange}
                        placeholder="e.g. Aravakurichi"
                        className="w-full px-4 py-3 rounded-xl bg-white border border-gray-200 text-sm text-[#0B1F3A] font-body focus:outline-none focus:border-[#D4AF37] focus:ring-1 focus:ring-[#D4AF37] shadow-sm"
                      />
                      {villageOptions.length > 0 && (
                        <datalist id="village-pincode-options">
                          {villageOptions.map((v) => (
                            <option key={v} value={v} />
                          ))}
                        </datalist>
                      )}
                    </div>

                    {/* City */}
                    <div className="flex flex-col gap-1.5">
                      <label className="text-xs font-bold text-[#0B1F3A] uppercase tracking-wider">
                        City *
                      </label>
                      <input
                        type="text"
                        name="city"
                        value={formData.city}
                        onChange={handleChange}
                        placeholder="e.g. Karur"
                        className={`w-full px-4 py-3 rounded-xl bg-white border text-sm text-[#0B1F3A] font-body focus:outline-none focus:ring-1 shadow-sm ${
                          errors.city ? 'border-red-400 focus:ring-red-200 bg-red-50/20' : 'border-gray-200 focus:border-[#D4AF37] focus:ring-[#D4AF37]'
                        }`}
                      />
                    </div>

                    {/* Pincode */}
                    <div className="flex flex-col gap-1.5">
                      <label className="text-xs font-bold text-[#0B1F3A] uppercase tracking-wider flex items-center justify-between gap-2">
                        <span>Pincode *</span>
                        {pincodeAutoStatus === 'loading' && (
                          <span className="text-[10px] font-semibold normal-case tracking-normal text-[#8C6808] inline-flex items-center gap-1">
                            <Loader2 size={10} className="animate-spin" /> Finding...
                          </span>
                        )}
                        {pincodeAutoStatus === 'verified' && formData.pincode.length === 6 && (
                          <span className="text-[10px] font-semibold normal-case tracking-normal text-emerald-700">
                            Auto-filled ✓
                          </span>
                        )}
                      </label>
                      <input
                        type="text"
                        name="pincode"
                        value={formData.pincode}
                        onChange={handleChange}
                        placeholder="600001"
                        maxLength={6}
                        className={`w-full px-4 py-3 rounded-xl bg-white border text-sm text-[#0B1F3A] font-body focus:outline-none focus:ring-1 shadow-sm ${
                          errors.pincode ? 'border-red-400 focus:ring-red-200 bg-red-50/20' : 'border-gray-200 focus:border-[#D4AF37] focus:ring-[#D4AF37]'
                        }`}
                      />
                    </div>

                    {/* State */}
                    <div className="flex flex-col gap-1.5">
                      <label className="text-xs font-bold text-[#0B1F3A] uppercase tracking-wider">
                        State
                      </label>
                      <input
                        type="text"
                        name="state"
                        value={formData.state}
                        onChange={handleChange}
                        placeholder="e.g. Tamil Nadu"
                        className="w-full px-4 py-3 rounded-xl bg-white border border-gray-200 text-sm text-[#0B1F3A] font-body focus:outline-none focus:border-[#D4AF37] focus:ring-1 focus:ring-[#D4AF37] shadow-sm"
                      />
                    </div>

                    {/* Group Assignment - Dropdown + Manual Entry */}
                    <div className="flex flex-col gap-1.5 md:col-span-3 relative" ref={groupRef}>
                      <label className="text-xs font-bold text-[#0B1F3A] uppercase tracking-wider">
                        JLG Group / Route Name *
                      </label>

                      <div className="relative">
                        <input
                          type="text"
                          name="groupId"
                          id="group-assignment-input"
                          list="group-presets"
                          value={formData.groupId}
                          onChange={handleChange}
                          onFocus={() => setIsGroupOpen(true)}
                          placeholder="Select or enter JLG group name / route..."
                          autoComplete="off"
                          className={clsx(
                            "w-full pl-3.5 pr-10 py-3 rounded-xl bg-white border text-sm text-[#0B1F3A] font-body transition-all shadow-sm",
                            "focus:outline-none focus:border-[#D4AF37] focus:ring-1 focus:ring-[#D4AF37]",
                            errors.groupId ? 'border-red-400 focus:ring-red-200 bg-red-50/20' : 'border-gray-200 hover:border-gray-300'
                          )}
                        />
                        <button
                          type="button"
                          id="group-dropdown-toggle"
                          tabIndex={-1}
                          onClick={() => setIsGroupOpen(prev => !prev)}
                          className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 rounded-lg text-gray-400 hover:text-[#0B1F3A] hover:bg-gray-100 transition-colors"
                          title="Click to view all groups"
                        >
                          <ChevronDown size={17} className={clsx("transition-transform duration-200", isGroupOpen && "rotate-180 text-[#D4AF37]")} />
                        </button>
                      </div>

                      {/* Native datalist */}
                      <datalist id="group-presets">
                        {groupOptions.map(opt => (
                          <option key={opt.value} value={opt.value} />
                        ))}
                      </datalist>

                      {/* Floating Dropdown */}
                      <AnimatePresence>
                        {isGroupOpen && (
                          <motion.div
                            initial={{ opacity: 0, y: -4, scale: 0.98 }}
                            animate={{ opacity: 1, y: 0, scale: 1 }}
                            exit={{ opacity: 0, y: -4, scale: 0.98 }}
                            transition={{ duration: 0.15 }}
                            className="absolute left-0 right-0 top-full mt-1.5 z-50 bg-white rounded-xl shadow-2xl border border-gray-100 overflow-hidden py-1 max-h-60 overflow-y-auto"
                          >
                            <div className="px-3 py-1.5 bg-gray-50 border-b border-gray-100 flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-gray-600">
                              <span>Configured JLG Groups & Routes</span>
                              <span className="text-[9px] font-medium text-gray-400">Click to pick or type above</span>
                            </div>
                            <div className="p-1 space-y-0.5">
                              {groupOptions.length === 0 ? (
                                <div className="p-3 text-center text-[11px] text-gray-500">
                                  No pre-configured groups found. Type your group name directly above.
                                </div>
                              ) : (
                                groupOptions.map((opt) => {
                                  const isSelected = formData.groupId?.trim().toLowerCase() === opt.value.toLowerCase();
  return (
                                    <button
                                      key={opt.value}
                                      type="button"
                                      onClick={() => {
                                        const cleanOpt = opt.value.trim().toLowerCase();
                                        const matched =
                                          branchGroups.find(
                                            (g) =>
                                              `${g.id} (${g.name})`.toLowerCase() === cleanOpt ||
                                              g.id.toLowerCase() === cleanOpt
                                          ) || null;
                                        if (matched) {
                                          handleSelectEnrollmentGroup(matched);
                                        } else {
                                          setFormData(prev => ({ ...prev, groupId: opt.value }));
                                        }
                                        setIsGroupOpen(false);
                                        if (errors.groupId) {
                                          setErrors(prev => {
                                            const n = { ...prev };
                                            delete n.groupId;
                                            return n;
                                          });
                                        }
                                      }}
                                      className={clsx(
                                        "w-full text-left px-3 py-2 rounded-lg text-xs font-medium flex items-center justify-between transition-colors",
                                        isSelected
                                          ? "bg-[#D4AF37]/15 text-[#0B1F3A] font-bold"
                                          : "text-gray-700 hover:bg-amber-50 hover:text-[#0B1F3A]"
                                      )}
                                    >
                                      <span>{opt.label}</span>
                                      {isSelected && <Check size={14} className="text-[#D4AF37] shrink-0" />}
                                    </button>
                                  );
                                })
                              )}
                            </div>
                          </motion.div>
                        )}
                      </AnimatePresence>
                      {errors.groupId && <p className="text-[11px] text-red-500 mt-0.5">{errors.groupId}</p>}
                    </div>
                  </div>
                </div>
              </motion.div>
            )}

            {/* ══════════════════════════════════════════════════════ */}
            {/* STEP 2: BANK ACCOUNT & KYC DOCUMENT UPLOADS */}
            {/* ══════════════════════════════════════════════════════ */}
            {currentStep === 1 && (
              <motion.div
                key="step-1"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
                className="space-y-8"
              >
                <div className="border-b border-gray-100 pb-3 flex items-center justify-between">
                  <div>
                    <h3 className="text-base font-bold text-[#0B1F3A] font-body tracking-tight">
                      Section 2: Bank Disbursal Account &amp; KYC Document Uploads
                    </h3>
                    <p className="text-xs text-gray-500 mt-0.5">
                      Verify bank account particulars and attach KYC documents
                    </p>
                  </div>
                  <span className="text-xs font-semibold px-2.5 py-1 bg-emerald-50 text-emerald-800 rounded-lg border border-emerald-200">
                    Step 1 Verified ✓
                  </span>
                </div>

                {/* Sub-section A: Bank Account Details */}
                <div>
                  <h4 className="text-xs font-bold text-[#0B1F3A] uppercase tracking-wider mb-4 flex items-center gap-2">
                    <CreditCard size={14} className="text-[#D4AF37]" /> A. Bank Account for Direct Loan Disbursal
                  </h4>
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
                    {/* Bank Name - Dropdown + Manual Entry */}
                    <div className="flex flex-col gap-1.5 relative" ref={bankRef}>
                      <label className="text-xs font-bold text-[#0B1F3A] uppercase tracking-wider">
                        Bank Name *
                      </label>

                      <div className="relative">
                        <input
                          type="text"
                          name="bankName"
                          id="bank-name-input"
                          list="bank-presets"
                          value={formData.bankName}
                          onChange={handleChange}
                          onFocus={() => setIsBankOpen(true)}
                          placeholder="Select or enter bank name..."
                          autoComplete="off"
                          className={clsx(
                            "w-full pl-3.5 pr-10 py-3 rounded-xl bg-white border text-sm text-[#0B1F3A] font-body transition-all shadow-sm",
                            "focus:outline-none focus:border-[#D4AF37] focus:ring-1 focus:ring-[#D4AF37]",
                            errors.bankName ? 'border-red-400 focus:ring-red-200 bg-red-50/20' : 'border-gray-200 hover:border-gray-300'
                          )}
                        />
                        <button
                          type="button"
                          id="bank-dropdown-toggle"
                          tabIndex={-1}
                          onClick={() => setIsBankOpen(prev => !prev)}
                          className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 rounded-lg text-gray-400 hover:text-[#0B1F3A] hover:bg-gray-100 transition-colors"
                          title="Click to view bank suggestions"
                        >
                          <ChevronDown size={17} className={clsx("transition-transform duration-200", isBankOpen && "rotate-180 text-[#D4AF37]")} />
                        </button>
                      </div>

                      {/* Native datalist */}
                      <datalist id="bank-presets">
                        {BANK_OPTIONS.map(opt => (
                          <option key={opt.value} value={opt.value} />
                        ))}
                      </datalist>

                      {/* Floating Dropdown */}
                      <AnimatePresence>
                        {isBankOpen && (
                          <motion.div
                            initial={{ opacity: 0, y: -4, scale: 0.98 }}
                            animate={{ opacity: 1, y: 0, scale: 1 }}
                            exit={{ opacity: 0, y: -4, scale: 0.98 }}
                            transition={{ duration: 0.15 }}
                            className="absolute left-0 right-0 top-full mt-1.5 z-50 bg-white rounded-xl shadow-2xl border border-gray-100 overflow-hidden py-1 max-h-60 overflow-y-auto"
                          >
                            <div className="px-3 py-1.5 bg-gray-50 border-b border-gray-100 flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-gray-600">
                              <span>Standard Scheduled Banks</span>
                              <span className="text-[9px] font-medium text-gray-400">Click to pick or type above</span>
                            </div>
                            <div className="p-1 space-y-0.5">
                              {(() => {
                                const q = (formData.bankName || '').trim().toLowerCase();
                                const filtered = q
                                  ? BANK_OPTIONS.filter(opt => opt.label.toLowerCase().includes(q) || opt.value.toLowerCase().includes(q))
                                  : BANK_OPTIONS;
                                const list = filtered.length > 0 ? filtered : BANK_OPTIONS;

                                return list.map((opt) => {
                                  const isSelected = formData.bankName?.trim().toLowerCase() === opt.value.toLowerCase();
  return (
                                    <button
                                      key={opt.value}
                                      type="button"
                                      onClick={() => {
                                        setFormData(prev => ({ ...prev, bankName: opt.value }));
                                        setIsBankOpen(false);
                                        if (errors.bankName) {
                                          setErrors(prev => {
                                            const n = { ...prev };
                                            delete n.bankName;
                                            return n;
                                          });
                                        }
                                      }}
                                      className={clsx(
                                        "w-full text-left px-3 py-2 rounded-lg text-xs font-medium flex items-center justify-between transition-colors",
                                        isSelected
                                          ? "bg-[#D4AF37]/15 text-[#0B1F3A] font-bold"
                                          : "text-gray-700 hover:bg-amber-50 hover:text-[#0B1F3A]"
                                      )}
                                    >
                                      <span>{opt.label}</span>
                                      {isSelected && <Check size={14} className="text-[#D4AF37] shrink-0" />}
                                    </button>
                                  );
                                });
                              })()}
                            </div>
                          </motion.div>
                        )}
                      </AnimatePresence>
                      {errors.bankName && <p className="text-[11px] text-red-500 mt-0.5">{errors.bankName}</p>}
                    </div>

                    {/* Account Number */}
                    <div className="flex flex-col gap-1.5">
                      <label className="text-xs font-bold text-[#0B1F3A] uppercase tracking-wider">
                        Savings Account Number *
                      </label>
                      <input
                        type="password"
                        name="accountNumber"
                        value={formData.accountNumber}
                        onChange={handleChange}
                        placeholder="Enter A/C Number"
                        className={`w-full px-4 py-3 rounded-xl bg-white border text-sm text-[#0B1F3A] font-mono focus:outline-none focus:ring-1 shadow-sm ${
                          errors.accountNumber ? 'border-red-400 focus:ring-red-200 bg-red-50/20' : 'border-gray-200 focus:border-[#D4AF37] focus:ring-[#D4AF37]'
                        }`}
                      />
                      {errors.accountNumber && <span className="text-[11px] text-red-500 font-semibold flex items-center gap-1"><AlertCircle size={12} /> {errors.accountNumber}</span>}
                    </div>

                    {/* Confirm Account Number */}
                    <div className="flex flex-col gap-1.5">
                      <label className="text-xs font-bold text-[#0B1F3A] uppercase tracking-wider">
                        Confirm Account Number *
                      </label>
                      <input
                        type="text"
                        name="confirmAccountNumber"
                        value={formData.confirmAccountNumber}
                        onChange={handleChange}
                        placeholder="Re-enter A/C Number"
                        className={`w-full px-4 py-3 rounded-xl bg-white border text-sm text-[#0B1F3A] font-mono focus:outline-none focus:ring-1 shadow-sm ${
                          errors.confirmAccountNumber ? 'border-red-400 focus:ring-red-200 bg-red-50/20' : 'border-gray-200 focus:border-[#D4AF37] focus:ring-[#D4AF37]'
                        }`}
                      />
                      {errors.confirmAccountNumber && <span className="text-[11px] text-red-500 font-semibold flex items-center gap-1"><AlertCircle size={12} /> {errors.confirmAccountNumber}</span>}
                    </div>

                    {/* IFSC Code */}
                    <div className="flex flex-col gap-1.5">
                      <label className="text-xs font-bold text-[#0B1F3A] uppercase tracking-wider">
                        IFSC Code *
                      </label>
                      <input
                        type="text"
                        name="ifscCode"
                        value={formData.ifscCode}
                        onChange={handleChange}
                        placeholder="SBIN0001234"
                        maxLength={11}
                        className={`w-full px-4 py-3 rounded-xl bg-white border text-sm text-[#0B1F3A] uppercase font-mono focus:outline-none focus:ring-1 shadow-sm ${
                          errors.ifscCode ? 'border-red-400 focus:ring-red-200 bg-red-50/20' : 'border-gray-200 focus:border-[#D4AF37] focus:ring-[#D4AF37]'
                        }`}
                      />
                    </div>

                    {/* Account Holder Name */}
                    <div className="flex flex-col gap-1.5 md:col-span-2">
                      <label className="text-xs font-bold text-[#0B1F3A] uppercase tracking-wider">
                        Account Holder Name (as in Passbook) *
                      </label>
                      <input
                        type="text"
                        name="accountHolderName"
                        value={formData.accountHolderName}
                        onChange={handleChange}
                        placeholder="e.g. Meera Devi"
                        className={`w-full px-4 py-3 rounded-xl bg-white border text-sm text-[#0B1F3A] font-body focus:outline-none focus:ring-1 shadow-sm ${
                          errors.accountHolderName ? 'border-red-400 focus:ring-red-200 bg-red-50/20' : 'border-gray-200 focus:border-[#D4AF37] focus:ring-[#D4AF37]'
                        }`}
                      />
                    </div>
                  </div>
                </div>

                {/* Sub-section B: Document Attachments */}
                <div className="pt-4 border-t border-gray-100">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4">
                    <div>
                      <h4 className="text-xs font-bold text-[#0B1F3A] uppercase tracking-wider flex items-center gap-2">
                        <UploadCloud size={14} className="text-[#D4AF37]" /> B. KYC & Supporting Document Attachments
                      </h4>
                      <p className="text-[11px] text-gray-500 mt-0.5">
                        Upload any 2 from PAN Card, Voter ID, Smart Card, or Bank Passbook (Max 5MB each, JPEG / PNG / PDF)
                      </p>
                    </div>
                    <span
                      className={`text-[10px] font-bold px-2.5 py-1 rounded-full border self-start sm:self-auto ${
                        coreSupportingDocsCount >= 2
                          ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                          : 'bg-amber-50 text-amber-800 border-amber-200'
                      }`}
                    >
                      {coreSupportingDocsCount >= 2
                        ? `${coreSupportingDocsCount}/2 Proofs Uploaded ✓`
                        : `${coreSupportingDocsCount}/2 Required (PAN / Voter ID / Smart Card / Passbook)`}
                    </span>
                  </div>
                  {errors.kycDocs && (
                    <div className="mb-4 p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 font-semibold flex items-center gap-2">
                      <AlertCircle size={15} className="shrink-0 text-red-600" />
                      <span>{errors.kycDocs}</span>
                    </div>
                  )}

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                    {/* Card 1: Borrower Photo Card */}
                    <div className="border-2 border-dashed border-gray-200 hover:border-[#D4AF37] rounded-2xl p-5 text-center bg-[#FAFBFD] hover:bg-white transition-all flex flex-col items-center justify-between shadow-sm min-h-[220px]">
                      <div className="flex flex-col items-center w-full">
                        {photoPreview ? (
                          <div className="relative mb-2">
                            <img src={photoPreview} alt="Borrower" className="w-20 h-20 object-cover rounded-xl border-2 border-[#D4AF37] shadow-sm" />
                            <button
                              type="button"
                              onClick={() => setPhotoPreview(null)}
                              className="absolute -top-1.5 -right-1.5 bg-red-500 text-white p-1 rounded-full text-[10px] hover:bg-red-600 transition-colors shadow-md"
                              title="Remove photo"
                            >
                              <Trash2 size={11} />
                            </button>
                            <span className="absolute bottom-1 right-1 bg-emerald-600 text-white p-0.5 rounded-full shadow">
                              <Check size={10} />
                            </span>
                          </div>
                        ) : (
                          <div className="w-12 h-12 rounded-2xl bg-amber-50 flex items-center justify-center text-[#D4AF37] mb-2 border border-amber-200/60 shadow-inner">
                            <UploadCloud size={24} />
                          </div>
                        )}
                        <p className="text-xs font-bold text-[#0B1F3A] uppercase tracking-wide">1. Borrower Passport Photo</p>
                        <p className="text-[10px] text-gray-400 mt-0.5">JPEG / PNG under 5MB • Face Portrait</p>
                      </div>
                      <label className={`mt-3 w-full max-w-[220px] px-4 py-2.5 rounded-xl bg-[#0B1F3A] text-white hover:bg-[#162D4A] text-xs font-bold cursor-pointer transition-all flex items-center justify-center gap-1.5 shadow-sm ${isUploadingPhoto ? 'opacity-70 pointer-events-none' : ''}`}>
                        {isUploadingPhoto ? (
                          <>
                            <Loader2 size={13} className="animate-spin text-[#D4AF37]" />
                            <span>Uploading to Cloudinary...</span>
                          </>
                        ) : (
                          <span>{photoPreview ? 'Change Photo' : 'Upload Photo'}</span>
                        )}
                        <input type="file" accept="image/*" onChange={handlePhotoUpload} className="hidden" disabled={isUploadingPhoto} />
                      </label>
                    </div>

                    {/* Card 2: Aadhaar Scan Card */}
                    <div className="border-2 border-dashed border-gray-200 hover:border-[#D4AF37] rounded-2xl p-5 text-center bg-[#FAFBFD] hover:bg-white transition-all flex flex-col items-center justify-between shadow-sm min-h-[220px]">
                      <div className="flex flex-col items-center w-full">
                        {aadhaarPreview ? (
                          <div className="relative mb-2">
                            <img
                              src={aadhaarPreview}
                              alt="Aadhaar Card"
                              className="w-20 h-20 object-cover rounded-xl border-2 border-[#D4AF37] shadow-sm"
                            />
                            <button
                              type="button"
                              onClick={() => {
                                setAadhaarPreview(null);
                                setAadhaarDocName(null);
                              }}
                              className="absolute -top-1.5 -right-1.5 bg-red-500 text-white p-1 rounded-full text-[10px] hover:bg-red-600 transition-colors shadow-md"
                              title="Remove Aadhaar"
                            >
                              <Trash2 size={11} />
                            </button>
                            <span className="absolute bottom-1 right-1 bg-emerald-600 text-white p-0.5 rounded-full shadow">
                              <Check size={10} />
                            </span>
                          </div>
                        ) : (
                          <div className="w-12 h-12 rounded-2xl bg-blue-50 flex items-center justify-center text-[#0B1F3A] mb-2 border border-blue-200/60 shadow-inner">
                            <FileText size={24} />
                          </div>
                        )}
                        <p className="text-xs font-bold text-[#0B1F3A] uppercase tracking-wide">2. Aadhaar Card (Front)</p>
                        <p className="text-[10px] text-gray-400 mt-0.5 truncate max-w-[200px]">{aadhaarDocName || '12-digit UID • PDF or Image'}</p>
                      </div>
                      <label className={`mt-3 w-full max-w-[220px] px-4 py-2.5 rounded-xl bg-[#0B1F3A] text-white hover:bg-[#162D4A] text-xs font-bold cursor-pointer transition-all flex items-center justify-center gap-1.5 shadow-sm ${isUploadingAadhaar ? 'opacity-70 pointer-events-none' : ''}`}>
                        {isUploadingAadhaar ? (
                          <>
                            <Loader2 size={13} className="animate-spin text-[#D4AF37]" />
                            <span>Uploading to Cloudinary...</span>
                          </>
                        ) : (
                          <span>{aadhaarPreview || aadhaarDocName ? 'Change Aadhaar Front' : 'Upload Aadhaar Front'}</span>
                        )}
                        <input type="file" accept="image/*,.pdf" onChange={(e) => handleDocUpload('aadhaar', e)} className="hidden" disabled={isUploadingAadhaar} />
                      </label>
                    </div>

                    {/* Card 2b: Aadhaar Back Scan Card */}
                    <div className="border-2 border-dashed border-gray-200 hover:border-[#D4AF37] rounded-2xl p-5 text-center bg-[#FAFBFD] hover:bg-white transition-all flex flex-col items-center justify-between shadow-sm min-h-[220px]">
                      <div className="flex flex-col items-center w-full">
                        {aadhaarBackPreview ? (
                          <div className="relative mb-2">
                            <img
                              src={aadhaarBackPreview}
                              alt="Aadhaar Card Back"
                              className="w-20 h-20 object-cover rounded-xl border-2 border-[#D4AF37] shadow-sm"
                            />
                            <button
                              type="button"
                              onClick={() => {
                                setAadhaarBackPreview(null);
                                setAadhaarBackDocName(null);
                              }}
                              className="absolute -top-1.5 -right-1.5 bg-red-500 text-white p-1 rounded-full text-[10px] hover:bg-red-600 transition-colors shadow-md"
                              title="Remove Aadhaar Back"
                            >
                              <Trash2 size={11} />
                            </button>
                            <span className="absolute bottom-1 right-1 bg-emerald-600 text-white p-0.5 rounded-full shadow">
                              <Check size={10} />
                            </span>
                          </div>
                        ) : (
                          <div className="w-12 h-12 rounded-2xl bg-blue-50 flex items-center justify-center text-[#0B1F3A] mb-2 border border-blue-200/60 shadow-inner">
                            <FileText size={24} />
                          </div>
                        )}
                        <p className="text-xs font-bold text-[#0B1F3A] uppercase tracking-wide">2b. Aadhaar Card (Back)</p>
                        <p className="text-[10px] text-gray-400 mt-0.5 truncate max-w-[200px]">{aadhaarBackDocName || 'Address side • PDF or Image'}</p>
                      </div>
                      <label className={`mt-3 w-full max-w-[220px] px-4 py-2.5 rounded-xl bg-[#0B1F3A] text-white hover:bg-[#162D4A] text-xs font-bold cursor-pointer transition-all flex items-center justify-center gap-1.5 shadow-sm ${isUploadingAadhaarBack ? 'opacity-70 pointer-events-none' : ''}`}>
                        {isUploadingAadhaarBack ? (
                          <>
                            <Loader2 size={13} className="animate-spin text-[#D4AF37]" />
                            <span>Uploading...</span>
                          </>
                        ) : (
                          <span>{aadhaarBackPreview || aadhaarBackDocName ? 'Change Aadhaar Back' : 'Upload Aadhaar Back'}</span>
                        )}
                        <input type="file" accept="image/*,.pdf" onChange={(e) => handleDocUpload('aadhaar_back' as any, e)} className="hidden" disabled={isUploadingAadhaarBack} />
                      </label>
                    </div>

                    {/* Card 3: PAN Card Scan */}
                    <div className="border-2 border-dashed border-gray-200 hover:border-[#D4AF37] rounded-2xl p-5 text-center bg-[#FAFBFD] hover:bg-white transition-all flex flex-col items-center justify-between shadow-sm min-h-[220px]">
                      <div className="flex flex-col items-center w-full">
                        {panPreview ? (
                          <div className="relative mb-2">
                            <img
                              src={panPreview}
                              alt="PAN Card"
                              className="w-20 h-20 object-cover rounded-xl border-2 border-[#D4AF37] shadow-sm"
                            />
                            <button
                              type="button"
                              onClick={() => {
                                setPanPreview(null);
                                setPanDocName(null);
                              }}
                              className="absolute -top-1.5 -right-1.5 bg-red-500 text-white p-1 rounded-full text-[10px] hover:bg-red-600 transition-colors shadow-md"
                              title="Remove PAN"
                            >
                              <Trash2 size={11} />
                            </button>
                            <span className="absolute bottom-1 right-1 bg-emerald-600 text-white p-0.5 rounded-full shadow">
                              <Check size={10} />
                            </span>
                          </div>
                        ) : (
                          <div className="w-12 h-12 rounded-2xl bg-indigo-50 flex items-center justify-center text-indigo-700 mb-2 border border-indigo-200/60 shadow-inner">
                            <CreditCard size={24} />
                          </div>
                        )}
                        <p className="text-xs font-bold text-[#0B1F3A] uppercase tracking-wide">3. PAN Card Scan</p>
                        <p className="text-[10px] text-gray-400 mt-0.5 truncate max-w-[200px]">{panDocName || '10-char PAN ID • PDF or Image'}</p>
                      </div>
                      <label className={`mt-3 w-full max-w-[220px] px-4 py-2.5 rounded-xl bg-[#0B1F3A] text-white hover:bg-[#162D4A] text-xs font-bold cursor-pointer transition-all flex items-center justify-center gap-1.5 shadow-sm ${isUploadingPan ? 'opacity-70 pointer-events-none' : ''}`}>
                        {isUploadingPan ? (
                          <>
                            <Loader2 size={13} className="animate-spin text-[#D4AF37]" />
                            <span>Uploading to Cloudinary...</span>
                          </>
                        ) : (
                          <span>{panPreview || panDocName ? 'Change PAN' : 'Upload PAN Card'}</span>
                        )}
                        <input type="file" accept="image/*,.pdf" onChange={(e) => handleDocUpload('pan', e)} className="hidden" disabled={isUploadingPan} />
                      </label>
                    </div>

                    {/* Card 4: Voter ID Scan */}
                    <div className="border-2 border-dashed border-gray-200 hover:border-[#D4AF37] rounded-2xl p-5 text-center bg-[#FAFBFD] hover:bg-white transition-all flex flex-col items-center justify-between shadow-sm min-h-[220px]">
                      <div className="flex flex-col items-center w-full">
                        {voterPreview ? (
                          <div className="relative mb-2">
                            <img
                              src={voterPreview}
                              alt="Voter ID"
                              className="w-20 h-20 object-cover rounded-xl border-2 border-[#D4AF37] shadow-sm"
                            />
                            <button
                              type="button"
                              onClick={() => {
                                setVoterPreview(null);
                                setVoterDocName(null);
                              }}
                              className="absolute -top-1.5 -right-1.5 bg-red-500 text-white p-1 rounded-full text-[10px] hover:bg-red-600 transition-colors shadow-md"
                              title="Remove Voter ID"
                            >
                              <Trash2 size={11} />
                            </button>
                            <span className="absolute bottom-1 right-1 bg-emerald-600 text-white p-0.5 rounded-full shadow">
                              <Check size={10} />
                            </span>
                          </div>
                        ) : (
                          <div className="w-12 h-12 rounded-2xl bg-emerald-50 flex items-center justify-center text-emerald-700 mb-2 border border-emerald-200/60 shadow-inner">
                            <Shield size={24} />
                          </div>
                        )}
                        <p className="text-xs font-bold text-[#0B1F3A] uppercase tracking-wide">4. Voter ID Card Scan</p>
                        <p className="text-[10px] text-gray-400 mt-0.5 truncate max-w-[200px]">{voterDocName || 'Election Commission EPIC card'}</p>
                      </div>
                      <label className={`mt-3 w-full max-w-[220px] px-4 py-2.5 rounded-xl bg-[#0B1F3A] text-white hover:bg-[#162D4A] text-xs font-bold cursor-pointer transition-all flex items-center justify-center gap-1.5 shadow-sm ${isUploadingVoter ? 'opacity-70 pointer-events-none' : ''}`}>
                        {isUploadingVoter ? (
                          <>
                            <Loader2 size={13} className="animate-spin text-[#D4AF37]" />
                            <span>Uploading to Cloudinary...</span>
                          </>
                        ) : (
                          <span>{voterPreview || voterDocName ? 'Change Voter ID' : 'Upload Voter ID'}</span>
                        )}
                        <input type="file" accept="image/*,.pdf" onChange={(e) => handleDocUpload('voter', e)} className="hidden" disabled={isUploadingVoter} />
                      </label>
                    </div>

                    {/* Card 5: Smart Card / Ration Card Scan */}
                    <div className="border-2 border-dashed border-gray-200 hover:border-[#D4AF37] rounded-2xl p-5 text-center bg-[#FAFBFD] hover:bg-white transition-all flex flex-col items-center justify-between shadow-sm min-h-[220px]">
                      <div className="flex flex-col items-center w-full">
                        {smartCardPreview ? (
                          <div className="relative mb-2">
                            <img
                              src={smartCardPreview}
                              alt="Smart Card"
                              className="w-20 h-20 object-cover rounded-xl border-2 border-[#D4AF37] shadow-sm"
                            />
                            <button
                              type="button"
                              onClick={() => {
                                setSmartCardPreview(null);
                                setSmartCardDocName(null);
                              }}
                              className="absolute -top-1.5 -right-1.5 bg-red-500 text-white p-1 rounded-full text-[10px] hover:bg-red-600 transition-colors shadow-md"
                              title="Remove Smart Card"
                            >
                              <Trash2 size={11} />
                            </button>
                            <span className="absolute bottom-1 right-1 bg-emerald-600 text-white p-0.5 rounded-full shadow">
                              <Check size={10} />
                            </span>
                          </div>
                        ) : (
                          <div className="w-12 h-12 rounded-2xl bg-amber-50 flex items-center justify-center text-amber-700 mb-2 border border-amber-200/60 shadow-inner">
                            <FileSpreadsheet size={24} />
                          </div>
                        )}
                        <p className="text-xs font-bold text-[#0B1F3A] uppercase tracking-wide">5. Smart Card / Ration Card Scan</p>
                        <p className="text-[10px] text-gray-400 mt-0.5 truncate max-w-[200px]">{smartCardDocName || 'Civil Supplies Smart Family Card'}</p>
                      </div>
                      <label className={`mt-3 w-full max-w-[220px] px-4 py-2.5 rounded-xl bg-[#0B1F3A] text-white hover:bg-[#162D4A] text-xs font-bold cursor-pointer transition-all flex items-center justify-center gap-1.5 shadow-sm ${isUploadingSmartCard ? 'opacity-70 pointer-events-none' : ''}`}>
                        {isUploadingSmartCard ? (
                          <>
                            <Loader2 size={13} className="animate-spin text-[#D4AF37]" />
                            <span>Uploading to Cloudinary...</span>
                          </>
                        ) : (
                          <span>{smartCardPreview || smartCardDocName ? 'Change Smart Card' : 'Upload Smart Card'}</span>
                        )}
                        <input type="file" accept="image/*,.pdf" onChange={(e) => handleDocUpload('smart_card', e)} className="hidden" disabled={isUploadingSmartCard} />
                      </label>
                    </div>

                    {/* Card 6: Bank Passbook Scan Card */}
                    <div className="border-2 border-dashed border-gray-200 hover:border-[#D4AF37] rounded-2xl p-5 text-center bg-[#FAFBFD] hover:bg-white transition-all flex flex-col items-center justify-between shadow-sm min-h-[220px]">
                      <div className="flex flex-col items-center w-full">
                        {passbookPreview ? (
                          <div className="relative mb-2">
                            <img
                              src={passbookPreview}
                              alt="Bank Passbook"
                              className="w-20 h-20 object-cover rounded-xl border-2 border-[#D4AF37] shadow-sm"
                            />
                            <button
                              type="button"
                              onClick={() => {
                                setPassbookPreview(null);
                                setPassbookDocName(null);
                              }}
                              className="absolute -top-1.5 -right-1.5 bg-red-500 text-white p-1 rounded-full text-[10px] hover:bg-red-600 transition-colors shadow-md"
                              title="Remove Passbook"
                            >
                              <Trash2 size={11} />
                            </button>
                            <span className="absolute bottom-1 right-1 bg-emerald-600 text-white p-0.5 rounded-full shadow">
                              <Check size={10} />
                            </span>
                          </div>
                        ) : (
                          <div className="w-12 h-12 rounded-2xl bg-teal-50 flex items-center justify-center text-[#059669] mb-2 border border-teal-200/60 shadow-inner">
                            <Landmark size={24} />
                          </div>
                        )}
                        <p className="text-xs font-bold text-[#0B1F3A] uppercase tracking-wide">6. Bank Passbook / Cheque</p>
                        <p className="text-[10px] text-gray-400 mt-0.5 truncate max-w-[200px]">{passbookDocName || 'Account statement scan or cheque'}</p>
                      </div>
                      <label className={`mt-3 w-full max-w-[220px] px-4 py-2.5 rounded-xl bg-[#0B1F3A] text-white hover:bg-[#162D4A] text-xs font-bold cursor-pointer transition-all flex items-center justify-center gap-1.5 shadow-sm ${isUploadingPassbook ? 'opacity-70 pointer-events-none' : ''}`}>
                        {isUploadingPassbook ? (
                          <>
                            <Loader2 size={13} className="animate-spin text-[#D4AF37]" />
                            <span>Uploading to Cloudinary...</span>
                          </>
                        ) : (
                          <span>{passbookPreview || passbookDocName ? 'Change Passbook' : 'Upload Passbook'}</span>
                        )}
                        <input type="file" accept="image/*,.pdf" onChange={(e) => handleDocUpload('passbook', e)} className="hidden" disabled={isUploadingPassbook} />
                      </label>
                    </div>

                    {/* Card 7: Other Supporting Document (Spans 2 columns on desktop) */}
                    <div className="md:col-span-2 border-2 border-dashed border-gray-200 hover:border-[#D4AF37] rounded-2xl p-6 bg-[#FAFBFD] hover:bg-white transition-all shadow-sm flex flex-col md:flex-row items-center justify-between gap-6">
                      <div className="flex items-start gap-4 flex-1 w-full">
                        <div className="w-12 h-12 rounded-2xl bg-purple-50 flex items-center justify-center text-purple-700 flex-shrink-0 border border-purple-200/60 shadow-inner">
                          <Paperclip size={24} />
                        </div>
                        <div className="flex-1 w-full space-y-2">
                          <div className="flex items-center gap-2">
                            <p className="text-xs font-bold text-[#0B1F3A] uppercase tracking-wide">7. Other Supporting Document</p>
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-purple-100 text-purple-800">
                              Optional Verification Proof
                            </span>
                          </div>
                          <p className="text-[11px] text-gray-400">
                            Electricity bill, gas cylinder receipt, rental deed, property tax, trade license, or business card.
                          </p>
                          <input
                            type="text"
                            value={otherDocTitle}
                            onChange={(e) => setOtherDocTitle(e.target.value)}
                            placeholder="Enter Document Title (e.g. EB Bill / Gas Bill / Rent Agreement)"
                            className="w-full max-w-md px-3.5 py-2 rounded-xl border border-gray-200 bg-white text-xs text-[#0B1F3A] placeholder:text-gray-400 focus:outline-none focus:border-[#D4AF37] focus:ring-1 focus:ring-[#D4AF37] shadow-sm"
                          />
                        </div>
                      </div>

                      <div className="flex flex-col items-center justify-center gap-2 flex-shrink-0">
                        {otherPreview ? (
                          <div className="relative">
                            <img
                              src={otherPreview}
                              alt="Other Supporting Document"
                              className="w-20 h-20 object-cover rounded-xl border-2 border-[#D4AF37] shadow-sm"
                            />
                            <button
                              type="button"
                              onClick={() => {
                                setOtherPreview(null);
                                setOtherDocName(null);
                              }}
                              className="absolute -top-1.5 -right-1.5 bg-red-500 text-white p-1 rounded-full text-[10px] hover:bg-red-600 transition-colors shadow-md"
                              title="Remove Document"
                            >
                              <Trash2 size={11} />
                            </button>
                            <span className="absolute bottom-1 right-1 bg-emerald-600 text-white p-0.5 rounded-full shadow">
                              <Check size={10} />
                            </span>
                          </div>
                        ) : null}
                        <label className={`px-5 py-2.5 rounded-xl bg-[#0B1F3A] text-white hover:bg-[#162D4A] text-xs font-bold cursor-pointer transition-all flex items-center justify-center gap-1.5 shadow-sm min-w-[200px] ${isUploadingOther ? 'opacity-70 pointer-events-none' : ''}`}>
                          {isUploadingOther ? (
                            <>
                              <Loader2 size={13} className="animate-spin text-[#D4AF37]" />
                              <span>Uploading to Cloudinary...</span>
                            </>
                          ) : (
                            <span>{otherPreview || otherDocName ? 'Change Document' : 'Upload Other Document'}</span>
                          )}
                          <input type="file" accept="image/*,.pdf" onChange={(e) => handleDocUpload('other', e)} className="hidden" disabled={isUploadingOther} />
                        </label>
                        {otherDocName && (
                          <span className="text-[10px] text-gray-500 font-mono truncate max-w-[190px]">
                            {otherDocName}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Sub-section C: Nominee Photo, Aadhaar & Voter ID / PAN Card Upload Grid */}
                  {renderNomineeUploadSection('C. Nominee Photo & KYC Proofs (Required to Proceed)')}
                </div>
              </motion.div>
            )}

            {/* ══════════════════════════════════════════════════════ */}
            {/* STEP 3: NOMINEE & CO-BORROWER GUARANTOR */}
            {/* ══════════════════════════════════════════════════════ */}
            {currentStep === 2 && (
              <motion.div
                key="step-2"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
                className="space-y-8"
              >
                <div className="border-b border-gray-100 pb-3 flex items-center justify-between">
                  <div>
                    <h3 className="text-base font-bold text-[#0B1F3A] font-body tracking-tight">
                      Section 3: Family Nominee Details
                    </h3>
                    <p className="text-xs text-gray-500 mt-0.5">
                      Required for microfinance insurance policy &amp; family nominee record
                    </p>
                  </div>
                  <span className="text-xs font-semibold px-2.5 py-1 bg-emerald-50 text-emerald-800 rounded-lg border border-emerald-200">
                    Step 1 & 2 Verified ✓
                  </span>
                </div>

                {/* Sub-section A: Nominee Details */}
                <div>
                  <h4 className="text-xs font-bold text-[#0B1F3A] uppercase tracking-wider mb-4 flex items-center gap-2">
                    <Users size={14} className="text-[#D4AF37]" /> A. Nominee Particulars
                  </h4>
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
                    {/* Nominee Name */}
                    <div className="flex flex-col gap-1.5">
                      <label className="text-xs font-bold text-[#0B1F3A] uppercase tracking-wider">
                        Nominee Full Name *
                      </label>
                      <input
                        type="text"
                        name="nomineeName"
                        value={formData.nomineeName}
                        onChange={handleChange}
                        placeholder="e.g. Ramesh Kumar"
                        className={`w-full px-4 py-3 rounded-xl bg-white border text-sm text-[#0B1F3A] font-body focus:outline-none focus:ring-1 shadow-sm ${
                          errors.nomineeName ? 'border-red-400 focus:ring-red-200 bg-red-50/20' : 'border-gray-200 focus:border-[#D4AF37] focus:ring-[#D4AF37]'
                        }`}
                      />
                      {errors.nomineeName && <span className="text-[11px] text-red-500 font-semibold flex items-center gap-1"><AlertCircle size={12} /> {errors.nomineeName}</span>}
                    </div>

                    {/* Nominee Relation */}
                    <div className="flex flex-col gap-1.5 relative" ref={nomineeRelationRef}>
                      <label className="text-xs font-bold text-[#0B1F3A] uppercase tracking-wider">
                        Relationship to Borrower *
                      </label>

                      <div className="relative">
                        <input
                          type="text"
                          name="nomineeRelation"
                          id="nominee-relation-input"
                          list="nominee-relation-presets"
                          value={formData.nomineeRelation}
                          onChange={handleChange}
                          onFocus={() => setIsNomineeRelationOpen(true)}
                          placeholder="Select or enter relationship (e.g. Spouse, Mother)..."
                          autoComplete="off"
                          className={clsx(
                            "w-full pl-3.5 pr-10 py-3 rounded-xl bg-white border text-sm text-[#0B1F3A] font-body transition-all shadow-sm",
                            "focus:outline-none focus:border-[#D4AF37] focus:ring-1 focus:ring-[#D4AF37]",
                            errors.nomineeRelation ? 'border-red-400 focus:ring-red-200 bg-red-50/20' : 'border-gray-200 hover:border-gray-300'
                          )}
                        />
                        <button
                          type="button"
                          id="nominee-relation-dropdown-toggle"
                          tabIndex={-1}
                          onClick={() => setIsNomineeRelationOpen(prev => !prev)}
                          className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 rounded-lg text-gray-400 hover:text-[#0B1F3A] hover:bg-gray-100 transition-colors"
                          title="Click to view all relationships"
                        >
                          <ChevronDown size={17} className={clsx("transition-transform duration-200", isNomineeRelationOpen && "rotate-180 text-[#D4AF37]")} />
                        </button>
                      </div>

                      {/* Native datalist for quick autocomplete */}
                      <datalist id="nominee-relation-presets">
                        {NOMINEE_RELATION_OPTIONS.map(opt => (
                          <option key={opt.value} value={opt.value} />
                        ))}
                      </datalist>

                      {/* Dropdown Floating Options Menu */}
                      <AnimatePresence>
                        {isNomineeRelationOpen && (
                          <motion.div
                            initial={{ opacity: 0, y: -4, scale: 0.98 }}
                            animate={{ opacity: 1, y: 0, scale: 1 }}
                            exit={{ opacity: 0, y: -4, scale: 0.98 }}
                            transition={{ duration: 0.15 }}
                            className="absolute left-0 right-0 top-full mt-1.5 z-50 bg-white rounded-xl shadow-2xl border border-gray-100 overflow-hidden py-1 max-h-56 overflow-y-auto"
                          >
                            <div className="px-3 py-1.5 bg-gray-50 border-b border-gray-100 flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-gray-600">
                              <span>Standard Relationships</span>
                              <span className="text-[9px] font-medium text-gray-400">Click to pick or type above</span>
                            </div>
                            <div className="p-1 space-y-0.5">
                              {NOMINEE_RELATION_OPTIONS.map((opt) => {
                                const isSelected = formData.nomineeRelation?.trim().toLowerCase() === opt.value.toLowerCase();
  return (
                                  <button
                                    key={opt.value}
                                    type="button"
                                    onClick={() => {
                                      setFormData(prev => ({ ...prev, nomineeRelation: opt.value }));
                                      setIsNomineeRelationOpen(false);
                                      if (errors.nomineeRelation) {
                                        setErrors(prev => {
                                          const n = { ...prev };
                                          delete n.nomineeRelation;
                                          return n;
                                        });
                                      }
                                    }}
                                    className={clsx(
                                      "w-full text-left px-3 py-2 rounded-lg text-xs font-medium flex items-center justify-between transition-colors",
                                      isSelected
                                        ? "bg-[#D4AF37]/15 text-[#0B1F3A] font-bold"
                                        : "text-gray-700 hover:bg-amber-50 hover:text-[#0B1F3A]"
                                    )}
                                  >
                                    <span>{opt.label}</span>
                                    {isSelected && <Check size={14} className="text-[#D4AF37] shrink-0" />}
                                  </button>
                                );
                              })}
                            </div>
                          </motion.div>
                        )}
                      </AnimatePresence>
                      {errors.nomineeRelation && (
                        <p className="text-[11px] text-red-500 mt-0.5">{errors.nomineeRelation}</p>
                      )}
                    </div>

                    {/* Nominee Phone */}
                    <div className="flex flex-col gap-1.5">
                      <label className="text-xs font-bold text-[#0B1F3A] uppercase tracking-wider">
                        Nominee Mobile Phone
                      </label>
                      <input
                        type="tel"
                        name="nomineePhone"
                        value={formData.nomineePhone}
                        onChange={handleChange}
                        placeholder="9840100000"
                        maxLength={10}
                        className={`w-full px-4 py-3 rounded-xl bg-white border text-sm text-[#0B1F3A] font-body focus:outline-none focus:ring-1 shadow-sm ${
                          errors.nomineePhone ? 'border-red-400 focus:ring-red-200 bg-red-50/20' : 'border-gray-200 focus:border-[#D4AF37] focus:ring-[#D4AF37]'
                        }`}
                      />
                      {errors.nomineePhone && <span className="text-[11px] text-red-500 font-semibold flex items-center gap-1"><AlertCircle size={12} /> {errors.nomineePhone}</span>}
                    </div>

                    {/* Nominee Date of Birth (DOB) & Auto-Calculated Age */}
                    <div className="flex flex-col gap-1.5">
                      <label className="text-xs font-bold text-[#0B1F3A] uppercase tracking-wider">
                        Nominee Date of Birth / Age
                      </label>
                      <div className="grid grid-cols-3 gap-2">
                        <DobInput
                          name="nomineeDob"
                          value={formData.nomineeDob}
                          onChange={handleNomineeDobChange}
                          onAgeCalculated={(age) => setFormData(prev => ({ ...prev, nomineeAge: String(age) }))}
                          containerClassName="col-span-2 !gap-0"
                          className="!py-3 !text-xs sm:!text-sm"
                          placeholder="DD-MM-YYYY"
                        />
                        <input
                          type="number"
                          name="nomineeAge"
                          min={1}
                          max={110}
                          value={formData.nomineeAge}
                          onChange={handleNomineeAgeChange}
                          placeholder="Age"
                          className="px-3 py-3 rounded-xl bg-white border border-gray-200 text-sm text-[#0B1F3A] font-body text-center focus:outline-none focus:border-[#D4AF37] focus:ring-1 focus:ring-[#D4AF37] shadow-sm"
                        />
                      </div>
                    </div>

                    {/* Nominee Aadhaar */}
                    <div className="flex flex-col gap-1.5">
                      <div className="flex items-center justify-between">
                        <label className="text-xs font-bold text-[#0B1F3A] uppercase tracking-wider">
                          Nominee Aadhaar UID
                        </label>
                        <span className={`text-[10px] font-mono ${formData.nomineeAadhaar?.length === 12 ? 'text-emerald-600 font-bold' : 'text-slate-400'}`}>
                          {formData.nomineeAadhaar?.length ? `${formData.nomineeAadhaar.length}/12` : ''}
                        </span>
                      </div>
                      <input
                        type="text"
                        name="nomineeAadhaar"
                        value={formData.nomineeAadhaar}
                        onChange={handleChange}
                        placeholder="12-digit UID"
                        maxLength={12}
                        inputMode="numeric"
                        className={`w-full px-4 py-3 rounded-xl bg-white border text-sm text-[#0B1F3A] font-body focus:outline-none focus:ring-1 shadow-sm ${
                          errors.nomineeAadhaar ? 'border-red-400 focus:ring-red-200 bg-red-50/20' : 'border-gray-200 focus:border-[#D4AF37] focus:ring-[#D4AF37]'
                        }`}
                      />
                      {errors.nomineeAadhaar && <span className="text-[11px] text-red-500 font-semibold flex items-center gap-1"><AlertCircle size={12} /> {errors.nomineeAadhaar}</span>}
                    </div>

                    {/* Nominee PAN Card Number */}
                    <div className="flex flex-col gap-1.5">
                      <div className="flex items-center justify-between">
                        <label className="text-xs font-bold text-[#0B1F3A] uppercase tracking-wider">
                          Nominee PAN Card Number
                        </label>
                        <span className={`text-[10px] font-mono ${formData.nomineePanNumber?.length === 10 ? 'text-emerald-600 font-bold' : 'text-slate-400'}`}>
                          {formData.nomineePanNumber?.length ? `${formData.nomineePanNumber.length}/10` : ''}
                        </span>
                      </div>
                      <input
                        type="text"
                        name="nomineePanNumber"
                        value={formData.nomineePanNumber}
                        onChange={handleChange}
                        placeholder="ABCDE1234F"
                        maxLength={10}
                        className={`w-full px-4 py-3 rounded-xl bg-white border text-sm text-[#0B1F3A] font-body uppercase focus:outline-none focus:ring-1 shadow-sm ${
                          errors.nomineePanNumber ? 'border-red-400 focus:ring-red-200 bg-red-50/20' : 'border-gray-200 focus:border-[#D4AF37] focus:ring-[#D4AF37]'
                        }`}
                      />
                      {errors.nomineePanNumber && <span className="text-[11px] text-red-500 font-semibold flex items-center gap-1"><AlertCircle size={12} /> {errors.nomineePanNumber}</span>}
                    </div>

                    {/* Nominee Voter ID / EPIC Number */}
                    <div className="flex flex-col gap-1.5">
                      <div className="flex items-center justify-between">
                        <label className="text-xs font-bold text-[#0B1F3A] uppercase tracking-wider">
                          Nominee Voter ID / EPIC Number
                        </label>
                        <span className={`text-[10px] font-mono ${formData.nomineeVoterId?.length === 10 ? 'text-emerald-600 font-bold' : 'text-slate-400'}`}>
                          {formData.nomineeVoterId?.length ? `${formData.nomineeVoterId.length}/10` : ''}
                        </span>
                      </div>
                      <input
                        type="text"
                        name="nomineeVoterId"
                        value={formData.nomineeVoterId}
                        onChange={handleChange}
                        placeholder="e.g. ZVA0547372"
                        maxLength={10}
                        className={`w-full px-4 py-3 rounded-xl bg-white border text-sm text-[#0B1F3A] font-body uppercase focus:outline-none focus:ring-1 shadow-sm ${
                          errors.nomineeVoterId ? 'border-red-400 focus:ring-red-200 bg-red-50/20' : 'border-gray-200 focus:border-[#D4AF37] focus:ring-[#D4AF37]'
                        }`}
                      />
                      {errors.nomineeVoterId && <span className="text-[11px] text-red-500 font-semibold flex items-center gap-1"><AlertCircle size={12} /> {errors.nomineeVoterId}</span>}
                    </div>

                    {/* Nominee Smart Card / Ration Card Number */}
                    <div className="flex flex-col gap-1.5">
                      <div className="flex items-center justify-between">
                        <label className="text-xs font-bold text-[#0B1F3A] uppercase tracking-wider">
                          Nominee Smart / Ration Card
                        </label>
                        <span className={`text-[10px] font-mono ${(formData.nomineeRationCard?.length || 0) >= 10 ? 'text-emerald-600 font-bold' : 'text-slate-400'}`}>
                          {formData.nomineeRationCard?.length ? `${formData.nomineeRationCard.length}/12` : ''}
                        </span>
                      </div>
                      <input
                        type="text"
                        name="nomineeRationCard"
                        value={formData.nomineeRationCard}
                        onChange={handleChange}
                        placeholder="e.g. 333761284758"
                        maxLength={12}
                        className={`w-full px-4 py-3 rounded-xl bg-white border text-sm text-[#0B1F3A] font-body uppercase focus:outline-none focus:ring-1 shadow-sm ${
                          errors.nomineeRationCard ? 'border-red-400 focus:ring-red-200 bg-red-50/20' : 'border-gray-200 focus:border-[#D4AF37] focus:ring-[#D4AF37]'
                        }`}
                      />
                      {errors.nomineeRationCard && <span className="text-[11px] text-red-500 font-semibold flex items-center gap-1"><AlertCircle size={12} /> {errors.nomineeRationCard}</span>}
                    </div>

                    {/* Duplicate Nominee KYC / Phone Record Warning Banner */}
                    {renderDuplicateAlertBanner(duplicateNomineeMatch, 'md:col-span-3')}

                    {/* Address Checkbox */}
                    <div className="flex items-center gap-2 pt-2 md:col-span-3">
                      <input
                        type="checkbox"
                        id="nomineeSameAddress"
                        name="nomineeSameAddress"
                        checked={formData.nomineeSameAddress}
                        onChange={handleChange}
                        className="w-4 h-4 rounded text-[#0B1F3A] focus:ring-[#D4AF37]"
                      />
                      <label htmlFor="nomineeSameAddress" className="text-xs font-semibold text-gray-700 cursor-pointer">
                        Same residential address as borrower
                      </label>
                    </div>
                  </div>
                </div>

                {/* Sub-section B: Nominee Photo & KYC Document Uploads (Synced with Step 2) */}
                {renderNomineeUploadSection('B. Nominee Photo & KYC Documents')}
              </motion.div>
            )}

            {/* ══════════════════════════════════════════════════════ */}
            {/* STEP 4: LOAN REQUIREMENT & EMI SETUP */}
            {/* ══════════════════════════════════════════════════════ */}
            {currentStep === 3 && (
              <motion.div
                key="step-3"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
                className="space-y-8"
              >
                <div className="border-b border-gray-100 pb-3 flex items-center justify-between">
                  <div>
                    <h3 className="text-base font-bold text-[#0B1F3A] font-body tracking-tight">
                      Section 4: Microfinance Loan Product & Repayment EMI Setup
                    </h3>
                    <p className="text-xs text-gray-500 mt-0.5">
                      Configure requested principal, loan duration, interest rate, and dynamic weekly EMI computation
                    </p>
                  </div>
                  <span className="text-xs font-semibold px-2.5 py-1 bg-emerald-50 text-emerald-800 rounded-lg border border-emerald-200">
                    Step 1, 2 & 3 Verified ✓
                  </span>
                </div>

                {/* Loan Configuration Inputs — Balanced 2-Column Executive Grid */}
                <div className="bg-[#FAFBFD]/70 p-5 sm:p-6 rounded-2xl border border-slate-200/80 space-y-6">
                  {hasBmGroupLoanPlan && resolvedEnrollmentGroup && (
                    <div className="p-4 rounded-xl bg-[#0B1F3A] text-white border border-[#D4AF37]/50 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-xs">
                      <div className="space-y-0.5">
                        <div className="flex items-center gap-2">
                          <span className="text-[10px] font-black uppercase tracking-widest px-2 py-0.5 rounded bg-[#D4AF37] text-[#0B1F3A]">
                            BM Group Plan{isLockedToBmGroup ? ' • Locked' : ''}
                          </span>
                          <span className="text-xs font-bold text-[#F5D061]">
                            {resolvedEnrollmentGroup.id} — {resolvedEnrollmentGroup.name}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-300">
                          Synced directly from the Branch Manager&apos;s group configuration (no CRO recalculation).
                        </p>
                      </div>
                      <div className="flex items-center gap-4 shrink-0 text-right font-manrope tabular-nums">
                        <div>
                          <span className="block text-[9.5px] uppercase tracking-wider text-slate-400">Principal</span>
                          <span className="text-sm font-bold text-white">₹{loanCalculations.principal.toLocaleString('en-IN')}</span>
                        </div>
                        <div>
                          <span className="block text-[9.5px] uppercase tracking-wider text-slate-400">Duration</span>
                          <span className="text-sm font-bold text-white">
                            {(formData.tenorWeeks || resolvedEnrollmentGroup.tenorWeeks)
                              ? `${formData.tenorWeeks || resolvedEnrollmentGroup.tenorWeeks} ${getCycleUnitLabel((formData.repaymentFrequency || resolvedEnrollmentGroup.collectionFrequency || 'Weekly') as LoanCollectionCycle)}`
                              : ''}
                          </span>
                        </div>
                        <div className="pl-3 border-l border-white/15">
                          <span className="block text-[9.5px] uppercase tracking-wider text-[#F5D061]">
                            Installment EMI
                          </span>
                          <span className="text-base font-black text-[#D4AF37]">
                            ₹{loanCalculations.weeklyEMI.toLocaleString('en-IN')}{' '}
                            <span className="text-[10px] font-semibold text-slate-300">
                              {getCyclePerInstallmentSuffix((formData.repaymentFrequency || resolvedEnrollmentGroup.collectionFrequency || 'Weekly') as LoanCollectionCycle)}
                            </span>
                          </span>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Row 1: Loan Product Scheme & Repayment Cycle */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6 items-start">
                    {/* Loan Product */}
                    <div className="flex flex-col gap-1.5 relative" ref={loanProductRef}>
                      <label className="text-xs font-bold text-[#0B1F3A] uppercase tracking-wider">
                        Loan Product Scheme *
                      </label>

                      <div className="relative">
                        <input
                          type="text"
                          name="loanProduct"
                          id="loan-product-input"
                          list="loan-product-presets"
                          value={formData.loanProduct}
                          onChange={handleChange}
                          onFocus={() => setIsLoanProductOpen(true)}
                          placeholder="Select or enter loan product scheme..."
                          autoComplete="off"
                          className={clsx(
                            "w-full h-[46px] pl-3.5 pr-10 rounded-xl bg-white border text-sm text-[#0B1F3A] font-body transition-all shadow-sm",
                            "focus:outline-none focus:border-[#D4AF37] focus:ring-1 focus:ring-[#D4AF37]",
                            errors.loanProduct ? 'border-red-400 focus:ring-red-200 bg-red-50/20' : 'border-gray-200 hover:border-gray-300'
                          )}
                        />
                        <button
                          type="button"
                          id="loan-product-dropdown-toggle"
                          tabIndex={-1}
                          onClick={() => setIsLoanProductOpen(prev => !prev)}
                          className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 rounded-lg text-gray-400 hover:text-[#0B1F3A] hover:bg-gray-100 transition-colors"
                          title="Click to view all loan product schemes"
                        >
                          <ChevronDown size={17} className={clsx("transition-transform duration-200", isLoanProductOpen && "rotate-180 text-[#D4AF37]")} />
                        </button>
                      </div>

                      {/* Native datalist for quick suggestions */}
                      <datalist id="loan-product-presets">
                        {LOAN_PRODUCT_OPTIONS.map(opt => (
                          <option key={opt.value} value={opt.value} />
                        ))}
                      </datalist>

                      {/* Dropdown Floating Options Menu */}
                      <AnimatePresence>
                        {isLoanProductOpen && (
                          <motion.div
                            initial={{ opacity: 0, y: -4, scale: 0.98 }}
                            animate={{ opacity: 1, y: 0, scale: 1 }}
                            exit={{ opacity: 0, y: -4, scale: 0.98 }}
                            transition={{ duration: 0.15 }}
                            className="absolute left-0 right-0 top-full mt-1.5 z-50 bg-white rounded-xl shadow-2xl border border-gray-100 overflow-hidden py-1 max-h-56 overflow-y-auto"
                          >
                            <div className="px-3 py-1.5 bg-gray-50 border-b border-gray-100 flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-gray-600">
                              <span>Standard Loan Schemes</span>
                              <span className="text-[9px] font-medium text-gray-400">Click to pick or type above</span>
                            </div>
                            <div className="p-1 space-y-0.5">
                              {LOAN_PRODUCT_OPTIONS.map((opt) => {
                                const isSelected = formData.loanProduct?.trim().toLowerCase() === opt.value.toLowerCase();
  return (
                                  <button
                                    key={opt.value}
                                    type="button"
                                    onClick={() => {
                                      setFormData(prev => ({ ...prev, loanProduct: opt.value }));
                                      setIsLoanProductOpen(false);
                                      if (errors.loanProduct) {
                                        setErrors(prev => {
                                          const n = { ...prev };
                                          delete n.loanProduct;
                                          return n;
                                        });
                                      }
                                    }}
                                    className={clsx(
                                      "w-full text-left px-3 py-2 rounded-lg text-xs font-medium flex items-center justify-between transition-colors",
                                      isSelected
                                        ? "bg-[#D4AF37]/15 text-[#0B1F3A] font-bold"
                                        : "text-gray-700 hover:bg-amber-50 hover:text-[#0B1F3A]"
                                    )}
                                  >
                                    <span>{opt.label}</span>
                                    {isSelected && <Check size={14} className="text-[#D4AF37] shrink-0" />}
                                  </button>
                                );
                              })}
                            </div>
                          </motion.div>
                        )}
                      </AnimatePresence>
                      {errors.loanProduct && (
                        <p className="text-[11px] text-red-500 font-semibold flex items-center gap-1 mt-0.5">
                          <AlertCircle size={12} /> {errors.loanProduct}
                        </p>
                      )}
                    </div>

                    {/* Repayment Frequency */}
                    <div className="flex flex-col gap-1.5">
                      <label className="text-xs font-bold text-[#0B1F3A] uppercase tracking-wider">
                        Repayment Cycle *
                      </label>
                      <select
                        name="repaymentFrequency"
                        value={formData.repaymentFrequency}
                        onChange={handleChange}
                        disabled={isLockedToBmGroup}
                        className={`w-full h-[46px] px-4 rounded-xl border text-sm font-body focus:outline-none focus:border-[#D4AF37] focus:ring-1 focus:ring-[#D4AF37] shadow-sm transition-colors ${
                          isLockedToBmGroup
                            ? 'bg-slate-100 border-slate-200 text-slate-700 font-bold cursor-not-allowed'
                            : 'bg-white border-gray-200 hover:border-gray-300 text-[#0B1F3A]'
                        }`}
                      >
                        <option value="">-- Select Repayment Cycle --</option>
                        <option value="Daily">Daily Field Collection</option>
                        <option value="Weekly">Weekly Center Collection</option>
                        <option value="15 Days">15 Days Cycle Collection</option>
                        <option value="Monthly">Monthly Branch Collection</option>
                      </select>
                    </div>
                  </div>

                  {/* Row 2: Requested Principal & Loan Tenor */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6 items-start pt-5 border-t border-slate-200/70">
                    {/* Requested Principal Amount */}
                    <div className="flex flex-col gap-1.5">
                      <label className="text-xs font-bold text-[#0B1F3A] uppercase tracking-wider">
                        Requested Principal Loan Amount (₹) *
                      </label>
                      <div className="relative">
                        <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-sm font-bold text-slate-400 pointer-events-none">
                          ₹
                        </span>
                        <input
                          type="number"
                          name="requestedAmount"
                          value={formData.requestedAmount}
                          onChange={handleChange}
                          readOnly={isLockedToBmGroup}
                          disabled={isLockedToBmGroup}
                          placeholder="e.g. 25000"
                          className={`w-full h-[46px] pl-8 pr-4 rounded-xl border text-base font-bold text-[#0B1F3A] font-manrope tabular-nums focus:outline-none focus:ring-1 shadow-sm ${
                            isLockedToBmGroup
                              ? 'bg-slate-100 border-slate-200 text-slate-700 cursor-not-allowed'
                              : errors.requestedAmount
                                ? 'bg-white border-red-400 focus:ring-red-200 bg-red-50/20'
                                : 'bg-white border-gray-200 hover:border-gray-300 focus:border-[#D4AF37] focus:ring-[#D4AF37]'
                          }`}
                        />
                      </div>
                      {errors.requestedAmount && (
                        <span className="text-[11px] text-red-500 font-semibold flex items-center gap-1">
                          <AlertCircle size={12} /> {errors.requestedAmount}
                        </span>
                      )}

                      {/* Quick Amount Chips (hidden when locked to BM Group plan) */}
                      {!isLockedToBmGroup && (
                        <div className="flex items-center gap-1.5 flex-wrap pt-1">
                          <span className="text-[10.5px] font-bold text-slate-400 uppercase tracking-wide mr-0.5">Quick:</span>
                          {QUICK_AMOUNTS.map((amt) => (
                            <button
                              key={amt}
                              type="button"
                              onClick={() => setFormData(prev => ({ ...prev, requestedAmount: String(amt) }))}
                              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold font-manrope tabular-nums transition-all cursor-pointer ${
                                Number(formData.requestedAmount) === amt
                                  ? 'bg-[#0B1F3A] text-white shadow-xs'
                                  : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-100'
                              }`}
                            >
                              ₹{amt / 1000}k
                            </button>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* Tenor in Weeks */}
                    <div className="flex flex-col gap-1.5">
                      <div className="flex items-center justify-between">
                        <label className="text-xs font-bold text-[#0B1F3A] uppercase tracking-wider">
                          Loan Tenor ({getCycleUnitLabel((formData.repaymentFrequency || 'Weekly') as LoanCollectionCycle)}) *
                        </label>
                        {!isLockedToBmGroup && (
                          <button
                            type="button"
                            onClick={() => setIsCustomTenor(prev => !prev)}
                            className="text-[11px] font-bold text-[#9A7209] hover:text-[#0B1F3A] transition-colors flex items-center gap-1 cursor-pointer"
                          >
                            {isCustomTenor ? 'Presets' : 'Manual Entry'}
                          </button>
                        )}
                      </div>

                      {isCustomTenor ? (
                        <div className="flex items-center gap-2">
                          <input
                            type="number"
                            min="1"
                            max="104"
                            name="tenorWeeks"
                            value={formData.tenorWeeks}
                            onChange={handleChange}
                            readOnly={isLockedToBmGroup}
                            disabled={isLockedToBmGroup}
                            placeholder="Enter weeks (e.g. 18, 28)"
                            className={`w-full h-[46px] px-4 rounded-xl border text-sm font-bold text-[#0B1F3A] font-manrope tabular-nums focus:outline-none focus:ring-1 shadow-sm ${
                              isLockedToBmGroup
                                ? 'bg-slate-100 border-slate-200 text-slate-700 cursor-not-allowed'
                                : errors.tenorWeeks ? 'bg-white border-red-400 focus:ring-red-200 bg-red-50/20' : 'bg-white border-gray-200 focus:border-[#D4AF37] focus:ring-[#D4AF37]'
                            }`}
                          />
                          {!isLockedToBmGroup && (
                            <button
                              type="button"
                              onClick={() => setIsCustomTenor(false)}
                              className="h-[46px] px-3.5 rounded-xl bg-white border border-slate-200 hover:bg-slate-100 text-xs font-bold text-[#0B1F3A] whitespace-nowrap transition-colors cursor-pointer"
                              title="Switch back to preset list"
                            >
                              List ▾
                            </button>
                          )}
                        </div>
                      ) : (
                        <select
                          name="tenorWeeks"
                          value={formData.tenorWeeks}
                          disabled={isLockedToBmGroup}
                          onChange={(e) => {
                            if (e.target.value === 'custom') {
                              setIsCustomTenor(true);
                            } else {
                              handleChange(e);
                            }
                          }}
                          className={`w-full h-[46px] px-4 rounded-xl border text-sm font-body focus:outline-none focus:ring-1 shadow-sm ${
                            isLockedToBmGroup
                              ? 'bg-slate-100 border-slate-200 text-slate-700 font-bold cursor-not-allowed'
                              : errors.tenorWeeks ? 'bg-white border-red-400 focus:ring-red-200 bg-red-50/20' : 'bg-white border-gray-200 hover:border-gray-300 text-[#0B1F3A] focus:border-[#D4AF37] focus:ring-[#D4AF37]'
                          }`}
                        >
                          <option value="">-- Select Loan Tenor --</option>
                          {TENOR_PRESETS.map((t) => (
                            <option key={t.value} value={t.value}>
                              {t.label}
                            </option>
                          ))}
                          <option value="custom">Enter Custom Weeks (Manual)...</option>
                        </select>
                      )}
                      {errors.tenorWeeks && (
                        <span className="text-[11px] text-red-500 font-semibold flex items-center gap-1">
                          <AlertCircle size={12} /> {errors.tenorWeeks}
                        </span>
                      )}

                      {/* Quick Tenor Chips (hidden when locked to BM Group plan) */}
                      {!isLockedToBmGroup && (
                        <div className="flex items-center gap-1.5 flex-wrap pt-1">
                          <span className="text-[10.5px] font-bold text-slate-400 uppercase tracking-wide mr-0.5">Quick:</span>
                          {TENOR_PRESETS.map((t) => (
                            <button
                              key={t.value}
                              type="button"
                              onClick={() => {
                                setFormData(prev => ({ ...prev, tenorWeeks: t.value }));
                                setIsCustomTenor(false);
                              }}
                              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold font-manrope tabular-nums transition-all cursor-pointer ${
                                formData.tenorWeeks === t.value && !isCustomTenor
                                  ? 'bg-[#0B1F3A] text-white shadow-xs'
                                  : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-100'
                              }`}
                            >
                              {t.value}w
                            </button>
                          ))}
                          <button
                            type="button"
                            onClick={() => setIsCustomTenor(true)}
                            className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-all cursor-pointer ${
                              isCustomTenor
                                ? 'bg-[#D4AF37] text-[#0B1F3A] shadow-xs'
                                : 'bg-amber-50 border border-amber-200 text-amber-800 hover:bg-amber-100'
                            }`}
                          >
                            + Custom
                          </button>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Row 3: Purpose of Loan (+ Interest Rate if authorized) */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6 items-start pt-5 border-t border-slate-200/70">
                    {/* Purpose of Loan */}
                    <div className={clsx('flex flex-col gap-1.5 relative', !canFixInterest && 'md:col-span-2')} ref={loanPurposeRef}>
                      <label className="text-xs font-bold text-[#0B1F3A] uppercase tracking-wider">
                        End Purpose of Borrowed Funds
                      </label>

                      <div className="relative">
                        <input
                          type="text"
                          name="loanPurpose"
                          id="loan-purpose-input"
                          list="loan-purpose-presets"
                          value={formData.loanPurpose}
                          onChange={handleChange}
                          onFocus={() => setIsLoanPurposeOpen(true)}
                          placeholder="Select or enter loan purpose manually (e.g. Kirana store, dairy farming)..."
                          autoComplete="off"
                          className="w-full h-[46px] pl-3.5 pr-10 rounded-xl bg-white border border-gray-200 hover:border-gray-300 text-sm text-[#0B1F3A] font-body transition-all shadow-sm focus:outline-none focus:border-[#D4AF37] focus:ring-1 focus:ring-[#D4AF37]"
                        />
                        <button
                          type="button"
                          id="loan-purpose-dropdown-toggle"
                          tabIndex={-1}
                          onClick={() => setIsLoanPurposeOpen(prev => !prev)}
                          className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 rounded-lg text-gray-400 hover:text-[#0B1F3A] hover:bg-gray-100 transition-colors"
                          title="Click to view common loan purposes"
                        >
                          <ChevronDown size={17} className={clsx("transition-transform duration-200", isLoanPurposeOpen && "rotate-180 text-[#D4AF37]")} />
                        </button>
                      </div>

                      {/* Native datalist for quick suggestions */}
                      <datalist id="loan-purpose-presets">
                        {LOAN_PURPOSE_OPTIONS.map(opt => (
                          <option key={opt.value} value={opt.value} />
                        ))}
                      </datalist>

                      {/* Dropdown Floating Options Menu */}
                      <AnimatePresence>
                        {isLoanPurposeOpen && (
                          <motion.div
                            initial={{ opacity: 0, y: -4, scale: 0.98 }}
                            animate={{ opacity: 1, y: 0, scale: 1 }}
                            exit={{ opacity: 0, y: -4, scale: 0.98 }}
                            transition={{ duration: 0.15 }}
                            className="absolute left-0 right-0 top-full mt-1.5 z-50 bg-white rounded-xl shadow-2xl border border-gray-100 overflow-hidden py-1 max-h-56 overflow-y-auto"
                          >
                            <div className="px-3 py-1.5 bg-gray-50 border-b border-gray-100 flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-gray-600">
                              <span>Standard Loan Purposes</span>
                              <span className="text-[9px] font-medium text-gray-400">Click to pick or type above</span>
                            </div>
                            <div className="p-1 space-y-0.5">
                              {LOAN_PURPOSE_OPTIONS.map((opt) => {
                                const isSelected = formData.loanPurpose?.trim().toLowerCase() === opt.value.toLowerCase();
  return (
                                  <button
                                    key={opt.value}
                                    type="button"
                                    onClick={() => {
                                      setFormData(prev => ({ ...prev, loanPurpose: opt.value }));
                                      setIsLoanPurposeOpen(false);
                                    }}
                                    className={clsx(
                                      "w-full text-left px-3 py-2 rounded-lg text-xs font-medium flex items-center justify-between transition-colors",
                                      isSelected
                                        ? "bg-[#D4AF37]/15 text-[#0B1F3A] font-bold"
                                        : "text-gray-700 hover:bg-amber-50 hover:text-[#0B1F3A]"
                                    )}
                                  >
                                    <span>{opt.label}</span>
                                    {isSelected && <Check size={14} className="text-[#D4AF37] shrink-0" />}
                                  </button>
                                );
                              })}
                            </div>
                          </motion.div>
                        )}
                      </AnimatePresence>
                    </div>

                    {/* Interest Rate - Hidden for CRE / Field Officers; Configurable only by Admin, BM, CM */}
                    {canFixInterest ? (
                      <div className="flex flex-col gap-1.5">
                        <div className="flex items-center justify-between">
                          <label className="text-xs font-bold text-[#0B1F3A] uppercase tracking-wider">
                            Interest Rate (% p.a.)
                          </label>
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-blue-50 text-blue-700 border border-blue-200">
                            Admin / BM / CM Control
                          </span>
                        </div>
                        <div className="relative">
                          <input
                            type="number"
                            name="interestRateAnnual"
                            value={formData.interestRateAnnual}
                            onChange={handleChange}
                            placeholder={`Slab: ${loanCalculations.slab.interestRate}%`}
                            className="w-full h-[46px] px-4 rounded-xl bg-white border border-gray-200 hover:border-gray-300 text-sm text-[#0B1F3A] font-bold font-manrope tabular-nums focus:outline-none focus:border-[#D4AF37] focus:ring-1 focus:ring-[#D4AF37] shadow-sm"
                          />
                          {formData.interestRateAnnual && Number(formData.interestRateAnnual) !== loanCalculations.slab.interestRate && (
                            <button
                              type="button"
                              onClick={() => setFormData(prev => ({ ...prev, interestRateAnnual: String(loanCalculations.slab.interestRate) }))}
                              className="absolute right-2 top-1/2 -translate-y-1/2 px-2 py-1 text-[10px] font-bold text-amber-700 bg-amber-50 hover:bg-amber-100 rounded-lg transition-colors cursor-pointer"
                              title="Reset to standard slab rate"
                            >
                              Reset to Slab ({loanCalculations.slab.interestRate}%)
                            </button>
                          )}
                        </div>
                        <span className="text-[10.5px] text-slate-500">
                          Institutional Slab Policy: {loanCalculations.slab.interestRate}% p.a. for {loanCalculations.slab.label}
                        </span>
                      </div>
                    ) : (
                      /* For CRE / CRO: Rate is auto-locked to institutional slabs and hidden from CRE view */
                      <input type="hidden" name="interestRateAnnual" value={formData.interestRateAnnual} />
                    )}
                  </div>

                  {/* Row 4: Installment EMI / Payable per Cycle (Manual Edit Supported) */}
                  <div className="pt-5 border-t border-slate-200/70 grid grid-cols-1 md:grid-cols-2 gap-6 items-center">
                    <div className="flex flex-col gap-1.5">
                      <div className="flex items-center justify-between">
                        <label
                          htmlFor="registration-installment-emi-manual"
                          className="text-xs font-bold text-[#0B1F3A] uppercase tracking-wider"
                        >
                          Installment EMI ({getCyclePerInstallmentSuffix((formData.repaymentFrequency || 'Weekly') as LoanCollectionCycle)}) (₹)
                        </label>
                        {!isLockedToBmGroup && loanCalculations.isManualEmi && (
                          <button
                            type="button"
                            onClick={() => setManualProposedEmi(null)}
                            className="text-[10.5px] font-bold px-2 py-0.5 rounded bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 cursor-pointer"
                          >
                            Reset to Auto
                          </button>
                        )}
                      </div>
                      <div className="relative">
                        <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-sm font-bold text-emerald-700 pointer-events-none">
                          ₹
                        </span>
                        <input
                          id="registration-installment-emi-manual"
                          type="number"
                          min={0}
                          readOnly={isLockedToBmGroup}
                          disabled={isLockedToBmGroup}
                          value={
                            loanCalculations.isManualEmi
                              ? manualProposedEmi ?? ''
                              : String(loanCalculations.weeklyEMI || '')
                          }
                          onChange={(e) => setManualProposedEmi(e.target.value)}
                          onBlur={() => {
                            if (manualProposedEmi !== null && manualProposedEmi.trim() === '') {
                              setManualProposedEmi(null);
                            }
                          }}
                          placeholder="e.g. 700"
                          className={`w-full h-[46px] pl-8 pr-4 rounded-xl border text-base font-bold font-manrope tabular-nums focus:outline-none focus:ring-1 shadow-sm ${
                            isLockedToBmGroup
                              ? 'bg-slate-100 border-slate-200 text-slate-700 cursor-not-allowed'
                              : 'bg-white border-emerald-300 text-emerald-800 hover:border-emerald-400 focus:border-[#D4AF37] focus:ring-[#D4AF37]'
                          }`}
                        />
                      </div>
                      <span className="text-[10.5px] text-slate-500">
                        {isLockedToBmGroup
                          ? 'Synced & locked to BM Group plan'
                          : 'Auto-calculated by slab; edit manually to customize installment EMI'}
                      </span>
                    </div>

                    <div className="p-4 rounded-xl bg-[#0B1F3A] text-white grid grid-cols-3 gap-2 text-center shadow-xs">
                      <div className="border-r border-white/10 pr-2">
                        <span className="text-[9.5px] uppercase tracking-wider text-slate-300 block">Principal</span>
                        <span className="text-sm font-black font-manrope tabular-nums text-white mt-0.5 block">
                          ₹{loanCalculations.principal.toLocaleString('en-IN')}
                        </span>
                      </div>
                      <div className="border-r border-white/10 px-2">
                        <span className="text-[9.5px] uppercase tracking-wider text-slate-300 block">Total Payable</span>
                        <span className="text-sm font-black font-manrope tabular-nums text-[#F5D061] mt-0.5 block">
                          ₹{loanCalculations.totalPayable.toLocaleString('en-IN')}
                        </span>
                      </div>
                      <div className="pl-2">
                        <span className="text-[9.5px] uppercase tracking-wider text-emerald-300 block">EMI</span>
                        <span className="text-sm font-black font-manrope tabular-nums text-emerald-300 mt-0.5 block">
                          ₹{loanCalculations.weeklyEMI.toLocaleString('en-IN')}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
              </motion.div>
            )}

            {/* ══════════════════════════════════════════════════════ */}
            {/* STEP 5: REVIEW, COMPLIANCE & COMPLETE ENROLLMENT */}
            {/* ══════════════════════════════════════════════════════ */}
            {currentStep === 4 && (
              <motion.div
                key="step-4"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
                className="space-y-8"
              >
                <div className="border-b border-gray-100 pb-3 flex items-center justify-between">
                  <div>
                    <h3 className="text-base font-bold text-[#0B1F3A] font-body tracking-tight">
                      Section 5: 360° Borrower Profile Review & Field Officer Certification
                    </h3>
                    <p className="text-xs text-gray-500 mt-0.5">
                      Verify complete customer particulars, review compliance declaration, and submit final registration
                    </p>
                  </div>
                  <span className="text-xs font-semibold px-2.5 py-1 bg-emerald-50 text-emerald-800 rounded-lg border border-emerald-200">
                    All 4 Steps Completed ✓
                  </span>
                </div>

                {/* 360° Profile Summary Cards */}
                <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                  {/* Card 1: Identity & Address */}
                  <div className="bg-[#FAFBFD] p-5 rounded-2xl border border-gray-200 space-y-3">
                    <div className="flex items-center gap-2 border-b border-gray-200 pb-2">
                      <User size={16} className="text-[#D4AF37]" />
                      <h4 className="text-xs font-bold text-[#0B1F3A] uppercase tracking-wider">Borrower Particulars</h4>
                    </div>
                    <div className="space-y-2 text-xs">
                      <div><span className="text-gray-400 block text-[10px]">FULL NAME</span><span className="font-bold text-[#0B1F3A] text-sm">{formData.fullName}</span></div>
                      <div><span className="text-gray-400 block text-[10px]">FATHER / HUSBAND</span><span className="font-semibold text-gray-800">{formData.guardianName}</span></div>
                      <div><span className="text-gray-400 block text-[10px]">MOBILE NUMBER</span><span className="font-semibold text-blue-600 font-mono">{formData.phone}</span></div>
                      <div><span className="text-gray-400 block text-[10px]">RESIDENTIAL ADDRESS</span><span className="text-gray-700">{formData.address}{formData.addressLine2 ? `, ${formData.addressLine2}` : ''}{formData.village ? `, ${formData.village}` : ''}, {formData.city} - {formData.pincode}</span></div>
                      <div><span className="text-gray-400 block text-[10px]">CENTER & GROUP</span><span className="font-bold text-[#D4AF37]">{formData.centerName} ({formData.groupId})</span></div>
                    </div>
                  </div>

                  {/* Card 2: KYC & Bank Particulars */}
                  <div className="bg-[#FAFBFD] p-5 rounded-2xl border border-gray-200 space-y-3">
                    <div className="flex items-center gap-2 border-b border-gray-200 pb-2">
                      <Shield size={16} className="text-[#D4AF37]" />
                      <h4 className="text-xs font-bold text-[#0B1F3A] uppercase tracking-wider">KYC & Bank Accounts</h4>
                    </div>
                    <div className="space-y-2 text-xs">
                      <div><span className="text-gray-400 block text-[10px]">AADHAAR NUMBER</span><span className="font-mono font-bold text-[#0B1F3A]">{formData.aadhaarNumber || 'Not Submitted'}</span></div>
                      <div><span className="text-gray-400 block text-[10px]">PAN NUMBER</span><span className="font-mono font-semibold text-gray-800">{formData.panNumber || 'Not Submitted'}</span></div>
                      {formData.voterId && (
                        <div><span className="text-gray-400 block text-[10px]">VOTER ID</span><span className="font-mono font-semibold text-gray-800">{formData.voterId}</span></div>
                      )}
                      {formData.rationCard && (
                        <div><span className="text-gray-400 block text-[10px]">SMART / RATION CARD</span><span className="font-mono font-semibold text-gray-800">{formData.rationCard}</span></div>
                      )}
                      <div><span className="text-gray-400 block text-[10px]">DISBURSAL BANK</span><span className="font-semibold text-gray-800">{formData.bankName}</span></div>
                      <div><span className="text-gray-400 block text-[10px]">ACCOUNT NUMBER</span><span className="font-mono font-bold text-[#059669]">A/C {formData.accountNumber}</span></div>
                      <div><span className="text-gray-400 block text-[10px]">IFSC CODE</span><span className="font-mono text-gray-700">{formData.ifscCode}</span></div>
                    </div>
                  </div>

                  {/* Card 3: Nominee & Loan Setup */}
                  <div className="bg-[#FAFBFD] p-5 rounded-2xl border border-gray-200 space-y-3">
                    <div className="flex items-center gap-2 border-b border-gray-200 pb-2">
                      <Calculator size={16} className="text-[#D4AF37]" />
                      <h4 className="text-xs font-bold text-[#0B1F3A] uppercase tracking-wider">Nominee & Loan Proposal</h4>
                    </div>
                    <div className="space-y-2 text-xs">
                      <div><span className="text-gray-400 block text-[10px]">NOMINEE</span><span className="font-bold text-[#0B1F3A]">{formData.nomineeName} ({formData.nomineeRelation})</span></div>
                      {formData.nomineeRationCard && (
                        <div><span className="text-gray-400 block text-[10px]">NOMINEE SMART CARD</span><span className="font-mono font-semibold text-gray-800">{formData.nomineeRationCard}</span></div>
                      )}
                      {formData.guarantorName && (
                        <div><span className="text-gray-400 block text-[10px]">GUARANTOR</span><span className="font-semibold text-gray-800">{formData.guarantorName}{formData.guarantorRelation ? ` (${formData.guarantorRelation})` : ''}</span></div>
                      )}
                      <div><span className="text-gray-400 block text-[10px]">REQUESTED LOAN</span><span className="font-black text-[#0B1F3A] text-sm">₹{loanCalculations.principal.toLocaleString('en-IN')}</span></div>
                      <div><span className="text-gray-400 block text-[10px]">TENOR & EMI</span><span className="font-black text-[#D4AF37] text-sm">₹{loanCalculations.weeklyEMI.toLocaleString('en-IN')} ({formData.tenorWeeks} wks)</span></div>
                      <div><span className="text-gray-400 block text-[10px]">MANDATORY DEDUCTIONS</span><span className="font-semibold text-gray-700">₹{loanCalculations.totalDeductions.toLocaleString('en-IN')} (Ins: ₹{loanCalculations.insuranceFee} + Doc: ₹{loanCalculations.documentFee})</span></div>
                      <div><span className="text-gray-400 block text-[10px]">NET DISBURSAL</span><span className="font-bold text-emerald-700">₹{loanCalculations.netDisbursement.toLocaleString('en-IN')}</span></div>
                      <div><span className="text-gray-400 block text-[10px]">TOTAL PAYABLE</span><span className="font-bold text-gray-800">₹{loanCalculations.totalPayable.toLocaleString('en-IN')}</span></div>
                    </div>
                  </div>
                </div>

                {/* Attached Documents Audit Checklist (7 Verified Artifacts) */}
                <div className="bg-[#FAFBFD] p-5 rounded-2xl border border-gray-200 space-y-3">
                  <div className="flex items-center justify-between border-b border-gray-200 pb-2">
                    <div className="flex items-center gap-2">
                      <UploadCloud size={16} className="text-[#D4AF37]" />
                      <h4 className="text-xs font-bold text-[#0B1F3A] uppercase tracking-wider">
                        KYC & Supporting Documents Review (7 Documents Audit)
                      </h4>
                    </div>
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#0B1F3A]/5 text-[#0B1F3A]">
                      Cloudinary Secured
                    </span>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-7 gap-3 pt-2">
                    {/* Doc 1: Photo */}
                    <div className="p-3 bg-white rounded-xl border border-gray-100 flex flex-col items-center text-center shadow-xs">
                      {photoPreview ? (
                        <img src={photoPreview} alt="Photo" className="w-12 h-12 rounded-lg object-cover border border-[#D4AF37] mb-1.5 shadow-xs" />
                      ) : (
                        <div className="w-12 h-12 rounded-lg bg-gray-100 flex items-center justify-center text-gray-400 mb-1.5"><User size={18} /></div>
                      )}
                      <span className="text-[10px] font-bold text-[#0B1F3A] truncate w-full">Photo</span>
                      <span className={`text-[9px] font-semibold mt-0.5 px-1.5 py-0.5 rounded-full ${photoPreview ? 'bg-emerald-50 text-emerald-700' : 'bg-gray-100 text-gray-400'}`}>
                        {photoPreview ? 'Uploaded ✓' : 'Not Uploaded'}
                      </span>
                    </div>

                    {/* Doc 2: Aadhaar */}
                    <div className="p-3 bg-white rounded-xl border border-gray-100 flex flex-col items-center text-center shadow-xs">
                      {aadhaarPreview ? (
                        <img src={aadhaarPreview} alt="Aadhaar" className="w-12 h-12 rounded-lg object-cover border border-[#D4AF37] mb-1.5 shadow-xs" />
                      ) : (
                        <div className="w-12 h-12 rounded-lg bg-gray-100 flex items-center justify-center text-gray-400 mb-1.5"><FileText size={18} /></div>
                      )}
                      <span className="text-[10px] font-bold text-[#0B1F3A] truncate w-full">Aadhaar Card</span>
                      <span className={`text-[9px] font-semibold mt-0.5 px-1.5 py-0.5 rounded-full ${aadhaarPreview ? 'bg-emerald-50 text-emerald-700' : 'bg-gray-100 text-gray-400'}`}>
                        {aadhaarPreview ? 'Uploaded ✓' : 'Not Uploaded'}
                      </span>
                    </div>

                    {/* Doc 3: PAN */}
                    <div className="p-3 bg-white rounded-xl border border-gray-100 flex flex-col items-center text-center shadow-xs">
                      {panPreview ? (
                        <img src={panPreview} alt="PAN" className="w-12 h-12 rounded-lg object-cover border border-[#D4AF37] mb-1.5 shadow-xs" />
                      ) : (
                        <div className="w-12 h-12 rounded-lg bg-gray-100 flex items-center justify-center text-gray-400 mb-1.5"><CreditCard size={18} /></div>
                      )}
                      <span className="text-[10px] font-bold text-[#0B1F3A] truncate w-full">PAN Card</span>
                      <span className={`text-[9px] font-semibold mt-0.5 px-1.5 py-0.5 rounded-full ${panPreview ? 'bg-emerald-50 text-emerald-700' : 'bg-gray-100 text-gray-400'}`}>
                        {panPreview ? 'Uploaded ✓' : 'Optional'}
                      </span>
                    </div>

                    {/* Doc 4: Voter ID */}
                    <div className="p-3 bg-white rounded-xl border border-gray-100 flex flex-col items-center text-center shadow-xs">
                      {voterPreview ? (
                        <img src={voterPreview} alt="Voter ID" className="w-12 h-12 rounded-lg object-cover border border-[#D4AF37] mb-1.5 shadow-xs" />
                      ) : (
                        <div className="w-12 h-12 rounded-lg bg-gray-100 flex items-center justify-center text-gray-400 mb-1.5"><Shield size={18} /></div>
                      )}
                      <span className="text-[10px] font-bold text-[#0B1F3A] truncate w-full">Voter ID</span>
                      <span className={`text-[9px] font-semibold mt-0.5 px-1.5 py-0.5 rounded-full ${voterPreview ? 'bg-emerald-50 text-emerald-700' : 'bg-gray-100 text-gray-400'}`}>
                        {voterPreview ? 'Uploaded ✓' : 'Optional'}
                      </span>
                    </div>

                    {/* Doc 5: Smart Card */}
                    <div className="p-3 bg-white rounded-xl border border-gray-100 flex flex-col items-center text-center shadow-xs">
                      {smartCardPreview ? (
                        <img src={smartCardPreview} alt="Smart Card" className="w-12 h-12 rounded-lg object-cover border border-[#D4AF37] mb-1.5 shadow-xs" />
                      ) : (
                        <div className="w-12 h-12 rounded-lg bg-gray-100 flex items-center justify-center text-gray-400 mb-1.5"><FileSpreadsheet size={18} /></div>
                      )}
                      <span className="text-[10px] font-bold text-[#0B1F3A] truncate w-full">Smart Card</span>
                      <span className={`text-[9px] font-semibold mt-0.5 px-1.5 py-0.5 rounded-full ${smartCardPreview ? 'bg-emerald-50 text-emerald-700' : 'bg-gray-100 text-gray-400'}`}>
                        {smartCardPreview ? 'Uploaded ✓' : 'Optional'}
                      </span>
                    </div>

                    {/* Doc 6: Passbook */}
                    <div className="p-3 bg-white rounded-xl border border-gray-100 flex flex-col items-center text-center shadow-xs">
                      {passbookPreview ? (
                        <img src={passbookPreview} alt="Passbook" className="w-12 h-12 rounded-lg object-cover border border-[#D4AF37] mb-1.5 shadow-xs" />
                      ) : (
                        <div className="w-12 h-12 rounded-lg bg-gray-100 flex items-center justify-center text-gray-400 mb-1.5"><Landmark size={18} /></div>
                      )}
                      <span className="text-[10px] font-bold text-[#0B1F3A] truncate w-full">Passbook</span>
                      <span className={`text-[9px] font-semibold mt-0.5 px-1.5 py-0.5 rounded-full ${passbookPreview ? 'bg-emerald-50 text-emerald-700' : 'bg-gray-100 text-gray-400'}`}>
                        {passbookPreview ? 'Uploaded ✓' : 'Not Uploaded'}
                      </span>
                    </div>

                    {/* Doc 7: Other */}
                    <div className="p-3 bg-white rounded-xl border border-gray-100 flex flex-col items-center text-center shadow-xs">
                      {otherPreview ? (
                        <img src={otherPreview} alt="Other Doc" className="w-12 h-12 rounded-lg object-cover border border-[#D4AF37] mb-1.5 shadow-xs" />
                      ) : (
                        <div className="w-12 h-12 rounded-lg bg-gray-100 flex items-center justify-center text-gray-400 mb-1.5"><Paperclip size={18} /></div>
                      )}
                      <span className="text-[10px] font-bold text-[#0B1F3A] truncate w-full" title={otherDocTitle || 'Other Document'}>
                        {otherDocTitle.trim() || 'Other Doc'}
                      </span>
                      <span className={`text-[9px] font-semibold mt-0.5 px-1.5 py-0.5 rounded-full ${otherPreview ? 'bg-emerald-50 text-emerald-700' : 'bg-gray-100 text-gray-400'}`}>
                        {otherPreview ? 'Uploaded ✓' : 'Optional'}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Field Officer Compliance & Declarations */}
                <div className="p-6 rounded-2xl bg-amber-50/70 border border-amber-200 space-y-4">
                  <h4 className="text-xs font-bold text-amber-900 uppercase tracking-wider flex items-center gap-2">
                    <CheckCircle2 size={16} className="text-[#D4AF37]" /> Field Officer Certification & Verification
                  </h4>

                  <div className="space-y-3">
                    <label className="flex items-start gap-2.5 text-xs text-amber-950 cursor-pointer">
                      <input
                        type="checkbox"
                        name="physicalVisitDone"
                        checked={formData.physicalVisitDone}
                        onChange={handleChange}
                        className="mt-0.5 w-4 h-4 rounded text-[#0B1F3A] focus:ring-[#D4AF37]"
                      />
                      <span>
                        <strong>Physical House & Business Visit Completed:</strong> I certify that I have physically visited the applicant's residence and verified occupation details.
                      </span>
                    </label>

                    <label className="flex items-start gap-2.5 text-xs text-amber-950 cursor-pointer">
                      <input
                        type="checkbox"
                        name="originalDocsVerified"
                        checked={formData.originalDocsVerified}
                        onChange={handleChange}
                        className="mt-0.5 w-4 h-4 rounded text-[#0B1F3A] focus:ring-[#D4AF37]"
                      />
                      <span>
                        <strong>Original KYC Documents Verified:</strong> Original Aadhaar UID and Bank Passbook have been inspected in accordance with Golden Leaf Finance compliance guidelines.
                      </span>
                    </label>

                    <label className="flex items-start gap-2.5 text-xs text-amber-950 cursor-pointer">
                      <input
                        type="checkbox"
                        name="groupConsentVerified"
                        checked={formData.groupConsentVerified}
                        onChange={handleChange}
                        className="mt-0.5 w-4 h-4 rounded text-[#0B1F3A] focus:ring-[#D4AF37]"
                      />
                      <span>
                        <strong>JLG Group Peer Guarantee Acknowledged:</strong> Center Leader and group members have confirmed mutual guarantee consent.
                      </span>
                    </label>
                  </div>
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          {/* Action Button Navigation Footer */}
          <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-between mt-10 pt-6 border-t border-[#E5E7EB] gap-4">
            <div className="flex items-center gap-2 flex-wrap">
              <button
                type="button"
                onClick={handleReset}
                className="inline-flex items-center justify-center gap-2 px-5 py-3 min-h-[44px] rounded-xl bg-[#EF4444] text-white hover:bg-[#DC2626] font-bold font-body text-xs uppercase tracking-wider transition-all shadow-sm cursor-pointer active:scale-[0.98]"
              >
                <RotateCcw size={15} /> Reset Form
              </button>
              <button
                type="button"
                onClick={() => navigate('/dashboard')}
                className="inline-flex items-center justify-center gap-2 px-4 py-3 min-h-[44px] rounded-xl bg-gray-100 text-gray-700 hover:bg-gray-200 font-bold font-body text-xs uppercase tracking-wider transition-all shadow-sm cursor-pointer active:scale-[0.98]"
              >
                <Home size={15} /> Main Page
              </button>
              {!isRegisteredCompleted && hasDraftContent && (
                <button
                  type="button"
                  onClick={handleManualSaveDraft}
                  className="inline-flex items-center justify-center gap-2 px-4 py-3 min-h-[44px] rounded-xl bg-[#0B1F3A]/5 border border-[#0B1F3A]/15 text-[#0B1F3A] hover:bg-[#0B1F3A]/10 font-bold font-body text-xs uppercase tracking-wider transition-all shadow-xs cursor-pointer active:scale-[0.98]"
                >
                  <Save size={15} /> Save Draft
                </button>
              )}
            </div>

            <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center gap-3">
              {currentStep > 0 && (
                <button
                  type="button"
                  onClick={prevStep}
                  className="inline-flex items-center justify-center gap-2 px-6 py-3 min-h-[44px] rounded-xl bg-[#0B1F3A] text-white hover:bg-[#162D4A] font-bold font-body text-xs uppercase tracking-wider transition-all shadow-sm cursor-pointer active:scale-[0.98]"
                >
                  <ArrowLeft size={15} /> Previous Step
                </button>
              )}

              {currentStep < steps.length - 1 ? (
                <button
                  type="button"
                  onClick={nextStep}
                  className="inline-flex items-center justify-center gap-2 px-7 py-3 min-h-[44px] rounded-xl bg-[#D4AF37] hover:bg-[#C9A227] text-[#0B1F3A] font-bold font-body text-xs uppercase tracking-wider transition-all shadow-md cursor-pointer active:scale-[0.98]"
                >
                  Proceed to {steps[currentStep + 1].label.replace(/^\d+\.\s*/, '')} <ArrowRight size={15} />
                </button>
              ) : isRegisteredCompleted ? (
                <div className="flex items-center gap-3 flex-wrap">
                  <div className="inline-flex items-center gap-2 px-6 py-3.5 min-h-[48px] rounded-xl bg-emerald-600 text-white font-bold font-body text-xs sm:text-sm uppercase tracking-wider shadow-md cursor-default select-none">
                    <CheckCircle2 size={18} className="text-white shrink-0" />
                    <span>Customer Enrolled ✓ (1 Entry Only)</span>
                  </div>
                  <button
                    type="button"
                    onClick={resetForNextCustomer}
                    className="inline-flex items-center justify-center gap-2 px-6 py-3.5 min-h-[48px] rounded-xl bg-[#0B1F3A] hover:bg-[#15335D] text-white font-bold font-body text-xs sm:text-sm uppercase tracking-wider transition-all shadow-md cursor-pointer active:scale-95"
                  >
                    <User size={16} className="text-[#D4AF37] shrink-0" />
                    <span>Enroll Next Customer</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => navigate('/dashboard')}
                    className="inline-flex items-center justify-center gap-2 px-5 py-3.5 min-h-[48px] rounded-xl bg-gray-100 hover:bg-gray-200 text-[#0B1F3A] font-bold font-body text-xs sm:text-sm uppercase tracking-wider transition-all shadow-xs cursor-pointer active:scale-95 border border-gray-200"
                  >
                    <Home size={16} className="shrink-0" />
                    <span>Main Page</span>
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={handleSubmit}
                  className="inline-flex items-center justify-center gap-2 px-8 py-3.5 min-h-[48px] rounded-xl bg-[#D4AF37] hover:bg-[#C9A227] text-[#0B1F3A] font-black font-body text-sm uppercase tracking-wider transition-all shadow-xl cursor-pointer active:scale-[0.98] disabled:opacity-50"
                >
                  {isSubmitting ? (
                    <>
                      <Loader2 size={16} className="animate-spin" /> Saving Customer...
                    </>
                  ) : (
                    <>
                      <Save size={16} /> Complete Customer Registration
                    </>
                  )}
                </button>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Group Enrollment & New Group Creation Workspace (Placed below Enrollment Portal) */}
      <GroupEnrollmentHub
        branchId={activeBranchId}
        branchName={activeBranchName}
        selectedGroupId={resolvedEnrollmentGroup?.id || formData.groupId}
        editingClientId={editingMember?.clientId || null}
        onSelectGroup={handleSelectEnrollmentGroup}
        onModifyMember={handleModifyGroupMember}
        onStartNewMemberInGroup={handleStartNewMemberInGroup}
        refreshRevision={hubRefreshRev}
      />

      {/* ── CUSTOMER ENROLLMENT SUCCESS POPUP MODAL ── */}
      <Modal
        isOpen={!!enrolledSuccessData}
        onClose={resetForNextCustomer}
        size="md"
        showCloseButton={false}
        closeOnBackdrop={false}
      >
        {enrolledSuccessData && (
          <div className="p-6 text-center space-y-5">
            {/* Celebration Icon */}
            <div className="w-16 h-16 rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center mx-auto shadow-md">
              <CheckCircle size={36} className="text-emerald-600" />
            </div>

            <div>
              <span className="text-[11px] font-black uppercase tracking-widest text-emerald-700 bg-emerald-50 px-3 py-1 rounded-full border border-emerald-200">
                Enrollment Completed ✓
              </span>
              <h3 className="text-xl font-black text-[#0B1F3A] mt-2">
                Customer Onboarded Successfully!
              </h3>
              <p className="text-xs text-gray-500 mt-1">
                Applicant details and KYC verification documents have been securely recorded in the system.
              </p>
            </div>

            {/* Enrolled Summary Card */}
            <div className="bg-[#FAFBFD] border border-gray-200 rounded-2xl p-4 text-left text-xs space-y-2.5">
              <div className="flex justify-between items-center pb-2 border-b border-gray-100">
                <span className="text-gray-500 font-medium">Customer Name:</span>
                <span className="font-bold text-[#0B1F3A] text-sm">{enrolledSuccessData.fullName}</span>
              </div>
              <div className="flex justify-between items-center">
                <span className="text-gray-500">System Client ID:</span>
                <span className="font-mono font-bold text-blue-700 bg-blue-50 px-2 py-0.5 rounded">{enrolledSuccessData.clientId}</span>
              </div>
              <div className="flex justify-between items-center">
                <span className="text-gray-500">Center & Group:</span>
                <span className="font-bold text-[#D4AF37]">{enrolledSuccessData.centerName} ({enrolledSuccessData.groupId})</span>
              </div>
              <div className="flex justify-between items-center">
                <span className="text-gray-500">Requested Principal:</span>
                <span className="font-bold text-[#0B1F3A]">₹{enrolledSuccessData.loanAmount.toLocaleString('en-IN')}</span>
              </div>
              <div className="flex justify-between items-center pt-2 border-t border-gray-100">
                <span className="text-gray-700 font-bold">
                  {enrolledSuccessData.isBmGroupPlan ? 'Group Installment EMI (BM Plan):' : 'Installment EMI:'}
                </span>
                <span className="font-black text-[#D4AF37] text-sm">
                  ₹{enrolledSuccessData.weeklyEMI.toLocaleString('en-IN')}
                  <span className="text-[11px] text-gray-500 font-normal">
                    {' '}({enrolledSuccessData.tenorWeeks}{' '}
                    {getCycleUnitLabel((enrolledSuccessData.repaymentFrequency || 'Weekly') as LoanCollectionCycle).toLowerCase()})
                  </span>
                </span>
              </div>
            </div>

            {/* Action Buttons: Go to Main Page OR Register Another Customer */}
            <div className="flex flex-col sm:flex-row gap-3 pt-2">
              <button
                type="button"
                onClick={() => {
                  setEnrolledSuccessData(null);
                  navigate('/dashboard');
                }}
                className="flex-1 py-3 px-4 rounded-xl bg-[#0B1F3A] hover:bg-[#15335D] text-white text-xs font-bold uppercase tracking-wider transition-all shadow-md flex items-center justify-center gap-2 cursor-pointer active:scale-95"
              >
                <Home size={16} /> Go to Main Page
              </button>
              <button
                type="button"
                onClick={resetForNextCustomer}
                className="flex-1 py-3 px-4 rounded-xl bg-[#D4AF37] hover:bg-[#c49f2f] text-[#0B1F3A] text-xs font-black uppercase tracking-wider transition-all shadow-md flex items-center justify-center gap-2 cursor-pointer active:scale-95"
              >
                <User size={16} /> Register Next Customer
              </button>
            </div>

            {/* Secondary Action */}
            <div className="pt-1">
              <button
                type="button"
                onClick={() => {
                  setEnrolledSuccessData(null);
                  if (canViewCustomers) {
                    navigate('/customers');
                  } else {
                    navigate('/client/search');
                  }
                }}
                className="text-xs font-semibold text-gray-500 hover:text-[#0B1F3A] underline transition-colors cursor-pointer"
              >
                {canViewCustomers ? 'View All Customers in System →' : 'Search Enrolled Customers →'}
              </button>
            </div>
          </div>
        )}
      </Modal>
    </motion.div>
  );
};

export default CustomerRegistrationPage;
