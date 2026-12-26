// ──────────────────────────────────────────────────
// Golden Leaf Finance — Demand Sheet & Print Collection Sheets
// Official MFI Demand Sheet Workflow (Branch Manager, Admin & Field CRO):
// • Demand Date (Today / Tomorrow / Custom) with auto weekday resolution
// • RO / Branch Employee selector (auto-locked for CRO; branch-scoped for BM)
// • Demand Type: CLIENTWISE (Center list → Per-Center Demand Sheet) & CENTERWISE
// • Printable Golden Leaf Finance Demand Sheet with official logo, 11-column MFI grid,
//   Denomination table (Rs. 500–Coins–Total) & CL / RO / BM Signature lines
// • A4 Landscape PDF Preview, PDF Download, Direct A4 Print, and CSV Export
// ──────────────────────────────────────────────────

import React, { useState, useMemo, useCallback, useRef, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Printer,
  FileText,
  Download,
  Calendar,
  Building,
  RotateCcw,
  Eye,
  X,
  ChevronDown,
  Check,
  Search,
  Users,
  UserCheck,
  Clock,
  Loader2,
  AlertCircle,
} from 'lucide-react';
import { useUIStore, useAuthStore } from '../../store';
import { canSwitchAllBranches } from '../../types';
import {
  getStoredBranches,
  fetchBranchesFromSupabase,
  type DetailedBranch,
} from '../../services/branchService';
import { matchBranchId } from '../../services/creditManagerService';
import {
  getBranchCollectionGroups,
  getBranchAssignableEmployees,
  getMonitoredCollections,
  getMonitoredCustomers,
  getMonitoredLoans,
  refreshMonitoringDataFromCloud,
} from '../../services/monitoringDataService';
import {
  getStoredStaffProfiles,
  fetchStaffUsersFromSupabase,
} from '../../services/staffService';
import {
  buildDemandSheetCenters,
  DENOMINATION_ITEMS,
  DENOMINATION_ROWS,
  formatDateDdMmYyyy,
  formatDateSlashDdMmYyyy,
  formatMeetingTime12h,
  getWeekdayFromIsoDate,
  type DemandSheetCenterGroup,
  type DemandSheetType,
} from '../../utils/demandSheetBuilder';
import {
  generateDemandSheetPDF,
  generateDemandSheetPDFBlobUrl,
  type PDFDemandSheetOptions,
} from '../../utils/pdfLazy';
import { GOLDEN_LEAF_LOGO_DATA_URL } from '../../utils/logoDataUrl';
import { SanctionLetterPage } from '../loan/SanctionLetterPage';
import type { StaffProfile } from '../../types/staff.types';

export interface CollectionSheetRow {
  slNo: number;
  customerId: string;
  customerName: string;
  spouseName: string;
  phone: string;
  loanId: string;
  installmentNo: string;
  demandAmount: number;
  collectedAmount: number;
  pendingAmount: number;
  mode: string;
  status: string;
}

function getIsoDateWithOffset(daysOffset: number = 0): string {
  const dt = new Date();
  dt.setDate(dt.getDate() + daysOffset);
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  const d = String(dt.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export const PrintingPage: React.FC = () => {
  const { addToast, selectedBranchId, setSelectedBranchId } = useUIStore();
  const currentUser = useAuthStore((s) => s.user);
  const userBranchClaim = currentUser?.customClaims?.branchId || (currentUser as any)?.branchId;
  const userBranchNameClaim =
    currentUser?.customClaims?.branchName || (currentUser as any)?.branchName;
  const userRole = (
    currentUser?.customClaims?.role ||
    (currentUser as any)?.role ||
    'branch_manager'
  )
    .toString()
    .toLowerCase();
  const isCroUser = userRole === 'collection_agent';
  const isBranchScoped = !canSwitchAllBranches(userRole);

  // Top Module Tab: Demand & Collection Sheet vs Sanction Letter & Terms (hidden for CRO)
  const [activePrintTab, setActivePrintTab] = useState<'sheet' | 'sanction'>('sheet');

  // Branches + live staff hydration
  const [branches, setBranches] = useState<DetailedBranch[]>(() => getStoredBranches());
  const [staffProfiles, setStaffProfiles] = useState<StaffProfile[]>(() =>
    getStoredStaffProfiles(userRole)
  );
  const [dataRevision, setDataRevision] = useState(0);

  // Active branch selection (strictly locked to authenticated branch for CRO)
  const [activeBranchId, setActiveBranchId] = useState<string>(() => {
    const initialList = getStoredBranches();
    if (isBranchScoped) {
      const claim = userBranchClaim || userBranchNameClaim;
      if (claim) {
        const matched = initialList.find(
          (b) =>
            matchBranchId(claim, b.id) ||
            matchBranchId(claim, b.name) ||
            (b.code ? matchBranchId(claim, b.code) : false)
        );
        if (matched) return matched.id;
        return claim;
      }
      const gobi = initialList.find(
        (b) =>
          b.name.toLowerCase().includes('gobi') ||
          (b.code && b.code.toLowerCase().includes('6805'))
      );
      if (gobi) return gobi.id;
    }
    if (selectedBranchId && selectedBranchId !== 'all') return selectedBranchId;
    if (userBranchClaim) {
      const matched = initialList.find(
        (b) =>
          matchBranchId(userBranchClaim, b.id) ||
          matchBranchId(userBranchClaim, b.name) ||
          (b.code ? matchBranchId(userBranchClaim, b.code) : false)
      );
      if (matched) return matched.id;
      return userBranchClaim;
    }
    return initialList[0]?.id || 'BR-01';
  });

  useEffect(() => {
    if (!isBranchScoped && selectedBranchId && selectedBranchId !== 'all' && selectedBranchId !== activeBranchId) {
      setActiveBranchId(selectedBranchId);
    }
  }, [selectedBranchId, isBranchScoped, activeBranchId]);

  // Read-only cloud hydration for branches, staff, and monitoring datasets (zero writes on read)
  useEffect(() => {
    let cancelled = false;
    void refreshMonitoringDataFromCloud(false);
    void (async () => {
      try {
        const [cloudBranches, cloudStaff] = await Promise.all([
          fetchBranchesFromSupabase(),
          fetchStaffUsersFromSupabase(userRole),
        ]);
        if (cancelled) return;
        if (Array.isArray(cloudBranches) && cloudBranches.length > 0) {
          setBranches(cloudBranches);
        }
        if (Array.isArray(cloudStaff) && cloudStaff.length > 0) {
          setStaffProfiles(cloudStaff);
        }
      } catch {
        // Keep local cache silently
      }
    })();

    const bump = () => {
      setStaffProfiles(getStoredStaffProfiles(userRole));
      setDataRevision((n) => n + 1);
    };
    window.addEventListener('glf-collection-groups-updated', bump);
    window.addEventListener('glf-customers-updated', bump);
    window.addEventListener('glf-loans-updated', bump);
    window.addEventListener('glf-collections-updated', bump);
    window.addEventListener('glf-employees-updated', bump);
    window.addEventListener('glf-staff-updated', bump);
    window.addEventListener('storage', bump);
    return () => {
      cancelled = true;
      window.removeEventListener('glf-collection-groups-updated', bump);
      window.removeEventListener('glf-customers-updated', bump);
      window.removeEventListener('glf-loans-updated', bump);
      window.removeEventListener('glf-collections-updated', bump);
      window.removeEventListener('glf-employees-updated', bump);
      window.removeEventListener('glf-staff-updated', bump);
      window.removeEventListener('storage', bump);
    };
  }, []);

  const activeBranch = useMemo(() => {
    return (
      branches.find(
        (b) =>
          b.id === activeBranchId ||
          b.code === activeBranchId ||
          matchBranchId(activeBranchId, b.id)
      ) ||
      branches[0] || {
        id: activeBranchId,
        name: userBranchNameClaim || 'Main Branch',
        code: activeBranchId,
        city: 'Tamil Nadu',
      }
    );
  }, [branches, activeBranchId, userBranchNameClaim]);

  // Real ERP datasets for the active branch
  const branchGroups = useMemo(() => {
    void dataRevision;
    return getBranchCollectionGroups(activeBranch.id);
  }, [activeBranch.id, dataRevision]);

  const branchCustomers = useMemo(() => {
    void dataRevision;
    return getMonitoredCustomers(activeBranch.id);
  }, [activeBranch.id, dataRevision]);

  const branchLoans = useMemo(() => {
    void dataRevision;
    return getMonitoredLoans(activeBranch.id);
  }, [activeBranch.id, dataRevision]);

  const branchCollections = useMemo(() => {
    void dataRevision;
    return getMonitoredCollections(activeBranch.id, 'all');
  }, [activeBranch.id, dataRevision]);

  // Enrolled Branch RO / Employee options (branch Field Officers / CROs only)
  const roOptions = useMemo(() => {
    void dataRevision;
    const employees = getBranchAssignableEmployees(activeBranch.id, {
      branches,
      staffProfiles,
      fieldOfficersOnly: true,
      includeAllBranchCROs: false,
    });
    const optionMap = new Map<string, { value: string; code: string; name: string; label: string }>();

    employees.forEach((emp) => {
      const code = (emp.id || '').trim();
      const name = emp.name.trim();
      optionMap.set(name.toLowerCase(), {
        value: name,
        code,
        name,
        label: code ? `${code} - ${name.toUpperCase()}` : name.toUpperCase(),
      });
    });

    // Include any agent names present on groups or collections not yet in staff map
    branchGroups.forEach((g) => {
      const name = (g.assignedEmployeeName || '').trim();
      if (name && !optionMap.has(name.toLowerCase())) {
        const code = (g.assignedEmployeeId || '').trim();
        optionMap.set(name.toLowerCase(), {
          value: name,
          code,
          name,
          label: code ? `${code} - ${name.toUpperCase()}` : name.toUpperCase(),
        });
      }
    });

    branchCollections.forEach((c) => {
      const name = (c.agentName || '').trim();
      if (name && !optionMap.has(name.toLowerCase())) {
        const code = (c.agentId || '').trim();
        optionMap.set(name.toLowerCase(), {
          value: name,
          code,
          name,
          label: code ? `${code} - ${name.toUpperCase()}` : name.toUpperCase(),
        });
      }
    });

    return Array.from(optionMap.values());
  }, [activeBranch.id, branches, staffProfiles, branchGroups, branchCollections, dataRevision]);

  // Logged-in CRO default identity
  const ownRoName = (currentUser?.displayName || '').trim();
  const ownRoId = ((currentUser as any)?.employeeId || currentUser?.uid || '').trim();

  // Filter Form State (Draft -> Applied on Submit; Demand Type starts unselected)
  const todayDateStr = useMemo(() => getIsoDateWithOffset(0), []);
  const tomorrowDateStr = useMemo(() => getIsoDateWithOffset(1), []);

  const [demandDateInput, setDemandDateInput] = useState<string>(todayDateStr);
  const [roInput, setRoInput] = useState<string>(() => (isCroUser && ownRoName ? ownRoName : 'all'));
  const [demandTypeInput, setDemandTypeInput] = useState<DemandSheetType | ''>('');
  const [onlyMatchingDayInput, setOnlyMatchingDayInput] = useState<boolean>(true);
  const [demandTypeError, setDemandTypeError] = useState<string>('');
  const [hasSubmitted, setHasSubmitted] = useState<boolean>(false);
  const [isLoadingCenters, setIsLoadingCenters] = useState<boolean>(false);
  const [serverCenterList, setServerCenterList] = useState<DemandSheetCenterGroup[] | null>(null);
  const [serverActiveCenter, setServerActiveCenter] = useState<DemandSheetCenterGroup | null>(null);
  const [printingCenterId, setPrintingCenterId] = useState<string | null>(null);
  const [denominationCounts, setDenominationCounts] = useState<Record<string, string>>({});
  const abortControllerRef = useRef<AbortController | null>(null);

  const [appliedFilter, setAppliedFilter] = useState<{
    demandDate: string;
    selectedRo: string;
    demandType: DemandSheetType;
    onlyMatchingDay: boolean;
  }>(() => ({
    demandDate: todayDateStr,
    selectedRo: isCroUser && ownRoName ? ownRoName : 'all',
    demandType: 'CLIENTWISE',
    onlyMatchingDay: true,
  }));

  // Keep CRO locked to own RO
  useEffect(() => {
    if (isCroUser && ownRoName) {
      setRoInput(ownRoName);
      setAppliedFilter((prev) => ({ ...prev, selectedRo: ownRoName }));
    }
  }, [isCroUser, ownRoName]);

  // Build Demand Sheet centers from local ERP records (fallback / offline computation)
  const localDemandResult = useMemo(
    () =>
      buildDemandSheetCenters({
        demandDate: appliedFilter.demandDate,
        selectedRo: appliedFilter.selectedRo,
        onlyMatchingDay: appliedFilter.onlyMatchingDay,
        groups: branchGroups,
        customers: branchCustomers,
        loans: branchLoans,
        collections: branchCollections,
      }),
    [appliedFilter, branchGroups, branchCustomers, branchLoans, branchCollections]
  );

  const demandResult = useMemo(() => {
    if (!serverCenterList) return localDemandResult;
    const centers = serverCenterList.map((ctr) => ({
      ...ctr,
      meetingTime: formatMeetingTime12h(ctr.meetingTime),
    }));
    return {
      meetingDay: localDemandResult.meetingDay,
      centers,
      grandTotals: {
        clientCount: centers.reduce((s, c) => s + Number(c.totals?.clientCount || 0), 0),
        loanAmount: centers.reduce((s, c) => s + Number(c.totals?.loanAmount || 0), 0),
        outstandingAmount: centers.reduce((s, c) => s + Number(c.totals?.outstandingAmount || 0), 0),
        arrearAmount: centers.reduce((s, c) => s + Number(c.totals?.arrearAmount || 0), 0),
        currentDemand: centers.reduce((s, c) => s + Number(c.totals?.currentDemand || 0), 0),
        totalDemand: centers.reduce((s, c) => s + Number(c.totals?.totalDemand || 0), 0),
      },
    };
  }, [serverCenterList, localDemandResult]);

  // Selected Center for Client-wise Sheet Preview/Print (only rendered after clicking Print)
  const [selectedCenterId, setSelectedCenterId] = useState<string | null>(null);
  const sheetSectionRef = useRef<HTMLDivElement>(null);

  const activeCenter: DemandSheetCenterGroup | null = useMemo(() => {
    if (!selectedCenterId) return null;
    if (serverActiveCenter && serverActiveCenter.id === selectedCenterId) {
      return serverActiveCenter;
    }
    return demandResult.centers.find((c) => c.id === selectedCenterId) || null;
  }, [serverActiveCenter, demandResult.centers, selectedCenterId]);

  const draftMeetingDay = useMemo(
    () => getWeekdayFromIsoDate(demandDateInput || todayDateStr),
    [demandDateInput, todayDateStr]
  );

  const resolveRoQueryParam = useCallback(
    (roVal: string) => {
      if (isCroUser) return ownRoId || ownRoName || 'all';
      if (!roVal || roVal === 'all') return 'all';
      const found = roOptions.find(
        (r) => r.value.toLowerCase() === roVal.toLowerCase()
      );
      return found?.code || found?.name || roVal;
    },
    [isCroUser, ownRoId, ownRoName, roOptions]
  );

  const handleSubmitFilters = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!demandTypeInput) {
      setDemandTypeError('Demand Type is mandatory. Please select a Demand Type.');
      return;
    }

    setDemandTypeError('');
    const targetDate = demandDateInput || todayDateStr;
    const targetRo = isCroUser && ownRoName ? ownRoName : roInput;
    const nextFilter = {
      demandDate: targetDate,
      selectedRo: targetRo,
      demandType: demandTypeInput as DemandSheetType,
      onlyMatchingDay: onlyMatchingDayInput,
    };

    setAppliedFilter(nextFilter);
    setSelectedCenterId(null);
    setServerActiveCenter(null);
    setHasSubmitted(true);

    if (nextFilter.demandType !== 'CLIENTWISE') {
      setServerCenterList(null);
      setIsLoadingCenters(false);
      return;
    }

    setIsLoadingCenters(true);
    try {
      const params = new URLSearchParams({
        date: targetDate,
        roId: resolveRoQueryParam(targetRo),
        type: nextFilter.demandType,
        branchId: activeBranch.id,
        onlyMatchingDay: String(nextFilter.onlyMatchingDay),
        role: userRole,
        actorId: ownRoId || '',
        actorName: ownRoName || '',
      });
      const res = await fetch(`/api/demand-sheet?${params.toString()}`);
      const contentType = res.headers.get('content-type') || '';
      if (contentType.includes('application/json')) {
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data?.error || 'Failed to load scheduled centers.');
        }
        if (Array.isArray(data?.centers) && data.centers.length > 0) {
          setServerCenterList(data.centers);
        } else {
          // Use server empty list only when server is backed cleanly; otherwise keep synced local fallback if needed
          setServerCenterList(Array.isArray(data?.centers) ? data.centers : null);
        }
      } else {
        // Pure Vite dev mode without /api server: seamlessly fall back to local ERP builder
        setServerCenterList(null);
      }
    } catch (err: any) {
      console.error('Demand Sheet center list fetch error:', err);
      setServerCenterList(null);
      addToast({
        type: 'error',
        title: 'Demand Sheet Load Error',
        message: err?.message || 'Unable to fetch scheduled centers from server. Showing branch cache.',
      });
    } finally {
      setIsLoadingCenters(false);
    }
  };

  const handleResetFilters = () => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
    const defaultRo = isCroUser && ownRoName ? ownRoName : 'all';
    setDemandDateInput(todayDateStr);
    setRoInput(defaultRo);
    setDemandTypeInput('');
    setDemandTypeError('');
    setOnlyMatchingDayInput(true);
    setHasSubmitted(false);
    setIsLoadingCenters(false);
    setPrintingCenterId(null);
    setServerCenterList(null);
    setServerActiveCenter(null);
    setSelectedCenterId(null);
    setDenominationCounts({});
    setAppliedFilter({
      demandDate: todayDateStr,
      selectedRo: defaultRo,
      demandType: 'CLIENTWISE',
      onlyMatchingDay: true,
    });
  };

  const handleCancelPrintLoading = () => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
    setPrintingCenterId(null);
  };

  const handleSelectCenterForSheet = async (center: DemandSheetCenterGroup) => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
    }
    const controller = new AbortController();
    abortControllerRef.current = controller;
    setPrintingCenterId(center.id);

    try {
      const params = new URLSearchParams({
        date: appliedFilter.demandDate,
        roId: resolveRoQueryParam(appliedFilter.selectedRo),
        branchId: activeBranch.id,
        role: userRole,
        actorId: ownRoId || '',
        actorName: ownRoName || '',
      });
      const res = await fetch(
        `/api/demand-sheet/${encodeURIComponent(center.id)}?${params.toString()}`,
        { signal: controller.signal }
      );
      const contentType = res.headers.get('content-type') || '';

      let resolvedCenter: DemandSheetCenterGroup | null = null;
      if (contentType.includes('application/json')) {
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data?.error || 'Failed to generate demand sheet.');
        }
        if (data?.center) {
          resolvedCenter = {
            ...data.center,
            meetingTime: formatMeetingTime12h(data.center.meetingTime),
          };
        }
      } else {
        // Pure Vite dev mode without Vercel API server: use local computed center
        resolvedCenter = {
          ...center,
          meetingTime: formatMeetingTime12h(center.meetingTime),
        };
      }

      if (controller.signal.aborted) return;

      if (!resolvedCenter) {
        resolvedCenter = {
          ...center,
          meetingTime: formatMeetingTime12h(center.meetingTime),
        };
      }

      setServerActiveCenter(resolvedCenter);
      setSelectedCenterId(resolvedCenter.id);
      setDenominationCounts({});
      setTimeout(() => {
        sheetSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 60);
    } catch (err: any) {
      if (err?.name === 'AbortError' || controller.signal.aborted) {
        return;
      }
      console.error('Failed to generate center demand sheet:', err);
      addToast({
        type: 'error',
        title: 'Sheet Generation Failed',
        message: err?.message || 'Could not generate demand sheet for the selected center.',
      });
    } finally {
      if (abortControllerRef.current === controller) {
        abortControllerRef.current = null;
      }
      setPrintingCenterId(null);
    }
  };

  // Logo resilient src state (Guarantees crisp Golden Leaf logo)
  const [logoSrc, setLogoSrc] = useState<string>('/logo-icon.png');
  const handleLogoError = () => {
    if (logoSrc === '/logo-icon.png') {
      setLogoSrc('/logo.png');
    } else if (logoSrc !== GOLDEN_LEAF_LOGO_DATA_URL) {
      setLogoSrc(GOLDEN_LEAF_LOGO_DATA_URL);
    }
  };

  // Preview Modal & PDF state
  const [isPreviewOpen, setIsPreviewOpen] = useState(false);
  const [previewBlobUrl, setPreviewBlobUrl] = useState<string | null>(null);
  const [isGeneratingPDF, setIsGeneratingPDF] = useState(false);

  // Branch Switcher dropdown state (Admin)
  const [branchDropdownOpen, setBranchDropdownOpen] = useState(false);
  const [focusedBranchIndex, setFocusedBranchIndex] = useState(-1);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const triggerButtonRef = useRef<HTMLButtonElement>(null);
  const listboxContainerRef = useRef<HTMLDivElement>(null);
  const optionRefs = useRef<(HTMLButtonElement | null)[]>([]);

  const handleSelectBranch = useCallback(
    (branch: DetailedBranch) => {
      setActiveBranchId(branch.id);
      useAuthStore.getState().switchActiveBranch(branch.id, branch.name);
      setBranchDropdownOpen(false);
      setFocusedBranchIndex(-1);
      setRoInput('all');
      setSelectedCenterId(null);
      setServerCenterList(null);
      setServerActiveCenter(null);
      setHasSubmitted(false);
      setAppliedFilter((prev) => ({ ...prev, selectedRo: 'all' }));
      triggerButtonRef.current?.focus();
    },
    []
  );

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setBranchDropdownOpen(false);
        setFocusedBranchIndex(-1);
      }
    };
    if (branchDropdownOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [branchDropdownOpen]);

  const handleTriggerKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown' || e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      setBranchDropdownOpen(true);
      setFocusedBranchIndex(0);
      if (listboxContainerRef.current) listboxContainerRef.current.scrollTop = 0;
    } else if (e.key === 'Escape') {
      setBranchDropdownOpen(false);
    }
  };

  const handleDropdownKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      setBranchDropdownOpen(false);
      setFocusedBranchIndex(-1);
      triggerButtonRef.current?.focus();
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      setFocusedBranchIndex((prev) => (prev < branches.length - 1 ? prev + 1 : 0));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setFocusedBranchIndex((prev) => (prev > 0 ? prev - 1 : branches.length - 1));
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      if (focusedBranchIndex >= 0 && focusedBranchIndex < branches.length) {
        handleSelectBranch(branches[focusedBranchIndex]);
      }
    }
  };

  useEffect(() => {
    if (branchDropdownOpen && focusedBranchIndex >= 0 && optionRefs.current[focusedBranchIndex]) {
      optionRefs.current[focusedBranchIndex]?.focus({ preventScroll: true });
    }
  }, [focusedBranchIndex, branchDropdownOpen]);

  // Resolve header display metadata for the active printable sheet
  const formattedMeetingDate = useMemo(
    () => formatDateSlashDdMmYyyy(appliedFilter.demandDate),
    [appliedFilter.demandDate]
  );

  const selectedRoDisplayLabel = useMemo(() => {
    if (appliedFilter.demandType === 'CLIENTWISE' && activeCenter) {
      return activeCenter.roEmployeeId
        ? `${activeCenter.roEmployeeId} - ${activeCenter.roName.toUpperCase()}`
        : activeCenter.roName.toUpperCase();
    }
    if (appliedFilter.selectedRo === 'all') return 'ALL BRANCH OFFICERS';
    const matched = roOptions.find(
      (r) => r.value.toLowerCase() === appliedFilter.selectedRo.toLowerCase()
    );
    if (matched) return matched.label;
    return ownRoId && isCroUser
      ? `${ownRoId} - ${appliedFilter.selectedRo.toUpperCase()}`
      : appliedFilter.selectedRo.toUpperCase();
  }, [appliedFilter, activeCenter, roOptions, ownRoId, isCroUser]);

  const activeSheetCenterLabel = useMemo(() => {
    if (appliedFilter.demandType === 'CLIENTWISE' && activeCenter) {
      return `${activeCenter.groupCode} - ${activeCenter.centerName.toUpperCase()}`;
    }
    return `ALL CENTERS (${demandResult.centers.length})`;
  }, [appliedFilter.demandType, activeCenter, demandResult.centers.length]);

  const activeSheetMeetingDay = useMemo(() => {
    if (
      appliedFilter.demandType === 'CLIENTWISE' &&
      activeCenter &&
      activeCenter.meetingDay !== 'Unscheduled'
    ) {
      return activeCenter.meetingDay.toUpperCase();
    }
    return demandResult.meetingDay.toUpperCase();
  }, [appliedFilter.demandType, activeCenter, demandResult.meetingDay]);

  const activeSheetMeetingTime =
    appliedFilter.demandType === 'CLIENTWISE' && activeCenter
      ? formatMeetingTime12h(activeCenter.meetingTime)
      : '09:30 AM';

  // Denomination auto-calculations for interactive screen view (kept blank on A4 print)
  const denominationComputed = useMemo(() => {
    let totalCount = 0;
    let totalAmount = 0;
    const rows = DENOMINATION_ROWS.map((label) => {
      if (label === 'Total') {
        return { label, faceValue: 0, count: totalCount, amount: totalAmount, isTotal: true };
      }
      const meta = DENOMINATION_ITEMS.find((d) => d.label === label);
      const faceValue = meta?.value ?? 1;
      const raw = denominationCounts[label] ?? '';
      const count = Math.max(0, parseInt(raw, 10) || 0);
      const amount = count * faceValue;
      totalCount += count;
      totalAmount += amount;
      return { label, faceValue, count, amount, isTotal: false };
    });
    return { rows, totalCount, totalAmount };
  }, [denominationCounts]);

  const hasPrintableContent =
    hasSubmitted &&
    appliedFilter.demandType === 'CLIENTWISE' &&
    Boolean(activeCenter);

  // Build PDF options matching our A4 Landscape MFI Demand Sheet
  const buildPdfOptions = useCallback((): PDFDemandSheetOptions => {
    const branchCode = activeBranch.code || activeBranch.id;
    if (appliedFilter.demandType === 'CLIENTWISE' && activeCenter) {
      return {
        demandType: 'CLIENTWISE',
        branchCode,
        branchName: activeBranch.name.toUpperCase(),
        centerLabel: `${activeCenter.groupCode} - ${activeCenter.centerName.toUpperCase()}`,
        roLabel: selectedRoDisplayLabel,
        meetingDay: activeSheetMeetingDay,
        meetingTime: activeCenter.meetingTime,
        meetingDate: formattedMeetingDate,
        clients: activeCenter.clients.map((c) => ({
          cid: c.cid,
          clientName: c.clientName,
          spouseOrNomineeName: c.spouseOrNomineeName,
          primaryPhone: c.primaryPhone,
          secondaryPhone: c.secondaryPhone,
          disbDate: c.disbDate,
          loanAmount: c.loanAmount,
          outstandingAmount: c.outstandingAmount,
          currentDueNo: c.currentDueNo,
          collectedDuesNo: c.collectedDuesNo,
          tenorWeeks: c.tenorWeeks,
          arrearAmount: c.arrearAmount,
          currentDemand: c.currentDemand,
          totalDemand: c.totalDemand,
        })),
        fileName: `GLF_Demand_Sheet_${activeCenter.groupCode}_${formattedMeetingDate}.pdf`,
      };
    }

    return {
      demandType: 'CENTERWISE',
      branchCode,
      branchName: activeBranch.name.toUpperCase(),
      centerLabel: `ALL CENTERS (${demandResult.centers.length})`,
      roLabel: selectedRoDisplayLabel,
      meetingDay: demandResult.meetingDay.toUpperCase(),
      meetingTime: '09:30 AM',
      meetingDate: formattedMeetingDate,
      centers: demandResult.centers.map((ctr, idx) => ({
        slNo: idx + 1,
        centerLabel: `${ctr.groupCode} - ${ctr.centerName.toUpperCase()}`,
        roLabel: ctr.roEmployeeId ? `${ctr.roEmployeeId} - ${ctr.roName}` : ctr.roName,
        meetingDay: ctr.meetingDay,
        meetingTime: ctr.meetingTime,
        clientCount: ctr.totals.clientCount,
        loanAmount: ctr.totals.loanAmount,
        outstandingAmount: ctr.totals.outstandingAmount,
        arrearAmount: ctr.totals.arrearAmount,
        currentDemand: ctr.totals.currentDemand,
        totalDemand: ctr.totals.totalDemand,
      })),
      fileName: `GLF_Centerwise_Demand_Sheet_${branchCode}_${formattedMeetingDate}.pdf`,
    };
  }, [
    activeBranch,
    appliedFilter.demandType,
    activeCenter,
    selectedRoDisplayLabel,
    activeSheetMeetingDay,
    formattedMeetingDate,
    demandResult,
  ]);

  const handlePreviewPDF = async () => {
    if (!hasPrintableContent) return;
    try {
      setIsGeneratingPDF(true);
      const url = await generateDemandSheetPDFBlobUrl(buildPdfOptions());
      setPreviewBlobUrl(url);
      setIsPreviewOpen(true);
    } catch (err) {
      console.error('Failed to preview Demand Sheet PDF:', err);
      addToast({
        type: 'error',
        title: 'Preview Failed',
        message: 'Could not generate Demand Sheet PDF preview.',
      });
    } finally {
      setIsGeneratingPDF(false);
    }
  };

  const handleDownloadPDF = async () => {
    if (!hasPrintableContent) return;
    try {
      setIsGeneratingPDF(true);
      await generateDemandSheetPDF(buildPdfOptions());
      addToast({
        type: 'success',
        title: 'Demand Sheet PDF Downloaded',
        message: `${activeSheetCenterLabel} (${formattedMeetingDate}) saved as A4 Landscape PDF.`,
      });
    } catch (err) {
      console.error('Failed to download Demand Sheet PDF:', err);
      addToast({
        type: 'error',
        title: 'Download Failed',
        message: 'Could not generate Demand Sheet PDF.',
      });
    } finally {
      setIsGeneratingPDF(false);
    }
  };

  const handleClosePreview = () => {
    setIsPreviewOpen(false);
    if (previewBlobUrl) {
      URL.revokeObjectURL(previewBlobUrl);
      setPreviewBlobUrl(null);
    }
  };

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isPreviewOpen) handleClosePreview();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isPreviewOpen, previewBlobUrl]);

  const handlePrintBrowser = () => {
    if (!hasPrintableContent) return;
    window.print();
  };

  const handleExportCSV = () => {
    if (!hasPrintableContent) return;
    let lines: string[] = [];
    if (appliedFilter.demandType === 'CLIENTWISE' && activeCenter) {
      lines.push(
        'CID,Customer ID,Client Name,Spouse/Nominee,Primary Phone,Secondary Phone,Disb Date,Loan Amt,Outstanding,Curr Due,Coll Dues,Total Weeks,Arrear,Current Demand,Total Demand,Collected'
      );
      activeCenter.clients.forEach((c) => {
        lines.push(
          `"${c.cid}","${c.customerId}","${c.clientName}","${c.spouseOrNomineeName}","${c.primaryPhone}","${c.secondaryPhone}","${c.disbDate}",${c.loanAmount},${c.outstandingAmount},${c.currentDueNo},${c.collectedDuesNo},${c.tenorWeeks || ''},${c.arrearAmount},${c.currentDemand},${c.totalDemand},""`
        );
      });
    } else {
      lines.push(
        'Sl No,Center Code,Center Name,RO Officer,Meeting Day,Meeting Time,Clients,Loan Amt,Outstanding,Arrear,Current Demand,Total Demand,Collected'
      );
      demandResult.centers.forEach((ctr, idx) => {
        lines.push(
          `${idx + 1},"${ctr.groupCode}","${ctr.centerName}","${ctr.roName}","${ctr.meetingDay}","${ctr.meetingTime}",${ctr.totals.clientCount},${ctr.totals.loanAmount},${ctr.totals.outstandingAmount},${ctr.totals.arrearAmount},${ctr.totals.currentDemand},${ctr.totals.totalDemand},""`
        );
      });
    }
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `GLF_Demand_Sheet_${appliedFilter.demandType}_${formattedMeetingDate}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    addToast({
      type: 'success',
      title: 'CSV Exported',
      message: `Demand sheet exported for ${formattedMeetingDate}.`,
    });
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2 }}
      className="space-y-5 font-body pb-20 max-w-full mx-auto px-2 sm:px-4 lg:px-6 w-full min-w-0 overflow-x-hidden"
    >
      {/* Top Module Switcher (Hidden on print and hidden for CRO) */}
      {!isCroUser && (
        <div className="print:hidden bg-white rounded-2xl p-1.5 border border-slate-200 shadow-2xs flex items-center gap-1.5 max-w-md">
          <button
            type="button"
            onClick={() => setActivePrintTab('sheet')}
            className={`flex-1 py-2 px-3 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-2 cursor-pointer ${
              activePrintTab === 'sheet'
                ? 'bg-[#0B1F3A] text-white shadow-xs'
                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
            }`}
          >
            <Printer size={14} className={activePrintTab === 'sheet' ? 'text-[#D4AF37]' : ''} />
            <span>Demand &amp; Collection Sheet</span>
          </button>
          <button
            type="button"
            onClick={() => setActivePrintTab('sanction')}
            className={`flex-1 py-2 px-3 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-2 cursor-pointer ${
              activePrintTab === 'sanction'
                ? 'bg-[#0B1F3A] text-white shadow-xs'
                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
            }`}
          >
            <FileText size={14} className={activePrintTab === 'sanction' ? 'text-[#D4AF37]' : ''} />
            <span>Sanction Letter &amp; T&amp;C</span>
          </button>
        </div>
      )}

      {activePrintTab === 'sanction' && !isCroUser ? (
        <SanctionLetterPage />
      ) : (
        <>
          {/* ══════════════════════════════════════════════════════════ */}
          {/* 1. DEMAND SHEET HEADER & FILTER FORM (Hidden on Print)    */}
          {/* ══════════════════════════════════════════════════════════ */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-[0_2px_10px_rgba(11,31,58,0.04)] relative z-30 print:hidden">
            {/* Dark Navy Header Strip */}
            <div className="bg-[#0B1F3A] rounded-t-2xl px-4 sm:px-6 lg:px-7 py-4 sm:py-5 text-white border-b border-white/10">
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <div className="flex items-center gap-3.5 min-w-0">
                  <div className="w-11 h-11 rounded-xl bg-white border border-[#D4AF37]/80 p-1 flex items-center justify-center shrink-0 shadow-xs">
                    <img
                      src={logoSrc}
                      alt="Golden Leaf Finance"
                      onError={handleLogoError}
                      className="w-full h-full object-contain"
                    />
                  </div>
                  <div className="min-w-0">
                    <h1 className="text-base sm:text-lg font-bold !text-white text-white tracking-wide uppercase font-display truncate">
                      Demand &amp; Collection Sheet
                    </h1>
                    <p className="text-xs text-slate-300 mt-0.5 truncate">
                      Generate center-wise &amp; client-wise field collection sheets with cash denomination &amp; sign-off
                    </p>
                  </div>
                </div>

                {/* Branch Switcher (Static for BM/CRO, Dropdown for Admin) */}
                <div className="flex flex-wrap items-center gap-2.5">
                  {isBranchScoped ? (
                    <div className="inline-flex items-center gap-2 px-3.5 py-2 bg-white/10 border border-white/20 rounded-xl text-xs font-bold text-white min-h-[38px]">
                      <Building size={14} className="text-[#D4AF37] shrink-0" />
                      <span className="truncate max-w-[220px]">
                        {activeBranch.name}
                      </span>
                      <span className="text-[10.5px] text-[#D4AF37] font-manrope tabular-nums">
                        ({activeBranch.code || activeBranch.id})
                      </span>
                    </div>
                  ) : (
                    <div className="relative z-40" ref={dropdownRef}>
                      <button
                        ref={triggerButtonRef}
                        type="button"
                        onClick={() => setBranchDropdownOpen((prev) => !prev)}
                        onKeyDown={handleTriggerKeyDown}
                        aria-haspopup="listbox"
                        aria-expanded={branchDropdownOpen}
                        className="inline-flex items-center justify-between gap-2.5 px-3.5 py-2 bg-white/10 hover:bg-white/15 border border-white/20 hover:border-[#D4AF37]/60 rounded-xl text-xs font-bold text-white transition-all cursor-pointer min-h-[38px]"
                      >
                        <div className="flex items-center gap-2 truncate">
                          <Building size={14} className="text-[#D4AF37] shrink-0" />
                          <span className="truncate max-w-[180px]">{activeBranch.name}</span>
                          <span className="text-[10.5px] text-[#D4AF37] font-manrope tabular-nums">
                            ({activeBranch.code || activeBranch.id})
                          </span>
                        </div>
                        <ChevronDown
                          size={14}
                          className={`text-white/70 transition-transform ${
                            branchDropdownOpen ? 'rotate-180 text-[#D4AF37]' : ''
                          }`}
                        />
                      </button>

                      <AnimatePresence>
                        {branchDropdownOpen && (
                          <motion.div
                            initial={{ opacity: 0, y: 4, scale: 0.98 }}
                            animate={{ opacity: 1, y: 0, scale: 1 }}
                            exit={{ opacity: 0, y: 4, scale: 0.98 }}
                            transition={{ duration: 0.12 }}
                            className="absolute right-0 top-full mt-2 w-[min(92vw,340px)] bg-white rounded-2xl shadow-2xl border border-slate-200 z-[100] p-2"
                          >
                            <div className="px-3 py-2 border-b border-slate-100 flex items-center justify-between mb-1">
                              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-600">
                                Operating Branch
                              </span>
                              <span className="text-[10px] font-bold text-[#0B1F3A] bg-slate-100 px-2 py-0.5 rounded-full font-manrope tabular-nums">
                                {branches.length} Branches
                              </span>
                            </div>
                            <div
                              ref={listboxContainerRef}
                              role="listbox"
                              tabIndex={-1}
                              onKeyDown={handleDropdownKeyDown}
                              className="max-h-72 overflow-y-auto p-0.5 space-y-1 custom-scrollbar"
                            >
                              {branches.map((b, idx) => {
                                const isSelected = b.id === activeBranch.id;
                                return (
                                  <button
                                    key={b.id}
                                    ref={(el) => {
                                      optionRefs.current[idx] = el;
                                    }}
                                    role="option"
                                    aria-selected={isSelected}
                                    type="button"
                                    onClick={() => handleSelectBranch(b)}
                                    onMouseEnter={() => setFocusedBranchIndex(idx)}
                                    className={`w-full px-3 py-2.5 rounded-xl text-left text-xs flex items-center justify-between transition-all cursor-pointer ${
                                      isSelected
                                        ? 'bg-amber-50 text-[#0B1F3A] font-bold border border-amber-200'
                                        : 'text-slate-700 hover:bg-slate-50'
                                    }`}
                                  >
                                    <div className="min-w-0 pr-2">
                                      <div className="truncate font-semibold">{b.name}</div>
                                      <div className="text-[10.5px] text-slate-400 font-manrope tabular-nums">
                                        {b.code || b.id} • {b.city || 'Tamil Nadu'}
                                      </div>
                                    </div>
                                    {isSelected && (
                                      <Check size={14} className="text-[#9A7209] shrink-0" />
                                    )}
                                  </button>
                                );
                              })}
                            </div>
                          </motion.div>
                        )}
                      </AnimatePresence>
                    </div>
                  )}

                  <span className="px-3 py-2 rounded-xl bg-[#D4AF37]/15 text-[#F5D061] border border-[#D4AF37]/30 text-[11px] font-bold font-manrope tabular-nums">
                    Working Date: {formatDateDdMmYyyy(todayDateStr)}
                  </span>
                </div>
              </div>
            </div>

            {/* Demand Sheet Filter Form (Matching Reference Video Flow) */}
            <form
              onSubmit={handleSubmitFilters}
              className="p-4 sm:p-6 bg-[#FAFBFD] rounded-b-2xl space-y-4"
            >
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {/* 1. Demand Date */}
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label
                      htmlFor="demand-sheet-date"
                      className="text-[11px] font-bold uppercase tracking-wider text-slate-600"
                    >
                      Demand Date <span className="text-slate-400 font-manrope">({formatDateSlashDdMmYyyy(demandDateInput || todayDateStr)})</span>
                    </label>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setDemandDateInput(todayDateStr)}
                        className={`px-2 py-0.5 rounded-md text-[10px] font-bold cursor-pointer transition-colors ${
                          demandDateInput === todayDateStr
                            ? 'bg-[#0B1F3A] text-white'
                            : 'bg-slate-200/70 text-slate-600 hover:bg-slate-200'
                        }`}
                      >
                        Today
                      </button>
                      <button
                        type="button"
                        onClick={() => setDemandDateInput(tomorrowDateStr)}
                        className={`px-2 py-0.5 rounded-md text-[10px] font-bold cursor-pointer transition-colors ${
                          demandDateInput === tomorrowDateStr
                            ? 'bg-[#0B1F3A] text-white'
                            : 'bg-slate-200/70 text-slate-600 hover:bg-slate-200'
                        }`}
                      >
                        Tomorrow
                      </button>
                    </div>
                  </div>
                  <div className="relative">
                    <Calendar
                      size={14}
                      className="text-[#9A7209] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                    />
                    <input
                      id="demand-sheet-date"
                      type="date"
                      value={demandDateInput}
                      onChange={(e) => setDemandDateInput(e.target.value)}
                      className="w-full h-[42px] pl-9 pr-3 rounded-xl bg-white border border-slate-200 text-xs font-semibold font-manrope tabular-nums text-[#0B1F3A] focus:outline-none focus:border-[#D4AF37] focus:ring-2 focus:ring-[#D4AF37]/20 cursor-pointer"
                    />
                  </div>
                </div>

                {/* 2. RO Name (Branch Employee) */}
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label
                      htmlFor="demand-sheet-ro"
                      className="text-[11px] font-bold uppercase tracking-wider text-slate-600"
                    >
                      RO Name (Officer)
                    </label>
                    <span className="text-[10px] font-semibold text-slate-400 font-manrope tabular-nums">
                      {roOptions.length} Branch ROs
                    </span>
                  </div>
                  {isCroUser && ownRoName ? (
                    <div
                      aria-readonly="true"
                      className="h-[42px] px-3.5 rounded-xl bg-slate-100 border border-slate-200 text-xs font-bold text-[#0B1F3A] flex items-center gap-2 select-none"
                    >
                      <UserCheck size={14} className="text-[#9A7209] shrink-0" />
                      <span className="truncate">
                        {ownRoId ? `${ownRoId} - ${ownRoName.toUpperCase()}` : ownRoName.toUpperCase()}
                      </span>
                    </div>
                  ) : (
                    <select
                      id="demand-sheet-ro"
                      value={roInput}
                      onChange={(e) => setRoInput(e.target.value)}
                      className="w-full h-[42px] px-3.5 rounded-xl bg-white border border-slate-200 text-xs font-semibold text-[#0B1F3A] focus:outline-none focus:border-[#D4AF37] focus:ring-2 focus:ring-[#D4AF37]/20 cursor-pointer"
                    >
                      <option value="all">ALL BRANCH ROs ({roOptions.length})</option>
                      {roOptions.map((ro) => (
                        <option key={ro.value} value={ro.value}>
                          {ro.label}
                        </option>
                      ))}
                    </select>
                  )}
                </div>

                {/* 3. Demand Type (-- SELECT -- / CLIENTWISE / CENTERWISE / GROUPWISE) */}
                <div>
                  <label
                    htmlFor="demand-sheet-type"
                    className="block text-[11px] font-bold uppercase tracking-wider text-slate-600 mb-1.5"
                  >
                    Demand Type <span className="text-rose-600">*</span>
                  </label>
                  <select
                    id="demand-sheet-type"
                    value={demandTypeInput}
                    onChange={(e) => {
                      setDemandTypeInput(e.target.value as DemandSheetType | '');
                      if (e.target.value) setDemandTypeError('');
                    }}
                    aria-invalid={Boolean(demandTypeError)}
                    className={`w-full h-[42px] px-3.5 rounded-xl bg-white border text-xs font-bold text-[#0B1F3A] focus:outline-none focus:ring-2 cursor-pointer ${
                      demandTypeError
                        ? 'border-rose-500 focus:border-rose-500 focus:ring-rose-500/20'
                        : 'border-slate-200 focus:border-[#D4AF37] focus:ring-[#D4AF37]/20'
                    }`}
                  >
                    <option value="">-- SELECT --</option>
                    <option value="CLIENTWISE">CLIENTWISE</option>
                    <option value="CENTERWISE">CENTERWISE (Placeholder)</option>
                    <option value="GROUPWISE">GROUPWISE (Placeholder)</option>
                  </select>
                  {demandTypeError && (
                    <p
                      role="alert"
                      className="mt-1.5 text-[11px] font-semibold text-rose-600 flex items-center gap-1"
                    >
                      <AlertCircle size={12} className="shrink-0" />
                      <span>{demandTypeError}</span>
                    </p>
                  )}
                </div>
              </div>

              {/* Submit / Reset Row + Scheduled Day Toggle */}
              <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-200/70">
                <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={onlyMatchingDayInput}
                    onChange={(e) => setOnlyMatchingDayInput(e.target.checked)}
                    className="w-4 h-4 rounded border-slate-300 text-[#0B1F3A] focus:ring-[#D4AF37] cursor-pointer"
                  />
                  <span>
                    Show only centers scheduled on{' '}
                    <strong className="text-[#0B1F3A]">{draftMeetingDay}</strong>
                  </span>
                </label>

                <div className="flex items-center gap-2.5">
                  <button
                    type="submit"
                    disabled={isLoadingCenters}
                    className="px-6 h-[40px] rounded-xl bg-[#0B1F3A] hover:bg-[#132C50] disabled:opacity-70 text-white font-bold text-xs uppercase tracking-wider shadow-sm transition-all cursor-pointer flex items-center gap-1.5"
                  >
                    {isLoadingCenters ? (
                      <Loader2 size={13} className="text-[#D4AF37] animate-spin" />
                    ) : (
                      <Search size={13} className="text-[#D4AF37]" />
                    )}
                    <span>{isLoadingCenters ? 'Loading...' : 'Submit'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleResetFilters}
                    className="px-4 h-[40px] rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 font-bold text-xs uppercase tracking-wider transition-all cursor-pointer flex items-center gap-1.5"
                  >
                    <RotateCcw size={13} />
                    <span>Reset</span>
                  </button>
                </div>
              </div>
            </form>
          </div>

          {/* ══════════════════════════════════════════════════════════ */}
          {/* 2. CENTER / GROUP LIST TABLE (SHOWN ONLY AFTER SUBMIT)     */}
          {/* ══════════════════════════════════════════════════════════ */}
          {hasSubmitted &&
            (appliedFilter.demandType === 'CENTERWISE' || appliedFilter.demandType === 'GROUPWISE') && (
              <div className="bg-white rounded-2xl border border-slate-200 shadow-2xs p-8 text-center space-y-2.5 print:hidden">
                <div className="w-12 h-12 rounded-2xl bg-amber-50 border border-amber-200 text-[#9A7209] flex items-center justify-center mx-auto">
                  <FileText size={22} />
                </div>
                <h2 className="text-sm font-bold uppercase tracking-wider text-[#0B1F3A] font-display">
                  {appliedFilter.demandType} Demand Sheet — Placeholder
                </h2>
                <p className="text-xs text-slate-600 max-w-lg mx-auto">
                  The <strong className="text-[#0B1F3A]">{appliedFilter.demandType}</strong> summary format is reserved as a placeholder. Select <strong className="text-[#0B1F3A]">CLIENTWISE</strong> and click Submit to fetch scheduled centers and print Client-wise Demand Sheets.
                </p>
              </div>
            )}

          {hasSubmitted && appliedFilter.demandType === 'CLIENTWISE' && (
            <div className="bg-white rounded-2xl border border-slate-200 shadow-2xs overflow-hidden print:hidden">
              <div className="px-5 py-3.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Users size={15} className="text-[#9A7209]" />
                  <h2 className="text-xs font-bold uppercase tracking-wider text-[#0B1F3A] font-display">
                    Centers / Collection Groups ({demandResult.centers.length})
                  </h2>
                  <span className="px-2.5 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-[#7A5A0B] text-[10.5px] font-bold">
                    {demandResult.meetingDay} • {formattedMeetingDate}
                  </span>
                </div>
                <span className="text-[11px] text-slate-500 font-medium">
                  Click <strong>Print</strong> on any center to load its full client-wise Demand Sheet below
                </span>
              </div>

              {isLoadingCenters ? (
                <div className="py-12 px-4 text-center space-y-3">
                  <Loader2 size={28} className="text-[#0B1F3A] animate-spin mx-auto" />
                  <p className="text-xs font-bold uppercase tracking-wider text-[#0B1F3A]">
                    Loading scheduled centers...
                  </p>
                </div>
              ) : demandResult.centers.length === 0 ? (
                <div className="py-12 px-4 text-center space-y-2">
                  <div className="w-11 h-11 rounded-2xl bg-slate-100 text-slate-400 flex items-center justify-center mx-auto">
                    <Users size={20} />
                  </div>
                  <p className="text-sm font-bold text-[#0B1F3A]">
                    No centers scheduled for this RO on the selected date
                  </p>
                  <p className="text-xs text-slate-500 max-w-md mx-auto">
                    {appliedFilter.onlyMatchingDay
                      ? `No groups are scheduled for ${demandResult.meetingDay} under the selected RO. Uncheck "Show only centers scheduled on ${demandResult.meetingDay}" or choose another date.`
                      : 'Create collection groups and assign branch employees under Loan Approvals → Collection Groups.'}
                  </p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-left border-collapse min-w-[680px]">
                    <thead>
                      <tr className="bg-[#0B1F3A] text-white">
                        <th className="py-3 px-4 font-bold uppercase text-[10.5px] tracking-wider">
                          Center / Group Name
                        </th>
                        <th className="py-3 px-4 font-bold uppercase text-[10.5px] tracking-wider">
                          RO / Officer
                        </th>
                        <th className="py-3 px-4 font-bold uppercase text-[10.5px] tracking-wider">
                          Meeting Time
                        </th>
                        <th className="py-3 px-4 font-bold uppercase text-[10.5px] tracking-wider text-center">
                          Clients
                        </th>
                        <th className="py-3 px-4 font-bold uppercase text-[10.5px] tracking-wider text-right">
                          Total Demand (Rs.)
                        </th>
                        <th className="py-3 px-4 font-bold uppercase text-[10.5px] tracking-wider text-center">
                          Print
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200/80">
                      {demandResult.centers.map((center) => {
                        const isActive = activeCenter?.id === center.id;
                        const isRowWorking = printingCenterId === center.id;
                        return (
                          <tr
                            key={center.id}
                            className={`transition-colors ${
                              isActive ? 'bg-amber-50/70' : 'hover:bg-slate-50/90'
                            }`}
                          >
                            <td className="py-3 px-4">
                              <div className="font-bold text-[#0B1F3A]">
                                {center.groupCode} - {center.centerName.toUpperCase()}
                              </div>
                            </td>
                            <td className="py-3 px-4 font-semibold text-slate-700">
                              {center.roEmployeeId
                                ? `${center.roEmployeeId} - ${center.roName}`
                                : center.roName}
                            </td>
                            <td className="py-3 px-4">
                              <div className="flex items-center gap-2">
                                <span
                                  className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                                    center.matchesSelectedDay
                                      ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                      : 'bg-slate-100 text-slate-600 border-slate-200'
                                  }`}
                                >
                                  {center.meetingDay}
                                </span>
                                <span className="inline-flex items-center gap-1 text-slate-700 font-semibold font-manrope tabular-nums">
                                  <Clock size={11} />
                                  {formatMeetingTime12h(center.meetingTime)}
                                </span>
                              </div>
                            </td>
                            <td className="py-3 px-4 text-center font-manrope tabular-nums font-bold text-[#0B1F3A]">
                              {center.totals.clientCount}
                            </td>
                            <td className="py-3 px-4 text-right font-manrope tabular-nums font-bold text-emerald-700">
                              ₹{center.totals.totalDemand.toLocaleString('en-IN')}
                            </td>
                            <td className="py-3 px-4 text-center">
                              <button
                                type="button"
                                disabled={isRowWorking}
                                onClick={() => handleSelectCenterForSheet(center)}
                                className={`px-4 py-1.5 rounded-lg font-bold text-xs transition-all inline-flex items-center gap-1.5 ${
                                  isRowWorking
                                    ? 'bg-slate-200 text-slate-500 cursor-not-allowed'
                                    : isActive
                                      ? 'bg-[#D4AF37] text-[#0B1F3A] shadow-xs cursor-pointer'
                                      : 'bg-[#0B1F3A] hover:bg-[#132C50] text-white cursor-pointer'
                                }`}
                              >
                                {isRowWorking ? (
                                  <>
                                    <Loader2 size={12} className="animate-spin" />
                                    <span>Working...</span>
                                  </>
                                ) : (
                                  <>
                                    <Printer size={12} />
                                    <span>{isActive ? 'Selected' : 'Print'}</span>
                                  </>
                                )}
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* ══════════════════════════════════════════════════════════ */}
          {/* 3. PRINTABLE GOLDEN LEAF FINANCE DEMAND SHEET DOCUMENT     */}
          {/* ══════════════════════════════════════════════════════════ */}
          {hasPrintableContent && (
            <div ref={sheetSectionRef} className="space-y-3">
              {/* Sheet Action Toolbar (Hidden when printing) */}
              <div className="print:hidden bg-white rounded-2xl border border-slate-200 px-4 py-3 flex flex-wrap items-center justify-between gap-3 shadow-2xs">
                <div className="flex items-center gap-2 text-xs">
                  <span className="px-2.5 py-1 rounded-lg bg-[#0B1F3A] text-[#D4AF37] font-bold uppercase tracking-wider text-[10.5px]">
                    {appliedFilter.demandType} SHEET READY
                  </span>
                  <span className="font-bold text-[#0B1F3A] truncate max-w-[280px] sm:max-w-md">
                    {activeSheetCenterLabel}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={handlePreviewPDF}
                    disabled={isGeneratingPDF}
                    className="px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-[#0B1F3A] border border-slate-200 font-bold text-xs flex items-center gap-1.5 transition-all cursor-pointer disabled:opacity-50"
                  >
                    <Eye size={13} className="text-[#9A7209]" />
                    <span>Preview PDF</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleDownloadPDF}
                    disabled={isGeneratingPDF}
                    className="px-4 py-2 rounded-xl bg-[#D4AF37] hover:bg-[#c49f2f] text-[#0B1F3A] font-bold text-xs flex items-center gap-1.5 shadow-xs transition-all cursor-pointer disabled:opacity-50"
                  >
                    <Download size={13} />
                    <span>Download PDF (A4)</span>
                  </button>
                  <button
                    type="button"
                    onClick={handlePrintBrowser}
                    className="px-3.5 py-2 rounded-xl bg-[#0B1F3A] hover:bg-[#132C50] text-white font-bold text-xs flex items-center gap-1.5 shadow-xs transition-all cursor-pointer"
                  >
                    <Printer size={13} className="text-[#D4AF37]" />
                    <span>Print A4</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleExportCSV}
                    className="px-3 py-2 rounded-xl bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 font-bold text-xs flex items-center gap-1.5 transition-all cursor-pointer"
                  >
                    <FileText size={13} />
                    <span>CSV</span>
                  </button>
                </div>
              </div>

              {/* Official Printable Demand Sheet Container */}
              <div className="bg-white p-4 sm:p-7 rounded-2xl border-2 border-[#0B1F3A]/85 shadow-sm print:border print:border-slate-800 print:shadow-none print:rounded-none print:p-4 w-full">
                {/* Official 3-Column Letterhead Header (Logo Left • Branch/Center/RO Mid • Day/Time/Date Right) */}
                <div className="border-b-2 border-[#0B1F3A] pb-4 mb-4 grid grid-cols-1 lg:grid-cols-12 gap-4 items-center">
                  {/* Left: Official Golden Leaf Finance Logo */}
                  <div className="lg:col-span-4 flex items-center gap-3.5">
                    <div className="w-16 h-16 rounded-2xl bg-white border-2 border-[#D4AF37] p-1.5 flex items-center justify-center shrink-0 shadow-xs">
                      <img
                        src={logoSrc}
                        alt="Golden Leaf Finance Logo"
                        onError={handleLogoError}
                        className="w-full h-full object-contain"
                      />
                    </div>
                    <div className="min-w-0">
                      <h2 className="text-base sm:text-lg font-display font-black text-[#0B1F3A] tracking-wide uppercase leading-tight">
                        GOLDEN LEAF FINANCE
                      </h2>
                      <p className="text-[10px] font-bold text-[#9A7209] tracking-[0.18em] uppercase mt-0.5">
                        {appliedFilter.demandType === 'CLIENTWISE'
                          ? 'CLIENT-WISE DEMAND SHEET'
                          : 'CENTER-WISE DEMAND SHEET'}
                      </p>
                      <p className="text-[10.5px] text-slate-500 mt-0.5">
                        Official Field Collection Reference
                      </p>
                    </div>
                  </div>

                  {/* Center: Branch, Center, RO */}
                  <div className="lg:col-span-5 lg:border-l lg:border-slate-200 lg:pl-4 space-y-1 text-xs">
                    <div className="grid grid-cols-[72px_1fr] gap-1">
                      <span className="font-bold text-slate-500">Branch</span>
                      <span className="font-bold text-[#0B1F3A] truncate">
                        : {activeBranch.code || activeBranch.id} — {activeBranch.name.toUpperCase()}
                      </span>
                    </div>
                    <div className="grid grid-cols-[72px_1fr] gap-1">
                      <span className="font-bold text-slate-500">Center</span>
                      <span className="font-bold text-[#0B1F3A] truncate">
                        : {activeSheetCenterLabel}
                      </span>
                    </div>
                    <div className="grid grid-cols-[72px_1fr] gap-1">
                      <span className="font-bold text-slate-500">RO</span>
                      <span className="font-bold text-[#0B1F3A] truncate">
                        : {selectedRoDisplayLabel}
                      </span>
                    </div>
                  </div>

                  {/* Right: Meeting Day, Meeting Time, Meeting Date */}
                  <div className="lg:col-span-3 lg:border-l lg:border-slate-200 lg:pl-4 space-y-1 text-xs">
                    <div className="grid grid-cols-[90px_1fr] gap-1">
                      <span className="font-bold text-slate-500">Meeting Day</span>
                      <span className="font-bold text-[#0B1F3A] uppercase">
                        : {activeSheetMeetingDay}
                      </span>
                    </div>
                    <div className="grid grid-cols-[90px_1fr] gap-1">
                      <span className="font-bold text-slate-500">Meeting Time</span>
                      <span className="font-bold text-[#0B1F3A] font-manrope tabular-nums">
                        : {activeSheetMeetingTime}
                      </span>
                    </div>
                    <div className="grid grid-cols-[90px_1fr] gap-1">
                      <span className="font-bold text-slate-500">Meeting Date</span>
                      <span className="font-bold text-[#0B1F3A] font-manrope tabular-nums">
                        : {formattedMeetingDate}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Main MFI Demand Table */}
                <div className="overflow-x-auto print:overflow-visible border border-slate-700 rounded-lg">
                  {appliedFilter.demandType === 'CLIENTWISE' && activeCenter ? (
                    <table className="demand-sheet-table w-full text-[11.5px] border-collapse min-w-[920px] print:min-w-0">
                      <thead>
                        <tr className="bg-[#0B1F3A] text-white">
                          <th
                            rowSpan={2}
                            className="py-2 px-2 border border-slate-500 text-center font-bold w-12"
                          >
                            CID
                          </th>
                          <th
                            rowSpan={2}
                            className="py-2 px-2.5 border border-slate-500 text-left font-bold min-w-[175px]"
                          >
                            Client Name
                          </th>
                          <th
                            rowSpan={2}
                            className="py-2 px-2 border border-slate-500 text-center font-bold min-w-[115px]"
                          >
                            Mobile Number
                          </th>
                          <th
                            rowSpan={2}
                            className="py-2 px-2 border border-slate-500 text-center font-bold w-20"
                          >
                            Disb Date
                          </th>
                          <th
                            rowSpan={2}
                            className="py-2 px-2 border border-slate-500 text-right font-bold w-24"
                          >
                            Loan Amt
                          </th>
                          <th
                            rowSpan={2}
                            className="py-2 px-2 border border-slate-500 text-right font-bold w-24"
                          >
                            Outstanding
                          </th>
                          <th
                            colSpan={2}
                            className="py-1.5 px-2 border border-slate-500 text-center font-bold"
                          >
                            Dues
                          </th>
                          <th
                            rowSpan={2}
                            className="py-2 px-2 border border-slate-500 text-right font-bold w-20"
                          >
                            Arrear
                          </th>
                          <th
                            rowSpan={2}
                            className="py-2 px-2 border border-slate-500 text-right font-bold w-24"
                          >
                            Current Demand
                          </th>
                          <th
                            rowSpan={2}
                            className="py-2 px-2 border border-slate-500 text-right font-bold w-24"
                          >
                            Total Demand
                          </th>
                          <th
                            rowSpan={2}
                            className="py-2 px-2 border border-slate-500 text-center font-bold w-24"
                          >
                            Collected
                          </th>
                        </tr>
                        <tr className="bg-[#132C50] text-white text-[10.5px]">
                          <th className="py-1 px-2 border border-slate-500 text-center font-bold whitespace-nowrap min-w-[54px]">
                            Curr
                          </th>
                          <th className="py-1 px-2 border border-slate-500 text-center font-bold whitespace-nowrap min-w-[54px]">
                            Coll
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {activeCenter.clients.length === 0 ? (
                          <tr>
                            <td
                              colSpan={12}
                              className="py-8 text-center text-slate-500 font-medium border border-slate-300"
                            >
                              No customers enrolled in {activeCenter.centerName} yet
                            </td>
                          </tr>
                        ) : (
                          activeCenter.clients.map((client) => (
                            <tr
                              key={client.customerId}
                              className="hover:bg-slate-50/70 transition-colors"
                            >
                              <td className="py-2 px-2 border border-slate-300 text-center font-manrope tabular-nums font-bold text-[#0B1F3A]">
                                {client.cid}
                              </td>
                              <td className="py-2 px-2.5 border border-slate-300 font-bold text-[#0B1F3A] uppercase leading-snug">
                                {client.spouseOrNomineeName
                                  ? `${client.clientName}/${client.spouseOrNomineeName}`
                                  : client.clientName}
                              </td>
                              <td className="py-2 px-2 border border-slate-300 text-center font-manrope tabular-nums text-slate-700 leading-tight">
                                <div>{client.primaryPhone}</div>
                                {client.secondaryPhone && (
                                  <div className="text-[10.5px] text-slate-500">
                                    {client.secondaryPhone}
                                  </div>
                                )}
                              </td>
                              <td className="py-2 px-2 border border-slate-300 text-center font-manrope tabular-nums text-slate-700">
                                {client.disbDate}
                              </td>
                              <td className="py-2 px-2 border border-slate-300 text-right font-manrope tabular-nums font-semibold text-slate-800">
                                {client.loanAmount.toLocaleString('en-IN')}
                              </td>
                              <td className="py-2 px-2 border border-slate-300 text-right font-manrope tabular-nums font-semibold text-slate-800">
                                {client.outstandingAmount.toLocaleString('en-IN')}
                              </td>
                              <td className="py-2 px-2 border border-slate-300 text-center font-manrope tabular-nums font-semibold text-slate-800 whitespace-nowrap">
                                {client.tenorWeeks > 0
                                  ? `${client.currentDueNo} / ${client.tenorWeeks}`
                                  : client.currentDueNo}
                              </td>
                              <td className="py-2 px-2 border border-slate-300 text-center font-manrope tabular-nums font-semibold text-slate-800 whitespace-nowrap">
                                {client.tenorWeeks > 0
                                  ? `${client.collectedDuesNo} / ${client.tenorWeeks}`
                                  : client.collectedDuesNo}
                              </td>
                              <td className="py-2 px-2 border border-slate-300 text-right font-manrope tabular-nums font-semibold text-slate-800">
                                {client.arrearAmount.toLocaleString('en-IN')}
                              </td>
                              <td className="py-2 px-2 border border-slate-300 text-right font-manrope tabular-nums font-bold text-[#0B1F3A]">
                                {client.currentDemand.toLocaleString('en-IN')}
                              </td>
                              <td className="py-2 px-2 border border-slate-300 text-right font-manrope tabular-nums font-bold text-[#0B1F3A]">
                                {client.totalDemand.toLocaleString('en-IN')}
                              </td>
                              {/* Blank writable cell for field officer collection entry */}
                              <td className="py-2 px-2 border border-slate-300 bg-white">&nbsp;</td>
                            </tr>
                          ))
                        )}
                      </tbody>
                      <tfoot>
                        <tr className="bg-slate-50 font-bold text-[#0B1F3A]">
                          <td colSpan={12} className="py-2 px-2.5 border border-slate-400">
                            Total Clients :{' '}
                            <span className="font-manrope tabular-nums">
                              {activeCenter.totals.clientCount}
                            </span>
                          </td>
                        </tr>
                        <tr className="bg-slate-100 font-bold text-[#0B1F3A]">
                          <td colSpan={4} className="py-2.5 px-2.5 border border-slate-400 text-right uppercase tracking-wide text-[11px]">
                            Grand Total
                          </td>
                          <td className="py-2.5 px-2 border border-slate-400 text-right font-manrope tabular-nums">
                            {activeCenter.totals.loanAmount.toLocaleString('en-IN')}
                          </td>
                          <td className="py-2.5 px-2 border border-slate-400 text-right font-manrope tabular-nums">
                            {activeCenter.totals.outstandingAmount.toLocaleString('en-IN')}
                          </td>
                          <td className="py-2.5 px-2 border border-slate-400 text-center">—</td>
                          <td className="py-2.5 px-2 border border-slate-400 text-center">—</td>
                          <td className="py-2.5 px-2 border border-slate-400 text-right font-manrope tabular-nums">
                            {activeCenter.totals.arrearAmount.toLocaleString('en-IN')}
                          </td>
                          <td className="py-2.5 px-2 border border-slate-400 text-right font-manrope tabular-nums">
                            {activeCenter.totals.currentDemand.toLocaleString('en-IN')}
                          </td>
                          <td className="py-2.5 px-2 border border-slate-400 text-right font-manrope tabular-nums">
                            {activeCenter.totals.totalDemand.toLocaleString('en-IN')}
                          </td>
                          <td className="py-2.5 px-2 border border-slate-400 bg-white">&nbsp;</td>
                        </tr>
                      </tfoot>
                    </table>
                  ) : (
                    /* CENTERWISE Consolidated Summary Table */
                    <table className="w-full text-[11.5px] border-collapse min-w-[880px]">
                      <thead>
                        <tr className="bg-[#0B1F3A] text-white">
                          <th className="py-2.5 px-2 border border-slate-500 text-center w-10">#</th>
                          <th className="py-2.5 px-2.5 border border-slate-500 text-left">
                            Center / Group Name
                          </th>
                          <th className="py-2.5 px-2.5 border border-slate-500 text-left">
                            RO / Officer
                          </th>
                          <th className="py-2.5 px-2 border border-slate-500 text-center">
                            Meeting Day
                          </th>
                          <th className="py-2.5 px-2 border border-slate-500 text-center">Time</th>
                          <th className="py-2.5 px-2 border border-slate-500 text-center">
                            Clients
                          </th>
                          <th className="py-2.5 px-2 border border-slate-500 text-right">
                            Loan Amt
                          </th>
                          <th className="py-2.5 px-2 border border-slate-500 text-right">
                            Outstanding
                          </th>
                          <th className="py-2.5 px-2 border border-slate-500 text-right">Arrear</th>
                          <th className="py-2.5 px-2 border border-slate-500 text-right">
                            Current Demand
                          </th>
                          <th className="py-2.5 px-2 border border-slate-500 text-right">
                            Total Demand
                          </th>
                          <th className="py-2.5 px-2 border border-slate-500 text-center w-24">
                            Collected
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {demandResult.centers.map((ctr, idx) => (
                          <tr key={ctr.id} className="hover:bg-slate-50/70">
                            <td className="py-2 px-2 border border-slate-300 text-center font-manrope tabular-nums">
                              {idx + 1}
                            </td>
                            <td className="py-2 px-2.5 border border-slate-300 font-bold text-[#0B1F3A] uppercase">
                              {ctr.groupCode} — {ctr.centerName}
                            </td>
                            <td className="py-2 px-2.5 border border-slate-300 font-semibold text-slate-700">
                              {ctr.roEmployeeId ? `${ctr.roEmployeeId} - ${ctr.roName}` : ctr.roName}
                            </td>
                            <td className="py-2 px-2 border border-slate-300 text-center font-semibold">
                              {ctr.meetingDay}
                            </td>
                            <td className="py-2 px-2 border border-slate-300 text-center font-manrope tabular-nums">
                              {ctr.meetingTime}
                            </td>
                            <td className="py-2 px-2 border border-slate-300 text-center font-manrope tabular-nums font-bold">
                              {ctr.totals.clientCount}
                            </td>
                            <td className="py-2 px-2 border border-slate-300 text-right font-manrope tabular-nums">
                              {ctr.totals.loanAmount.toLocaleString('en-IN')}
                            </td>
                            <td className="py-2 px-2 border border-slate-300 text-right font-manrope tabular-nums">
                              {ctr.totals.outstandingAmount.toLocaleString('en-IN')}
                            </td>
                            <td className="py-2 px-2 border border-slate-300 text-right font-manrope tabular-nums">
                              {ctr.totals.arrearAmount.toLocaleString('en-IN')}
                            </td>
                            <td className="py-2 px-2 border border-slate-300 text-right font-manrope tabular-nums font-bold">
                              {ctr.totals.currentDemand.toLocaleString('en-IN')}
                            </td>
                            <td className="py-2 px-2 border border-slate-300 text-right font-manrope tabular-nums font-bold">
                              {ctr.totals.totalDemand.toLocaleString('en-IN')}
                            </td>
                            <td className="py-2 px-2 border border-slate-300 bg-white">&nbsp;</td>
                          </tr>
                        ))}
                      </tbody>
                      <tfoot>
                        <tr className="bg-slate-100 font-bold text-[#0B1F3A]">
                          <td colSpan={5} className="py-2.5 px-2.5 border border-slate-400">
                            Total Centers : {demandResult.centers.length}
                          </td>
                          <td className="py-2.5 px-2 border border-slate-400 text-center font-manrope tabular-nums">
                            {demandResult.grandTotals.clientCount}
                          </td>
                          <td className="py-2.5 px-2 border border-slate-400 text-right font-manrope tabular-nums">
                            {demandResult.grandTotals.loanAmount.toLocaleString('en-IN')}
                          </td>
                          <td className="py-2.5 px-2 border border-slate-400 text-right font-manrope tabular-nums">
                            {demandResult.grandTotals.outstandingAmount.toLocaleString('en-IN')}
                          </td>
                          <td className="py-2.5 px-2 border border-slate-400 text-right font-manrope tabular-nums">
                            {demandResult.grandTotals.arrearAmount.toLocaleString('en-IN')}
                          </td>
                          <td className="py-2.5 px-2 border border-slate-400 text-right font-manrope tabular-nums">
                            {demandResult.grandTotals.currentDemand.toLocaleString('en-IN')}
                          </td>
                          <td className="py-2.5 px-2 border border-slate-400 text-right font-manrope tabular-nums">
                            {demandResult.grandTotals.totalDemand.toLocaleString('en-IN')}
                          </td>
                          <td className="py-2.5 px-2 border border-slate-400 bg-white">&nbsp;</td>
                        </tr>
                      </tfoot>
                    </table>
                  )}
                </div>

                {/* Bottom Block: Interactive Cash Denomination Grid (Left) + CL / RO / BM Signatures (Right) */}
                <div className="demand-denomination-block mt-6 grid grid-cols-1 lg:grid-cols-12 gap-6 items-end">
                  {/* Cash Denomination Table (Interactive Count -> Auto Amount/Total on screen, Blank on print) */}
                  <div className="lg:col-span-5 overflow-x-auto print:overflow-visible">
                    <table className="w-full text-xs border-collapse border border-slate-700">
                      <thead>
                        <tr className="bg-slate-100 text-[#0B1F3A]">
                          <th
                            colSpan={3}
                            className="py-1.5 px-2 border border-slate-500 text-center font-bold uppercase tracking-wider text-[11px]"
                          >
                            Denomination
                          </th>
                        </tr>
                        <tr className="bg-slate-50 text-slate-700 text-[10.5px]">
                          <th className="py-1 px-2 border border-slate-400 text-center font-bold w-24">
                            Notes / Coins
                          </th>
                          <th className="py-1 px-2 border border-slate-400 text-center font-bold w-24">
                            Count
                          </th>
                          <th className="py-1 px-2 border border-slate-400 text-right font-bold">
                            Amount (₹)
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {denominationComputed.rows.map((row) => (
                          <tr key={row.label} className={row.isTotal ? 'bg-slate-50' : ''}>
                            <td
                              className={`py-1.5 px-2.5 border border-slate-400 text-center w-24 ${
                                row.isTotal
                                  ? 'font-extrabold bg-slate-100 text-[#0B1F3A]'
                                  : 'font-bold text-slate-800'
                              }`}
                            >
                              {row.label}
                            </td>
                            <td className="py-1 px-2 border border-slate-400 text-center w-24">
                              {row.isTotal ? (
                                <span className="font-manrope tabular-nums font-extrabold text-[#0B1F3A] print:hidden">
                                  {row.count > 0 ? row.count : ''}
                                </span>
                              ) : (
                                <input
                                  type="number"
                                  min={0}
                                  step={1}
                                  inputMode="numeric"
                                  aria-label={`${row.label} count`}
                                  placeholder=""
                                  value={denominationCounts[row.label] ?? ''}
                                  onChange={(e) => {
                                    const val = e.target.value;
                                    setDenominationCounts((prev) => ({
                                      ...prev,
                                      [row.label]: val === '' ? '' : String(Math.max(0, parseInt(val, 10) || 0)),
                                    }));
                                  }}
                                  className="w-full text-center text-xs font-manrope tabular-nums font-semibold text-[#0B1F3A] bg-amber-50/40 border border-slate-200 rounded py-0.5 px-1 focus:outline-none focus:border-[#D4AF37] print:hidden"
                                />
                              )}
                              <span className="hidden print:inline">&nbsp;</span>
                            </td>
                            <td
                              className={`py-1.5 px-2.5 border border-slate-400 text-right font-manrope tabular-nums ${
                                row.isTotal ? 'font-extrabold bg-slate-100 text-[#0B1F3A]' : 'font-semibold text-slate-800'
                              }`}
                            >
                              <span className="print:hidden">
                                {row.isTotal
                                  ? (row.amount > 0 ? row.amount.toLocaleString('en-IN') : '')
                                  : row.amount > 0
                                    ? row.amount.toLocaleString('en-IN')
                                    : ''}
                              </span>
                              <span className="hidden print:inline">&nbsp;</span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  {/* Three Signature Blocks: CL Signature, RO Signature, BM Signature */}
                  <div className="lg:col-span-7 grid grid-cols-3 gap-4 sm:gap-8 pt-10 lg:pt-0 pb-1">
                    {[
                      { title: 'CL Signature', sub: 'Center Leader' },
                      { title: 'RO Signature', sub: 'Relationship Officer' },
                      { title: 'BM Signature', sub: 'Branch Manager' },
                    ].map((sig) => (
                      <div key={sig.title} className="text-center">
                        <div className="h-14 border-b border-slate-800 mb-2" />
                        <div className="text-xs font-bold text-[#0B1F3A]">{sig.title}</div>
                        <div className="text-[10px] text-slate-400">{sig.sub}</div>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Working Date Footer Strip */}
                <div className="mt-5 pt-3 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
                  <span>
                    <strong className="text-[#0B1F3A]">Current Working Date :</strong>{' '}
                    <span className="font-manrope tabular-nums">{formatDateDdMmYyyy(todayDateStr)}</span>
                  </span>
                  <span className="font-semibold text-slate-600">
                    Golden Leaf Finance Pvt. Ltd. • Official Field Demand Sheet
                  </span>
                </div>
              </div>
            </div>
          )}

          {/* ══════════════════════════════════════════════════════════ */}
          {/* 4. A4 LANDSCAPE PDF PREVIEW MODAL                          */}
          {/* ══════════════════════════════════════════════════════════ */}
          <AnimatePresence>
            {isPreviewOpen && previewBlobUrl && (
              <div
                className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 select-none print:hidden"
                role="dialog"
                aria-modal="true"
              >
                <motion.div
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.15 }}
                  onClick={handleClosePreview}
                  className="fixed inset-0 bg-black/70 backdrop-blur-xs cursor-pointer"
                />

                <motion.div
                  initial={{ opacity: 0, scale: 0.96 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.96 }}
                  transition={{ duration: 0.15 }}
                  onClick={(e) => e.stopPropagation()}
                  className="bg-white rounded-2xl shadow-2xl w-full max-w-6xl h-[88dvh] max-h-[92dvh] flex flex-col overflow-hidden border border-slate-200 relative z-10 select-text"
                >
                  <div className="bg-[#0B1F3A] px-3.5 sm:px-6 py-3 sm:py-4 flex flex-wrap items-center justify-between gap-2.5 border-b border-[#D4AF37]/30 text-white shrink-0">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-9 h-9 rounded-xl bg-white p-1 border border-[#D4AF37] flex items-center justify-center shrink-0">
                        <img
                          src={logoSrc}
                          alt="Golden Leaf Finance"
                          onError={handleLogoError}
                          className="w-full h-full object-contain"
                        />
                      </div>
                      <div className="min-w-0">
                        <h3 className="text-sm font-bold !text-white text-white uppercase tracking-wider truncate">
                          Demand Sheet PDF Preview (A4 Landscape)
                        </h3>
                        <p className="text-[11px] text-slate-300 truncate">
                          {activeBranch.name} • {activeSheetCenterLabel} • {formattedMeetingDate}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={handleDownloadPDF}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#D4AF37] hover:bg-[#c49f2f] text-[#0B1F3A] font-bold text-xs shadow-sm transition-all cursor-pointer"
                      >
                        <Download size={14} />
                        <span>Download PDF</span>
                      </button>
                      <button
                        type="button"
                        onClick={handleClosePreview}
                        className="p-2 rounded-xl bg-white/10 text-white hover:bg-white/20 transition-colors cursor-pointer"
                        title="Close preview"
                      >
                        <X size={18} />
                      </button>
                    </div>
                  </div>

                  <div className="flex-1 bg-slate-100 p-2 overflow-hidden">
                    <iframe
                      src={previewBlobUrl}
                      className="w-full h-full rounded-xl border border-slate-300 shadow-inner"
                      title="Golden Leaf Finance Demand Sheet Preview"
                    />
                  </div>
                </motion.div>
              </div>
            )}
          </AnimatePresence>

          {/* Page Footer (always shows Current Working Date: DD-MM-YYYY) */}
          <footer className="print:hidden pt-3 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
            <span className="font-semibold text-[#0B1F3A]">
              Current Working Date:{' '}
              <span className="font-manrope tabular-nums">{formatDateDdMmYyyy(todayDateStr)}</span>
            </span>
            <span>Golden Leaf Finance • Field Collections Demand Sheet</span>
          </footer>

          {/* Full-screen Loading... / Cancel Overlay when generating a center sheet */}
          {printingCenterId && (
            <div
              role="dialog"
              aria-modal="true"
              aria-label="Generating demand sheet"
              className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4 print:hidden"
            >
              <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl px-7 py-6 max-w-sm w-full text-center space-y-4">
                <Loader2 size={32} className="text-[#0B1F3A] animate-spin mx-auto" />
                <div className="space-y-1">
                  <p className="text-sm font-bold text-[#0B1F3A] uppercase tracking-wider">
                    Loading...
                  </p>
                  <p className="text-xs text-slate-500">
                    Generating client-wise demand sheet for the selected center.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleCancelPrintLoading}
                  className="px-5 py-2 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 font-bold text-xs uppercase tracking-wider transition-all cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}

          {/* Scoped A4 Print Rules: Repeating Table Header, No Row Splits, Denomination Kept Together */}
          <style>{`
            @media print {
              @page {
                size: A4 landscape;
                margin: 10mm;
              }
              .demand-sheet-table thead {
                display: table-header-group;
              }
              .demand-sheet-table tfoot {
                display: table-row-group;
              }
              .demand-sheet-table tr {
                break-inside: avoid;
                page-break-inside: avoid;
              }
              .demand-denomination-block {
                break-inside: avoid;
                page-break-inside: avoid;
              }
            }
          `}</style>
        </>
      )}
    </motion.div>
  );
};

export default PrintingPage;
