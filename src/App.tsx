import React, { Suspense, lazy, useCallback, useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUpRight,
  BellRing,
  BookOpen,
  Building2,
  CalendarClock,
  Camera,
  Car,
  ExternalLink,
  FileArchive,
  FileSpreadsheet,
  FolderKanban,
  Inbox,
  Landmark,
  LogOut,
  Package,
  Play,
  Plus,
  Scale,
  Search,
  Settings,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import {
  auth,
  consumePendingRedirectAuth,
  getStandaloneAuthUrl,
  isEmbeddedPreview,
  signInWithGoogle,
  signOutUser,
} from './lib/firebase';
import {
  createAuctionCase,
  createBusinessEntity,
  createDocumentWithBlob,
  createExportBatch,
  createLedgerEntry,
  deleteAllUserData,
  deleteAuctionCaseCascade,
  deleteBusinessEntity,
  deleteDocumentAndBlob,
  deleteLedgerEntry,
  fetchBlobsByIds,
  fetchDocumentBlob,
  saveUserProfile,
  subscribeAuctionCases,
  subscribeBusinesses,
  subscribeDocuments,
  subscribeExportBatches,
  subscribeLedgerEntries,
  subscribeUserProfile,
  updateAuctionCase,
  updateBusinessEntity,
  updateDocument,
  updateLedgerEntry,
} from './lib/firestoreRepo';
import type { CompressedImageResult } from './lib/koreanOcrParser';
import { buildVirtualDemoDataset } from './lib/demoDataset';
import {
  ASSET_TYPE_LABELS,
  buildSelfFilingSummary,
  BUSINESS_TYPE_LABELS,
  calculateBalanceDDay,
  calculateBidRatio,
  CASE_STATUS_LABELS,
  evaluateBookkeepingObligation,
  formatKRW,
  generateNextEvidenceCode,
  getCaseSaleType,
  SALE_TYPE_LABELS,
  TAX_TYPE_LABELS,
  todayISO,
  type BookkeepingModeChoice,
  type TransactionFlow,
} from './lib/taxBookkeepingEngine';
import { clearAccessToken, hasValidAccessToken, initGoogleAuth } from './services/googleAuth';
import {
  buildStandardEvidenceFilename,
  downloadDriveFileAsDataUrl,
  ensureArchiveRootFolder,
  ensureBusinessDriveFolder,
  formatBusinessFolderName,
  uploadEvidenceToDrive,
  uploadInboxPhotoToDrive,
  uploadTaxPackageToDrive,
} from './services/googleDrive';
import type {
  AuctionCase,
  AuctionDocument,
  BusinessEntity,
  DocumentBlob,
  ExportBatch,
  LedgerEntry,
  SaleType,
  UserProfile,
} from './types/domain';
import { GoogleAuthButton } from './components/GoogleAuthButton';
import { BusinessSelectorView } from './components/BusinessSelectorView';
import { ConfirmDriveModal, type DriveConfirmDetails } from './components/ConfirmDriveModal';
import { ConfirmModal, type ConfirmModalConfig } from './components/ConfirmModal';
import { HelpBotWidget } from './components/HelpBotWidget';
import { LandingView } from './components/LandingView';
import { MonthlyCashflowChart } from './components/MonthlyCashflowChart';
import { recordAppError } from './lib/errorTracker';
import {
  buildRealEstateTaxAlerts,
  calculateComprehensiveTaxPortfolio,
  calculatePropertyTaxPortfolio,
  evaluateJuneFirstHoldings,
} from './lib/realEstateTaxEngine';
import type { SmartCaptureSavePayload } from './components/SmartCaptureModal';
import type { LegalTab } from './components/LegalModal';
import type { ParsedStatementRow } from './lib/bankCardStatementImporter';

const CaseModal = lazy(() => import('./components/CaseModal').then((m) => ({ default: m.CaseModal })));
const CaseDetailView = lazy(() =>
  import('./components/CaseDetailView').then((m) => ({ default: m.CaseDetailView }))
);
const SmartCaptureModal = lazy(() =>
  import('./components/SmartCaptureModal').then((m) => ({ default: m.SmartCaptureModal }))
);
const StatementImportModal = lazy(() =>
  import('./components/StatementImportModal').then((m) => ({ default: m.StatementImportModal }))
);
const LedgerView = lazy(() => import('./components/LedgerView').then((m) => ({ default: m.LedgerView })));
const PropertyTaxView = lazy(() =>
  import('./components/PropertyTaxView').then((m) => ({ default: m.PropertyTaxView }))
);
const TaxExportView = lazy(() =>
  import('./components/TaxExportView').then((m) => ({ default: m.TaxExportView }))
);
const SettingsView = lazy(() =>
  import('./components/SettingsView').then((m) => ({ default: m.SettingsView }))
);
const InboxView = lazy(() => import('./components/InboxView').then((m) => ({ default: m.InboxView })));
const LegalModal = lazy(() => import('./components/LegalModal').then((m) => ({ default: m.LegalModal })));
const UserGuidePage = lazy(() =>
  import('./components/UserGuidePage').then((m) => ({ default: m.UserGuidePage }))
);

type NavTab = 'inbox' | 'cases' | 'ledger' | 'property_tax' | 'export' | 'settings' | 'guide';

const LAST_BIZ_KEY_PREFIX = 'auction_ledger_last_biz_';

function isGuidePathname(): boolean {
  try {
    return window.location.pathname === '/guide' || window.location.pathname === '/guide/';
  } catch {
    return false;
  }
}

function stripDemoParamFromUrl(): void {
  try {
    const url = new URL(window.location.href);
    if (url.searchParams.has('demo')) {
      url.searchParams.delete('demo');
      window.history.replaceState({}, '', url.pathname + url.search + url.hash);
    }
  } catch {
    // Ignore history restrictions
  }
}

export function App() {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [driveConnected, setDriveConnected] = useState(false);
  const [authNotice, setAuthNotice] = useState<{ message: string; showExternalLink?: boolean } | null>(null);

  const [publicGuideOpen, setPublicGuideOpen] = useState<boolean>(() => isGuidePathname());
  const [demoMode, setDemoMode] = useState(false);
  const [demoBlobs, setDemoBlobs] = useState<Record<string, DocumentBlob>>({});
  const [seedingDemo, setSeedingDemo] = useState(false);
  const [legalModal, setLegalModal] = useState<{ open: boolean; tab: LegalTab }>({
    open: false,
    tab: 'privacy',
  });

  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [businesses, setBusinesses] = useState<BusinessEntity[]>([]);
  const [businessesLoaded, setBusinessesLoaded] = useState(false);
  const [activeBusinessId, setActiveBusinessId] = useState<string | null>(null);

  const [allCases, setAllCases] = useState<AuctionCase[]>([]);
  const [allDocuments, setAllDocuments] = useState<AuctionDocument[]>([]);
  const [allEntries, setAllEntries] = useState<LedgerEntry[]>([]);
  const [allBatches, setAllBatches] = useState<ExportBatch[]>([]);

  const [activeTab, setActiveTab] = useState<NavTab>('cases');
  const [selectedCaseId, setSelectedCaseId] = useState<string | null>(null);
  const [saleTypeFilter, setSaleTypeFilter] = useState<'all' | SaleType>('all');
  const [caseKeyword, setCaseKeyword] = useState('');
  const [caseModalOpen, setCaseModalOpen] = useState(false);
  const [editingCase, setEditingCase] = useState<AuctionCase | null>(null);
  const [captureOpen, setCaptureOpen] = useState(false);
  const [statementImportOpen, setStatementImportOpen] = useState(false);
  const [captureDefaultCaseId, setCaptureDefaultCaseId] = useState<string | undefined>(undefined);
  const [captureInitialFlow, setCaptureInitialFlow] = useState<TransactionFlow>('expense');
  const [editingLedgerEntry, setEditingLedgerEntry] = useState<LedgerEntry | null>(null);
  const [captureInboxItem, setCaptureInboxItem] = useState<{
    docItem: AuctionDocument;
    dataUrl: string;
  } | null>(null);

  const [previewDoc, setPreviewDoc] = useState<{ title: string; dataUrl: string; driveUrl?: string } | null>(
    null
  );
  const [banner, setBanner] = useState<{ type: 'success' | 'danger' | 'info'; text: string } | null>(null);
  const [exportBusy, setExportBusy] = useState(false);

  // Mirror every danger alert banner into the HelpBot Error 119 tracker automatically
  useEffect(() => {
    if (banner?.type === 'danger' && banner.text) {
      recordAppError({
        source: 'banner',
        message: banner.text,
        tab: activeTab,
      });
    }
  }, [banner, activeTab]);

  // Explicit confirmation modal for mutating Google Drive operations
  const [pendingDriveAction, setPendingDriveAction] = useState<{
    details: DriveConfirmDetails;
    run: () => Promise<void>;
  } | null>(null);
  const [driveActionBusy, setDriveActionBusy] = useState(false);

  // In-app confirmation modal replacing browser window.confirm
  const [pendingConfirm, setPendingConfirm] = useState<{
    config: ConfirmModalConfig;
    run: () => Promise<void>;
  } | null>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);

  const resetAllWorkspaceState = useCallback(() => {
    setActiveBusinessId(null);
    setSelectedCaseId(null);
    setSaleTypeFilter('all');
    setCaseKeyword('');
    setCaseModalOpen(false);
    setEditingCase(null);
    setCaptureOpen(false);
    setStatementImportOpen(false);
    setCaptureInboxItem(null);
    setEditingLedgerEntry(null);
    setPreviewDoc(null);
    setPendingDriveAction(null);
    setPendingConfirm(null);
  }, []);

  const persistActiveBusiness = useCallback((uid: string | undefined, bizId: string | null) => {
    setActiveBusinessId(bizId);
    if (!uid) return;
    try {
      const key = `${LAST_BIZ_KEY_PREFIX}${uid}`;
      if (bizId) localStorage.setItem(key, bizId);
      else localStorage.removeItem(key);
    } catch {
      // Ignore storage quota / privacy mode errors
    }
  }, []);

  useEffect(() => {
    initGoogleAuth();
    consumePendingRedirectAuth().then((gotToken) => {
      if (gotToken) setDriveConnected(true);
    });

    let unsubProfile: (() => void) | null = null;
    let unsubBusinesses: (() => void) | null = null;
    let unsubCases: (() => void) | null = null;
    let unsubDocs: (() => void) | null = null;
    let unsubEntries: (() => void) | null = null;
    let unsubBatches: (() => void) | null = null;

    const cleanupSubs = () => {
      unsubProfile?.();
      unsubBusinesses?.();
      unsubCases?.();
      unsubDocs?.();
      unsubEntries?.();
      unsubBatches?.();
      unsubProfile =
        unsubBusinesses =
        unsubCases =
        unsubDocs =
        unsubEntries =
        unsubBatches =
          null;
    };

    const handleSubError = (err: Error) => {
      setBanner({ type: 'danger', text: err.message });
    };

    const unsubAuth = onAuthStateChanged(auth, (nextUser) => {
      cleanupSubs();
      resetAllWorkspaceState();
      setUser(nextUser);
      setAuthReady(true);

      if (!nextUser) {
        clearAccessToken();
        setDriveConnected(false);
        const params = new URLSearchParams(window.location.search);
        if (params.get('demo') === '1') {
          const demo = buildVirtualDemoDataset('demo-user');
          setDemoMode(true);
          setProfile(demo.profile);
          setBusinesses(demo.businesses);
          setBusinessesLoaded(true);
          const bizParam = params.get('biz');
          const matchedBiz = bizParam ? demo.businesses.find((b) => b.id === bizParam) : null;
          setActiveBusinessId(matchedBiz?.id || demo.businesses[0]?.id || null);
          setAllCases(demo.cases);
          setAllDocuments(demo.documents);
          setAllEntries(demo.entries);
          setAllBatches(demo.batches);
          setDemoBlobs(demo.blobs);
          const tabParam = params.get('tab');
          if (
            tabParam === 'inbox' ||
            tabParam === 'ledger' ||
            tabParam === 'property_tax' ||
            tabParam === 'export' ||
            tabParam === 'settings' ||
            tabParam === 'guide'
          ) {
            setActiveTab(tabParam);
          } else if (isGuidePathname()) {
            setActiveTab('guide');
          } else {
            setActiveTab('cases');
          }
          return;
        }
        setDemoMode(false);
        setDemoBlobs({});
        setProfile(null);
        setBusinesses([]);
        setBusinessesLoaded(false);
        setAllCases([]);
        setAllDocuments([]);
        setAllEntries([]);
        setAllBatches([]);
        return;
      }

      stripDemoParamFromUrl();
      setDemoMode(false);
      setDemoBlobs({});
      setBusinessesLoaded(false);
      setDriveConnected(hasValidAccessToken());
      const tabParam = new URLSearchParams(window.location.search).get('tab');
      if (
        tabParam === 'inbox' ||
        tabParam === 'ledger' ||
        tabParam === 'property_tax' ||
        tabParam === 'export' ||
        tabParam === 'settings' ||
        tabParam === 'guide'
      ) {
        setActiveTab(tabParam);
      } else if (isGuidePathname()) {
        setActiveTab('guide');
      }

      let restoredOnce = false;
      unsubProfile = subscribeUserProfile(nextUser.uid, setProfile, handleSubError);
      unsubBusinesses = subscribeBusinesses(
        nextUser.uid,
        (list) => {
          setBusinesses(list);
          setBusinessesLoaded(true);
          if (!restoredOnce) {
            restoredOnce = true;
            try {
              const savedId = localStorage.getItem(`${LAST_BIZ_KEY_PREFIX}${nextUser.uid}`);
              if (savedId && list.some((b) => b.id === savedId)) {
                setActiveBusinessId(savedId);
              }
            } catch {
              // Ignore localStorage access errors
            }
          }
        },
        (err) => {
          setBusinessesLoaded(true);
          handleSubError(err);
        }
      );
      unsubCases = subscribeAuctionCases(nextUser.uid, setAllCases, handleSubError);
      unsubDocs = subscribeDocuments(nextUser.uid, setAllDocuments, handleSubError);
      unsubEntries = subscribeLedgerEntries(nextUser.uid, setAllEntries, handleSubError);
      unsubBatches = subscribeExportBatches(nextUser.uid, setAllBatches, handleSubError);
    });

    return () => {
      cleanupSubs();
      unsubAuth();
    };
  }, [resetAllWorkspaceState]);

  // ESC key handler for preview image modal
  useEffect(() => {
    if (!previewDoc) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPreviewDoc(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [previewDoc]);

  const startDemoMode = () => {
    const demo = buildVirtualDemoDataset('demo-user');
    setDemoMode(true);
    setProfile(demo.profile);
    setBusinesses(demo.businesses);
    setBusinessesLoaded(true);
    setActiveBusinessId(demo.businesses[0]?.id || null);
    setAllCases(demo.cases);
    setAllDocuments(demo.documents);
    setAllEntries(demo.entries);
    setAllBatches(demo.batches);
    setDemoBlobs(demo.blobs);
    setActiveTab('cases');
    setSelectedCaseId(null);
    setSaleTypeFilter('all');
    setCaseKeyword('');
    setBanner({
      type: 'info',
      text: '가상 데이터 체험 모드가 시작되었습니다! [한빛부동산매매(개인 복식부기)], [김한빛 주택임대(면세 간편장부)], [(주)한빛자산개발(법인 · 8물건 · 110건+ 대용량)]을 전환하며 테스트해 보세요.',
    });
  };

  const exitDemoMode = () => {
    stripDemoParamFromUrl();
    resetAllWorkspaceState();
    setDemoMode(false);
    setDemoBlobs({});
    setProfile(null);
    setBusinesses([]);
    setBusinessesLoaded(false);
    setAllCases([]);
    setAllDocuments([]);
    setAllEntries([]);
    setAllBatches([]);
    setBanner(null);
  };

  const activeBusiness = useMemo(
    () => businesses.find((b) => b.id === activeBusinessId) || null,
    [businesses, activeBusinessId]
  );

  const primaryBusinessId = businesses[0]?.id;

  const cases = useMemo(() => {
    if (!activeBusiness) return [];
    return allCases.filter(
      (c) => c.businessId === activeBusiness.id || (!c.businessId && activeBusiness.id === primaryBusinessId)
    );
  }, [allCases, activeBusiness, primaryBusinessId]);

  const documents = useMemo(() => {
    if (!activeBusiness) return [];
    const caseIds = new Set(cases.map((c) => c.id));
    return allDocuments.filter(
      (d) =>
        d.businessId === activeBusiness.id ||
        (!d.businessId && (caseIds.has(d.caseId) || activeBusiness.id === primaryBusinessId))
    );
  }, [allDocuments, cases, activeBusiness, primaryBusinessId]);

  const entries = useMemo(() => {
    if (!activeBusiness) return [];
    const caseIds = new Set(cases.map((c) => c.id));
    return allEntries.filter(
      (e) =>
        e.businessId === activeBusiness.id ||
        (!e.businessId && (caseIds.has(e.caseId) || activeBusiness.id === primaryBusinessId))
    );
  }, [allEntries, cases, activeBusiness, primaryBusinessId]);

  const batches = useMemo(() => {
    if (!activeBusiness) return [];
    return allBatches.filter(
      (b) => b.businessId === activeBusiness.id || (!b.businessId && activeBusiness.id === primaryBusinessId)
    );
  }, [allBatches, activeBusiness, primaryBusinessId]);

  const activeTaxProfile: UserProfile | null = useMemo(() => {
    if (!activeBusiness) return profile;
    return {
      ownerId: activeBusiness.ownerId,
      businessType: activeBusiness.businessType,
      businessName: activeBusiness.businessName,
      ownerName: activeBusiness.ownerName,
      bizRegNo: activeBusiness.bizRegNo,
      driveRootFolderId: profile?.driveRootFolderId || '',
      accountingConfig: activeBusiness.accountingConfig,
      updatedAt: activeBusiness.updatedAt,
    };
  }, [activeBusiness, profile]);

  const ensureSignedIn = async (
    requestDriveScope = false,
    forceReconsent = false
  ): Promise<User | null> => {
    if (!forceReconsent && auth.currentUser && (!requestDriveScope || hasValidAccessToken())) {
      return auth.currentUser;
    }
    if (forceReconsent) {
      clearAccessToken();
      setDriveConnected(false);
    }
    setAuthNotice(null);
    const outcome = await signInWithGoogle({ requestDriveScope });
    if (outcome.user) {
      const hasDrive = outcome.driveConnected || hasValidAccessToken();
      setDriveConnected(hasDrive);
      if (outcome.driveScopeMissing && requestDriveScope) {
        setBanner({
          type: 'danger',
          text: 'Google 로그인은 되었지만 Google Drive 권한 체크박스(☑)가 선택되지 않았습니다. [Google Drive 연결 및 권한 허용]을 다시 누른 뒤 "Google Drive 파일 보기, 수정, 생성 및 삭제" 항목을 체크하고 [계속]을 눌러 주세요.',
        });
        return null;
      }
      return outcome.user;
    }
    setAuthNotice({
      message: outcome.errorMessage || 'Google 로그인을 완료해야 데이터를 저장할 수 있습니다.',
      showExternalLink: outcome.needsExternalBrowser || isEmbeddedPreview(),
    });
    return null;
  };

  const handleSignInClick = async (requestDriveScope = false, forceReconsent = false) => {
    const signed = await ensureSignedIn(requestDriveScope, forceReconsent);
    if (signed) {
      const hasDrive = hasValidAccessToken();
      setDriveConnected(hasDrive);
      setBanner({
        type: 'success',
        text: requestDriveScope
          ? 'Google 계정 및 Google Drive 권한이 정상 연결되었습니다.'
          : hasDrive
            ? `${signed.displayName || signed.email} 계정(Google Drive 포함)으로 로그인되었습니다.`
            : `${signed.displayName || signed.email} 계정으로 로그인되었습니다. (Drive 보관 시 설정에서 권한 허용 가능)`,
      });
    }
  };

  const handleSeedDemoToRealAccount = async () => {
    const current = await ensureSignedIn(false);
    if (!current || !activeBusiness) return;
    setSeedingDemo(true);
    try {
      const sample = buildVirtualDemoDataset(current.uid);
      const biz1Cases = sample.cases.filter((c) => c.businessId === 'demo-biz-1');
      const idMap = new Map<string, string>();
      for (const sc of biz1Cases) {
        const newCaseId = await createAuctionCase(current.uid, {
          businessId: activeBusiness.id,
          assetType: sc.assetType,
          caseNumber: sc.caseNumber,
          courtName: sc.courtName,
          title: sc.title,
          taxType: sc.taxType,
          winningBidAmount: sc.winningBidAmount,
          depositAmount: sc.depositAmount,
          bidDate: sc.bidDate,
          balanceDueDate: sc.balanceDueDate,
          status: sc.status,
          metadata: sc.metadata,
          checklist: sc.checklist,
        });
        idMap.set(sc.id, newCaseId);
      }

      const workingEntries = [...entries];
      const biz1Entries = sample.entries.filter((e) => e.businessId === 'demo-biz-1');
      for (const se of biz1Entries) {
        const mappedCaseId = idMap.get(se.caseId);
        if (!mappedCaseId) continue;
        const freshEvCode = generateNextEvidenceCode(workingEntries, se.transactionDate);
        const payload = {
          businessId: activeBusiness.id,
          caseId: mappedCaseId,
          evidenceCode: freshEvCode,
          transactionDate: se.transactionDate,
          ledgerSection: se.ledgerSection,
          auctionCategory: se.auctionCategory,
          description: se.description,
          counterpartyName: se.counterpartyName,
          counterpartyBizNo: se.counterpartyBizNo,
          supplyAmount: se.supplyAmount,
          vatAmount: se.vatAmount,
          totalAmount: se.totalAmount,
          paymentMethod: se.paymentMethod,
          evidenceType: se.evidenceType,
          isVatDeductible: se.isVatDeductible,
          expenditureNature: se.expenditureNature,
          warningFlags: se.warningFlags,
          isVerified: se.isVerified,
          memo: se.memo,
        };
        await createLedgerEntry(current.uid, payload);
        workingEntries.push({
          id: `tmp-${freshEvCode}`,
          ownerId: current.uid,
          ...payload,
          createdAt: '',
          updatedAt: '',
        });
      }
      setBanner({
        type: 'success',
        text: `[${activeBusiness.businessName}]에 경매·공매·일반매매 샘플 물건 3건과 수입·지출 장부 ${biz1Entries.length}건이 등록되었습니다!`,
      });
    } catch (err) {
      setBanner({
        type: 'danger',
        text: err instanceof Error ? err.message : '샘플 데이터 생성 중 오류가 발생했습니다.',
      });
    } finally {
      setSeedingDemo(false);
    }
  };

  const handleCreateBusiness = async (
    data: Omit<BusinessEntity, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>,
    createDriveFolderNow: boolean
  ) => {
    if (demoMode) {
      const nowIso = new Date().toISOString();
      const newBiz: BusinessEntity = {
        id: `demo-biz-${Date.now()}`,
        ownerId: 'demo-user',
        ...data,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      setBusinesses((prev) => [newBiz, ...prev]);
      setActiveBusinessId(newBiz.id);
      setActiveTab('cases');
      setSelectedCaseId(null);
      setBanner({
        type: 'success',
        text: `[${data.businessName}] 체험 사업자가 생성되어 로그인되었습니다.`,
      });
      return;
    }

    const current = await ensureSignedIn(createDriveFolderNow);
    if (!current) throw new Error('Google 로그인 후 사업자를 등록할 수 있습니다.');

    const newId = await createBusinessEntity(current.uid, data);
    if (!profile) {
      await saveUserProfile(current.uid, {
        businessType: data.businessType,
        businessName: data.businessName,
        ownerName: data.ownerName,
        bizRegNo: data.bizRegNo,
        driveRootFolderId: '',
      });
    }

    const tempBiz: BusinessEntity = {
      id: newId,
      ownerId: current.uid,
      ...data,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    persistActiveBusiness(current.uid, newId);
    setActiveTab('cases');
    setSelectedCaseId(null);

    if (createDriveFolderNow) {
      const folderLabel = formatBusinessFolderName(tempBiz);
      setPendingDriveAction({
        details: {
          actionLabel: '새 사업자 전용 Google Drive 폴더 생성',
          targetDescription: `/부동산장부_아카이브/${folderLabel}`,
          itemCount: 1,
          detailNote: '이 사업자의 모든 물건 증빙과 세무사 전달 패키지가 이 폴더에 분리 보관됩니다.',
        },
        run: async () => {
          const rootId = await ensureArchiveRootFolder(profile?.driveRootFolderId);
          const bizFolderId = await ensureBusinessDriveFolder(rootId, tempBiz);
          if (!profile?.driveRootFolderId) {
            await saveUserProfile(current.uid, {
              businessType: data.businessType,
              businessName: data.businessName,
              ownerName: data.ownerName,
              bizRegNo: data.bizRegNo,
              driveRootFolderId: rootId,
            });
          }
          await updateBusinessEntity(newId, { driveFolderId: bizFolderId });
          setBanner({
            type: 'success',
            text: `[${data.businessName}] 사업자 등록 및 Google Drive 전용 폴더 생성이 완료되었습니다.`,
          });
        },
      });
    } else {
      setBanner({
        type: 'success',
        text: `[${data.businessName}] 사업자로 로그인되었습니다.`,
      });
    }
  };

  const handleCreateDriveFolderForActiveBusiness = async () => {
    if (!activeBusiness) return;
    if (demoMode) {
      setBanner({
        type: 'info',
        text: '체험 모드에서는 Google Drive 연동이 비활성화됩니다. Google 계정으로 로그인하면 사업자별 전용 Drive 폴더를 자동 생성할 수 있습니다.',
      });
      return;
    }
    const current = await ensureSignedIn(true);
    if (!current) return;
    const folderLabel = formatBusinessFolderName(activeBusiness);
    setPendingDriveAction({
      details: {
        actionLabel: '사업자 전용 Google Drive 폴더 생성 / 연결',
        targetDescription: `/부동산장부_아카이브/${folderLabel}`,
        itemCount: 1,
        detailNote: '확인 시 내 Google Drive에 이 사업자 전용 폴더가 생성(또는 기존 폴더 연결)됩니다.',
      },
      run: async () => {
        const rootId = await ensureArchiveRootFolder(profile?.driveRootFolderId);
        const bizFolderId = await ensureBusinessDriveFolder(rootId, activeBusiness);
        if (!profile?.driveRootFolderId) {
          await saveUserProfile(current.uid, {
            businessType: activeBusiness.businessType,
            businessName: activeBusiness.businessName,
            ownerName: activeBusiness.ownerName,
            bizRegNo: activeBusiness.bizRegNo,
            driveRootFolderId: rootId,
          });
        }
        await updateBusinessEntity(activeBusiness.id, { driveFolderId: bizFolderId });
        setBanner({
          type: 'success',
          text: `Google Drive에 [${folderLabel}] 전용 폴더가 연결되었습니다.`,
        });
      },
    });
  };

  const handleDeleteBusiness = async (b: BusinessEntity) => {
    setPendingConfirm({
      config: {
        title: '사업자 삭제',
        message: `[${b.businessName}] 사업자를 삭제할까요?\n삭제된 사업자는 복구할 수 없습니다.`,
        confirmLabel: '사업자 삭제',
        destructive: true,
      },
      run: async () => {
        if (demoMode) {
          setBusinesses((prev) => prev.filter((x) => x.id !== b.id));
          if (activeBusinessId === b.id) setActiveBusinessId(null);
          setBanner({ type: 'info', text: `[${b.businessName}] 체험 사업자가 삭제되었습니다.` });
          return;
        }
        await deleteBusinessEntity(b.id);
        if (activeBusinessId === b.id) persistActiveBusiness(user?.uid, null);
        setBanner({ type: 'info', text: `[${b.businessName}] 사업자가 삭제되었습니다.` });
      },
    });
  };

  const handleDeleteAllUserData = () => {
    if (demoMode) {
      exitDemoMode();
      return;
    }
    if (!user) return;
    setPendingConfirm({
      config: {
        title: '계정 내 모든 저장 데이터 완전 삭제',
        message:
          '등록된 모든 사업자, 물건, 세무장부 내역, 업로드된 증빙 사진 및 내보내기 이력이 즉시 영구 삭제되며 자동으로 로그아웃됩니다.\n(Google Drive에 직접 백업된 파일은 본인 드라이브에 유지됩니다.)\n\n정말로 모든 데이터를 삭제하시겠습니까?',
        confirmLabel: '전체 데이터 영구 삭제',
        destructive: true,
      },
      run: async () => {
        const uid = user.uid;
        const count = await deleteAllUserData(uid);
        try {
          localStorage.removeItem(`${LAST_BIZ_KEY_PREFIX}${uid}`);
        } catch {
          // Ignore storage error
        }
        await signOutUser();
        setBanner({
          type: 'info',
          text: `계정 내 저장 데이터 ${count}건이 완전히 삭제되었으며 안전하게 로그아웃되었습니다.`,
        });
      },
    });
  };

  const handleSaveCase = async (
    payload: Omit<AuctionCase, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>
  ) => {
    if (!activeBusiness) throw new Error('먼저 로그인할 사업자를 선택해 주세요.');
    const scopedPayload = {
      ...payload,
      businessId: activeBusiness.id,
    };

    if (demoMode) {
      const nowIso = new Date().toISOString();
      if (editingCase) {
        setAllCases((prev) =>
          prev.map((c) => (c.id === editingCase.id ? { ...c, ...scopedPayload, updatedAt: nowIso } : c))
        );
        setBanner({ type: 'success', text: `[${payload.caseNumber}] 물건 정보가 수정되었습니다.` });
      } else {
        const newId = `demo-case-${Date.now()}`;
        const created: AuctionCase = {
          id: newId,
          ownerId: 'demo-user',
          ...scopedPayload,
          createdAt: nowIso,
          updatedAt: nowIso,
        };
        setAllCases((prev) => [created, ...prev]);
        setSelectedCaseId(newId);
        setBanner({
          type: 'success',
          text: `[${activeBusiness.businessName}]에 [${payload.caseNumber}] 물건이 등록되었습니다.`,
        });
      }
      setEditingCase(null);
      return;
    }

    const current = await ensureSignedIn(false);
    if (!current) throw new Error('Google 로그인 후 물건을 저장할 수 있습니다.');

    if (editingCase) {
      await updateAuctionCase(editingCase.id, scopedPayload);
      setBanner({ type: 'success', text: `[${payload.caseNumber}] 물건 정보가 수정되었습니다.` });
    } else {
      const id = await createAuctionCase(current.uid, scopedPayload);
      setSelectedCaseId(id);
      setBanner({
        type: 'success',
        text: `[${activeBusiness.businessName}]에 [${payload.caseNumber}] 물건이 등록되었습니다.`,
      });
    }
    setEditingCase(null);
  };

  const handleDeleteCase = async (c: AuctionCase) => {
    const linkedEntries = entries.filter((e) => e.caseId === c.id).length;
    const linkedDocs = documents.filter((d) => d.caseId === c.id).length;
    setPendingConfirm({
      config: {
        title: '물건 및 연결 데이터 삭제',
        message: `[${c.caseNumber}] ${c.title} 물건을 삭제할까요?\n연결된 세무장부 ${linkedEntries}건과 증빙 서류 ${linkedDocs}건도 함께 삭제됩니다.`,
        confirmLabel: '물건 영구 삭제',
        destructive: true,
      },
      run: async () => {
        if (demoMode) {
          setAllCases((prev) => prev.filter((x) => x.id !== c.id));
          setAllEntries((prev) => prev.filter((e) => e.caseId !== c.id));
          setAllDocuments((prev) => prev.filter((d) => d.caseId !== c.id));
          setDemoBlobs((prev) => {
            const next = { ...prev };
            for (const key of Object.keys(next)) {
              if (next[key].caseId === c.id) delete next[key];
            }
            return next;
          });
          if (selectedCaseId === c.id) setSelectedCaseId(null);
          setBanner({ type: 'info', text: '물건 및 연결된 장부·증빙이 삭제되었습니다.' });
          return;
        }
        const current = await ensureSignedIn(false);
        if (!current) return;
        await deleteAuctionCaseCascade(current.uid, c.id);
        if (selectedCaseId === c.id) setSelectedCaseId(null);
        setBanner({ type: 'info', text: '물건 및 연결된 장부·증빙이 일괄 삭제되었습니다.' });
      },
    });
  };

  const runQuickPostAcquisition = async (c: AuctionCase) => {
    if (!activeBusiness) return;
    if (!demoMode) {
      const current = await ensureSignedIn(false);
      if (!current) return;
    }

    const saleType = getCaseSaleType(c);
    const isGeneralSale = saleType === 'general_sale';
    const defaultParty =
      c.courtName ||
      (isGeneralSale ? '매도인 / 중개업소' : saleType === 'public_sale' ? '온비드(캠코)' : '관할법원');
    const payMethod = isGeneralSale ? 'transfer' : 'court';
    const evType = isGeneralSale ? 'transfer_agreement' : 'tax_notice';

    const deposit = Math.min(c.depositAmount || 0, c.winningBidAmount);
    const balance = Math.max(0, c.winningBidAmount - deposit);
    const workingEntries = [...entries];
    let createdCount = 0;
    const ownerUid = demoMode ? 'demo-user' : auth.currentUser?.uid || '';

    const persistEntry = async (
      entryData: Omit<LedgerEntry, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>
    ) => {
      if (demoMode) {
        const nowIso = new Date().toISOString();
        const created: LedgerEntry = {
          id: `demo-ent-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          ownerId: 'demo-user',
          ...entryData,
          createdAt: nowIso,
          updatedAt: nowIso,
        };
        setAllEntries((prev) => [created, ...prev]);
      } else {
        await createLedgerEntry(ownerUid, entryData);
      }
    };

    try {
      if (deposit > 0) {
        const txDate = c.bidDate || todayISO();
        const evCode = generateNextEvidenceCode(workingEntries, txDate);
        const depPayload: Omit<LedgerEntry, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'> = {
          businessId: activeBusiness.id,
          caseId: c.id,
          evidenceCode: evCode,
          transactionDate: txDate,
          ledgerSection: 'fixed_asset',
          auctionCategory: '낙찰가/잔금',
          description: isGeneralSale
            ? `[${c.caseNumber}] 매매 계약금 지급`
            : `[${c.caseNumber}] 입찰보증금 납부`,
          counterpartyName: defaultParty,
          counterpartyBizNo: '',
          supplyAmount: deposit,
          vatAmount: 0,
          totalAmount: deposit,
          paymentMethod: payMethod,
          evidenceType: evType,
          isVatDeductible: false,
          expenditureNature: 'acquisition',
          warningFlags: [],
          isVerified: true,
          memo: isGeneralSale
            ? '물건 기본정보에서 원클릭 자동 기장됨 (계약금)'
            : '물건 기본정보에서 원클릭 자동 기장됨 (입찰보증금)',
        };
        await persistEntry(depPayload);
        workingEntries.push({
          id: 'tmp-dep',
          ownerId: ownerUid,
          ...depPayload,
          createdAt: '',
          updatedAt: '',
        });
        createdCount++;
      }

      if (balance > 0) {
        const txDate = c.balanceDueDate || todayISO();
        const evCode = generateNextEvidenceCode(workingEntries, txDate);
        await persistEntry({
          businessId: activeBusiness.id,
          caseId: c.id,
          evidenceCode: evCode,
          transactionDate: txDate,
          ledgerSection: 'fixed_asset',
          auctionCategory: '낙찰가/잔금',
          description: isGeneralSale
            ? deposit > 0
              ? `[${c.caseNumber}] 매매 잔금 지급`
              : `[${c.caseNumber}] 매매대금 전액 지급`
            : deposit > 0
              ? `[${c.caseNumber}] 경락잔금 납부`
              : `[${c.caseNumber}] 낙찰대금 전액 납부`,
          counterpartyName: defaultParty,
          counterpartyBizNo: '',
          supplyAmount: balance,
          vatAmount: 0,
          totalAmount: balance,
          paymentMethod: payMethod,
          evidenceType: evType,
          isVatDeductible: false,
          expenditureNature: 'acquisition',
          warningFlags: [],
          isVerified: true,
          memo: isGeneralSale
            ? deposit > 0
              ? '물건 기본정보에서 원클릭 자동 기장됨 (매매잔금)'
              : '물건 기본정보에서 원클릭 자동 기장됨 (매매가)'
            : deposit > 0
              ? '물건 기본정보에서 원클릭 자동 기장됨 (잔금)'
              : '물건 기본정보에서 원클릭 자동 기장됨 (낙찰가)',
        });
        createdCount++;
      }

      if (c.status === 'won') {
        if (demoMode) {
          setAllCases((prev) => prev.map((x) => (x.id === c.id ? { ...x, status: 'balance_paid' } : x)));
        } else {
          await updateAuctionCase(c.id, { status: 'balance_paid' });
        }
      }

      setBanner({
        type: 'success',
        text:
          createdCount === 2
            ? `${isGeneralSale ? '계약금' : '입찰보증금'}(${formatKRW(deposit)})과 잔금(${formatKRW(balance)})이 고정자산(취득원가)으로 자동 기장되었습니다.`
            : `${isGeneralSale ? '매매가' : '낙찰가'}(${formatKRW(c.winningBidAmount)})가 고정자산(취득원가)으로 자동 기장되었습니다.`,
      });
    } catch (err) {
      setBanner({
        type: 'danger',
        text: err instanceof Error ? err.message : '취득원가 자동 기장 중 오류가 발생했습니다.',
      });
    }
  };

  const handleQuickPostAcquisition = async (c: AuctionCase) => {
    if (!activeBusiness) return;
    if (c.winningBidAmount <= 0) {
      setBanner({ type: 'info', text: '취득가가 0원입니다. 기본정보 수정에서 금액을 먼저 입력해 주세요.' });
      return;
    }
    const existingBidEntries = entries.filter(
      (e) => e.caseId === c.id && e.auctionCategory === '낙찰가/잔금'
    );
    if (existingBidEntries.length > 0) {
      setPendingConfirm({
        config: {
          title: '중복 기장 확인',
          message: `이미 이 물건에 '낙찰가/잔금' 항목이 ${existingBidEntries.length}건 기장되어 있습니다.\n추가로 기장할까요?`,
          confirmLabel: '추가 기장',
        },
        run: () => runQuickPostAcquisition(c),
      });
      return;
    }
    await runQuickPostAcquisition(c);
  };

  const handleToggleChecklist = async (c: AuctionCase, itemId: string) => {
    const updated = c.checklist.map((item) =>
      item.id === itemId ? { ...item, done: !item.done } : item
    );
    if (demoMode) {
      setAllCases((prev) => prev.map((x) => (x.id === c.id ? { ...x, checklist: updated } : x)));
      return;
    }
    try {
      await updateAuctionCase(c.id, { checklist: updated });
    } catch (err) {
      setBanner({ type: 'danger', text: err instanceof Error ? err.message : '체크리스트 저장 오류' });
    }
  };

  const handleQuickUploadBatch = async (params: {
    caseId: string;
    memo: string;
    photos: Array<{ filename: string; compressed: CompressedImageResult }>;
  }) => {
    if (!activeBusiness) {
      throw new Error('사업자 선택 후 전송할 수 있습니다.');
    }
    if (demoMode) {
      const nowIso = new Date().toISOString();
      const addedDocs: AuctionDocument[] = [];
      const addedBlobs: Record<string, DocumentBlob> = {};
      for (const photo of params.photos) {
        const docId = `demo-doc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
        const blobId = `demo-blob-${docId}`;
        addedDocs.push({
          id: docId,
          ownerId: 'demo-user',
          businessId: activeBusiness.id,
          caseId: params.caseId || 'inbox',
          docCategory: 'etc',
          originalFilename: photo.filename,
          mimeType: photo.compressed.mimeType,
          ocrStatus: 'pending',
          ocrConfidence: 0,
          ocrSummary: params.memo || '',
          blobId,
          createdAt: nowIso,
        });
        addedBlobs[blobId] = {
          id: blobId,
          ownerId: 'demo-user',
          documentId: docId,
          caseId: params.caseId || 'inbox',
          dataUrl: photo.compressed.dataUrl,
          mimeType: photo.compressed.mimeType,
          byteSize: photo.compressed.byteSize,
          createdAt: nowIso,
        };
      }
      setDemoBlobs((prev) => ({ ...prev, ...addedBlobs }));
      setAllDocuments((prev) => [...addedDocs, ...prev]);
      return;
    }

    // Signed-in mode: NEVER store receipt image bytes in site DB — upload directly to user's own Google Drive!
    const current = await ensureSignedIn(true);
    if (!current) {
      throw new Error('Google 로그인 및 본인 Google Drive 연결 후 사진을 전송할 수 있습니다.');
    }

    let nextRootId = profile?.driveRootFolderId;
    let nextBizFolderId = activeBusiness.driveFolderId;

    for (const photo of params.photos) {
      const uploaded = await uploadInboxPhotoToDrive({
        rootFolderId: nextRootId,
        business: activeBusiness,
        filename: photo.filename,
        fileBlob: photo.compressed.blob,
        mimeType: photo.compressed.mimeType,
      });
      nextRootId = uploaded.rootFolderId;
      nextBizFolderId = uploaded.businessFolderId;

      // Save ONLY metadata (driveFileId + driveWebUrl) — zero image bytes in Firestore!
      await createDocumentWithBlob({
        uid: current.uid,
        docData: {
          businessId: activeBusiness.id,
          caseId: params.caseId || 'inbox',
          docCategory: 'etc',
          originalFilename: photo.filename,
          mimeType: photo.compressed.mimeType,
          driveFileId: uploaded.file.id,
          driveWebUrl: uploaded.file.webViewLink,
          ocrStatus: 'pending',
          ocrConfidence: 0,
          ocrSummary: params.memo || '',
        },
      });
    }

    if (nextRootId && !profile?.driveRootFolderId) {
      await saveUserProfile(current.uid, {
        businessType: activeBusiness.businessType,
        businessName: activeBusiness.businessName,
        ownerName: activeBusiness.ownerName || user?.displayName || '',
        bizRegNo: activeBusiness.bizRegNo || '',
        driveRootFolderId: nextRootId,
      });
    }
    if (nextBizFolderId && !activeBusiness.driveFolderId) {
      await updateBusinessEntity(activeBusiness.id, { driveFolderId: nextBizFolderId });
    }
  };

  const commitCaptureSave = async (
    uid: string,
    business: BusinessEntity,
    payload: SmartCaptureSavePayload,
    driveResult?: {
      rootFolderId: string;
      businessFolderId: string;
      caseFolderId: string;
      fileId: string;
      webViewLink: string;
    }
  ) => {
    if (driveResult) {
      if (!profile?.driveRootFolderId) {
        await saveUserProfile(uid, {
          businessType: business.businessType,
          businessName: business.businessName,
          ownerName: business.ownerName || user?.displayName || '',
          bizRegNo: business.bizRegNo || '',
          driveRootFolderId: driveResult.rootFolderId,
        });
      }
      if (!business.driveFolderId) {
        await updateBusinessEntity(business.id, { driveFolderId: driveResult.businessFolderId });
      }
      const targetCase = cases.find((c) => c.id === payload.caseId);
      if (targetCase && !targetCase.driveFolderId) {
        await updateAuctionCase(targetCase.id, { driveFolderId: driveResult.caseFolderId });
      }
    }

    let documentId: string | undefined = payload.existingDocumentId;
    if (payload.existingDocumentId) {
      const existingDoc = allDocuments.find((d) => d.id === payload.existingDocumentId);
      await updateDocument(payload.existingDocumentId, {
        caseId: payload.caseId,
        docCategory: payload.docCategory,
        driveFileId: driveResult?.fileId || existingDoc?.driveFileId || '',
        driveWebUrl: driveResult?.webViewLink || existingDoc?.driveWebUrl || '',
        ocrStatus: payload.ocrStatus,
        ocrConfidence: payload.ocrConfidence,
        ocrSummary: payload.ocrSummary,
      });
    } else if (payload.compressedImage) {
      // Zero image bytes stored in Firestore DB — only metadata + user's Google Drive file reference!
      const createdDoc = await createDocumentWithBlob({
        uid,
        docData: {
          businessId: business.id,
          caseId: payload.caseId,
          docCategory: payload.docCategory,
          originalFilename: payload.originalFilename,
          mimeType: payload.compressedImage.mimeType,
          driveFileId: driveResult?.fileId || '',
          driveWebUrl: driveResult?.webViewLink || '',
          ocrStatus: payload.ocrStatus,
          ocrConfidence: payload.ocrConfidence,
          ocrSummary: payload.ocrSummary,
        },
      });
      documentId = createdDoc.documentId;
    }

    if (payload.saveToLedger) {
      const existingDoc = payload.existingDocumentId
        ? allDocuments.find((d) => d.id === payload.existingDocumentId)
        : undefined;
      await createLedgerEntry(uid, {
        ...payload.ledgerData,
        businessId: business.id,
        caseId: payload.caseId,
        documentId,
        driveWebUrl: driveResult?.webViewLink || existingDoc?.driveWebUrl || '',
      });
    }

    setCaptureInboxItem(null);
    setBanner({
      type: 'success',
      text: driveResult
        ? `증빙(${payload.ledgerData.evidenceCode})이 [${business.businessName}] 세무장부에 기장되었고, 영수증 원본은 본인 Google Drive 전용 폴더에만 안전하게 보관되었습니다.`
        : payload.saveToLedger
          ? `증빙(${payload.ledgerData.evidenceCode})이 [${business.businessName}] 세무장부에 기장되었습니다. (영수증 이미지는 사이트 서버에 저장하지 않음)`
          : '서류 메타데이터가 저장되었습니다.',
    });
  };

  const handleLoadBlob = useCallback(
    async (blobId: string): Promise<DocumentBlob | null> => {
      if (demoMode) {
        return demoBlobs[blobId] || null;
      }
      return fetchDocumentBlob(blobId);
    },
    [demoMode, demoBlobs]
  );

  const handleLoadDocumentImage = useCallback(
    async (docItem: AuctionDocument, interactive = true): Promise<string | null> => {
      if (demoMode) {
        return docItem.blobId ? demoBlobs[docItem.blobId]?.dataUrl || null : null;
      }
      if (docItem.driveFileId) {
        return downloadDriveFileAsDataUrl(docItem.driveFileId, docItem.mimeType || 'image/jpeg', interactive);
      }
      // Backward-compatible fallback for legacy documents created before Drive-only policy
      if (docItem.blobId) {
        const blob = await fetchDocumentBlob(docItem.blobId);
        return blob?.dataUrl || null;
      }
      return null;
    },
    [demoMode, demoBlobs]
  );

  const handleToggleVerified = async (entry: LedgerEntry) => {
    if (demoMode) {
      setAllEntries((prev) =>
        prev.map((e) => (e.id === entry.id ? { ...e, isVerified: !e.isVerified } : e))
      );
      return;
    }
    try {
      await updateLedgerEntry(entry.id, { isVerified: !entry.isVerified });
    } catch (err) {
      setBanner({ type: 'danger', text: err instanceof Error ? err.message : '검수 상태 변경 오류' });
    }
  };

  const handleDeleteEntry = async (entryId: string) => {
    const target = entries.find((e) => e.id === entryId);
    setPendingConfirm({
      config: {
        title: '세무장부 항목 삭제',
        message: target
          ? `[${target.evidenceCode}] ${target.description} (${formatKRW(target.totalAmount)}) 항목을 삭제할까요?`
          : '선택한 세무장부 항목을 삭제할까요?',
        confirmLabel: '항목 삭제',
        destructive: true,
      },
      run: async () => {
        if (demoMode) {
          setAllEntries((prev) => prev.filter((e) => e.id !== entryId));
          setBanner({ type: 'info', text: '장부 항목이 삭제되었습니다.' });
          return;
        }
        await deleteLedgerEntry(entryId);
        setBanner({ type: 'info', text: '장부 항목이 삭제되었습니다.' });
      },
    });
  };

  const handleDeleteDocument = async (docItem: AuctionDocument) => {
    setPendingConfirm({
      config: {
        title: '증빙 서류 삭제',
        message: `[${docItem.originalFilename}] 증빙 사진을 삭제할까요?`,
        confirmLabel: '서류 삭제',
        destructive: true,
      },
      run: async () => {
        if (demoMode) {
          setAllDocuments((prev) => prev.filter((d) => d.id !== docItem.id));
          if (docItem.blobId) {
            setDemoBlobs((prev) => {
              const next = { ...prev };
              delete next[docItem.blobId!];
              return next;
            });
          }
          setBanner({ type: 'info', text: '증빙 서류가 삭제되었습니다.' });
          return;
        }
        await deleteDocumentAndBlob(docItem);
        setBanner({ type: 'info', text: '증빙 서류가 삭제되었습니다.' });
      },
    });
  };

  const handleSaveBusinessSettings = async (
    data: Partial<Omit<BusinessEntity, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>>
  ) => {
    if (!activeBusiness) return;
    if (demoMode) {
      const nowIso = new Date().toISOString();
      setBusinesses((prev) =>
        prev.map((b) => (b.id === activeBusiness.id ? { ...b, ...data, updatedAt: nowIso } : b))
      );
      return;
    }
    try {
      await updateBusinessEntity(activeBusiness.id, data);
    } catch (err) {
      setBanner({ type: 'danger', text: err instanceof Error ? err.message : '사업자 정보 저장 오류' });
      throw err;
    }
  };

  const handleSaveCapture = async (payload: SmartCaptureSavePayload) => {
    if (!activeBusiness) throw new Error('사업자 선택 후 저장할 수 있습니다.');

    if (demoMode) {
      const nowIso = new Date().toISOString();
      if (payload.editingEntryId) {
        setAllEntries((prev) =>
          prev.map((e) =>
            e.id === payload.editingEntryId ? { ...e, ...payload.ledgerData, updatedAt: nowIso } : e
          )
        );
        setEditingLedgerEntry(null);
        setBanner({
          type: 'success',
          text: `장부 항목(${payload.ledgerData.evidenceCode})이 수정되었습니다.`,
        });
        return;
      }

      let documentId = payload.existingDocumentId;
      if (payload.existingDocumentId) {
        setAllDocuments((prev) =>
          prev.map((d) =>
            d.id === payload.existingDocumentId
              ? {
                  ...d,
                  caseId: payload.caseId,
                  docCategory: payload.docCategory,
                  ocrStatus: payload.ocrStatus,
                  ocrConfidence: payload.ocrConfidence,
                  ocrSummary: payload.ocrSummary,
                }
              : d
          )
        );
      } else if (payload.compressedImage) {
        const docId = `demo-doc-${Date.now()}`;
        const blobId = `demo-blob-${docId}`;
        setDemoBlobs((prev) => ({
          ...prev,
          [blobId]: {
            id: blobId,
            ownerId: 'demo-user',
            documentId: docId,
            caseId: payload.caseId,
            dataUrl: payload.compressedImage!.dataUrl,
            mimeType: payload.compressedImage!.mimeType,
            byteSize: payload.compressedImage!.byteSize,
            createdAt: nowIso,
          },
        }));
        setAllDocuments((prev) => [
          {
            id: docId,
            ownerId: 'demo-user',
            businessId: activeBusiness.id,
            caseId: payload.caseId,
            docCategory: payload.docCategory,
            originalFilename: payload.originalFilename,
            mimeType: payload.compressedImage!.mimeType,
            ocrStatus: payload.ocrStatus,
            ocrConfidence: payload.ocrConfidence,
            ocrSummary: payload.ocrSummary,
            blobId,
            createdAt: nowIso,
          },
          ...prev,
        ]);
        documentId = docId;
      }

      if (payload.saveToLedger) {
        setAllEntries((prev) => [
          {
            id: `demo-ent-${Date.now()}`,
            ownerId: 'demo-user',
            businessId: activeBusiness.id,
            caseId: payload.caseId,
            documentId,
            ...payload.ledgerData,
            createdAt: nowIso,
            updatedAt: nowIso,
          },
          ...prev,
        ]);
      }
      setCaptureInboxItem(null);
      setBanner({
        type: 'success',
        text: payload.saveToLedger
          ? `체험 장부에 증빙(${payload.ledgerData.evidenceCode})이 기장되었습니다.`
          : '서류가 체험 물건 서류함에 보관되었습니다.',
      });
      return;
    }

    const current = await ensureSignedIn(payload.uploadToDrive);
    if (!current) throw new Error('Google 로그인 및 사업자 선택 후 저장할 수 있습니다.');

    if (payload.editingEntryId) {
      await updateLedgerEntry(payload.editingEntryId, {
        ...payload.ledgerData,
      });
      setEditingLedgerEntry(null);
      setBanner({
        type: 'success',
        text: `장부 항목(${payload.ledgerData.evidenceCode})이 수정되었습니다.`,
      });
      return;
    }

    const targetCase = cases.find((c) => c.id === payload.caseId);
    if (payload.uploadToDrive && payload.compressedImage && targetCase) {
      const stdName = buildStandardEvidenceFilename({
        transactionDate: payload.ledgerData.transactionDate,
        evidenceCode: payload.ledgerData.evidenceCode,
        category: payload.ledgerData.auctionCategory,
        totalAmount: payload.ledgerData.totalAmount,
        ext: 'jpg',
      });
      const bizFolder = formatBusinessFolderName(activeBusiness);
      setPendingDriveAction({
        details: {
          actionLabel: '증빙 이미지 사업자 전용 Google Drive 폴더 업로드 및 세무장부 기장',
          targetDescription: `/부동산장부_아카이브/${bizFolder}/[${ASSET_TYPE_LABELS[targetCase.assetType]}] ${targetCase.caseNumber}/${stdName}`,
          itemCount: 1,
          detailNote: '확인 시 원본 증빙 이미지가 해당 사업자 전용 Drive 폴더에 업로드되고 세무장부에 링크가 함께 기록됩니다.',
        },
        run: async () => {
          const uploaded = await uploadEvidenceToDrive({
            rootFolderId: profile?.driveRootFolderId,
            business: activeBusiness,
            auctionCase: targetCase,
            docCategory: payload.docCategory,
            filename: stdName,
            fileBlob: payload.originalBlob || payload.compressedImage!.blob,
            mimeType: payload.compressedImage!.mimeType,
          });
          await commitCaptureSave(current.uid, activeBusiness, payload, {
            rootFolderId: uploaded.rootFolderId,
            businessFolderId: uploaded.businessFolderId,
            caseFolderId: uploaded.caseFolderId,
            fileId: uploaded.file.id,
            webViewLink: uploaded.file.webViewLink,
          });
        },
      });
      return;
    }

    await commitCaptureSave(current.uid, activeBusiness, payload);
  };

  const handlePreviewDocument = async (docItem: AuctionDocument) => {
    if (!docItem.driveFileId && !docItem.blobId) {
      setBanner({
        type: 'info',
        text: '이 항목은 이미지 없이 장부 내역만 기록되었습니다. (원본 영수증은 본인 Google Drive에 보관 시 열람 가능)',
      });
      return;
    }
    try {
      const dataUrl = await handleLoadDocumentImage(docItem, true);
      if (!dataUrl) {
        setBanner({ type: 'info', text: 'Google Drive 또는 저장된 영수증 이미지를 찾을 수 없습니다.' });
        return;
      }
      setPreviewDoc({
        title: docItem.originalFilename,
        dataUrl,
        driveUrl: docItem.driveWebUrl,
      });
    } catch (err) {
      setBanner({
        type: 'danger',
        text: err instanceof Error ? err.message : 'Google Drive에서 이미지를 불러오는 중 오류가 발생했습니다.',
      });
    }
  };

  const handleGenerateExport = async (params: {
    periodStart: string;
    periodEnd: string;
    caseIdFilter: string;
    mode: 'excel' | 'pdf' | 'zip' | 'drive';
    bookkeepingMode: BookkeepingModeChoice;
    filteredEntries: LedgerEntry[];
    allEntries: LedgerEntry[];
  }) => {
    if (!activeBusiness) return;
    if (demoMode && params.mode === 'drive') {
      setBanner({
        type: 'info',
        text: '체험 모드에서는 엑셀(.xlsx)·증빙 PDF·ZIP 로컬 다운로드를 바로 테스트할 수 있습니다. Google Drive 저장은 로그인 후 이용 가능합니다.',
      });
      return;
    }
    const current = demoMode ? null : await ensureSignedIn(params.mode === 'drive');
    if (!demoMode && !current) return;

    const targetCases =
      params.caseIdFilter === 'all'
        ? cases
        : cases.filter((c) => c.id === params.caseIdFilter);

    setExportBusy(true);
    setBanner(null);
    try {
      const exportMod = await import('./lib/taxExportPackage');
      const docMapById = new Map(documents.map((d) => [d.id, d]));

      let blobsByDocId: Record<string, DocumentBlob> = {};
      if (params.mode !== 'excel') {
        if (demoMode) {
          blobsByDocId = Object.values(demoBlobs).reduce<Record<string, DocumentBlob>>((acc, b) => {
            acc[b.documentId] = b;
            return acc;
          }, {});
        } else {
          // 1) Legacy Firestore blobs (if any)
          const neededBlobIds = params.filteredEntries
            .map((e) => (e.documentId ? docMapById.get(e.documentId)?.blobId : undefined))
            .filter((id): id is string => Boolean(id));
          blobsByDocId = await fetchBlobsByIds(neededBlobIds);

          // 2) Drive-only receipt images fetched in browser memory directly from user's own Google Drive
          const driveDocs = params.filteredEntries
            .map((e) => (e.documentId ? docMapById.get(e.documentId) : undefined))
            .filter((d): d is AuctionDocument => Boolean(d && d.driveFileId && !blobsByDocId[d.id]));

          const seenDocIds = new Set<string>();
          for (const d of driveDocs) {
            if (seenDocIds.has(d.id)) continue;
            seenDocIds.add(d.id);
            try {
              const dataUrl = await downloadDriveFileAsDataUrl(d.driveFileId!, d.mimeType || 'image/jpeg', false);
              if (dataUrl) {
                blobsByDocId[d.id] = {
                  id: `drive-${d.driveFileId}`,
                  ownerId: d.ownerId,
                  documentId: d.id,
                  caseId: d.caseId,
                  dataUrl,
                  mimeType: d.mimeType || 'image/jpeg',
                  byteSize: dataUrl.length,
                  createdAt: d.createdAt,
                };
              }
            } catch {
              // Skip if user has not granted Drive token yet; Excel & NTS PDF still succeed
            }
          }
        }
      }

      const recordBatch = async (batchPayload: Omit<ExportBatch, 'id' | 'ownerId' | 'createdAt'>) => {
        if (demoMode) {
          setAllBatches((prev) => [
            {
              id: `demo-batch-${Date.now()}`,
              ownerId: 'demo-user',
              ...batchPayload,
              createdAt: new Date().toISOString(),
            },
            ...prev,
          ]);
        } else {
          await createExportBatch(current!.uid, batchPayload);
        }
      };

      if (params.mode === 'excel') {
        const res = await exportMod.generateSimplifiedLedgerExcel({
          entries: params.filteredEntries,
          allEntries: params.allEntries,
          cases: targetCases,
          profile: activeTaxProfile,
          periodStart: params.periodStart,
          periodEnd: params.periodEnd,
          bookkeepingMode: params.bookkeepingMode,
        });
        exportMod.triggerBrowserDownload(res.blob, res.filename);
        await recordBatch({
          businessId: activeBusiness.id,
          periodStart: params.periodStart,
          periodEnd: params.periodEnd,
          caseIdFilter: params.caseIdFilter,
          entryCount: params.filteredEntries.length,
          totalIncome: res.totals.income,
          totalExpense: res.totals.expense,
          totalFixedAsset: res.totals.fixedAsset,
          excelFilename: res.filename,
          pdfFilename: '-',
        });
        setBanner({ type: 'success', text: `세무 신고 엑셀(${res.filename})을 다운로드했습니다.` });
        return;
      }

      if (params.mode === 'pdf') {
        const res = await exportMod.generateEvidencePdf({
          entries: params.filteredEntries,
          allEntries: params.allEntries,
          cases: targetCases,
          blobsByDocId,
          profile: activeTaxProfile,
          periodStart: params.periodStart,
          periodEnd: params.periodEnd,
          bookkeepingMode: params.bookkeepingMode,
        });
        exportMod.triggerBrowserDownload(res.blob, res.filename);
        setBanner({ type: 'success', text: `증빙 합본 PDF(${res.filename})를 다운로드했습니다.` });
        return;
      }

      const pkg = await exportMod.generateFullTaxPackage({
        entries: params.filteredEntries,
        allEntries: params.allEntries,
        cases: targetCases,
        blobsByDocId,
        profile: activeTaxProfile,
        periodStart: params.periodStart,
        periodEnd: params.periodEnd,
        bookkeepingMode: params.bookkeepingMode,
      });

      if (params.mode === 'zip') {
        exportMod.triggerBrowserDownload(pkg.zipBlob, pkg.zipFilename);
        await recordBatch({
          businessId: activeBusiness.id,
          periodStart: params.periodStart,
          periodEnd: params.periodEnd,
          caseIdFilter: params.caseIdFilter,
          entryCount: params.filteredEntries.length,
          totalIncome: pkg.totals.income,
          totalExpense: pkg.totals.expense,
          totalFixedAsset: pkg.totals.fixedAsset,
          excelFilename: pkg.excelFilename,
          pdfFilename: pkg.pdfFilename,
        });
        setBanner({
          type: 'success',
          text: `세무 신고 패키지(${pkg.zipFilename})가 생성되어 다운로드되었습니다.`,
        });
        return;
      }

      if (!current) return;
      const bizFolder = formatBusinessFolderName(activeBusiness);
      const folderLabel = `${params.periodStart}_${params.periodEnd}_세무신고패키지`;
      setPendingDriveAction({
        details: {
          actionLabel: '세무 신고용 엑셀 및 증빙 합본 PDF 사업자 전용 Drive 업로드',
          targetDescription: `/부동산장부_아카이브/${bizFolder}/_기간별_세무사전달패키지/${folderLabel}`,
          itemCount: 2,
          detailNote: `${pkg.excelFilename} 및 ${pkg.pdfFilename} (총 ${params.filteredEntries.length}건 증빙 포함)`,
        },
        run: async () => {
          const uploaded = await uploadTaxPackageToDrive({
            rootFolderId: profile?.driveRootFolderId,
            business: activeBusiness,
            folderLabel,
            excelBlob: pkg.excelBlob,
            excelFilename: pkg.excelFilename,
            pdfBlob: pkg.pdfBlob,
            pdfFilename: pkg.pdfFilename,
          });
          if (!profile?.driveRootFolderId) {
            await saveUserProfile(current.uid, {
              businessType: activeBusiness.businessType,
              businessName: activeBusiness.businessName,
              ownerName: activeBusiness.ownerName || current.displayName || '',
              bizRegNo: activeBusiness.bizRegNo || '',
              driveRootFolderId: uploaded.rootFolderId,
            });
          }
          if (!activeBusiness.driveFolderId) {
            await updateBusinessEntity(activeBusiness.id, { driveFolderId: uploaded.businessFolderId });
          }
          await createExportBatch(current.uid, {
            businessId: activeBusiness.id,
            periodStart: params.periodStart,
            periodEnd: params.periodEnd,
            caseIdFilter: params.caseIdFilter,
            entryCount: params.filteredEntries.length,
            totalIncome: pkg.totals.income,
            totalExpense: pkg.totals.expense,
            totalFixedAsset: pkg.totals.fixedAsset,
            excelFilename: pkg.excelFilename,
            pdfFilename: pkg.pdfFilename,
            excelDriveUrl: uploaded.excel.webViewLink,
            pdfDriveUrl: uploaded.pdf.webViewLink,
          });
          setBanner({
            type: 'success',
            text: `[${activeBusiness.businessName}] 세무사 전달 패키지가 Google Drive 전용 폴더에 저장되었습니다.`,
          });
        },
      });
    } catch (err) {
      setBanner({
        type: 'danger',
        text: err instanceof Error ? err.message : '세무 패키지 생성 중 오류가 발생했습니다.',
      });
    } finally {
      setExportBusy(false);
    }
  };

  const executePendingDriveAction = async () => {
    if (!pendingDriveAction) return;
    setDriveActionBusy(true);
    try {
      await pendingDriveAction.run();
      setPendingDriveAction(null);
    } catch (err) {
      setBanner({
        type: 'danger',
        text: err instanceof Error ? err.message : 'Google Drive 업로드 중 오류가 발생했습니다.',
      });
      setPendingDriveAction(null);
    } finally {
      setDriveConnected(hasValidAccessToken());
      setDriveActionBusy(false);
    }
  };

  const executePendingConfirm = async () => {
    if (!pendingConfirm) return;
    setConfirmBusy(true);
    try {
      await pendingConfirm.run();
      setPendingConfirm(null);
    } catch (err) {
      setBanner({
        type: 'danger',
        text: err instanceof Error ? err.message : '작업 처리 중 오류가 발생했습니다.',
      });
      setPendingConfirm(null);
    } finally {
      setConfirmBusy(false);
    }
  };

  const selectedCase = useMemo(
    () => cases.find((c) => c.id === selectedCaseId) || null,
    [cases, selectedCaseId]
  );

  const dashboardSummary = useMemo(
    () => buildSelfFilingSummary(entries, cases, entries, activeTaxProfile),
    [entries, cases, activeTaxProfile]
  );

  const dashboardTotals = useMemo(() => {
    let warningCount = 0;
    for (const e of entries) {
      if (e.warningFlags.length > 0) warningCount++;
    }
    return {
      capital: dashboardSummary.totalFixedAsset,
      expense: dashboardSummary.totalExpense,
      income: dashboardSummary.totalIncomeSupply,
      warningCount,
    };
  }, [entries, dashboardSummary]);

  const pendingInboxDocs = useMemo(
    () => documents.filter((d) => d.ocrStatus === 'pending'),
    [documents]
  );

  const bookkeepingObligation = useMemo(
    () =>
      evaluateBookkeepingObligation(
        activeTaxProfile,
        dashboardSummary.obligationSalesAmount,
        'auto',
        cases
      ),
    [activeTaxProfile, dashboardSummary.obligationSalesAmount, cases]
  );

  const realEstateTaxAlerts = useMemo(() => {
    const today = todayISO();
    const currentTaxYear = Number(today.slice(0, 4)) || new Date().getFullYear();
    const holdings = evaluateJuneFirstHoldings(cases, entries, currentTaxYear).filter(
      (h) => h.isTaxableOnJuneFirst
    );
    const isCorp =
      activeTaxProfile?.businessType === 'corporate' ||
      activeTaxProfile?.businessType === 'corporate_exempt';
    const singleOneHouse = !isCorp && holdings.filter((h) => h.kind === 'housing').length === 1;
    const propSummary = calculatePropertyTaxPortfolio(holdings, {
      isCorporate: isCorp,
      isSingleHouseholdOneHouse: singleOneHouse,
      includeUrbanAreaTax: true,
    });
    const zongbuSummary = calculateComprehensiveTaxPortfolio(holdings, {
      isCorporate: isCorp,
      isSingleHouseholdOneHouse: singleOneHouse,
      ownerAge: 45,
      holdingYears: 3,
      housingFairMarketRatio: 0.6,
      extraOwnedHousingCount: 0,
      extraHousingOfficialPrice: 0,
    });
    return buildRealEstateTaxAlerts({
      holdings,
      cases,
      profile: activeTaxProfile,
      propertyTax: propSummary,
      zongbu: zongbuSummary,
      todayISO: today,
    });
  }, [cases, entries, activeTaxProfile]);

  const urgentPropertyTaxAlertCount = useMemo(
    () => realEstateTaxAlerts.filter((a) => a.urgency === 'urgent' || a.urgency === 'upcoming').length,
    [realEstateTaxAlerts]
  );

  const handleUpdateCaseTaxMeta = useCallback(
    async (
      caseId: string,
      patch: {
        officialPrice?: number;
        isRegulatedArea?: boolean;
        zongbuExcluded?: boolean;
        ownershipSharePct?: number;
      }
    ) => {
      const target = allCases.find((c) => c.id === caseId);
      if (!target) return;
      const nextMetadata = {
        ...(target.metadata || {}),
        ...patch,
      };
      if (demoMode) {
        setAllCases((prev) =>
          prev.map((c) => (c.id === caseId ? { ...c, metadata: nextMetadata } : c))
        );
        setBanner({ type: 'success', text: `[${target.title}] 공시가격·보유세 설정이 반영되었습니다 (체험 모드).` });
        return;
      }
      await updateAuctionCase(caseId, { metadata: nextMetadata });
      setBanner({ type: 'success', text: `[${target.title}] 공시가격·보유세 설정이 저장되었습니다.` });
    },
    [allCases, demoMode]
  );

  const handleBatchImportStatements = useCallback(
    async (selectedRows: ParsedStatementRow[]) => {
      if (!activeBusiness) {
        throw new Error('먼저 로그인할 사업자를 선택해 주세요.');
      }
      if (selectedRows.length === 0) return;

      const workingEntries = [...entries];
      const nowIso = new Date().toISOString();

      if (demoMode) {
        const createdEntries: LedgerEntry[] = [];
        for (const r of selectedRows) {
          const evCode = generateNextEvidenceCode(workingEntries, r.transactionDate);
          const entry: LedgerEntry = {
            id: `demo-stmt-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
            ownerId: 'demo-user',
            businessId: activeBusiness.id,
            caseId: r.caseId || cases[0]?.id || '',
            evidenceCode: evCode,
            transactionDate: r.transactionDate,
            ledgerSection: r.ledgerSection,
            auctionCategory: r.auctionCategory,
            description: r.description,
            counterpartyName: r.counterpartyName,
            counterpartyBizNo: r.counterpartyBizNo,
            supplyAmount: r.supplyAmount,
            vatAmount: r.vatAmount,
            totalAmount: r.totalAmount,
            paymentMethod: r.paymentMethod,
            evidenceType: r.evidenceType,
            isVatDeductible: r.isVatDeductible,
            expenditureNature: r.expenditureNature,
            warningFlags: r.warningFlags,
            isVerified: false,
            memo: r.memo,
            createdAt: nowIso,
            updatedAt: nowIso,
          };
          workingEntries.push(entry);
          createdEntries.push(entry);
        }
        setAllEntries((prev) => [...createdEntries.reverse(), ...prev]);
        setBanner({
          type: 'success',
          text: `거래내역 ${createdEntries.length}건이 [${activeBusiness.businessName}] 장부에 일괄 자동 기장되었습니다 (체험 모드).`,
        });
        return;
      }

      const current = auth.currentUser;
      if (!current) {
        throw new Error('Google 로그인 후 장부에 저장할 수 있습니다.');
      }

      let savedCount = 0;
      for (const r of selectedRows) {
        const evCode = generateNextEvidenceCode(workingEntries, r.transactionDate);
        const payload = {
          businessId: activeBusiness.id,
          caseId: r.caseId || cases[0]?.id || '',
          evidenceCode: evCode,
          transactionDate: r.transactionDate,
          ledgerSection: r.ledgerSection,
          auctionCategory: r.auctionCategory,
          description: r.description,
          counterpartyName: r.counterpartyName,
          counterpartyBizNo: r.counterpartyBizNo,
          supplyAmount: r.supplyAmount,
          vatAmount: r.vatAmount,
          totalAmount: r.totalAmount,
          paymentMethod: r.paymentMethod,
          evidenceType: r.evidenceType,
          isVatDeductible: r.isVatDeductible,
          expenditureNature: r.expenditureNature,
          warningFlags: r.warningFlags,
          isVerified: false,
          memo: r.memo,
        };
        await createLedgerEntry(current.uid, payload);
        workingEntries.push({
          id: `tmp-${evCode}`,
          ownerId: current.uid,
          ...payload,
          createdAt: nowIso,
          updatedAt: nowIso,
        });
        savedCount++;
      }

      setBanner({
        type: 'success',
        text: `은행·카드 거래내역 ${savedCount}건이 [${activeBusiness.businessName}] 장부에 일괄 자동 기장되었습니다!`,
      });
    },
    [activeBusiness, cases, demoMode, entries]
  );

  // O(N) pre-computed stats per case
  const caseStatsMap = useMemo(() => {
    const map = new Map<string, { spent: number; income: number; entryCount: number; docCount: number }>();
    for (const e of entries) {
      const cur = map.get(e.caseId) || { spent: 0, income: 0, entryCount: 0, docCount: 0 };
      cur.entryCount += 1;
      if (e.ledgerSection === 'income') cur.income += e.totalAmount;
      else cur.spent += e.totalAmount;
      map.set(e.caseId, cur);
    }
    for (const d of documents) {
      const cur = map.get(d.caseId) || { spent: 0, income: 0, entryCount: 0, docCount: 0 };
      cur.docCount += 1;
      map.set(d.caseId, cur);
    }
    return map;
  }, [entries, documents]);

  const saleTypeCounts = useMemo(() => {
    let auction = 0;
    let public_sale = 0;
    let general_sale = 0;
    for (const c of cases) {
      const st = getCaseSaleType(c);
      if (st === 'auction') auction++;
      else if (st === 'public_sale') public_sale++;
      else general_sale++;
    }
    return { auction, public_sale, general_sale };
  }, [cases]);

  const filteredCases = useMemo(() => {
    const q = caseKeyword.trim().toLowerCase();
    return cases.filter((c) => {
      if (saleTypeFilter !== 'all' && getCaseSaleType(c) !== saleTypeFilter) return false;
      if (q) {
        const hay = `${c.caseNumber} ${c.title} ${c.courtName || ''} ${c.metadata.address || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [cases, saleTypeFilter, caseKeyword]);

  const openCaptureModal = (caseId?: string, flow: TransactionFlow = 'expense') => {
    setCaptureInboxItem(null);
    setEditingLedgerEntry(null);
    setCaptureInitialFlow(flow);
    setCaptureDefaultCaseId(caseId || selectedCaseId || cases[0]?.id);
    setCaptureOpen(true);
  };

  const openEditLedgerEntry = (entry: LedgerEntry) => {
    setCaptureInboxItem(null);
    setEditingLedgerEntry(entry);
    setCaptureDefaultCaseId(entry.caseId);
    setCaptureOpen(true);
  };

  const fallbackLoader = (
    <div className="empty-state" style={{ padding: '40px 20px' }}>
      <p style={{ margin: 0 }}>화면을 불러오는 중입니다...</p>
    </div>
  );

  // Step 1 Gate: Not signed in and not in Demo Mode -> Commercial Landing Page!
  if (!authReady) {
    return (
      <div
        style={{
          minHeight: '100vh',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          background: 'var(--bg-page)',
          color: 'var(--text-secondary)',
          fontSize: 15,
        }}
      >
        부동산 장부를 준비하고 있습니다...
      </div>
    );
  }

  if (!user && !demoMode) {
    if (publicGuideOpen) {
      return (
        <Suspense fallback={fallbackLoader}>
          <UserGuidePage
            standalone
            onBackToApp={() => {
              try {
                window.history.replaceState({}, '', '/');
              } catch {
                // Ignore history restrictions
              }
              setPublicGuideOpen(false);
            }}
            onStartDemo={() => {
              try {
                window.history.replaceState({}, '', '/?demo=1');
              } catch {
                // Ignore history restrictions
              }
              setPublicGuideOpen(false);
              startDemoMode();
            }}
          />
        </Suspense>
      );
    }

    return (
      <>
        <LandingView
          onSignIn={() => handleSignInClick(false)}
          onStartDemo={startDemoMode}
          onOpenLegal={(tab) => setLegalModal({ open: true, tab })}
          onOpenGuide={() => {
            try {
              window.history.pushState({}, '', '/guide');
            } catch {
              // Ignore history restrictions
            }
            setPublicGuideOpen(true);
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
        />
        <Suspense fallback={null}>
          {legalModal.open && (
            <LegalModal
              open={legalModal.open}
              initialTab={legalModal.tab}
              onClose={() => setLegalModal((prev) => ({ ...prev, open: false }))}
            />
          )}
        </Suspense>
      </>
    );
  }

  // Step 2 Gate: Signed into Google (or Demo Mode) -> Pick business or set up first business
  if (user && !demoMode && !businessesLoaded) {
    return (
      <div
        style={{
          minHeight: '100vh',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          background: 'var(--bg-page)',
          color: 'var(--text-secondary)',
          fontSize: 15,
        }}
      >
        등록된 사업자 정보를 불러오는 중입니다...
      </div>
    );
  }

  if ((user || demoMode) && businessesLoaded && !activeBusiness) {
    return (
      <>
        {demoMode && (
          <div className="demo-ribbon">
            <span>
              <Play size={13} style={{ verticalAlign: -2, marginRight: 5 }} />
              <strong>가상 데이터 체험 모드</strong> — 복식부기(한빛부동산매매)와 면세 간편장부(김한빛 주택임대)를 비교해 보세요.
            </span>
            <div style={{ display: 'flex', gap: 8 }}>
              <button type="button" className="btn btn-primary btn-sm" onClick={() => handleSignInClick(false)}>
                Google 로그인으로 시작
              </button>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                style={{ color: '#E5E5E5' }}
                onClick={exitDemoMode}
              >
                체험 종료
              </button>
            </div>
          </div>
        )}
        <BusinessSelectorView
          userEmail={demoMode ? 'demo@auction-ledger.cloud.run (가상 체험)' : user?.email || ''}
          userName={demoMode ? '김한빛 (체험 사용자)' : user?.displayName || ''}
          businesses={businesses}
          allCases={allCases}
          allEntries={allEntries}
          onSelectBusiness={(bizId) => {
            persistActiveBusiness(user?.uid, bizId);
            setSelectedCaseId(null);
            setSaleTypeFilter('all');
            setCaseKeyword('');
          }}
          onCreateBusiness={handleCreateBusiness}
          onDeleteBusiness={handleDeleteBusiness}
          onSignOutGoogle={() => (demoMode ? exitDemoMode() : signOutUser())}
          onOpenLegal={(tab) => setLegalModal({ open: true, tab })}
        />
        <ConfirmDriveModal
          details={pendingDriveAction?.details || null}
          busy={driveActionBusy}
          onConfirm={executePendingDriveAction}
          onCancel={() => setPendingDriveAction(null)}
        />
        <ConfirmModal
          config={pendingConfirm?.config || null}
          busy={confirmBusy}
          onConfirm={executePendingConfirm}
          onCancel={() => setPendingConfirm(null)}
        />
        <Suspense fallback={null}>
          {legalModal.open && (
            <LegalModal
              open={legalModal.open}
              initialTab={legalModal.tab}
              onClose={() => setLegalModal((prev) => ({ ...prev, open: false }))}
            />
          )}
        </Suspense>
      </>
    );
  }

  const pageTitle =
    activeTab === 'inbox'
      ? '모바일 전송함'
      : activeTab === 'cases'
        ? selectedCase
          ? `${selectedCase.caseNumber} · ${selectedCase.title}`
          : '물건 선택'
        : activeTab === 'ledger'
          ? '세무 장부 원장'
          : activeTab === 'property_tax'
            ? '보유세 · 취득세 계산 & 알림'
            : activeTab === 'export'
              ? '직접 세무신고'
              : activeTab === 'guide'
                ? '상세 사용 설명서'
                : '사업자 · 설정';

  return (
    <div className="app-shell">
      {/* Desktop Sidebar */}
      <aside className="sidebar no-print" aria-label="주 메뉴">
        <button
          type="button"
          className="brand"
          title="부동산 장부 홈(물건 선택)으로 이동"
          aria-label="부동산 장부 홈으로 이동"
          onClick={() => {
            setActiveTab('cases');
            setSelectedCaseId(null);
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
          style={{
            width: '100%',
            background: 'transparent',
            border: 'none',
            padding: '4px 6px',
            borderRadius: 'var(--radius-md)',
            textAlign: 'left',
            cursor: 'pointer',
          }}
        >
          <img
            src="/icons/icon-192.png"
            alt="부동산 장부"
            style={{
              width: 38,
              height: 38,
              borderRadius: 10,
              boxShadow: 'var(--shadow-subtle)',
              flexShrink: 0,
            }}
          />
          <div>
            <div className="brand-title">부동산 장부</div>
            <div className="brand-sub">셀프 기장 · 홈택스 신고</div>
          </div>
        </button>

        {/* Active Business Workspace Switcher */}
        {activeBusiness && (
          <div
            style={{
              background: 'var(--bg-subtle)',
              border: '1px solid var(--border-hairline)',
              borderRadius: 'var(--radius-md)',
              padding: '12px',
              marginBottom: 18,
              display: 'flex',
              flexDirection: 'column',
              gap: 8,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
              <span className={`tag ${bookkeepingObligation.regime === 'double_entry' ? 'tag-amber' : 'tag-cyan'}`} style={{ fontSize: 11 }}>
                {bookkeepingObligation.regime === 'double_entry' ? '복식부기 대상' : '간편장부 대상'}
              </span>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                style={{ minHeight: 26, padding: '2px 8px', fontSize: 12 }}
                onClick={() => {
                  persistActiveBusiness(user?.uid, null);
                  setSelectedCaseId(null);
                }}
              >
                <ArrowLeftRight size={12} />
                사업자 전환
              </button>
            </div>
            <div style={{ fontWeight: 700, fontSize: 15, lineHeight: 1.3 }}>
              {activeBusiness.businessName}
            </div>
            <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
              {BUSINESS_TYPE_LABELS[activeBusiness.businessType]}
              {activeBusiness.bizRegNo ? ` · ${activeBusiness.bizRegNo}` : ''}
            </div>
          </div>
        )}

        <nav className="nav-list">
          <button
            type="button"
            className={`nav-item ${activeTab === 'cases' ? 'active' : ''}`}
            onClick={() => {
              setActiveTab('cases');
              setSelectedCaseId(null);
            }}
          >
            <FolderKanban size={18} />
            <span>물건 선택 (메인)</span>
            {cases.length > 0 && <span className="nav-badge-count">{cases.length}</span>}
          </button>
          <button
            type="button"
            className={`nav-item ${activeTab === 'inbox' ? 'active' : ''}`}
            onClick={() => setActiveTab('inbox')}
          >
            <Inbox size={18} />
            <span>모바일 전송함</span>
            {pendingInboxDocs.length > 0 && (
              <span className="nav-badge">{pendingInboxDocs.length}</span>
            )}
          </button>
          <button
            type="button"
            className={`nav-item ${activeTab === 'ledger' ? 'active' : ''}`}
            onClick={() => setActiveTab('ledger')}
          >
            <FileSpreadsheet size={18} />
            <span>세무 장부 원장</span>
            {dashboardTotals.warningCount > 0 && (
              <span className="nav-badge">{dashboardTotals.warningCount}</span>
            )}
          </button>
          <button
            type="button"
            className={`nav-item ${activeTab === 'property_tax' ? 'active' : ''}`}
            onClick={() => setActiveTab('property_tax')}
          >
            <Landmark size={18} />
            <span>보유세 · 취득세</span>
            {urgentPropertyTaxAlertCount > 0 && (
              <span className="nav-badge">{urgentPropertyTaxAlertCount}</span>
            )}
          </button>
          <button
            type="button"
            className={`nav-item ${activeTab === 'export' ? 'active' : ''}`}
            onClick={() => setActiveTab('export')}
          >
            <FileArchive size={18} />
            <span>직접 세무신고</span>
          </button>
          <button
            type="button"
            className={`nav-item ${activeTab === 'settings' ? 'active' : ''}`}
            onClick={() => setActiveTab('settings')}
          >
            <Settings size={18} />
            <span>사업자 · 설정</span>
          </button>
          <button
            type="button"
            className={`nav-item ${activeTab === 'guide' ? 'active' : ''}`}
            onClick={() => setActiveTab('guide')}
          >
            <BookOpen size={18} />
            <span>사용 설명서</span>
          </button>
        </nav>

        <div className="sidebar-footer">
          {user ? (
            <>
              <div className="user-pill">
                <div className="user-avatar">
                  {user.photoURL ? (
                    <img src={user.photoURL} alt={user.displayName || '사용자'} />
                  ) : (
                    (user.displayName || user.email || 'U').slice(0, 1).toUpperCase()
                  )}
                </div>
                <div className="user-meta">
                  <div className="user-name">{user.displayName || '사용자'}</div>
                  <div className="user-email">{user.email}</div>
                </div>
              </div>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                style={{ justifyContent: 'flex-start' }}
                onClick={() => signOutUser()}
              >
                <LogOut size={15} />
                Google 로그아웃
              </button>
            </>
          ) : (
            <>
              <GoogleAuthButton
                onClick={() => handleSignInClick(false)}
                label="Google 로그인해 저장"
                variant="light"
                fullWidth
              />
              {demoMode && (
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  style={{ justifyContent: 'flex-start' }}
                  onClick={exitDemoMode}
                >
                  <LogOut size={15} />
                  체험 모드 종료
                </button>
              )}
            </>
          )}
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            style={{ justifyContent: 'flex-start', fontSize: 11.5, color: 'var(--text-muted)' }}
            onClick={() => setLegalModal({ open: true, tab: 'privacy' })}
          >
            <ShieldCheck size={13} />
            개인정보처리방침 · 약관
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <div className="main-area">
        {demoMode && (
          <div className="demo-ribbon no-print">
            <span>
              <Sparkles size={14} style={{ verticalAlign: -2, marginRight: 6 }} />
              <strong>가상 데이터 체험 모드</strong> — 모든 수정·기장·엑셀/PDF 다운로드가 즉시 동작합니다.
            </span>
            <div style={{ display: 'flex', gap: 8 }}>
              <button type="button" className="btn btn-primary btn-sm" onClick={() => handleSignInClick(false)}>
                Google 로그인
              </button>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                style={{ color: '#E5E5E5' }}
                onClick={exitDemoMode}
              >
                체험 종료
              </button>
            </div>
          </div>
        )}

        <header className="topbar no-print">
          <div className="topbar-title-group">
            <h1>{pageTitle}</h1>
            <div className="topbar-subtitle">
              {activeBusiness
                ? `[${activeBusiness.businessName}] 경매·공매·일반매매 셀프 세무기장 및 홈택스 직접신고`
                : '경매 · 공매 · 일반매매 증빙 촬영부터 간편장부/복식부기 직접 세무신고까지'}
            </div>
          </div>
          <div className="topbar-actions">
            {activeBusiness && (
              <button
                type="button"
                className="btn btn-neutral btn-sm"
                onClick={() => {
                  persistActiveBusiness(user?.uid, null);
                  setSelectedCaseId(null);
                }}
              >
                <ArrowLeftRight size={14} />
                <span className="topbar-biz-label">{activeBusiness.businessName}</span>
              </button>
            )}
            <button
              type="button"
              className="btn btn-secondary btn-sm desktop-only-btn"
              onClick={() => {
                setEditingCase(null);
                setCaseModalOpen(true);
              }}
            >
              <Plus size={15} />
              새 물건 등록
            </button>
            <button
              type="button"
              className="btn btn-secondary btn-sm desktop-only-btn"
              style={{ borderColor: '#16A34A', color: '#15803D' }}
              onClick={() => openCaptureModal(undefined, 'income')}
            >
              <ArrowDownLeft size={15} />
              수입 기장
            </button>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => openCaptureModal(undefined, 'expense')}
            >
              <ArrowUpRight size={15} />
              <span className="desktop-only-text">지출 기장 · 촬영</span>
              <span className="mobile-only-text">기장</span>
            </button>
          </div>
        </header>

        <main className="page-content">
          {authNotice && (
            <div className="alert alert-warning no-print" role="alert">
              <AlertTriangle size={18} style={{ flexShrink: 0, marginTop: 2 }} />
              <div style={{ flex: 1 }}>
                <div>{authNotice.message}</div>
                {authNotice.showExternalLink && (
                  <a
                    href={getStandaloneAuthUrl()}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="btn btn-secondary btn-sm"
                    style={{ marginTop: 8 }}
                  >
                    <ExternalLink size={14} />
                    Open in Browser to Sign In (새 창에서 로그인)
                  </a>
                )}
              </div>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                aria-label="알림 닫기"
                onClick={() => setAuthNotice(null)}
              >
                <X size={15} />
              </button>
            </div>
          )}

          {banner && (
            <div className={`alert alert-${banner.type} no-print`} role="status">
              <div style={{ flex: 1 }}>{banner.text}</div>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                aria-label="배너 닫기"
                onClick={() => setBanner(null)}
              >
                <X size={15} />
              </button>
            </div>
          )}

          {/* First-priority User Guide Quick Access Card at the very top of Home */}
          {activeTab === 'cases' && !selectedCase && (
            <section
              className="card no-print"
              style={{
                background: 'linear-gradient(135deg, #FDF4FF 0%, #FFFFFF 58%, #ECFEFF 100%)',
                border: '1.5px solid #F0ABFC',
                padding: '14px 18px',
                marginBottom: 14,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 12,
                flexWrap: 'wrap',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 12, flex: 1, minWidth: 220 }}>
                <div
                  style={{
                    width: 40,
                    height: 40,
                    borderRadius: 12,
                    background: 'var(--primary-soft)',
                    color: 'var(--primary)',
                    display: 'grid',
                    placeItems: 'center',
                    flexShrink: 0,
                  }}
                >
                  <BookOpen size={20} />
                </div>
                <div>
                  <div style={{ fontWeight: 800, fontSize: 14.5, color: '#86198F', marginBottom: 2 }}>
                    처음이신가요? 누구나 쉽고 정확하게 쓰는 상세 사용 설명서
                  </div>
                  <div style={{ fontSize: 12.5, color: 'var(--text-secondary)', lineHeight: 1.45 }}>
                    물건 등록 · 은행/카드 거래내역 자동기장 · 모바일 영수증 QR · 보유세 계산 · 국세청 원본 PDF 출력까지 5단계로 안내합니다.
                  </div>
                </div>
              </div>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => {
                  setActiveTab('guide');
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
              >
                <BookOpen size={14} />
                사용 설명서 먼저 보기
              </button>
            </section>
          )}

          {/* Double-Entry Obligation Alert when over threshold or corporate */}
          {activeTab === 'cases' && !selectedCase && bookkeepingObligation.regime === 'double_entry' && (
            <div className="alert alert-warning no-print" style={{ alignItems: 'center' }}>
              <Scale size={18} style={{ flexShrink: 0 }} />
              <div style={{ flex: 1 }}>
                <strong>{bookkeepingObligation.regimeLabel}:</strong> {bookkeepingObligation.reason}
              </div>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => setActiveTab('export')}
              >
                복식부기 서식 보기
              </button>
            </div>
          )}

          {/* Real-Estate Tax Alert Banner (취득세 60일 · 재산세 7/9월 · 종부세 12월) */}
          {activeTab === 'cases' && !selectedCase && realEstateTaxAlerts.length > 0 && (
            <div className="alert alert-info no-print" style={{ alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
              <BellRing size={18} style={{ flexShrink: 0 }} />
              <div style={{ flex: 1, minWidth: 200 }}>
                <strong>보유부동산 세금 알림 ({realEstateTaxAlerts[0].dDayLabel}):</strong>{' '}
                {realEstateTaxAlerts[0].title} ({realEstateTaxAlerts[0].dueDate})
                {typeof realEstateTaxAlerts[0].estimatedAmount === 'number' &&
                  realEstateTaxAlerts[0].estimatedAmount > 0 &&
                  ` · 예상 ${formatKRW(realEstateTaxAlerts[0].estimatedAmount)}`}
              </div>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => setActiveTab('property_tax')}
              >
                취득세·재산세·종부세 계산 & 알림
              </button>
            </div>
          )}

          {/* Alert Banner when unbooked mobile photos are waiting */}
          {activeTab !== 'inbox' && pendingInboxDocs.length > 0 && (
            <div className="alert alert-warning no-print" style={{ alignItems: 'center' }}>
              <Inbox size={18} style={{ flexShrink: 0 }} />
              <div style={{ flex: 1 }}>
                모바일에서 전송해 둔 <strong>미정리 증빙 사진 {pendingInboxDocs.length}건</strong>이 있습니다. PC에서 한 번에 OCR 인식·세무 기장을 완료하세요.
              </div>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => setActiveTab('inbox')}
              >
                전송함 열기
              </button>
            </div>
          )}

          <Suspense fallback={fallbackLoader}>
            {/* Tab 0: Mobile Quick Send & PC Inbox */}
            {activeTab === 'inbox' && (
              <InboxView
                cases={cases}
                pendingDocs={pendingInboxDocs}
                onLoadBlob={handleLoadBlob}
                onLoadDocumentImage={handleLoadDocumentImage}
                onQuickUploadBatch={handleQuickUploadBatch}
                onProcessInboxDoc={(docItem, dataUrl) => {
                  setEditingLedgerEntry(null);
                  setCaptureInitialFlow('expense');
                  setCaptureInboxItem({ docItem, dataUrl });
                  setCaptureDefaultCaseId(docItem.caseId !== 'inbox' ? docItem.caseId : cases[0]?.id);
                  setCaptureOpen(true);
                }}
                onPreviewDocument={handlePreviewDocument}
                onDeleteDocument={handleDeleteDocument}
              />
            )}

            {/* Tab 1: Property Selection Main Hub */}
            {activeTab === 'cases' &&
              (selectedCase ? (
                <CaseDetailView
                  auctionCase={selectedCase}
                  documents={documents.filter((d) => d.caseId === selectedCase.id)}
                  entries={entries.filter((e) => e.caseId === selectedCase.id)}
                  onBack={() => setSelectedCaseId(null)}
                  onEditCase={(c) => {
                    setEditingCase(c);
                    setCaseModalOpen(true);
                  }}
                  onDeleteCase={handleDeleteCase}
                  onToggleChecklist={handleToggleChecklist}
                  onOpenCapture={(cid, flow) => openCaptureModal(cid, flow)}
                  onEditEntry={openEditLedgerEntry}
                  onQuickPostAcquisition={handleQuickPostAcquisition}
                  onPreviewDocument={handlePreviewDocument}
                  onDeleteDocument={handleDeleteDocument}
                  onDeleteEntry={handleDeleteEntry}
                />
              ) : (
                <div>
                  <div className="kpi-grid">
                    <div className="kpi-card">
                      <div className="kpi-label">관리 중인 물건</div>
                      <div className="kpi-value tabular">{cases.length}건</div>
                      <div className="kpi-sub">
                        {activeBusiness ? `${activeBusiness.businessName} 소속` : '경매 · 공매 · 일반매매 통합'}
                      </div>
                    </div>
                    <div className="kpi-card">
                      <div className="kpi-label">누적 매출 (공급가 · 보증금 제외)</div>
                      <div className="kpi-value tabular" style={{ color: 'var(--success-text)' }}>
                        {formatKRW(dashboardTotals.income)}
                      </div>
                      <div className="kpi-sub">
                        {bookkeepingObligation.regime === 'double_entry'
                          ? '복식부기 적용 대상'
                          : '간편장부 기준 적용'}
                      </div>
                    </div>
                    <div className="kpi-card">
                      <div className="kpi-label">누적 취득원가 (자산)</div>
                      <div className="kpi-value tabular">{formatKRW(dashboardTotals.capital)}</div>
                      <div className="kpi-sub">매입/낙찰가 · 취득세 · 자본적 지출</div>
                    </div>
                    <div className="kpi-card">
                      <div className="kpi-label">누적 당기비용 / 장부</div>
                      <div className="kpi-value tabular">{formatKRW(dashboardTotals.expense)}</div>
                      <div className="kpi-sub">
                        총 {entries.length}건 기장 · 증빙 {documents.length}건
                      </div>
                    </div>
                  </div>

                  <MonthlyCashflowChart
                    entries={entries}
                    isDoubleEntry={bookkeepingObligation.regime === 'double_entry'}
                  />

                  {/* Property Selection Filter Bar + Mobile New Case CTA */}
                  {cases.length > 0 && (
                    <div className="filter-bar" style={{ marginBottom: 18 }}>
                      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                        {(
                          [
                            { id: 'all', label: `전체 (${cases.length})` },
                            { id: 'auction', label: `법원 경매 (${saleTypeCounts.auction})` },
                            { id: 'public_sale', label: `온비드 공매 (${saleTypeCounts.public_sale})` },
                            { id: 'general_sale', label: `일반 매매 (${saleTypeCounts.general_sale})` },
                          ] as { id: 'all' | SaleType; label: string }[]
                        ).map((f) => (
                          <button
                            key={f.id}
                            type="button"
                            className={`chip-btn ${saleTypeFilter === f.id ? 'selected' : ''}`}
                            onClick={() => setSaleTypeFilter(f.id)}
                          >
                            {f.label}
                          </button>
                        ))}
                      </div>

                      <div style={{ display: 'flex', gap: 8, flex: '1 1 220px', maxWidth: 360, marginLeft: 'auto' }}>
                        <div style={{ position: 'relative', flex: 1 }}>
                          <Search
                            size={15}
                            style={{
                              position: 'absolute',
                              left: 10,
                              top: '50%',
                              transform: 'translateY(-50%)',
                              color: 'var(--text-muted)',
                            }}
                          />
                          <input
                            className="input"
                            style={{ width: '100%', paddingLeft: 32 }}
                            placeholder="물건명, 관리번호, 주소 검색"
                            value={caseKeyword}
                            onChange={(e) => setCaseKeyword(e.target.value)}
                          />
                        </div>
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm mobile-only-btn"
                          onClick={() => {
                            setEditingCase(null);
                            setCaseModalOpen(true);
                          }}
                        >
                          <Plus size={15} />
                          물건
                        </button>
                      </div>
                    </div>
                  )}

                  {cases.length === 0 ? (
                    <div className="empty-state">
                      <FolderKanban size={38} color="var(--secondary-text)" />
                      <h3>
                        {activeBusiness
                          ? `[${activeBusiness.businessName}] 첫 물건을 등록해 보세요`
                          : 'Google 로그인 후 사업자별 물건과 세무 장부를 관리해 보세요'}
                      </h3>
                      <p>
                        법원 경매 · 온비드 공매뿐만 아니라 <strong>일반 매매(급매·중개·직거래)</strong> 물건까지 모두 등록해 수입·지출 기장과 홈택스 직접 세무신고를 한 번에 처리할 수 있습니다.
                      </p>
                      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', justifyContent: 'center', marginTop: 6 }}>
                        <button
                          type="button"
                          className="btn btn-primary"
                          onClick={() => {
                            setEditingCase(null);
                            setCaseModalOpen(true);
                          }}
                        >
                          <Plus size={16} />
                          첫 물건 등록하기 (경매 · 공매 · 일반매매)
                        </button>
                        {user && !demoMode && (
                          <button
                            type="button"
                            className="btn btn-secondary"
                            disabled={seedingDemo}
                            onClick={handleSeedDemoToRealAccount}
                          >
                            <Sparkles size={15} />
                            {seedingDemo ? '가상 샘플 생성 중...' : '가상 샘플 데이터 1클릭 채우기 (테스트용)'}
                          </button>
                        )}
                      </div>
                    </div>
                  ) : filteredCases.length === 0 ? (
                    <div className="empty-state">
                      <h3>조건에 맞는 물건이 없습니다</h3>
                      <p>검색어나 거래 유형 필터를 변경하거나 새 물건을 등록해 보세요.</p>
                      <button
                        type="button"
                        className="btn btn-secondary"
                        onClick={() => {
                          setSaleTypeFilter('all');
                          setCaseKeyword('');
                        }}
                      >
                        전체 물건 보기
                      </button>
                    </div>
                  ) : (
                    <div className="case-grid">
                      {filteredCases.map((c) => {
                        const stats = caseStatsMap.get(c.id) || {
                          spent: 0,
                          income: 0,
                          entryCount: 0,
                          docCount: 0,
                        };
                        const doneSteps = c.checklist.filter((i) => i.done).length;
                        const dDay = calculateBalanceDDay(c.balanceDueDate, c.status);
                        const bidRatio = calculateBidRatio(c.winningBidAmount, c.metadata.appraisalAmount);
                        const cSaleType = getCaseSaleType(c);
                        const isGeneral = cSaleType === 'general_sale';
                        const AssetIcon =
                          c.assetType === 'real_estate'
                            ? Building2
                            : c.assetType === 'vehicle'
                              ? Car
                              : Package;

                        return (
                          <article
                            key={c.id}
                            className="case-card"
                            role="button"
                            tabIndex={0}
                            onClick={() => setSelectedCaseId(c.id)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault();
                                setSelectedCaseId(c.id);
                              }
                            }}
                          >
                            <div className="case-card-top">
                              <div style={{ minWidth: 0 }}>
                                <div className="case-number">
                                  {c.caseNumber}
                                  {c.courtName ? ` · ${c.courtName}` : ''}
                                </div>
                                <h3 className="case-title">{c.title}</h3>
                              </div>
                              <div className="case-icon-box">
                                <AssetIcon size={20} />
                              </div>
                            </div>

                            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                              <span
                                className={`tag ${
                                  isGeneral
                                    ? 'tag-green'
                                    : cSaleType === 'public_sale'
                                      ? 'tag-yellow'
                                      : 'tag-cyan'
                                }`}
                              >
                                {SALE_TYPE_LABELS[cSaleType]}
                              </span>
                              <span className="tag tag-blue">{ASSET_TYPE_LABELS[c.assetType]}</span>
                              <span className="tag tag-green">{CASE_STATUS_LABELS[c.status]}</span>
                              {dDay && (
                                <span
                                  className={`tag ${
                                    dDay.severity === 'urgent'
                                      ? 'tag-danger'
                                      : dDay.severity === 'soon'
                                        ? 'tag-amber'
                                        : 'tag-cyan'
                                  }`}
                                >
                                  <CalendarClock size={11} />
                                  {dDay.label}
                                </span>
                              )}
                              {bidRatio !== null && (
                                <span className="tag tag-neutral">
                                  {isGeneral ? `시세 대비 ${bidRatio}%` : `낙찰가율 ${bidRatio}%`}
                                </span>
                              )}
                              <span className="tag tag-neutral">{TAX_TYPE_LABELS[c.taxType]}</span>
                            </div>

                            <div className="case-stats case-stats-3">
                              <div className="case-stat-primary">
                                <span className="case-stat-label">{isGeneral ? '매매가' : '낙찰가'}</span>
                                <span className="case-stat-val tabular">{formatKRW(c.winningBidAmount)}</span>
                              </div>
                              <div>
                                <span className="case-stat-label">기장 지출</span>
                                <span className="case-stat-val tabular">{formatKRW(stats.spent)}</span>
                              </div>
                              <div>
                                <span className="case-stat-label">기장 수입</span>
                                <span
                                  className="case-stat-val tabular"
                                  style={stats.income > 0 ? { color: 'var(--success-text)' } : undefined}
                                >
                                  {formatKRW(stats.income)}
                                </span>
                              </div>
                            </div>

                            <div
                              style={{
                                display: 'flex',
                                justifyContent: 'space-between',
                                fontSize: 12,
                                color: 'var(--text-muted)',
                              }}
                            >
                              <span>
                                증빙 {stats.docCount}건 · 장부 {stats.entryCount}건
                              </span>
                              <span>
                                진행 {doneSteps}/{c.checklist.length}
                              </span>
                            </div>
                          </article>
                        );
                      })}
                    </div>
                  )}
                </div>
              ))}

            {/* Tab 2: Simplified / Double-Entry Ledger */}
            {activeTab === 'ledger' && (
              <LedgerView
                entries={entries}
                cases={cases}
                documents={documents}
                profile={activeTaxProfile}
                onOpenCapture={(flow) => openCaptureModal(undefined, flow)}
                onOpenStatementImport={() => setStatementImportOpen(true)}
                onEditEntry={openEditLedgerEntry}
                onToggleVerified={handleToggleVerified}
                onDeleteEntry={handleDeleteEntry}
                onPreviewDocument={handlePreviewDocument}
                onOpenTaxFiling={() => setActiveTab('export')}
              />
            )}

            {/* Tab 2.5: Held Real-Estate Acquisition / Property / Comprehensive Tax & Alerts */}
            {activeTab === 'property_tax' && (
              <PropertyTaxView
                cases={cases}
                entries={entries}
                profile={activeTaxProfile}
                onUpdateCaseTaxMeta={handleUpdateCaseTaxMeta}
              />
            )}

            {/* Tab 3: Direct Self-Filing Tax & Package Export */}
            {activeTab === 'export' && (
              <TaxExportView
                entries={entries}
                cases={cases}
                batches={batches}
                profile={activeTaxProfile}
                busy={exportBusy}
                onSaveAccountingConfig={async (accountingConfig) => {
                  await handleSaveBusinessSettings({ accountingConfig });
                  setBanner({
                    type: 'success',
                    text: '기초잔액 · 대출 · 자본 · 세무조정 설정이 저장되었습니다.',
                  });
                }}
                onGenerateExport={handleGenerateExport}
              />
            )}

            {/* Tab 4: Settings + Account/Legal/Data Deletion (Play Store compliant on mobile) */}
            {activeTab === 'settings' && (
              <SettingsView
                activeBusiness={activeBusiness}
                businessCount={businesses.length}
                driveConnected={driveConnected}
                userEmail={demoMode ? 'demo@auction-ledger.cloud.run (가상 체험)' : user?.email || ''}
                demoMode={demoMode}
                onSaveBusiness={handleSaveBusinessSettings}
                onSwitchBusiness={() => {
                  persistActiveBusiness(user?.uid, null);
                  setSelectedCaseId(null);
                }}
                onCreateDriveFolderForBusiness={handleCreateDriveFolderForActiveBusiness}
                onConnectDrive={async () => {
                  await handleSignInClick(true, true);
                }}
                onOpenLegal={(tab) => setLegalModal({ open: true, tab })}
                onSignOut={() => (demoMode ? exitDemoMode() : signOutUser())}
                onDeleteAllData={handleDeleteAllUserData}
              />
            )}

            {/* Tab 5: Detailed User Guide */}
            {activeTab === 'guide' && (
              <UserGuidePage
                onJumpTab={(tab) => {
                  setActiveTab(tab);
                  if (tab === 'cases') setSelectedCaseId(null);
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
              />
            )}
          </Suspense>
        </main>
      </div>

      {/* Mobile Bottom Navigation (5 Tabs — 물건선택 메인 first!) */}
      <nav className="mobile-nav no-print" aria-label="모바일 하단 메뉴">
        <button
          type="button"
          className={`mobile-nav-btn ${activeTab === 'cases' ? 'active' : ''}`}
          onClick={() => {
            setActiveTab('cases');
            setSelectedCaseId(null);
          }}
        >
          <FolderKanban size={20} />
          <span>물건선택</span>
        </button>
        <button
          type="button"
          className={`mobile-nav-btn ${activeTab === 'inbox' ? 'active' : ''}`}
          onClick={() => setActiveTab('inbox')}
        >
          <Camera size={20} />
          <span>빠른전송{pendingInboxDocs.length > 0 ? `(${pendingInboxDocs.length})` : ''}</span>
        </button>
        <button
          type="button"
          className={`mobile-nav-btn ${activeTab === 'ledger' ? 'active' : ''}`}
          onClick={() => setActiveTab('ledger')}
        >
          <FileSpreadsheet size={20} />
          <span>세무장부</span>
        </button>
        <button
          type="button"
          className={`mobile-nav-btn ${activeTab === 'export' ? 'active' : ''}`}
          onClick={() => setActiveTab('export')}
        >
          <FileArchive size={20} />
          <span>직접신고</span>
        </button>
        <button
          type="button"
          className={`mobile-nav-btn ${activeTab === 'settings' ? 'active' : ''}`}
          onClick={() => setActiveTab('settings')}
        >
          <Settings size={20} />
          <span>사업자</span>
        </button>
      </nav>

      {/* Lazy-Loaded Modals */}
      <Suspense fallback={null}>
        {caseModalOpen && (
          <CaseModal
            open={caseModalOpen}
            editingCase={editingCase}
            onClose={() => {
              setCaseModalOpen(false);
              setEditingCase(null);
            }}
            onSubmit={handleSaveCase}
          />
        )}

        {captureOpen && (
          <SmartCaptureModal
            open={captureOpen}
            cases={cases}
            existingEntries={entries}
            userProfile={activeTaxProfile}
            defaultCaseId={captureDefaultCaseId}
            initialFlow={captureInitialFlow}
            editingEntry={editingLedgerEntry}
            initialInboxItem={captureInboxItem}
            onClose={() => {
              setCaptureOpen(false);
              setCaptureInboxItem(null);
              setEditingLedgerEntry(null);
            }}
            onSave={handleSaveCapture}
          />
        )}

        {statementImportOpen && (
          <StatementImportModal
            open={statementImportOpen}
            cases={cases}
            existingEntries={entries}
            profile={activeTaxProfile}
            onClose={() => setStatementImportOpen(false)}
            onConfirmImport={handleBatchImportStatements}
          />
        )}

        {legalModal.open && (
          <LegalModal
            open={legalModal.open}
            initialTab={legalModal.tab}
            onClose={() => setLegalModal((prev) => ({ ...prev, open: false }))}
          />
        )}
      </Suspense>

      <ConfirmDriveModal
        details={pendingDriveAction?.details || null}
        busy={driveActionBusy}
        onConfirm={executePendingDriveAction}
        onCancel={() => setPendingDriveAction(null)}
      />

      <ConfirmModal
        config={pendingConfirm?.config || null}
        busy={confirmBusy}
        onConfirm={executePendingConfirm}
        onCancel={() => setPendingConfirm(null)}
      />

      {/* Document Image Preview Modal */}
      {previewDoc && (
        <div className="modal-backdrop" role="presentation" onClick={() => setPreviewDoc(null)}>
          <div
            className="modal-panel"
            role="dialog"
            aria-modal="true"
            aria-labelledby="preview-doc-title"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="modal-header">
              <h2 id="preview-doc-title">{previewDoc.title}</h2>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => setPreviewDoc(null)}
                aria-label="닫기"
              >
                <X size={18} />
              </button>
            </div>
            <div className="modal-body" style={{ textAlign: 'center', background: '#171717' }}>
              <img
                src={previewDoc.dataUrl}
                alt={previewDoc.title}
                style={{ maxWidth: '100%', maxHeight: '70vh', objectFit: 'contain' }}
              />
            </div>
            <div className="modal-footer">
              {previewDoc.driveUrl && (
                <a
                  href={previewDoc.driveUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn btn-secondary"
                >
                  <ExternalLink size={15} />
                  Google Drive에서 열기
                </a>
              )}
              <button type="button" className="btn btn-primary" onClick={() => setPreviewDoc(null)}>
                닫기
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Always-available Zero-Cost In-App HelpBot & Error 119 Diagnostic Assistant */}
      <HelpBotWidget
        activeTab={activeTab}
        demoMode={demoMode}
        profile={activeTaxProfile}
        cases={cases}
        entries={entries}
        pendingInboxCount={pendingInboxDocs.length}
        regimeLabel={bookkeepingObligation.regimeLabel}
        onNavigateTab={(tab) => {
          setActiveTab(tab);
          if (tab === 'cases') setSelectedCaseId(null);
        }}
        onOpenCapture={() => {
          setCaptureDefaultCaseId(selectedCase?.id || cases[0]?.id || '');
          setCaptureInitialFlow('expense');
          setCaptureInboxItem(null);
          setEditingLedgerEntry(null);
          setCaptureOpen(true);
        }}
      />
    </div>
  );
}
export default App;
