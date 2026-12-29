import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  Camera,
  CheckCircle2,
  FileSpreadsheet,
  HardDriveUpload,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import type {
  AuctionCase,
  AuctionDocument,
  DocCategory,
  EvidenceType,
  ExpenditureNature,
  LedgerEntry,
  LedgerSection,
  ParsedOcrFields,
  PaymentMethod,
  UserProfile,
} from '../types/domain';
import {
  buildClassificationFromOcr,
  classifyAuctionExpense,
  DOC_CATEGORY_LABELS,
  EVIDENCE_TYPE_LABELS,
  EXPENDITURE_NATURE_LABELS,
  EXPENSE_CATEGORIES,
  findCategoryDef,
  formatKRW,
  generateNextEvidenceCode,
  INCOME_CATEGORIES,
  LEDGER_SECTION_LABELS,
  PAYMENT_METHOD_LABELS,
  todayISO,
  type TransactionFlow,
} from '../lib/taxBookkeepingEngine';
import {
  compressImageForStorage,
  generateSampleReceiptBlob,
  runBrowserKoreanOcr,
  type CompressedImageResult,
} from '../lib/koreanOcrParser';

export interface SmartCaptureSavePayload {
  existingDocumentId?: string;
  editingEntryId?: string;
  caseId: string;
  saveToLedger: boolean;
  uploadToDrive: boolean;
  docCategory: DocCategory;
  originalFilename: string;
  compressedImage: CompressedImageResult | null;
  originalBlob: Blob | null;
  ocrStatus: 'done' | 'manual' | 'failed';
  ocrConfidence: number;
  ocrSummary: string;
  ledgerData: {
    evidenceCode: string;
    transactionDate: string;
    ledgerSection: LedgerSection;
    auctionCategory: string;
    description: string;
    counterpartyName: string;
    counterpartyBizNo: string;
    supplyAmount: number;
    vatAmount: number;
    totalAmount: number;
    paymentMethod: PaymentMethod;
    evidenceType: EvidenceType;
    isVatDeductible: boolean;
    expenditureNature: ExpenditureNature;
    warningFlags: string[];
    isVerified: boolean;
    memo: string;
  };
}

interface SmartCaptureModalProps {
  open: boolean;
  cases: AuctionCase[];
  existingEntries: LedgerEntry[];
  userProfile: UserProfile | null;
  defaultCaseId?: string;
  initialFlow?: TransactionFlow;
  editingEntry?: LedgerEntry | null;
  initialInboxItem?: { docItem: AuctionDocument; dataUrl: string } | null;
  onClose: () => void;
  onSave: (payload: SmartCaptureSavePayload) => Promise<void>;
}

const EXPENSE_QUICK_IDS = ['낙찰가/잔금', '취득세·등록세', '법무사·등기비', '취득 중개보수', '자본적지출(수리)', '중개보수', '대출이자'];
const INCOME_QUICK_IDS = ['매도대금(양도/매각)', '계약금·중도금 수령', '월세·임대료 수입', '임대보증금 수령', '배당금·공탁금 수령'];

export const SmartCaptureModal: React.FC<SmartCaptureModalProps> = ({
  open,
  cases,
  existingEntries,
  userProfile,
  defaultCaseId,
  initialFlow = 'expense',
  editingEntry = null,
  initialInboxItem,
  onClose,
  onSave,
}) => {
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const albumInputRef = useRef<HTMLInputElement>(null);

  const [caseId, setCaseId] = useState(defaultCaseId || cases[0]?.id || '');
  const [originalBlob, setOriginalBlob] = useState<Blob | null>(null);
  const [originalFilename, setOriginalFilename] = useState('');
  const [compressed, setCompressed] = useState<CompressedImageResult | null>(null);
  const [ocrRunning, setOcrRunning] = useState(false);
  const [ocrProgress, setOcrProgress] = useState(0);
  const [ocrStatusMsg, setOcrStatusMsg] = useState('');
  const [parsed, setParsed] = useState<ParsedOcrFields | null>(null);

  // Editable form state
  const [txFlow, setTxFlow] = useState<TransactionFlow>(initialFlow);
  const [saveToLedger, setSaveToLedger] = useState(true);
  const [uploadToDrive, setUploadToDrive] = useState(true);
  const [docCategory, setDocCategory] = useState<DocCategory>('tax_registration');
  const [transactionDate, setTransactionDate] = useState(todayISO());
  const [auctionCategory, setAuctionCategory] = useState('취득세·등록세');
  const [ledgerSection, setLedgerSection] = useState<LedgerSection>('fixed_asset');
  const [expenditureNature, setExpenditureNature] = useState<ExpenditureNature>('acquisition');
  const [description, setDescription] = useState('');
  const [counterpartyName, setCounterpartyName] = useState('');
  const [counterpartyBizNo, setCounterpartyBizNo] = useState('');
  const [totalAmount, setTotalAmount] = useState(0);
  const [supplyAmount, setSupplyAmount] = useState(0);
  const [vatAmount, setVatAmount] = useState(0);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('card');
  const [evidenceType, setEvidenceType] = useState<EvidenceType>('credit_card');
  const [isVatDeductible, setIsVatDeductible] = useState(false);
  const [warningFlags, setWarningFlags] = useState<string[]>([]);
  const [memo, setMemo] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    setOriginalBlob(null);
    setOriginalFilename('');
    setCompressed(null);
    setOcrRunning(false);
    setOcrProgress(0);
    setOcrStatusMsg('');
    setParsed(null);
    setError('');

    if (editingEntry) {
      const catDef = findCategoryDef(editingEntry.auctionCategory);
      const entryFlow: TransactionFlow =
        editingEntry.ledgerSection === 'income' || catDef.flow === 'income' ? 'income' : 'expense';
      setCaseId(editingEntry.caseId);
      setTxFlow(entryFlow);
      setSaveToLedger(true);
      setUploadToDrive(false);
      setDocCategory(catDef.defaultDocCategory);
      setTransactionDate(editingEntry.transactionDate);
      setAuctionCategory(catDef.id);
      setLedgerSection(editingEntry.ledgerSection);
      setExpenditureNature(editingEntry.expenditureNature);
      setDescription(editingEntry.description);
      setCounterpartyName(editingEntry.counterpartyName);
      setCounterpartyBizNo(editingEntry.counterpartyBizNo);
      setTotalAmount(editingEntry.totalAmount);
      setSupplyAmount(editingEntry.supplyAmount);
      setVatAmount(editingEntry.vatAmount);
      setPaymentMethod(editingEntry.paymentMethod);
      setEvidenceType(editingEntry.evidenceType);
      setIsVatDeductible(editingEntry.isVatDeductible);
      setWarningFlags(editingEntry.warningFlags || []);
      setMemo(editingEntry.memo || '');
      return;
    }

    const initialCase =
      initialInboxItem && initialInboxItem.docItem.caseId !== 'inbox'
        ? initialInboxItem.docItem.caseId
        : defaultCaseId || cases[0]?.id || '';
    const startFlow: TransactionFlow = initialInboxItem ? 'expense' : initialFlow;
    const defaultCat = startFlow === 'income' ? INCOME_CATEGORIES[0] : EXPENSE_CATEGORIES[1];

    setCaseId(initialCase);
    setTxFlow(startFlow);
    setSaveToLedger(true);
    setUploadToDrive(true);
    setTransactionDate(todayISO());
    setAuctionCategory(defaultCat.id);
    setLedgerSection(defaultCat.defaultSection);
    setExpenditureNature(defaultCat.defaultNature);
    setDocCategory(defaultCat.defaultDocCategory);
    setDescription('');
    setCounterpartyName('');
    setCounterpartyBizNo('');
    setTotalAmount(0);
    setSupplyAmount(0);
    setVatAmount(0);
    setPaymentMethod(startFlow === 'income' ? 'transfer' : 'card');
    setEvidenceType(startFlow === 'income' ? 'transfer_agreement' : 'credit_card');
    setIsVatDeductible(false);
    setWarningFlags([]);
    setMemo(initialInboxItem?.docItem.ocrSummary || '');

    if (initialInboxItem?.dataUrl) {
      fetch(initialInboxItem.dataUrl)
        .then((r) => r.blob())
        .then((blob) => processImageFile(blob, initialInboxItem.docItem.originalFilename))
        .catch(() => setError('전송함 이미지를 불러오지 못했습니다.'));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, defaultCaseId, initialFlow, editingEntry, initialInboxItem]);

  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !saving && !ocrRunning) onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open, saving, ocrRunning, onClose]);

  const selectedCase = cases.find((c) => c.id === caseId);
  const activeCategories = txFlow === 'income' ? INCOME_CATEGORIES : EXPENSE_CATEGORIES;

  const recomputeTaxRules = (overrides: {
    caseId?: string;
    auctionCategory?: string;
    totalAmount?: number;
    vatAmount?: number;
    evidenceType?: EvidenceType;
    ledgerSection?: LedgerSection;
    expenditureNature?: ExpenditureNature;
  }) => {
    const nextCase = overrides.caseId ? cases.find((c) => c.id === overrides.caseId) : selectedCase;
    const nextCat = overrides.auctionCategory ?? auctionCategory;
    const nextTotal = overrides.totalAmount ?? totalAmount;
    const nextVat = overrides.vatAmount ?? vatAmount;
    const nextEv = overrides.evidenceType ?? evidenceType;
    const res = classifyAuctionExpense(
      {
        auctionCategory: nextCat,
        totalAmount: nextTotal,
        vatAmount: nextVat,
        evidenceType: nextEv,
        ledgerSection: overrides.ledgerSection,
        expenditureNature: overrides.expenditureNature,
      },
      nextCase,
      userProfile
    );
    setLedgerSection(res.ledgerSection);
    setExpenditureNature(res.expenditureNature);
    setIsVatDeductible(res.isVatDeductible);
    setWarningFlags(res.warningFlags);
  };

  const handleFlowSwitch = (nextFlow: TransactionFlow) => {
    if (nextFlow === txFlow) return;
    setTxFlow(nextFlow);
    const list = nextFlow === 'income' ? INCOME_CATEGORIES : EXPENSE_CATEGORIES;
    const first = nextFlow === 'income' ? list[0] : list[1] || list[0];
    setAuctionCategory(first.id);
    setDocCategory(first.defaultDocCategory);
    if (nextFlow === 'income') {
      setPaymentMethod('transfer');
      if (evidenceType === 'credit_card') setEvidenceType('transfer_agreement');
    }
    recomputeTaxRules({
      auctionCategory: first.id,
      ledgerSection: first.defaultSection,
      expenditureNature: first.defaultNature,
      evidenceType: nextFlow === 'income' && evidenceType === 'credit_card' ? 'transfer_agreement' : evidenceType,
    });
  };

  const processImageFile = async (fileBlob: Blob, filename: string) => {
    setError('');
    setOriginalBlob(fileBlob);
    setOriginalFilename(filename);
    setOcrRunning(true);
    setOcrProgress(5);
    setOcrStatusMsg('이미지 최적화 중...');
    try {
      const comp = await compressImageForStorage(fileBlob);
      setCompressed(comp);
      const ocrResult = await runBrowserKoreanOcr(comp.blob, (pct, msg) => {
        setOcrProgress(pct);
        setOcrStatusMsg(msg);
      });
      setParsed(ocrResult);

      const classified = buildClassificationFromOcr(ocrResult, selectedCase, userProfile);
      const catDef = findCategoryDef(classified.auctionCategory);
      setTxFlow(classified.ledgerSection === 'income' || catDef.flow === 'income' ? 'income' : 'expense');
      setSaveToLedger(!ocrResult.isDocumentOnly);
      setDocCategory(ocrResult.docCategory);
      setTransactionDate(ocrResult.transactionDate);
      setCounterpartyName(ocrResult.counterpartyName);
      setCounterpartyBizNo(ocrResult.counterpartyBizNo);
      setTotalAmount(ocrResult.totalAmount);
      setSupplyAmount(ocrResult.supplyAmount);
      setVatAmount(ocrResult.vatAmount);
      setPaymentMethod(ocrResult.paymentMethod);
      setEvidenceType(ocrResult.evidenceType);
      setAuctionCategory(classified.auctionCategory);
      setLedgerSection(classified.ledgerSection);
      setExpenditureNature(classified.expenditureNature);
      setIsVatDeductible(classified.isVatDeductible);
      setWarningFlags(classified.warningFlags);
      setDescription(
        ocrResult.counterpartyName
          ? `${classified.auctionCategory} (${ocrResult.counterpartyName})`
          : classified.auctionCategory
      );
    } catch (err) {
      setError(
        err instanceof Error
          ? `인식 중 오류가 발생했습니다 (${err.message}). 수동으로 내용을 입력해 저장할 수 있습니다.`
          : '이미지 처리 중 오류가 발생했습니다.'
      );
    } finally {
      setOcrRunning(false);
    }
  };

  const handleFileInput = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    processImageFile(file, file.name);
    e.target.value = '';
  };

  const handleSampleTest = async (kind: 'acquisition_tax' | 'interior_invoice') => {
    const sample = await generateSampleReceiptBlob(kind);
    await processImageFile(sample.blob, sample.filename);
  };

  const handleTotalChange = (valStr: string) => {
    const total = Number(valStr.replace(/[^\d]/g, '')) || 0;
    const nextSupply = Math.max(0, total - vatAmount);
    setTotalAmount(total);
    setSupplyAmount(nextSupply);
    recomputeTaxRules({ totalAmount: total, vatAmount });
  };

  const handleCategoryChange = (nextCat: string) => {
    setAuctionCategory(nextCat);
    const def = findCategoryDef(nextCat);
    setTxFlow(def.flow);
    setDocCategory(def.defaultDocCategory);
    if (!description) setDescription(nextCat);
    recomputeTaxRules({
      auctionCategory: nextCat,
      vatAmount,
      ledgerSection: def.defaultSection,
      expenditureNature: def.defaultNature,
    });
  };

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!caseId) {
      setError('먼저 물건을 1건 이상 등록해 주세요.');
      return;
    }
    if (saveToLedger && !description.trim()) {
      setError('장부 적요(거래내용)를 입력해 주세요.');
      return;
    }
    if (saveToLedger && supplyAmount + vatAmount !== totalAmount) {
      setError('공급가액 + 부가세 합계가 합계금액과 일치하지 않습니다. 금액을 확인해 주세요.');
      return;
    }
    if (description.trim().length > 200 || memo.trim().length > 500 || counterpartyName.trim().length > 100) {
      setError('적요(200자), 거래처(100자), 메모(500자) 입력 한도를 초과했습니다.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      const evidenceCode = editingEntry
        ? editingEntry.evidenceCode
        : generateNextEvidenceCode(existingEntries, transactionDate);
      await onSave({
        existingDocumentId: initialInboxItem?.docItem.id,
        editingEntryId: editingEntry?.id,
        caseId,
        saveToLedger,
        uploadToDrive: editingEntry ? false : uploadToDrive,
        docCategory,
        originalFilename: originalFilename || `${evidenceCode}_수기기장.jpg`,
        compressedImage: compressed,
        originalBlob,
        ocrStatus: parsed ? 'done' : 'manual',
        ocrConfidence: parsed ? parsed.overallConfidence : 1,
        ocrSummary: parsed?.lineItemsSummary || description.trim(),
        ledgerData: {
          evidenceCode,
          transactionDate,
          ledgerSection,
          auctionCategory,
          description: description.trim() || auctionCategory,
          counterpartyName: counterpartyName.trim(),
          counterpartyBizNo: counterpartyBizNo.trim(),
          supplyAmount,
          vatAmount,
          totalAmount,
          paymentMethod,
          evidenceType: editingEntry
            ? evidenceType
            : compressed
              ? evidenceType
              : evidenceType === 'credit_card' && txFlow === 'expense'
                ? 'credit_card'
                : evidenceType,
          isVatDeductible: ledgerSection === 'income' ? false : isVatDeductible,
          expenditureNature,
          warningFlags,
          isVerified: true,
          memo: memo.trim(),
        },
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : '저장 중 오류가 발생했습니다.');
    } finally {
      setSaving(false);
    }
  };

  const lowDate = parsed && parsed.fieldConfidence.transactionDate < 0.7;
  const lowAmount = parsed && parsed.fieldConfidence.totalAmount < 0.7;
  const lowCounterparty = parsed && parsed.fieldConfidence.counterpartyName < 0.7;
  const quickCategoryIds = txFlow === 'income' ? INCOME_QUICK_IDS : EXPENSE_QUICK_IDS;

  return (
    <div className="modal-backdrop" role="presentation">
      <div className="modal-panel wide" role="dialog" aria-modal="true" aria-labelledby="capture-modal-title">
        <div className="modal-header">
          <h2 id="capture-modal-title" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Camera size={19} />
            {editingEntry
              ? `간편장부 내역 수정 (${editingEntry.evidenceCode})`
              : '수입 · 지출 세무 기장 및 서류 촬영'}
          </h2>
          <button type="button" className="btn btn-ghost btn-sm" onClick={onClose} aria-label="닫기">
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', flex: 1, overflow: 'hidden' }}>
          <div className="modal-body">
            {error && (
              <div className="alert alert-danger" role="alert">
                {error}
              </div>
            )}

            <div className="capture-split" style={editingEntry ? { gridTemplateColumns: '1fr' } : undefined}>
              {/* Left: Photo Capture & Preview (hidden when editing existing ledger entry) */}
              {!editingEntry && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                  <div className="form-field">
                    <label className="form-label" htmlFor="cap-case">
                      연결할 물건 *
                    </label>
                    <select
                      id="cap-case"
                      className="select"
                      value={caseId}
                      onChange={(e) => {
                        const nextId = e.target.value;
                        setCaseId(nextId);
                        recomputeTaxRules({ caseId: nextId });
                      }}
                      required
                    >
                      {cases.length === 0 ? (
                        <option value="">등록된 물건이 없습니다</option>
                      ) : (
                        cases.map((c) => (
                          <option key={c.id} value={c.id}>
                            [{c.caseNumber}] {c.title}
                          </option>
                        ))
                      )}
                    </select>
                  </div>

                  <input
                    ref={cameraInputRef}
                    type="file"
                    accept="image/*"
                    capture="environment"
                    style={{ display: 'none' }}
                    onChange={handleFileInput}
                  />
                  <input
                    ref={albumInputRef}
                    type="file"
                    accept="image/*"
                    style={{ display: 'none' }}
                    onChange={handleFileInput}
                  />

                  {compressed ? (
                    <div className="preview-box">
                      <img src={compressed.dataUrl} alt="촬영된 증빙 미리보기" />
                    </div>
                  ) : (
                    <div className="dropzone">
                      <Camera size={32} color="var(--secondary-text)" />
                      <div style={{ fontWeight: 700, fontSize: 15 }}>증빙 사진 촬영 · 첨부 (선택)</div>
                      <p style={{ margin: 0, fontSize: 12.5, color: 'var(--text-secondary)' }}>
                        사진을 올리면 AI OCR로 자동 입력되며, 사진 없이 오른쪽에서 <strong>수입·지출 직접 세무 기장</strong>도 가능합니다.
                      </p>
                      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', justifyContent: 'center' }}>
                        <button
                          type="button"
                          className="btn btn-primary"
                          onClick={() => cameraInputRef.current?.click()}
                        >
                          <Camera size={16} />
                          카메라로 바로 촬영
                        </button>
                        <button
                          type="button"
                          className="btn btn-secondary"
                          onClick={() => albumInputRef.current?.click()}
                        >
                          <Upload size={16} />
                          사진 파일 선택
                        </button>
                      </div>
                    </div>
                  )}

                  {compressed && (
                    <div style={{ display: 'flex', gap: 8 }}>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => cameraInputRef.current?.click()}
                      >
                        <Camera size={14} /> 다시 촬영
                      </button>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => albumInputRef.current?.click()}
                      >
                        <Upload size={14} /> 다른 사진
                      </button>
                    </div>
                  )}

                  {/* Quick real OCR sample generator tucked into collapsible details */}
                  <details className="card" style={{ padding: '10px 12px', background: 'var(--bg-paper)', boxShadow: 'none' }}>
                    <summary
                      style={{
                        fontSize: 12,
                        fontWeight: 700,
                        color: 'var(--text-secondary)',
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        gap: 6,
                      }}
                    >
                      <Sparkles size={14} />
                      샘플 영수증으로 OCR 자동 인식 체험하기
                    </summary>
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 10 }}>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        disabled={ocrRunning}
                        onClick={() => handleSampleTest('acquisition_tax')}
                      >
                        취득세 납부확인서 샘플
                      </button>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        disabled={ocrRunning}
                        onClick={() => handleSampleTest('interior_invoice')}
                      >
                        샷시·보일러 세금계산서 샘플
                      </button>
                    </div>
                  </details>

                  {ocrRunning && (
                    <div className="card" style={{ padding: 12 }}>
                      <div style={{ fontSize: 12.5, fontWeight: 600, marginBottom: 6 }}>{ocrStatusMsg}</div>
                      <div className="progress-track">
                        <div className="progress-fill" style={{ width: `${ocrProgress}%` }} />
                      </div>
                    </div>
                  )}

                  {parsed && !ocrRunning && (
                    <div className="alert alert-success" style={{ marginBottom: 0 }}>
                      <CheckCircle2 size={17} style={{ flexShrink: 0, marginTop: 2 }} />
                      <div>
                        <strong>자동 인식 완료</strong> (신뢰도 {Math.round(parsed.overallConfidence * 100)}%) — 노란색 표시 항목이 있다면 한 번만 확인 후 저장하세요.
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Right: Income/Expense First Choice + Bookkeeping Form */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                {/* Step 1: Prominent Income vs Expense Selector */}
                <div
                  style={{
                    background: 'var(--bg-paper)',
                    border: '1px solid var(--border-hairline)',
                    borderRadius: 'var(--radius-md)',
                    padding: 12,
                  }}
                >
                  <div style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--text-secondary)', marginBottom: 8 }}>
                    1. 거래 구분 선택 (지출 / 수입) *
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                    <button
                      type="button"
                      className={`btn ${txFlow === 'expense' ? 'btn-primary' : 'btn-neutral'}`}
                      style={{ width: '100%', justifyContent: 'center' }}
                      onClick={() => handleFlowSwitch('expense')}
                    >
                      <ArrowUpRight size={16} />
                      지출 (비용 · 취득원가)
                    </button>
                    <button
                      type="button"
                      className={`btn ${txFlow === 'income' ? 'btn-primary' : 'btn-neutral'}`}
                      style={{
                        width: '100%',
                        justifyContent: 'center',
                        ...(txFlow === 'income'
                          ? { background: '#16A34A', borderColor: '#16A34A', color: '#FFFFFF' }
                          : {}),
                      }}
                      onClick={() => handleFlowSwitch('income')}
                    >
                      <ArrowDownLeft size={16} />
                      수입 (매출 · 수익)
                    </button>
                  </div>
                </div>

                {!editingEntry && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8, padding: '10px 12px', background: 'var(--bg-paper)', borderRadius: 'var(--radius-sm)', border: '1px solid var(--border-hairline)' }}>
                    <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap' }}>
                      <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13, fontWeight: 600 }}>
                        <input
                          type="checkbox"
                          checked={saveToLedger}
                          onChange={(e) => setSaveToLedger(e.target.checked)}
                        />
                        <FileSpreadsheet size={15} />
                        장부 자동 기장
                      </label>
                      <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13, fontWeight: 600 }}>
                        <input
                          type="checkbox"
                          checked={uploadToDrive}
                          onChange={(e) => setUploadToDrive(e.target.checked)}
                          disabled={!compressed}
                        />
                        <HardDriveUpload size={15} />
                        로그인한 본인 Google Drive에 원본 영수증 보관 (권장)
                      </label>
                    </div>
                    <div style={{ fontSize: 11.5, color: 'var(--text-secondary)', lineHeight: 1.45 }}>
                      🔒 영수증 이미지는 <strong>이 사이트 서버·DB에 저장되지 않고 브라우저에서 OCR 읽기만 수행</strong>한 뒤, 위 옵션을 켜면 <strong>본인 Google Drive 전용 폴더에만 직접 보관</strong>됩니다.
                    </div>
                  </div>
                )}

                {warningFlags.length > 0 && saveToLedger && (
                  <div className="alert alert-warning" style={{ marginBottom: 0 }}>
                    <AlertTriangle size={17} style={{ flexShrink: 0, marginTop: 2 }} />
                    <div>
                      <strong>세무 검토 안내:</strong> {warningFlags.join(' / ')}
                    </div>
                  </div>
                )}

                <div className="form-grid">
                  {editingEntry && (
                    <div className="form-field full">
                      <label className="form-label" htmlFor="cap-case-edit">
                        연결된 물건
                      </label>
                      <input
                        id="cap-case-edit"
                        className="input"
                        value={
                          selectedCase
                            ? `[${selectedCase.caseNumber}] ${selectedCase.title}`
                            : editingEntry.caseId
                        }
                        disabled
                      />
                    </div>
                  )}

                  <div className="form-field">
                    <label className="form-label" htmlFor="cap-doc-cat">
                      서류함 분류
                    </label>
                    <select
                      id="cap-doc-cat"
                      className="select"
                      value={docCategory}
                      onChange={(e) => setDocCategory(e.target.value as DocCategory)}
                    >
                      {(Object.keys(DOC_CATEGORY_LABELS) as DocCategory[]).map((k) => (
                        <option key={k} value={k}>
                          {DOC_CATEGORY_LABELS[k]}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="form-field">
                    <label className="form-label" htmlFor="cap-date">
                      거래일자 *
                      {lowDate && <span className="field-hint warn">확인 필요</span>}
                    </label>
                    <input
                      id="cap-date"
                      type="date"
                      className={`input ${lowDate ? 'low-confidence' : ''}`}
                      value={transactionDate}
                      onChange={(e) => setTransactionDate(e.target.value)}
                    />
                  </div>

                  {saveToLedger && (
                    <>
                      <div className="form-field full">
                        <label className="form-label" htmlFor="cap-cat">
                          <span>
                            2. {txFlow === 'income' ? '수입 세부 항목' : '지출 세부 항목'} *
                          </span>
                          <span className="tag tag-cyan">
                            세무 계정: {findCategoryDef(auctionCategory).taxAccountLine}
                          </span>
                        </label>
                        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 4 }}>
                          {quickCategoryIds.map((qid) => (
                            <button
                              key={qid}
                              type="button"
                              className={`chip-btn ${auctionCategory === qid ? 'selected' : ''}`}
                              style={{ height: 28, padding: '0 10px', fontSize: 12 }}
                              onClick={() => handleCategoryChange(qid)}
                            >
                              {qid}
                            </button>
                          ))}
                        </div>
                        <select
                          id="cap-cat"
                          className="select"
                          value={auctionCategory}
                          onChange={(e) => handleCategoryChange(e.target.value)}
                        >
                          {activeCategories.map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.label}
                            </option>
                          ))}
                        </select>
                        <span className="field-hint">
                          {findCategoryDef(auctionCategory).taxHint}
                        </span>
                      </div>

                      <div className="form-field">
                        <label className="form-label" htmlFor="cap-section">
                          간편장부 구분
                        </label>
                        <select
                          id="cap-section"
                          className="select"
                          value={ledgerSection}
                          onChange={(e) => {
                            const next = e.target.value as LedgerSection;
                            setLedgerSection(next);
                            if (next === 'income' && txFlow !== 'income') {
                              handleFlowSwitch('income');
                              return;
                            }
                            if (next !== 'income' && txFlow === 'income') {
                              handleFlowSwitch('expense');
                              return;
                            }
                            recomputeTaxRules({ ledgerSection: next });
                          }}
                        >
                          {(Object.keys(LEDGER_SECTION_LABELS) as LedgerSection[]).map((k) => (
                            <option key={k} value={k}>
                              {LEDGER_SECTION_LABELS[k]}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="form-field">
                        <label className="form-label" htmlFor="cap-nature">
                          세무 성격 (신고 분류)
                        </label>
                        <select
                          id="cap-nature"
                          className="select"
                          value={expenditureNature}
                          onChange={(e) => {
                            const next = e.target.value as ExpenditureNature;
                            setExpenditureNature(next);
                            recomputeTaxRules({ expenditureNature: next });
                          }}
                        >
                          {(Object.keys(EXPENDITURE_NATURE_LABELS) as ExpenditureNature[]).map((k) => (
                            <option key={k} value={k}>
                              {EXPENDITURE_NATURE_LABELS[k]}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="form-field full">
                        <label className="form-label" htmlFor="cap-desc">
                          거래내용 (간편장부 적요) *
                        </label>
                        <input
                          id="cap-desc"
                          className="input"
                          placeholder={
                            txFlow === 'income'
                              ? '예: 101동 502호 5월분 월세 수령 / 매도 잔금 수령'
                              : '예: 강남아파트 취득세 납부 / 거실 샷시 교체공사'
                          }
                          value={description}
                          onChange={(e) => setDescription(e.target.value)}
                        />
                      </div>

                      <div className="form-field">
                        <label className="form-label" htmlFor="cap-party">
                          {txFlow === 'income' ? '입금자 / 거래처 (매수인·임차인)' : '거래처 / 발행기관'}
                          {lowCounterparty && <span className="field-hint warn">확인 필요</span>}
                        </label>
                        <input
                          id="cap-party"
                          className={`input ${lowCounterparty ? 'low-confidence' : ''}`}
                          placeholder={txFlow === 'income' ? '예: 홍길동 (임차인) / OO부동산' : '예: 강남구청 / OO법무사'}
                          value={counterpartyName}
                          onChange={(e) => setCounterpartyName(e.target.value)}
                        />
                      </div>

                      <div className="form-field">
                        <label className="form-label" htmlFor="cap-bizno">
                          거래처 사업자번호
                        </label>
                        <input
                          id="cap-bizno"
                          className="input tabular"
                          placeholder="000-00-00000"
                          value={counterpartyBizNo}
                          onChange={(e) => setCounterpartyBizNo(e.target.value)}
                        />
                      </div>

                      <div className="form-field">
                        <label className="form-label" htmlFor="cap-total">
                          합계금액 (원) *
                          {lowAmount && <span className="field-hint warn">확인 필요</span>}
                        </label>
                        <input
                          id="cap-total"
                          className={`input tabular ${lowAmount ? 'low-confidence' : ''}`}
                          inputMode="numeric"
                          value={totalAmount || ''}
                          onChange={(e) => handleTotalChange(e.target.value)}
                        />
                      </div>

                      <div className="form-field">
                        <label className="form-label" htmlFor="cap-vat">
                          공급가 / {txFlow === 'income' ? '매출 부가세' : '부가세'} (직접 입력)
                        </label>
                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
                          <input
                            id="cap-supply"
                            className="input tabular"
                            inputMode="numeric"
                            placeholder="공급가액"
                            value={supplyAmount || ''}
                            onChange={(e) => {
                              const sup = Number(e.target.value.replace(/[^\d]/g, '')) || 0;
                              const nextTotal = sup + vatAmount;
                              setSupplyAmount(sup);
                              setTotalAmount(nextTotal);
                              recomputeTaxRules({ totalAmount: nextTotal, vatAmount });
                            }}
                          />
                          <input
                            id="cap-vat"
                            className="input tabular"
                            inputMode="numeric"
                            placeholder="부가세 (수동)"
                            value={vatAmount || ''}
                            onChange={(e) => {
                              const v = Number(e.target.value.replace(/[^\d]/g, '')) || 0;
                              setVatAmount(v);
                              if (totalAmount >= v) {
                                setSupplyAmount(totalAmount - v);
                                recomputeTaxRules({ vatAmount: v, totalAmount });
                              } else {
                                setTotalAmount(supplyAmount + v);
                                recomputeTaxRules({ vatAmount: v, totalAmount: supplyAmount + v });
                              }
                            }}
                          />
                        </div>
                        <span className="field-hint">부가세는 자동 입력되지 않습니다. 해당 시 직접 입력하세요.</span>
                      </div>

                      <div className="form-field">
                        <label className="form-label" htmlFor="cap-evidence">
                          증빙 유형
                        </label>
                        <select
                          id="cap-evidence"
                          className="select"
                          value={evidenceType}
                          onChange={(e) => {
                            const next = e.target.value as EvidenceType;
                            setEvidenceType(next);
                            recomputeTaxRules({ evidenceType: next });
                          }}
                        >
                          {(Object.keys(EVIDENCE_TYPE_LABELS) as EvidenceType[]).map((k) => (
                            <option key={k} value={k}>
                              {EVIDENCE_TYPE_LABELS[k]}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="form-field">
                        <label className="form-label" htmlFor="cap-pay">
                          {txFlow === 'income' ? '수령 수단' : '결제 수단'}
                        </label>
                        <select
                          id="cap-pay"
                          className="select"
                          value={paymentMethod}
                          onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
                        >
                          {(Object.keys(PAYMENT_METHOD_LABELS) as PaymentMethod[]).map((k) => (
                            <option key={k} value={k}>
                              {PAYMENT_METHOD_LABELS[k]}
                            </option>
                          ))}
                        </select>
                      </div>

                      {txFlow === 'expense' ? (
                        <div className="form-field full">
                          <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13 }}>
                            <input
                              type="checkbox"
                              checked={isVatDeductible}
                              onChange={(e) => setIsVatDeductible(e.target.checked)}
                            />
                            부가가치세 매입세액 공제 대상 ({formatKRW(vatAmount)})
                          </label>
                        </div>
                      ) : (
                        <div className="form-field full">
                          <span className="field-hint">
                            과세 매출(상가 임대·과세 물건 매도 등)인 경우 위 부가세 칸에 매출 부가세를 직접 입력하면 홈택스 부가세 신고 요약에 자동 반영됩니다.
                          </span>
                        </div>
                      )}

                      <div className="form-field full">
                        <label className="form-label" htmlFor="cap-memo">
                          세무 신고 · 전달 메모 (선택)
                        </label>
                        <input
                          id="cap-memo"
                          className="input"
                          placeholder={
                            txFlow === 'income'
                              ? '예: 임대차계약서 기준 매월 25일 수령 / 매매계약서 잔금'
                              : '예: 점유자 명도 합의서 첨부, 공용관리비 정산분'
                          }
                          value={memo}
                          onChange={(e) => setMemo(e.target.value)}
                        />
                      </div>
                    </>
                  )}
                </div>
              </div>
            </div>
          </div>

          <div className="modal-footer">
            <button type="button" className="btn btn-secondary" onClick={onClose} disabled={saving || ocrRunning}>
              취소
            </button>
            <button type="submit" className="btn btn-primary" disabled={saving || ocrRunning || cases.length === 0}>
              {saving
                ? '저장 중...'
                : editingEntry
                  ? '수정 내용 저장'
                  : saveToLedger
                    ? txFlow === 'income'
                      ? '수입 내역 간편장부 기장'
                      : '지출 증빙 저장 및 간편장부 기장'
                    : '서류함에만 보관'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

