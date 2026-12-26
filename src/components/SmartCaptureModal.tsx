import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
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
  AUCTION_CATEGORIES,
  buildClassificationFromOcr,
  classifyAuctionExpense,
  DOC_CATEGORY_LABELS,
  EVIDENCE_TYPE_LABELS,
  EXPENDITURE_NATURE_LABELS,
  formatKRW,
  generateNextEvidenceCode,
  LEDGER_SECTION_LABELS,
  PAYMENT_METHOD_LABELS,
  todayISO,
} from '../lib/taxBookkeepingEngine';
import {
  compressImageForStorage,
  generateSampleReceiptBlob,
  runBrowserKoreanOcr,
  type CompressedImageResult,
} from '../lib/koreanOcrParser';
import { hasValidAccessToken } from '../services/googleAuth';

export interface SmartCaptureSavePayload {
  existingDocumentId?: string;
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
  initialInboxItem?: { docItem: AuctionDocument; dataUrl: string } | null;
  onClose: () => void;
  onSave: (payload: SmartCaptureSavePayload) => Promise<void>;
}

export const SmartCaptureModal: React.FC<SmartCaptureModalProps> = ({
  open,
  cases,
  existingEntries,
  userProfile,
  defaultCaseId,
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
  const [saveToLedger, setSaveToLedger] = useState(true);
  const [uploadToDrive, setUploadToDrive] = useState(false);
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
    const initialCase =
      initialInboxItem && initialInboxItem.docItem.caseId !== 'inbox'
        ? initialInboxItem.docItem.caseId
        : defaultCaseId || cases[0]?.id || '';
    setCaseId(initialCase);
    setOriginalBlob(null);
    setOriginalFilename('');
    setCompressed(null);
    setOcrRunning(false);
    setOcrProgress(0);
    setOcrStatusMsg('');
    setParsed(null);
    setSaveToLedger(true);
    setUploadToDrive(hasValidAccessToken());
    setTransactionDate(todayISO());
    setAuctionCategory('취득세·등록세');
    setLedgerSection('fixed_asset');
    setExpenditureNature('acquisition');
    setDocCategory('tax_registration');
    setDescription('');
    setCounterpartyName('');
    setCounterpartyBizNo('');
    setTotalAmount(0);
    setSupplyAmount(0);
    setVatAmount(0);
    setPaymentMethod('card');
    setEvidenceType('credit_card');
    setIsVatDeductible(false);
    setWarningFlags([]);
    setMemo(initialInboxItem?.docItem.ocrSummary || '');
    setError('');

    if (initialInboxItem?.dataUrl) {
      fetch(initialInboxItem.dataUrl)
        .then((r) => r.blob())
        .then((blob) => processImageFile(blob, initialInboxItem.docItem.originalFilename))
        .catch(() => setError('전송함 이미지를 불러오지 못했습니다.'));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, defaultCaseId, initialInboxItem]);

  const selectedCase = cases.find((c) => c.id === caseId);

  const recomputeTaxRules = (overrides: {
    auctionCategory?: string;
    totalAmount?: number;
    vatAmount?: number;
    evidenceType?: EvidenceType;
    ledgerSection?: LedgerSection;
    expenditureNature?: ExpenditureNature;
  }) => {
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
      selectedCase,
      userProfile
    );
    setLedgerSection(res.ledgerSection);
    setExpenditureNature(res.expenditureNature);
    setIsVatDeductible(res.isVatDeductible);
    setWarningFlags(res.warningFlags);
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
    const def = AUCTION_CATEGORIES.find((c) => c.id === nextCat);
    if (def) {
      setDocCategory(def.defaultDocCategory);
      if (!description) setDescription(nextCat);
      recomputeTaxRules({
        auctionCategory: nextCat,
        vatAmount,
        ledgerSection: def.defaultSection,
        expenditureNature: def.defaultNature,
      });
    }
  };

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!caseId) {
      setError('먼저 경매 사건을 1건 이상 등록해 주세요.');
      return;
    }
    if (saveToLedger && !description.trim()) {
      setError('장부 적요(거래내용)를 입력해 주세요.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      const evidenceCode = generateNextEvidenceCode(existingEntries, transactionDate);
      await onSave({
        existingDocumentId: initialInboxItem?.docItem.id,
        caseId,
        saveToLedger,
        uploadToDrive,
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
          evidenceType: compressed ? evidenceType : evidenceType === 'credit_card' ? 'none' : evidenceType,
          isVatDeductible,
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

  return (
    <div className="modal-backdrop" role="presentation">
      <div className="modal-panel wide" role="dialog" aria-modal="true" aria-labelledby="capture-modal-title">
        <div className="modal-header">
          <h2 id="capture-modal-title" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Camera size={19} />
            서류 촬영 · AI 자동 인식 · 간편장부 기장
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

            <div className="capture-split">
              {/* Left: Photo Capture & Preview */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                <div className="form-field">
                  <label className="form-label" htmlFor="cap-case">
                    연결할 경매 사건 *
                  </label>
                  <select
                    id="cap-case"
                    className="select"
                    value={caseId}
                    onChange={(e) => setCaseId(e.target.value)}
                    required
                  >
                    {cases.length === 0 ? (
                      <option value="">등록된 사건이 없습니다</option>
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
                    <div style={{ fontWeight: 700, fontSize: 15 }}>영수증·고지서·법원 서류를 촬영하세요</div>
                    <p style={{ margin: 0, fontSize: 12.5, color: 'var(--text-secondary)' }}>
                      사진 속 거래일자, 거래처, 공급가액·부가세, 증빙유형을 자동으로 읽어 간편장부에 채워줍니다.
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

                {/* Quick real OCR sample generator for desktop testing */}
                <div className="card" style={{ padding: 12, background: 'var(--bg-paper)' }}>
                  <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-secondary)', marginBottom: 8, display: 'flex', alignItems: 'center', gap: 6 }}>
                    <Sparkles size={14} />
                    PC에서 바로 OCR 자동 인식 테스트하기
                  </div>
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      disabled={ocrRunning}
                      onClick={() => handleSampleTest('acquisition_tax')}
                    >
                      취득세 납부확인서 샘플 인식
                    </button>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      disabled={ocrRunning}
                      onClick={() => handleSampleTest('interior_invoice')}
                    >
                      샷시·보일러 세금계산서 샘플 인식
                    </button>
                  </div>
                </div>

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

              {/* Right: Auto-filled Bookkeeping Form */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', padding: '8px 12px', background: 'var(--bg-paper)', borderRadius: 'var(--radius-sm)' }}>
                  <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13, fontWeight: 600 }}>
                    <input
                      type="checkbox"
                      checked={saveToLedger}
                      onChange={(e) => setSaveToLedger(e.target.checked)}
                    />
                    <FileSpreadsheet size={15} />
                    간편장부 자동 기장
                  </label>
                  <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13, fontWeight: 600 }}>
                    <input
                      type="checkbox"
                      checked={uploadToDrive}
                      onChange={(e) => setUploadToDrive(e.target.checked)}
                      disabled={!compressed}
                    />
                    <HardDriveUpload size={15} />
                    Google Drive 사건 폴더에도 자동 보관
                  </label>
                </div>

                {warningFlags.length > 0 && saveToLedger && (
                  <div className="alert alert-warning" style={{ marginBottom: 0 }}>
                    <AlertTriangle size={17} style={{ flexShrink: 0, marginTop: 2 }} />
                    <div>
                      <strong>세무 검토 안내:</strong> {warningFlags.join(' / ')}
                    </div>
                  </div>
                )}

                <div className="form-grid">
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
                          경매 비용/수입 세부 항목 *
                        </label>
                        <select
                          id="cap-cat"
                          className="select"
                          value={auctionCategory}
                          onChange={(e) => handleCategoryChange(e.target.value)}
                        >
                          {AUCTION_CATEGORIES.map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.label}
                            </option>
                          ))}
                        </select>
                        <span className="field-hint">
                          {AUCTION_CATEGORIES.find((c) => c.id === auctionCategory)?.taxHint}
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
                          세무 성격 (필요경비 구분)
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
                          placeholder="예: 강남아파트 취득세 납부 / 거실 샷시 교체공사"
                          value={description}
                          onChange={(e) => setDescription(e.target.value)}
                        />
                      </div>

                      <div className="form-field">
                        <label className="form-label" htmlFor="cap-party">
                          거래처 / 발행기관
                          {lowCounterparty && <span className="field-hint warn">확인 필요</span>}
                        </label>
                        <input
                          id="cap-party"
                          className={`input ${lowCounterparty ? 'low-confidence' : ''}`}
                          placeholder="예: 강남구청 / OO법무사"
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
                          공급가 / 부가세 (직접 입력)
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
                              setSupplyAmount(sup);
                              setTotalAmount(sup + vatAmount);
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
                          결제 수단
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

                      <div className="form-field full">
                        <label className="form-label" htmlFor="cap-memo">
                          세무사 전달 메모 (선택)
                        </label>
                        <input
                          id="cap-memo"
                          className="input"
                          placeholder="예: 점유자 명도 합의서 첨부, 공용관리비 정산분"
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
              {saving ? '저장 중...' : saveToLedger ? '증빙 저장 및 간편장부 기장' : '서류함에만 보관'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
