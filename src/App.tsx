import React, { useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUpRight,
  Building2,
  CalendarClock,
  Camera,
  Car,
  ExternalLink,
  FileArchive,
  FileSpreadsheet,
  FolderKanban,
  Inbox,
  LogOut,
  Package,
  Plus,
  Scale,
  Search,
  Settings,
  X,
} from 'lucide-react';
import {
  auth,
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
  deleteAuctionCase,
  deleteBusinessEntity,
  deleteDocumentAndBlob,
  deleteLedgerEntry,
  fetchAllUserBlobsByDocId,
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
import {
  ASSET_TYPE_LABELS,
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
import {
  generateEvidencePdf,
  generateFullTaxPackage,
  generateSimplifiedLedgerExcel,
  triggerBrowserDownload,
} from './lib/taxExportPackage';
import { clearAccessToken, hasValidAccessToken, initGoogleAuth } from './services/googleAuth';
import {
  buildStandardEvidenceFilename,
  ensureArchiveRootFolder,
  ensureBusinessDriveFolder,
  formatBusinessFolderName,
  uploadEvidenceToDrive,
  uploadTaxPackageToDrive,
} from './services/googleDrive';
import type {
  AuctionCase,
  AuctionDocument,
  BusinessEntity,
  ExportBatch,
  LedgerEntry,
  SaleType,
  UserProfile,
} from './types/domain';
import { GoogleAuthButton } from './components/GoogleAuthButton';
import { BusinessSelectorView } from './components/BusinessSelectorView';
import { CaseModal } from './components/CaseModal';
import { CaseDetailView } from './components/CaseDetailView';
import { SmartCaptureModal, type SmartCaptureSavePayload } from './components/SmartCaptureModal';
import { LedgerView } from './components/LedgerView';
import { TaxExportView } from './components/TaxExportView';
import { SettingsView } from './components/SettingsView';
import { InboxView } from './components/InboxView';
import { ConfirmDriveModal, type DriveConfirmDetails } from './components/ConfirmDriveModal';

type NavTab = 'inbox' | 'cases' | 'ledger' | 'export' | 'settings';

export function App() {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [driveConnected, setDriveConnected] = useState(false);
  const [authNotice, setAuthNotice] = useState<{ message: string; showExternalLink?: boolean } | null>(null);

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

  // Explicit confirmation modal for mutating Google Drive operations
  const [pendingDriveAction, setPendingDriveAction] = useState<{
    details: DriveConfirmDetails;
    run: () => Promise<void>;
  } | null>(null);
  const [driveActionBusy, setDriveActionBusy] = useState(false);

  useEffect(() => {
    initGoogleAuth();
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

    const unsubAuth = onAuthStateChanged(auth, (nextUser) => {
      cleanupSubs();
      setUser(nextUser);
      setAuthReady(true);
      setActiveBusinessId(null);
      setSelectedCaseId(null);

      if (!nextUser) {
        clearAccessToken();
        setDriveConnected(false);
        setProfile(null);
        setBusinesses([]);
        setBusinessesLoaded(false);
        setAllCases([]);
        setAllDocuments([]);
        setAllEntries([]);
        setAllBatches([]);
        return;
      }

      setBusinessesLoaded(false);
      setDriveConnected(hasValidAccessToken());
      unsubProfile = subscribeUserProfile(nextUser.uid, setProfile);
      unsubBusinesses = subscribeBusinesses(nextUser.uid, (list) => {
        setBusinesses(list);
        setBusinessesLoaded(true);
      });
      unsubCases = subscribeAuctionCases(nextUser.uid, setAllCases);
      unsubDocs = subscribeDocuments(nextUser.uid, setAllDocuments);
      unsubEntries = subscribeLedgerEntries(nextUser.uid, setAllEntries);
      unsubBatches = subscribeExportBatches(nextUser.uid, setAllBatches);
    });

    return () => {
      cleanupSubs();
      unsubAuth();
    };
  }, []);

  const activeBusiness = useMemo(
    () => businesses.find((b) => b.id === activeBusinessId) || null,
    [businesses, activeBusinessId]
  );

  const primaryBusinessId = businesses[0]?.id;

  // Scope all records strictly to the currently logged-in business entity
  // (Legacy records created before multi-business support default to the user's first business)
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
      updatedAt: activeBusiness.updatedAt,
    };
  }, [activeBusiness, profile]);

  const ensureSignedIn = async (requestDriveScope = false): Promise<User | null> => {
    if (auth.currentUser && (!requestDriveScope || hasValidAccessToken())) {
      return auth.currentUser;
    }
    setAuthNotice(null);
    const outcome = await signInWithGoogle({ requestDriveScope });
    if (outcome.user) {
      setDriveConnected(outcome.driveConnected || hasValidAccessToken());
      return outcome.user;
    }
    setAuthNotice({
      message: outcome.errorMessage || 'Google 로그인을 완료해야 데이터를 저장할 수 있습니다.',
      showExternalLink: outcome.needsExternalBrowser || isEmbeddedPreview(),
    });
    return null;
  };

  const handleSignInClick = async (requestDriveScope = false) => {
    const signed = await ensureSignedIn(requestDriveScope);
    if (signed) {
      setBanner({
        type: 'success',
        text: requestDriveScope
          ? 'Google 계정 및 Google Drive 권한이 연결되었습니다.'
          : `${signed.displayName || signed.email} 계정으로 로그인되었습니다.`,
      });
    }
  };

  const handleCreateBusiness = async (
    data: Omit<BusinessEntity, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>,
    createDriveFolderNow: boolean
  ) => {
    const current = await ensureSignedIn(createDriveFolderNow);
    if (!current) throw new Error('Google 로그인 후 사업자를 등록할 수 있습니다.');

    const newId = await createBusinessEntity(current.uid, data);
    // Sync default root profile if not created yet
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

    setActiveBusinessId(newId);
    setActiveTab('cases');
    setSelectedCaseId(null);

    if (createDriveFolderNow) {
      const folderLabel = formatBusinessFolderName(tempBiz);
      setPendingDriveAction({
        details: {
          actionLabel: '새 사업자 전용 Google Drive 폴더 생성',
          targetDescription: `/낙찰장부_아카이브/${folderLabel}`,
          itemCount: 1,
          detailNote: '이 사업자의 모든 경매 사건 증빙과 세무사 전달 패키지가 이 폴더에 분리 보관됩니다.',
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
    const current = await ensureSignedIn(true);
    if (!current) return;
    const folderLabel = formatBusinessFolderName(activeBusiness);
    setPendingDriveAction({
      details: {
        actionLabel: '사업자 전용 Google Drive 폴더 생성 / 연결',
        targetDescription: `/낙찰장부_아카이브/${folderLabel}`,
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
    if (!window.confirm(`[${b.businessName}] 사업자를 삭제할까요?`)) return;
    await deleteBusinessEntity(b.id);
    if (activeBusinessId === b.id) setActiveBusinessId(null);
    setBanner({ type: 'info', text: `[${b.businessName}] 사업자가 삭제되었습니다.` });
  };

  const handleSaveCase = async (
    payload: Omit<AuctionCase, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>
  ) => {
    const current = await ensureSignedIn(false);
    if (!current) throw new Error('Google 로그인 후 사건을 저장할 수 있습니다.');
    if (!activeBusiness) throw new Error('먼저 로그인할 사업자를 선택해 주세요.');

    const scopedPayload = {
      ...payload,
      businessId: activeBusiness.id,
    };

    if (editingCase) {
      await updateAuctionCase(editingCase.id, scopedPayload);
      setBanner({ type: 'success', text: `[${payload.caseNumber}] 사건 정보가 수정되었습니다.` });
    } else {
      const id = await createAuctionCase(current.uid, scopedPayload);
      setSelectedCaseId(id);
      setBanner({
        type: 'success',
        text: `[${activeBusiness.businessName}]에 [${payload.caseNumber}] 사건이 등록되었습니다.`,
      });
    }
    setEditingCase(null);
  };

  const handleDeleteCase = async (c: AuctionCase) => {
    if (!window.confirm(`[${c.caseNumber}] ${c.title} 사건을 삭제할까요?`)) return;
    await deleteAuctionCase(c.id);
    if (selectedCaseId === c.id) setSelectedCaseId(null);
    setBanner({ type: 'info', text: '사건이 삭제되었습니다.' });
  };

  const handleQuickPostAcquisition = async (c: AuctionCase) => {
    const current = await ensureSignedIn(false);
    if (!current || !activeBusiness) return;
    if (c.winningBidAmount <= 0) {
      setBanner({ type: 'info', text: '낙찰가가 0원입니다. 기본정보 수정에서 낙찰가를 먼저 입력해 주세요.' });
      return;
    }
    const existingBidEntries = entries.filter(
      (e) => e.caseId === c.id && e.auctionCategory === '낙찰가/잔금'
    );
    if (existingBidEntries.length > 0) {
      const ok = window.confirm(
        `이미 이 사건에 '낙찰가/잔금' 항목이 ${existingBidEntries.length}건 기장되어 있습니다. 추가로 기장할까요?`
      );
      if (!ok) return;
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

    if (deposit > 0) {
      const txDate = c.bidDate || todayISO();
      const evCode = generateNextEvidenceCode(workingEntries, txDate);
      await createLedgerEntry(current.uid, {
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
      });
      workingEntries.push({
        id: 'tmp-dep',
        ownerId: current.uid,
        businessId: activeBusiness.id,
        caseId: c.id,
        evidenceCode: evCode,
        transactionDate: txDate,
        ledgerSection: 'fixed_asset',
        auctionCategory: '낙찰가/잔금',
        description: '',
        counterpartyName: '',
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
        memo: '',
        createdAt: '',
        updatedAt: '',
      });
      createdCount++;
    }

    if (balance > 0) {
      const txDate = c.balanceDueDate || todayISO();
      const evCode = generateNextEvidenceCode(workingEntries, txDate);
      await createLedgerEntry(current.uid, {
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
      await updateAuctionCase(c.id, { status: 'balance_paid' });
    }

    setBanner({
      type: 'success',
      text:
        createdCount === 2
          ? `${isGeneralSale ? '계약금' : '입찰보증금'}(${formatKRW(deposit)})과 잔금(${formatKRW(balance)})이 고정자산(취득원가)으로 자동 기장되었습니다.`
          : `${isGeneralSale ? '매매가' : '낙찰가'}(${formatKRW(c.winningBidAmount)})가 고정자산(취득원가)으로 자동 기장되었습니다.`,
    });
  };

  const handleToggleChecklist = async (c: AuctionCase, itemId: string) => {
    const updated = c.checklist.map((item) =>
      item.id === itemId ? { ...item, done: !item.done } : item
    );
    await updateAuctionCase(c.id, { checklist: updated });
  };

  const handleQuickUploadBatch = async (params: {
    caseId: string;
    memo: string;
    photos: Array<{ filename: string; compressed: CompressedImageResult }>;
  }) => {
    const current = await ensureSignedIn(false);
    if (!current || !activeBusiness) {
      throw new Error('Google 로그인 및 사업자 선택 후 전송할 수 있습니다.');
    }
    for (const photo of params.photos) {
      await createDocumentWithBlob({
        uid: current.uid,
        docData: {
          businessId: activeBusiness.id,
          caseId: params.caseId || 'inbox',
          docCategory: 'etc',
          originalFilename: photo.filename,
          mimeType: photo.compressed.mimeType,
          driveFileId: '',
          driveWebUrl: '',
          ocrStatus: 'pending',
          ocrConfidence: 0,
          ocrSummary: params.memo || '',
        },
        imageDataUrl: photo.compressed.dataUrl,
        imageMimeType: photo.compressed.mimeType,
        imageByteSize: photo.compressed.byteSize,
      });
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
      await updateDocument(payload.existingDocumentId, {
        caseId: payload.caseId,
        docCategory: payload.docCategory,
        driveFileId: driveResult?.fileId || '',
        driveWebUrl: driveResult?.webViewLink || '',
        ocrStatus: payload.ocrStatus,
        ocrConfidence: payload.ocrConfidence,
        ocrSummary: payload.ocrSummary,
      });
    } else if (payload.compressedImage) {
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
        imageDataUrl: payload.compressedImage.dataUrl,
        imageMimeType: payload.compressedImage.mimeType,
        imageByteSize: payload.compressedImage.byteSize,
      });
      documentId = createdDoc.documentId;
    }

    if (payload.saveToLedger) {
      await createLedgerEntry(uid, {
        ...payload.ledgerData,
        businessId: business.id,
        caseId: payload.caseId,
        documentId,
        driveWebUrl: driveResult?.webViewLink || '',
      });
    }

    setCaptureInboxItem(null);
    setBanner({
      type: 'success',
      text: driveResult
        ? `증빙(${payload.ledgerData.evidenceCode})이 [${business.businessName}] 간편장부 및 Google Drive 전용 폴더에 저장되었습니다.`
        : payload.saveToLedger
          ? `증빙(${payload.ledgerData.evidenceCode})이 [${business.businessName}] 간편장부에 자동 기장되었습니다.`
          : '서류가 사건 서류함에 보관되었습니다.',
    });
  };

  const handleSaveCapture = async (payload: SmartCaptureSavePayload) => {
    const current = await ensureSignedIn(payload.uploadToDrive);
    if (!current || !activeBusiness) throw new Error('Google 로그인 및 사업자 선택 후 저장할 수 있습니다.');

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
          actionLabel: '증빙 이미지 사업자 전용 Google Drive 폴더 업로드 및 간편장부 기장',
          targetDescription: `/낙찰장부_아카이브/${bizFolder}/[${ASSET_TYPE_LABELS[targetCase.assetType]}] ${targetCase.caseNumber}/${stdName}`,
          itemCount: 1,
          detailNote: '확인 시 원본 증빙 이미지가 해당 사업자 전용 Drive 폴더에 업로드되고 간편장부에 링크가 함께 기록됩니다.',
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
    if (!docItem.blobId) return;
    const blob = await fetchDocumentBlob(docItem.blobId);
    if (!blob) {
      setBanner({ type: 'info', text: '저장된 이미지를 찾을 수 없습니다.' });
      return;
    }
    setPreviewDoc({
      title: docItem.originalFilename,
      dataUrl: blob.dataUrl,
      driveUrl: docItem.driveWebUrl,
    });
  };

  const handleGenerateExport = async (params: {
    periodStart: string;
    periodEnd: string;
    caseIdFilter: string;
    mode: 'excel' | 'pdf' | 'zip' | 'drive';
    bookkeepingMode: BookkeepingModeChoice;
    filteredEntries: LedgerEntry[];
  }) => {
    const current = await ensureSignedIn(params.mode === 'drive');
    if (!current || !activeBusiness) return;

    const targetCases =
      params.caseIdFilter === 'all'
        ? cases
        : cases.filter((c) => c.id === params.caseIdFilter);

    setExportBusy(true);
    setBanner(null);
    try {
      const blobsByDocId =
        params.mode === 'excel' ? {} : await fetchAllUserBlobsByDocId(current.uid);

      if (params.mode === 'excel') {
        const res = await generateSimplifiedLedgerExcel({
          entries: params.filteredEntries,
          cases: targetCases,
          profile: activeTaxProfile,
          periodStart: params.periodStart,
          periodEnd: params.periodEnd,
          bookkeepingMode: params.bookkeepingMode,
        });
        triggerBrowserDownload(res.blob, res.filename);
        await createExportBatch(current.uid, {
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
        const res = await generateEvidencePdf({
          entries: params.filteredEntries,
          cases: targetCases,
          blobsByDocId,
          profile: activeTaxProfile,
          periodStart: params.periodStart,
          periodEnd: params.periodEnd,
        });
        triggerBrowserDownload(res.blob, res.filename);
        setBanner({ type: 'success', text: `증빙 합본 PDF(${res.filename})를 다운로드했습니다.` });
        return;
      }

      const pkg = await generateFullTaxPackage({
        entries: params.filteredEntries,
        cases: targetCases,
        blobsByDocId,
        profile: activeTaxProfile,
        periodStart: params.periodStart,
        periodEnd: params.periodEnd,
        bookkeepingMode: params.bookkeepingMode,
      });

      if (params.mode === 'zip') {
        triggerBrowserDownload(pkg.zipBlob, pkg.zipFilename);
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
        });
        setBanner({
          type: 'success',
          text: `세무사 전달 패키지(${pkg.zipFilename})가 생성되어 다운로드되었습니다.`,
        });
        return;
      }

      const bizFolder = formatBusinessFolderName(activeBusiness);
      const folderLabel = `${params.periodStart}_${params.periodEnd}_세무사전달`;
      setPendingDriveAction({
        details: {
          actionLabel: '세무사 전달용 엑셀 및 증빙 합본 PDF 사업자 전용 Drive 업로드',
          targetDescription: `/낙찰장부_아카이브/${bizFolder}/_기간별_세무사전달패키지/${folderLabel}`,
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
      setDriveActionBusy(false);
    }
  };

  const selectedCase = useMemo(
    () => cases.find((c) => c.id === selectedCaseId) || null,
    [cases, selectedCaseId]
  );

  const dashboardTotals = useMemo(() => {
    let capital = 0;
    let expense = 0;
    let income = 0;
    let warningCount = 0;
    for (const e of entries) {
      if (e.ledgerSection === 'fixed_asset') capital += e.totalAmount;
      else if (e.ledgerSection === 'expense') expense += e.totalAmount;
      else income += e.totalAmount;
      if (e.warningFlags.length > 0) warningCount++;
    }
    return { capital, expense, income, warningCount };
  }, [entries]);

  const pendingInboxDocs = useMemo(
    () => documents.filter((d) => d.ocrStatus === 'pending'),
    [documents]
  );

  const bookkeepingObligation = useMemo(
    () => evaluateBookkeepingObligation(activeTaxProfile, dashboardTotals.income, 'auto'),
    [activeTaxProfile, dashboardTotals.income]
  );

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

  // Step 2 Gate: Signed into Google -> Must set up first business OR pick which business to log into!
  if (user && !businessesLoaded) {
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

  if (user && businessesLoaded && !activeBusiness) {
    return (
      <>
        <BusinessSelectorView
          userEmail={user.email || ''}
          userName={user.displayName || ''}
          businesses={businesses}
          allCases={allCases}
          allEntries={allEntries}
          onSelectBusiness={(bizId) => {
            setActiveBusinessId(bizId);
            setActiveTab('cases');
            setSelectedCaseId(null);
            setSaleTypeFilter('all');
            setCaseKeyword('');
          }}
          onCreateBusiness={handleCreateBusiness}
          onDeleteBusiness={handleDeleteBusiness}
          onSignOutGoogle={() => signOutUser()}
        />
        <ConfirmDriveModal
          details={pendingDriveAction?.details || null}
          busy={driveActionBusy}
          onConfirm={executePendingDriveAction}
          onCancel={() => setPendingDriveAction(null)}
        />
      </>
    );
  }

  const pageTitle =
    activeTab === 'inbox'
      ? '모바일 빠른 전송 · PC 정리함'
      : activeTab === 'cases'
        ? selectedCase
          ? `${selectedCase.caseNumber} · ${selectedCase.title}`
          : '물건 선택 (경매 · 공매 · 일반매매)'
        : activeTab === 'ledger'
          ? '세무 장부 원장 (수입 · 지출 직접기장)'
          : activeTab === 'export'
            ? '직접 세무신고 · 복식부기/간편장부 서식'
            : '사업자 세무 · Google Drive 설정';

  return (
    <div className="app-shell">
      {/* Desktop Sidebar */}
      <aside className="sidebar" aria-label="주 메뉴">
        <div className="brand">
          <div className="brand-mark">낙</div>
          <div>
            <div className="brand-title">낙찰장부</div>
            <div className="brand-sub">셀프 세무기장 · 홈택스 직접신고</div>
          </div>
        </div>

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
                  setActiveBusinessId(null);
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
            <span>사업자 · Drive 설정</span>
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
                구글 로그아웃
              </button>
            </>
          ) : (
            <GoogleAuthButton
              onClick={() => handleSignInClick(false)}
              label="Google 로그인"
              variant="light"
              fullWidth
            />
          )}
        </div>
      </aside>

      {/* Main Content */}
      <div className="main-area">
        <header className="topbar">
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
                  setActiveBusinessId(null);
                  setSelectedCaseId(null);
                }}
              >
                <ArrowLeftRight size={14} />
                {activeBusiness.businessName} (전환)
              </button>
            )}
            {!user && authReady && (
              <GoogleAuthButton onClick={() => handleSignInClick(false)} label="Google 로그인" />
            )}
            <button
              type="button"
              className="btn btn-secondary btn-sm"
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
              className="btn btn-secondary btn-sm"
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
              지출 기장 · 촬영
            </button>
          </div>
        </header>

        <main className="page-content">
          {authNotice && (
            <div className="alert alert-warning" role="alert">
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
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setAuthNotice(null)}>
                <X size={15} />
              </button>
            </div>
          )}

          {banner && (
            <div className={`alert alert-${banner.type}`} role="status">
              <div style={{ flex: 1 }}>{banner.text}</div>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setBanner(null)}>
                <X size={15} />
              </button>
            </div>
          )}

          {!user && authReady && (
            <div className="alert alert-info">
              <div style={{ flex: 1 }}>
                <strong>Google 계정으로 로그인하면</strong> 내 사업자별 워크스페이스를 설정하고, 물건별 수입·지출 기장부터{' '}
                <strong>홈택스 직접 세무신고(간편장부·복식부기)</strong>까지 기장료 없이 직접 관리할 수 있습니다.
              </div>
            </div>
          )}

          {/* Double-Entry Obligation Alert when general taxpayer >= 80M or corporate */}
          {user && activeTab === 'cases' && !selectedCase && bookkeepingObligation.regime === 'double_entry' && (
            <div className="alert alert-warning" style={{ alignItems: 'center' }}>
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

          {/* Alert Banner when unbooked mobile photos are waiting */}
          {user && activeTab !== 'inbox' && pendingInboxDocs.length > 0 && (
            <div className="alert alert-warning" style={{ alignItems: 'center' }}>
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

          {/* Tab 0: Mobile Quick Send & PC Inbox */}
          {activeTab === 'inbox' && (
            <InboxView
              cases={cases}
              pendingDocs={pendingInboxDocs}
              onQuickUploadBatch={handleQuickUploadBatch}
              onProcessInboxDoc={(docItem, dataUrl) => {
                setEditingLedgerEntry(null);
                setCaptureInitialFlow('expense');
                setCaptureInboxItem({ docItem, dataUrl });
                setCaptureDefaultCaseId(docItem.caseId !== 'inbox' ? docItem.caseId : cases[0]?.id);
                setCaptureOpen(true);
              }}
              onPreviewDocument={handlePreviewDocument}
              onDeleteDocument={async (d) => {
                await deleteDocumentAndBlob(d);
              }}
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
                onDeleteDocument={(d) => deleteDocumentAndBlob(d)}
                onDeleteEntry={(id) => deleteLedgerEntry(id)}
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
                    <div className="kpi-label">누적 수입 (매출 · 수익)</div>
                    <div className="kpi-value tabular" style={{ color: 'var(--success-text)' }}>
                      {formatKRW(dashboardTotals.income)}
                    </div>
                    <div className="kpi-sub">
                      {bookkeepingObligation.regime === 'double_entry'
                        ? '복식부기 의무 대상'
                        : '간편장부 기준 적용'}
                    </div>
                  </div>
                  <div className="kpi-card">
                    <div className="kpi-label">누적 취득원가 (고정자산)</div>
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

                {/* Property Selection Filter Bar */}
                {cases.length > 0 && (
                  <div className="filter-bar" style={{ marginBottom: 18 }}>
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                      {(
                        [
                          { id: 'all', label: `전체 물건 (${cases.length})` },
                          {
                            id: 'auction',
                            label: `법원 경매 (${cases.filter((c) => getCaseSaleType(c) === 'auction').length})`,
                          },
                          {
                            id: 'public_sale',
                            label: `온비드 공매 (${cases.filter((c) => getCaseSaleType(c) === 'public_sale').length})`,
                          },
                          {
                            id: 'general_sale',
                            label: `일반 매매 (${cases.filter((c) => getCaseSaleType(c) === 'general_sale').length})`,
                          },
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

                    <div style={{ position: 'relative', flex: '1 1 200px', maxWidth: 280, marginLeft: 'auto' }}>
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
                      {user ? (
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
                      ) : (
                        <GoogleAuthButton
                          onClick={() => handleSignInClick(false)}
                          label="Google 로그인 후 사업자 설정하기"
                        />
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
                      const caseEntries = entries.filter((e) => e.caseId === c.id);
                      const caseDocs = documents.filter((d) => d.caseId === c.id);
                      const spentSum = caseEntries
                        .filter((e) => e.ledgerSection !== 'income')
                        .reduce((acc, e) => acc + e.totalAmount, 0);
                      const incomeSum = caseEntries
                        .filter((e) => e.ledgerSection === 'income')
                        .reduce((acc, e) => acc + e.totalAmount, 0);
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
                          onClick={() => setSelectedCaseId(c.id)}
                        >
                          <div className="case-card-top">
                            <div>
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

                          <div className="case-stats" style={{ gridTemplateColumns: 'repeat(3, 1fr)' }}>
                            <div>
                              <span className="case-stat-label">{isGeneral ? '매매가' : '낙찰가'}</span>
                              <span className="case-stat-val tabular">{formatKRW(c.winningBidAmount)}</span>
                            </div>
                            <div>
                              <span className="case-stat-label">기장 지출</span>
                              <span className="case-stat-val tabular">{formatKRW(spentSum)}</span>
                            </div>
                            <div>
                              <span className="case-stat-label">기장 수입</span>
                              <span
                                className="case-stat-val tabular"
                                style={incomeSum > 0 ? { color: 'var(--success-text)' } : undefined}
                              >
                                {formatKRW(incomeSum)}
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
                              증빙 {caseDocs.length}건 · 장부 {caseEntries.length}건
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
              onEditEntry={openEditLedgerEntry}
              onToggleVerified={(entry) =>
                updateLedgerEntry(entry.id, { isVerified: !entry.isVerified })
              }
              onDeleteEntry={(id) => deleteLedgerEntry(id)}
              onPreviewDocument={handlePreviewDocument}
              onOpenTaxFiling={() => setActiveTab('export')}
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
              onGenerateExport={handleGenerateExport}
            />
          )}

          {/* Tab 4: Settings */}
          {activeTab === 'settings' && (
            <SettingsView
              activeBusiness={activeBusiness}
              businessCount={businesses.length}
              driveConnected={driveConnected}
              onSaveBusiness={async (data) => {
                if (!activeBusiness) return;
                await updateBusinessEntity(activeBusiness.id, data);
              }}
              onSwitchBusiness={() => {
                setActiveBusinessId(null);
                setSelectedCaseId(null);
              }}
              onCreateDriveFolderForBusiness={handleCreateDriveFolderForActiveBusiness}
              onConnectDrive={async () => {
                await handleSignInClick(true);
              }}
            />
          )}
        </main>
      </div>

      {/* Mobile Bottom Navigation (5 Tabs — 물건선택 메인 first!) */}
      <nav className="mobile-nav" aria-label="모바일 하단 메뉴">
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

      {/* Floating Quick Capture Button (hidden when already on Inbox quick-send screen) */}
      {activeTab !== 'inbox' && (
        <button
          type="button"
          className="fab-capture"
          onClick={() => {
            if (typeof window !== 'undefined' && window.innerWidth <= 768) {
              setActiveTab('inbox');
            } else {
              openCaptureModal(undefined, 'expense');
            }
          }}
          aria-label="현장 서류 촬영 및 세무 기장"
        >
          <Camera size={18} />
          <span>증빙 촬영</span>
        </button>
      )}

      {/* Modals */}
      <CaseModal
        open={caseModalOpen}
        editingCase={editingCase}
        onClose={() => {
          setCaseModalOpen(false);
          setEditingCase(null);
        }}
        onSubmit={handleSaveCase}
      />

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

      <ConfirmDriveModal
        details={pendingDriveAction?.details || null}
        busy={driveActionBusy}
        onConfirm={executePendingDriveAction}
        onCancel={() => setPendingDriveAction(null)}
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
    </div>
  );
}
export default App;
