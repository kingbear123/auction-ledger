import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  CalendarClock,
  Camera,
  CheckCircle2,
  ClipboardPaste,
  MapPin,
  Search,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import type { AssetType, AuctionCase, CaseMetadata, CaseStatus, SaleType, TaxType } from '../types/domain';
import {
  ASSET_TYPE_LABELS,
  calculateAuctionSchedule,
  calculateBidRatio,
  CASE_STATUS_LABELS,
  formatKRW,
  getCaseSaleType,
  getDefaultChecklist,
  SALE_TYPE_LABELS,
  TAX_TYPE_LABELS,
  todayISO,
} from '../lib/taxBookkeepingEngine';
import { resolveKoreanCourtByAddress } from '../lib/koreanCourtJurisdiction';
import {
  generateSampleCaseNoticeBlob,
  parseAuctionCaseNoticeText,
  runCaseNoticeFileExtraction,
  SAMPLE_TANKAUCTION_TEXT,
  type ParsedCaseNotice,
} from '../lib/koreanOcrParser';

declare global {
  interface Window {
    daum?: {
      Postcode: new (options: {
        oncomplete: (data: {
          roadAddress?: string;
          jibunAddress?: string;
          buildingName?: string;
          sigungu?: string;
          bname?: string;
          sido?: string;
        }) => void;
      }) => { open: () => void };
    };
  }
}

interface CaseModalProps {
  open: boolean;
  editingCase?: AuctionCase | null;
  onClose: () => void;
  onSubmit: (payload: Omit<AuctionCase, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>) => Promise<void>;
}

export const CaseModal: React.FC<CaseModalProps> = ({ open, editingCase, onClose, onSubmit }) => {
  const noticeCameraRef = useRef<HTMLInputElement>(null);
  const noticeFileRef = useRef<HTMLInputElement>(null);

  const [saleType, setSaleType] = useState<SaleType>('auction');
  const [assetType, setAssetType] = useState<AssetType>('real_estate');
  const [caseNumber, setCaseNumber] = useState('');
  const [courtName, setCourtName] = useState('');
  const [autoMatchedRegion, setAutoMatchedRegion] = useState<string | null>(null);
  const [courtManuallyEdited, setCourtManuallyEdited] = useState(false);
  const [title, setTitle] = useState('');
  const [taxType, setTaxType] = useState<TaxType>('exempt');
  const [appraisalAmount, setAppraisalAmount] = useState('');
  const [winningBidAmount, setWinningBidAmount] = useState('');
  const [depositAmount, setDepositAmount] = useState('');
  const [bidDate, setBidDate] = useState(todayISO());
  const [balanceDueDate, setBalanceDueDate] = useState('');
  const [status, setStatus] = useState<CaseStatus>('won');

  // Asset-specific fields
  const [address, setAddress] = useState('');
  const [propertySubtype, setPropertySubtype] =
    useState<NonNullable<CaseMetadata['propertySubtype']>>('apartment');
  const [exclusiveAreaSqm, setExclusiveAreaSqm] = useState('');
  const [acquisitionPurpose, setAcquisitionPurpose] =
    useState<NonNullable<CaseMetadata['acquisitionPurpose']>>('trading');
  const [plateNumber, setPlateNumber] = useState('');
  const [modelYear, setModelYear] = useState('');
  const [vin, setVin] = useState('');
  const [isNonBusinessPassengerCar, setIsNonBusinessPassengerCar] = useState(false);
  const [itemDescription, setItemDescription] = useState('');
  const [quantity, setQuantity] = useState('1');
  const [storageLocation, setStorageLocation] = useState('');

  // Smart Import (TankAuction text paste + Photo OCR)
  const [importMode, setImportMode] = useState<'paste' | 'ocr'>('paste');
  const [pasteText, setPasteText] = useState('');
  const [ocrRunning, setOcrRunning] = useState(false);
  const [ocrProgress, setOcrProgress] = useState(0);
  const [ocrStatusMsg, setOcrStatusMsg] = useState('');
  const [ocrDoneMsg, setOcrDoneMsg] = useState('');
  const [lastParsed, setLastParsed] = useState<ParsedCaseNotice | null>(null);

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    if (editingCase) {
      setSaleType(getCaseSaleType(editingCase));
      setAssetType(editingCase.assetType);
      setCaseNumber(editingCase.caseNumber);
      setCourtName(editingCase.courtName);
      setAutoMatchedRegion(null);
      setCourtManuallyEdited(Boolean(editingCase.courtName));
      setTitle(editingCase.title);
      setTaxType(editingCase.taxType);
      setAppraisalAmount(
        editingCase.metadata.appraisalAmount ? String(editingCase.metadata.appraisalAmount) : ''
      );
      setWinningBidAmount(String(editingCase.winningBidAmount || ''));
      setDepositAmount(String(editingCase.depositAmount || ''));
      setBidDate(editingCase.bidDate || todayISO());
      setBalanceDueDate(editingCase.balanceDueDate || '');
      setStatus(editingCase.status);
      setAddress(editingCase.metadata.address || '');
      setPropertySubtype(editingCase.metadata.propertySubtype || 'apartment');
      setExclusiveAreaSqm(
        editingCase.metadata.exclusiveAreaSqm ? String(editingCase.metadata.exclusiveAreaSqm) : ''
      );
      setAcquisitionPurpose(editingCase.metadata.acquisitionPurpose || 'trading');
      setPlateNumber(editingCase.metadata.plateNumber || '');
      setModelYear(editingCase.metadata.modelYear || '');
      setVin(editingCase.metadata.vin || '');
      setIsNonBusinessPassengerCar(Boolean(editingCase.metadata.isNonBusinessPassengerCar));
      setItemDescription(editingCase.metadata.itemDescription || '');
      setQuantity(editingCase.metadata.quantity ? String(editingCase.metadata.quantity) : '1');
      setStorageLocation(editingCase.metadata.storageLocation || '');
    } else {
      setSaleType('auction');
      setAssetType('real_estate');
      setCaseNumber('');
      setCourtName('');
      setAutoMatchedRegion(null);
      setCourtManuallyEdited(false);
      setTitle('');
      setTaxType('exempt');
      setAppraisalAmount('');
      setWinningBidAmount('');
      setDepositAmount('');
      setBidDate(todayISO());
      setBalanceDueDate('');
      setStatus('won');
      setAddress('');
      setPropertySubtype('apartment');
      setExclusiveAreaSqm('');
      setAcquisitionPurpose('trading');
      setPlateNumber('');
      setModelYear('');
      setVin('');
      setIsNonBusinessPassengerCar(false);
      setItemDescription('');
      setQuantity('1');
      setStorageLocation('');
    }
    setImportMode('paste');
    setPasteText('');
    setOcrRunning(false);
    setOcrProgress(0);
    setOcrStatusMsg('');
    setOcrDoneMsg('');
    setError('');
  }, [open, editingCase]);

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

  const bidNum = Number(winningBidAmount.replace(/[^\d]/g, '')) || 0;
  const appraisalNum = Number(appraisalAmount.replace(/[^\d]/g, '')) || 0;
  const depositNum = Number(depositAmount.replace(/[^\d]/g, '')) || 0;
  const remainingBalance = Math.max(0, bidNum - depositNum);
  const bidRatio = useMemo(() => calculateBidRatio(bidNum, appraisalNum), [bidNum, appraisalNum]);
  const estimatedSchedule = useMemo(
    () => calculateAuctionSchedule(bidDate, saleType, bidNum),
    [bidDate, saleType, bidNum]
  );

  const handleSaleTypeChange = (next: SaleType) => {
    setSaleType(next);
    if (next === 'public_sale') {
      setAutoMatchedRegion(null);
      if (!courtManuallyEdited || !courtName || courtName.includes('지방법원')) {
        setCourtName('한국자산관리공사 (온비드)');
      }
    } else if (next === 'general_sale') {
      setAutoMatchedRegion(null);
      if (courtName === '한국자산관리공사 (온비드)' || courtName.includes('지방법원')) {
        setCourtName('');
      }
      if (!caseNumber.trim()) {
        const y = new Date().getFullYear();
        const suffix = String(Date.now()).slice(-4);
        setCaseNumber(`${y}-매매-${suffix}`);
      }
    } else {
      const resolved = resolveKoreanCourtByAddress(address);
      if (resolved) {
        setCourtName(resolved.courtName);
        setAutoMatchedRegion(resolved.matchedRegion);
        setCourtManuallyEdited(false);
      } else if (courtName === '한국자산관리공사 (온비드)') {
        setCourtName('');
      }
    }
  };

  const handleAddressChange = (nextAddress: string, forceCourtMatch = false) => {
    setAddress(nextAddress);
    if (saleType === 'auction' && (!courtManuallyEdited || forceCourtMatch)) {
      const resolved = resolveKoreanCourtByAddress(nextAddress);
      if (resolved) {
        setCourtName(resolved.courtName);
        setAutoMatchedRegion(resolved.matchedRegion);
        setCourtManuallyEdited(false);
      } else {
        setAutoMatchedRegion(null);
      }
    }
  };

  const handleOpenPostcode = () => {
    if (!window.daum?.Postcode) {
      setError('도로명 주소 검색 스크립트가 아직 로드되지 않았습니다. 직접 주소를 입력하셔도 관할법원이 자동 입력됩니다.');
      return;
    }
    setError('');
    new window.daum.Postcode({
      oncomplete: (data) => {
        const base = data.roadAddress || data.jibunAddress || '';
        const full = data.buildingName ? `${base} (${data.buildingName})` : base;
        handleAddressChange(full, true);
        if (!title.trim()) {
          const autoTitle = [data.sigungu, data.buildingName || data.bname].filter(Boolean).join(' ');
          if (autoTitle) setTitle(autoTitle);
        }
      },
    }).open();
  };

  const applyParsedNotice = (parsed: ParsedCaseNotice, originLabel: string) => {
    setSaleType(parsed.saleType);
    setAssetType(parsed.assetType);
    if (parsed.propertySubtype) setPropertySubtype(parsed.propertySubtype);
    if (parsed.exclusiveAreaSqm) setExclusiveAreaSqm(String(parsed.exclusiveAreaSqm));
    if (parsed.caseNumber) setCaseNumber(parsed.caseNumber);
    if (parsed.address) setAddress(parsed.address);

    if (parsed.courtName) {
      setCourtName(parsed.courtName);
      setCourtManuallyEdited(false);
      setAutoMatchedRegion(parsed.saleType === 'auction' ? originLabel : null);
    } else if (parsed.saleType === 'auction' && parsed.address) {
      const resolved = resolveKoreanCourtByAddress(parsed.address);
      if (resolved) {
        setCourtName(resolved.courtName);
        setAutoMatchedRegion(resolved.matchedRegion);
        setCourtManuallyEdited(false);
      }
    }

    if (parsed.title) setTitle(parsed.title);
    if (parsed.winningBidAmount > 0) setWinningBidAmount(String(parsed.winningBidAmount));
    if (parsed.appraisalAmount > 0) setAppraisalAmount(String(parsed.appraisalAmount));
    if (parsed.depositAmount > 0) setDepositAmount(String(parsed.depositAmount));
    if (parsed.bidDate) setBidDate(parsed.bidDate);
    if (parsed.balanceDueDate) {
      setBalanceDueDate(parsed.balanceDueDate);
    } else if (parsed.bidDate) {
      const sched = calculateAuctionSchedule(parsed.bidDate, parsed.saleType, parsed.winningBidAmount);
      if (sched) setBalanceDueDate(sched.suggestedBalanceDueDate);
    }

    const sourceTag =
      parsed.detectedSource === 'tankauction'
        ? '탱크옥션 포맷'
        : parsed.detectedSource === 'ggauction'
          ? '경매정보 사이트 포맷'
          : parsed.detectedSource === 'onbid'
            ? '온비드 공매 포맷'
            : SALE_TYPE_LABELS[parsed.saleType];

    setLastParsed(parsed);
    setOcrDoneMsg(
      `${originLabel} 완료 (${sourceTag} · 핵심 항목 ${parsed.extractedCount}개 추출). 아래 채워진 내용을 확인 후 등록해 주세요.`
    );
  };

  const handleAnalyzePastedText = (textOverride?: string) => {
    const raw = (textOverride ?? pasteText).trim();
    if (!raw) {
      setError('탱크옥션·지지옥션 등 경매 사이트에서 복사한 물건 정보를 먼저 붙여넣어 주세요.');
      return;
    }
    setError('');
    const parsed = parseAuctionCaseNoticeText(raw, 0.98);
    if (parsed.extractedCount === 0) {
      setError('사건번호·주소·금액 정보를 찾지 못했습니다. 사건번호와 소재지, 감정가/낙찰가가 포함된 영역을 복사해 주세요.');
      return;
    }
    applyParsedNotice(parsed, '텍스트 분석');
  };

  const processNoticeBlob = async (fileBlob: Blob, filename = '') => {
    setError('');
    setOcrDoneMsg('');
    setLastParsed(null);
    setOcrRunning(true);
    setOcrProgress(6);
    setOcrStatusMsg(
      fileBlob.type === 'application/pdf' || filename.toLowerCase().endsWith('.pdf')
        ? 'PDF 매각결정문 분석 중...'
        : '결정문 이미지 최적화 중...'
    );
    try {
      const parsed = await runCaseNoticeFileExtraction(fileBlob, filename, (pct, msg) => {
        setOcrProgress(pct);
        setOcrStatusMsg(msg);
      });
      if (parsed.extractedCount === 0) {
        setError(
          '결정문에서 사건번호·소재지·금액을 충분히 읽지 못했습니다. 선명한 사진이나 원본 PDF를 올리거나, 경매 사이트 텍스트 복사·붙여넣기를 이용해 주세요.'
        );
        return;
      }
      applyParsedNotice(
        parsed,
        fileBlob.type === 'application/pdf' || filename.toLowerCase().endsWith('.pdf')
          ? 'PDF 결정문 분석'
          : '사진 OCR 인식'
      );
    } catch (err) {
      setError(
        err instanceof Error ? `결정문 인식 오류: ${err.message}` : '결정문 인식 중 오류가 발생했습니다.'
      );
    } finally {
      setOcrRunning(false);
    }
  };

  const handleNoticeFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    void processNoticeBlob(file, file.name);
    e.target.value = '';
  };

  const handleSampleNotice = async (kind: 'court_auction' | 'onbid_public') => {
    const sample = await generateSampleCaseNoticeBlob(kind);
    await processNoticeBlob(sample.blob, sample.filename);
  };

  const handleApplyAddressCourt = () => {
    const resolved = resolveKoreanCourtByAddress(address);
    if (resolved) {
      setCourtName(resolved.courtName);
      setAutoMatchedRegion(resolved.matchedRegion);
      setCourtManuallyEdited(false);
    }
  };

  if (!open) return null;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!caseNumber.trim() || !title.trim()) {
      setError(
        saleType === 'general_sale'
          ? '관리번호(계약번호)와 물건 별칭은 필수 입력 항목입니다.'
          : saleType === 'public_sale'
            ? '물건관리번호와 물건 별칭은 필수 입력 항목입니다.'
            : '사건번호와 물건 별칭은 필수 입력 항목입니다.'
      );
      return;
    }
    setSaving(true);
    setError('');
    try {
      const metadata: CaseMetadata = {
        saleType,
      };
      if (appraisalNum > 0) {
        metadata.appraisalAmount = appraisalNum;
      }
      if (address.trim()) {
        metadata.address = address.trim();
      }
      if (assetType === 'real_estate') {
        metadata.propertySubtype = propertySubtype;
        if (exclusiveAreaSqm) metadata.exclusiveAreaSqm = Number(exclusiveAreaSqm);
        metadata.acquisitionPurpose = acquisitionPurpose;
      } else if (assetType === 'vehicle') {
        metadata.plateNumber = plateNumber.trim();
        metadata.modelYear = modelYear.trim();
        metadata.vin = vin.trim();
        metadata.isNonBusinessPassengerCar = isNonBusinessPassengerCar;
      } else {
        metadata.itemDescription = itemDescription.trim();
        metadata.quantity = Number(quantity) || 1;
        metadata.storageLocation = storageLocation.trim();
      }

      const payload: Omit<AuctionCase, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'> = {
        assetType,
        caseNumber: caseNumber.trim(),
        courtName: courtName.trim(),
        title: title.trim(),
        taxType,
        winningBidAmount: bidNum,
        depositAmount: depositNum,
        bidDate,
        balanceDueDate,
        status,
        metadata,
        checklist: editingCase ? editingCase.checklist : getDefaultChecklist(assetType, saleType),
      };
      if (editingCase?.driveFolderId) {
        payload.driveFolderId = editingCase.driveFolderId;
      }

      await onSubmit(payload);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : '사건 저장 중 오류가 발생했습니다.');
    } finally {
      setSaving(false);
    }
  };

  const canRematchCourt =
    saleType === 'auction' && courtManuallyEdited && Boolean(resolveKoreanCourtByAddress(address));

  return (
    <div className="modal-backdrop" role="presentation">
      <div className="modal-panel" role="dialog" aria-modal="true" aria-labelledby="case-modal-title" style={{ maxWidth: 720 }}>
        <div className="modal-header">
          <h2 id="case-modal-title">{editingCase ? '물건 정보 수정' : '새 물건 등록 (경매 · 공매 · 일반매매)'}</h2>
          <button type="button" className="btn btn-ghost btn-sm" onClick={onClose} aria-label="닫기">
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSave} style={{ display: 'flex', flexDirection: 'column', flex: 1, overflow: 'hidden' }}>
          <div className="modal-body">
            {error && (
              <div className="alert alert-danger" role="alert">
                {error}
              </div>
            )}

            {/* 취득 유형 선택: 법원 경매 / 온비드 공매 / 일반 매매 */}
            <div className="form-field full" style={{ marginBottom: 16 }}>
              <span className="form-label">취득 · 거래 방식 (경매 / 공매 / 일반매매) *</span>
              <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                {(['auction', 'public_sale', 'general_sale'] as SaleType[]).map((st) => (
                  <button
                    key={st}
                    type="button"
                    className={`chip-btn ${saleType === st ? 'selected' : ''}`}
                    style={{ height: 40, padding: '0 20px', fontSize: 14 }}
                    onClick={() => handleSaleTypeChange(st)}
                  >
                    {SALE_TYPE_LABELS[st]}
                  </button>
                ))}
              </div>
              <span className="field-hint">
                {saleType === 'auction'
                  ? '법원 경매는 아래 물건 주소지를 검색·입력하면 관할법원이 자동으로 채워집니다.'
                  : saleType === 'public_sale'
                    ? '공매(온비드/캠코)는 물건관리번호와 공매 전용 체크리스트가 적용됩니다.'
                    : '일반 매매(급매·중개·직거래) 물건도 계약번호와 매매가·계약금 기준으로 간편장부와 세무신고에 동일하게 관리됩니다.'}
              </span>
            </div>

            {/* Smart Case Auto-Import: Tab 1 (TankAuction Paste) + Tab 2 (Photo OCR) — shown for 경매/공매 */}
            {!editingCase && saleType !== 'general_sale' && (
              <div
                className="card"
                style={{ padding: 16, marginBottom: 18, background: 'var(--bg-page)', boxShadow: 'none' }}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10, marginBottom: 12 }}>
                  <div style={{ fontWeight: 700, fontSize: 14, display: 'flex', alignItems: 'center', gap: 6 }}>
                    <Sparkles size={15} color="var(--secondary-text)" />
                    사건 자동 입력 (탱크·지지·굿옥션 · 대법원 · 온비드)
                  </div>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <button
                      type="button"
                      className={`chip-btn ${importMode === 'paste' ? 'selected' : ''}`}
                      style={{ height: 30, padding: '0 12px', fontSize: 12.5 }}
                      onClick={() => setImportMode('paste')}
                    >
                      <ClipboardPaste size={13} />
                      사이트 복사·붙여넣기 (추천)
                    </button>
                    <button
                      type="button"
                      className={`chip-btn ${importMode === 'ocr' ? 'selected' : ''}`}
                      style={{ height: 30, padding: '0 12px', fontSize: 12.5 }}
                      onClick={() => setImportMode('ocr')}
                    >
                      <Camera size={13} />
                      결정문 사진 · PDF
                    </button>
                  </div>
                </div>

                {importMode === 'paste' ? (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                    <textarea
                      className="textarea"
                      rows={4}
                      style={{ minHeight: 92, fontSize: 13, lineHeight: 1.5 }}
                      placeholder="경매 사이트(탱크옥션·지지옥션·굿옥션·대법원·온비드)에서 [사건번호 ~ 소재지 ~ 감정가·최저가·낙찰가·면적]까지 드래그 복사해 붙여넣으세요. (공백 라벨 '소 재 지 · 감 정 가' 및 지도 문구 자동 정리)"
                      value={pasteText}
                      onChange={(e) => setPasteText(e.target.value)}
                      onPaste={(e) => {
                        const pasted = e.clipboardData.getData('text');
                        if (pasted && pasted.length > 20) {
                          setTimeout(() => handleAnalyzePastedText(pasted), 0);
                        }
                      }}
                    />
                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        onClick={() => handleAnalyzePastedText()}
                      >
                        <Sparkles size={14} />
                        자동 분석해서 채우기
                      </button>
                      <button
                        type="button"
                        className="btn btn-neutral btn-sm"
                        onClick={() => {
                          setPasteText(SAMPLE_TANKAUCTION_TEXT);
                          handleAnalyzePastedText(SAMPLE_TANKAUCTION_TEXT);
                        }}
                      >
                        탱크옥션 예시로 바로 테스트
                      </button>
                      {pasteText && (
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          onClick={() => {
                            setPasteText('');
                            setOcrDoneMsg('');
                            setLastParsed(null);
                          }}
                        >
                          지우기
                        </button>
                      )}
                    </div>
                  </div>
                ) : (
                  <div>
                    <div style={{ fontSize: 12.5, color: 'var(--text-secondary)', marginBottom: 10 }}>
                      종이 매각허가결정문·공매 매각결정통지서 <strong>사진(JPG/PNG)</strong> 또는 대법원·온비드에서 내려받은 <strong>원본 PDF 파일</strong>을 올리면 사건번호·주소·관할법원·금액·기한을 자동으로 읽어옵니다.
                    </div>
                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                      <input
                        ref={noticeCameraRef}
                        type="file"
                        accept="image/*"
                        capture="environment"
                        style={{ display: 'none' }}
                        onChange={handleNoticeFile}
                      />
                      <input
                        ref={noticeFileRef}
                        type="file"
                        accept="image/*,.pdf,application/pdf"
                        style={{ display: 'none' }}
                        onChange={handleNoticeFile}
                      />
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        disabled={ocrRunning}
                        onClick={() => noticeCameraRef.current?.click()}
                      >
                        <Camera size={14} /> 결정문 촬영
                      </button>
                      <button
                        type="button"
                        className="btn btn-neutral btn-sm"
                        disabled={ocrRunning}
                        onClick={() => noticeFileRef.current?.click()}
                      >
                        <Upload size={14} /> 사진 · PDF 파일 선택
                      </button>
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        disabled={ocrRunning}
                        onClick={() => handleSampleNotice('court_auction')}
                      >
                        경매 샘플 테스트
                      </button>
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        disabled={ocrRunning}
                        onClick={() => handleSampleNotice('onbid_public')}
                      >
                        공매 샘플 테스트
                      </button>
                    </div>
                  </div>
                )}

                {ocrRunning && (
                  <div style={{ marginTop: 12 }}>
                    <div style={{ fontSize: 12.5, fontWeight: 600, marginBottom: 6 }}>{ocrStatusMsg}</div>
                    <div className="progress-track">
                      <div className="progress-fill" style={{ width: `${ocrProgress}%` }} />
                    </div>
                  </div>
                )}

                {ocrDoneMsg && !ocrRunning && (
                  <div
                    className="alert alert-success"
                    style={{ marginTop: 12, marginBottom: 0, padding: '10px 14px', flexDirection: 'column', gap: 8 }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <CheckCircle2 size={16} style={{ flexShrink: 0 }} />
                      <span style={{ fontSize: 13, fontWeight: 600 }}>{ocrDoneMsg}</span>
                    </div>

                    {lastParsed && (
                      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                        {lastParsed.caseNumber && (
                          <span className="tag tag-green" style={{ fontSize: 11 }}>사건번호 ✓ {lastParsed.caseNumber}</span>
                        )}
                        {lastParsed.courtName && (
                          <span className="tag tag-green" style={{ fontSize: 11 }}>법원 ✓ {lastParsed.courtName}</span>
                        )}
                        {lastParsed.address && (
                          <span className="tag tag-green" style={{ fontSize: 11 }}>
                            소재지 ✓ {lastParsed.address.slice(0, 26)}{lastParsed.address.length > 26 ? '…' : ''}
                          </span>
                        )}
                        {lastParsed.exclusiveAreaSqm && (
                          <span className="tag tag-green" style={{ fontSize: 11 }}>면적 ✓ {lastParsed.exclusiveAreaSqm}㎡</span>
                        )}
                        {lastParsed.appraisalAmount > 0 ? (
                          <span className="tag tag-green" style={{ fontSize: 11 }}>
                            감정가 ✓ {formatKRW(lastParsed.appraisalAmount)}
                          </span>
                        ) : (
                          <span className="tag tag-amber" style={{ fontSize: 11 }}>감정가 미포함 (아래 직접입력)</span>
                        )}
                        {lastParsed.winningBidAmount > 0 ? (
                          <span className="tag tag-green" style={{ fontSize: 11 }}>
                            낙찰가 ✓ {formatKRW(lastParsed.winningBidAmount)}
                          </span>
                        ) : (
                          <span className="tag tag-amber" style={{ fontSize: 11 }}>
                            낙찰가 미포함 (아래 직접입력)
                          </span>
                        )}
                        {lastParsed.minimumBidAmount > 0 && lastParsed.winningBidAmount === 0 && (
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            style={{ height: 24, padding: '0 8px', fontSize: 11 }}
                            onClick={() => {
                              setWinningBidAmount(String(lastParsed.minimumBidAmount));
                              if (!depositAmount) {
                                setDepositAmount(String(Math.round(lastParsed.minimumBidAmount * 0.1)));
                              }
                            }}
                          >
                            최저가({formatKRW(lastParsed.minimumBidAmount)}) 임시 채우기
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            <div className="form-grid">
              <div className="form-field">
                <label className="form-label" htmlFor="case-asset-type">
                  자산 유형 *
                </label>
                <select
                  id="case-asset-type"
                  className="select"
                  value={assetType}
                  onChange={(e) => setAssetType(e.target.value as AssetType)}
                >
                  {(Object.keys(ASSET_TYPE_LABELS) as AssetType[]).map((k) => (
                    <option key={k} value={k}>
                      {ASSET_TYPE_LABELS[k]}
                    </option>
                  ))}
                </select>
              </div>

              <div className="form-field">
                <label className="form-label" htmlFor="case-tax-type">
                  부가세 과세 구분 *
                </label>
                <select
                  id="case-tax-type"
                  className="select"
                  value={taxType}
                  onChange={(e) => setTaxType(e.target.value as TaxType)}
                >
                  {(Object.keys(TAX_TYPE_LABELS) as TaxType[]).map((k) => (
                    <option key={k} value={k}>
                      {TAX_TYPE_LABELS[k]}
                    </option>
                  ))}
                </select>
                <span className="field-hint">자동 변경되지 않습니다. 직접 선택해 주세요.</span>
              </div>

              {/* 도로명 주소 검색 팝업 + 관할법원 자동 매칭 */}
              <div className="form-field full">
                <label className="form-label" htmlFor="re-address">
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                    <MapPin size={14} />
                    물건 소재지 주소 {saleType === 'auction' ? '(검색·입력 시 관할법원 자동 입력)' : '(선택)'}
                  </span>
                  {autoMatchedRegion && saleType === 'auction' && (
                    <span className="tag tag-cyan">자동 매칭: {autoMatchedRegion}</span>
                  )}
                </label>
                <div style={{ display: 'flex', gap: 8 }}>
                  <input
                    id="re-address"
                    className="input"
                    style={{ flex: 1 }}
                    placeholder="예: 서울 강남구 테헤란로 123 / 경기 성남시 분당구"
                    value={address}
                    onChange={(e) => handleAddressChange(e.target.value)}
                  />
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    style={{ minHeight: 44 }}
                    onClick={handleOpenPostcode}
                  >
                    <Search size={15} />
                    주소 검색
                  </button>
                </div>
              </div>

              <div className="form-field">
                <label className="form-label" htmlFor="case-number">
                  <span>
                    {saleType === 'general_sale'
                      ? '관리번호 / 계약번호 *'
                      : saleType === 'public_sale'
                        ? '물건관리번호 *'
                        : '사건번호 *'}
                  </span>
                  {saleType === 'general_sale' && (
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      style={{ minHeight: 24, padding: '2px 8px', fontSize: 11.5 }}
                      onClick={() => {
                        const y = new Date().getFullYear();
                        const suffix = String(Date.now()).slice(-4);
                        setCaseNumber(`${y}-매매-${suffix}`);
                      }}
                    >
                      자동생성
                    </button>
                  )}
                </label>
                <input
                  id="case-number"
                  className="input tabular"
                  placeholder={
                    saleType === 'general_sale'
                      ? '예: 2026-매매-001'
                      : saleType === 'public_sale'
                        ? '예: 2026-01234-001'
                        : '예: 2026타경12345'
                  }
                  value={caseNumber}
                  onChange={(e) => setCaseNumber(e.target.value)}
                  required
                />
              </div>

              <div className="form-field">
                <label className="form-label" htmlFor="case-court">
                  <span>
                    {saleType === 'general_sale'
                      ? '중개업소 / 매도인 (선택)'
                      : saleType === 'public_sale'
                        ? '공매 집행기관'
                        : '관할법원'}
                  </span>
                  {canRematchCourt && (
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      style={{ minHeight: 24, padding: '2px 8px', fontSize: 11.5 }}
                      onClick={handleApplyAddressCourt}
                    >
                      주소로 자동입력
                    </button>
                  )}
                </label>
                <input
                  id="case-court"
                  className="input"
                  placeholder={
                    saleType === 'general_sale'
                      ? '예: OO공인중개사 / 직거래'
                      : saleType === 'public_sale'
                        ? '예: 한국자산관리공사 (온비드)'
                        : '주소 입력 시 자동 입력 (직접 수정 가능)'
                  }
                  value={courtName}
                  onChange={(e) => {
                    setCourtName(e.target.value);
                    setCourtManuallyEdited(Boolean(e.target.value.trim()));
                    setAutoMatchedRegion(null);
                  }}
                />
              </div>

              <div className="form-field full">
                <label className="form-label" htmlFor="case-title">
                  물건 별칭 (관리명) *
                </label>
                <input
                  id="case-title"
                  className="input"
                  placeholder={
                    assetType === 'real_estate'
                      ? '예: 강남 역삼 OO아파트 101동 502호'
                      : assetType === 'vehicle'
                        ? '예: 2022 그랜저 하이브리드 12가3456'
                        : '예: 산업용 CNC 가공장비 2대'
                  }
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  required
                />
              </div>

              {/* 감정가(시세) + 낙찰가(매매가) + 비율 */}
              <div className="form-field">
                <label className="form-label" htmlFor="case-appraisal">
                  {saleType === 'general_sale' ? '시세 / 호가 (원, 선택)' : '감정가 (원, 선택)'}
                </label>
                <input
                  id="case-appraisal"
                  className="input tabular"
                  inputMode="numeric"
                  placeholder="예: 500000000"
                  value={appraisalAmount}
                  onChange={(e) => setAppraisalAmount(e.target.value.replace(/[^\d]/g, ''))}
                />
              </div>

              <div className="form-field">
                <label className="form-label" htmlFor="case-bid-amount">
                  <span>{saleType === 'general_sale' ? '매매가 / 취득가 (원)' : '낙찰가 (원)'}</span>
                  {bidRatio !== null && (
                    <span className="tag tag-cyan">
                      {saleType === 'general_sale' ? `시세 대비 ${bidRatio}%` : `낙찰가율 ${bidRatio}%`}
                    </span>
                  )}
                </label>
                <input
                  id="case-bid-amount"
                  className="input tabular"
                  inputMode="numeric"
                  placeholder="예: 350000000"
                  value={winningBidAmount}
                  onChange={(e) => setWinningBidAmount(e.target.value.replace(/[^\d]/g, ''))}
                />
              </div>

              {/* 입찰보증금(계약금) 10% / 20% 자동계산 & 예상 잔금 */}
              <div className="form-field full">
                <label className="form-label" htmlFor="case-deposit">
                  <span>{saleType === 'general_sale' ? '계약금 (원)' : '입찰보증금 (원)'}</span>
                  <span style={{ display: 'inline-flex', gap: 6 }}>
                    <button
                      type="button"
                      className="chip-btn"
                      style={{ height: 26, padding: '0 10px', fontSize: 11.5 }}
                      disabled={bidNum <= 0}
                      onClick={() => setDepositAmount(String(Math.round(bidNum * 0.1)))}
                    >
                      10% 자동계산
                    </button>
                    <button
                      type="button"
                      className="chip-btn"
                      style={{ height: 26, padding: '0 10px', fontSize: 11.5 }}
                      disabled={bidNum <= 0}
                      onClick={() => setDepositAmount(String(Math.round(bidNum * 0.2)))}
                    >
                      {saleType === 'general_sale' ? '20% 계산' : '20% 재매각'}
                    </button>
                  </span>
                </label>
                <input
                  id="case-deposit"
                  className="input tabular"
                  inputMode="numeric"
                  placeholder="예: 35000000"
                  value={depositAmount}
                  onChange={(e) => setDepositAmount(e.target.value.replace(/[^\d]/g, ''))}
                />
                {bidNum > 0 && (
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, marginTop: 4, color: 'var(--text-secondary)' }}>
                    <span>
                      {saleType === 'general_sale'
                        ? '예상 납부 잔금 (매매가 - 계약금):'
                        : '예상 납부 잔금 (낙찰가 - 보증금):'}
                    </span>
                    <strong className="tabular" style={{ color: 'var(--text-primary)' }}>
                      {formatKRW(remainingBalance)}
                    </strong>
                  </div>
                )}
              </div>

              {/* 계약일(낙찰일) + 잔금일 자동 추천 */}
              <div className="form-field">
                <label className="form-label" htmlFor="case-bid-date">
                  {saleType === 'general_sale'
                    ? '매매 계약일'
                    : saleType === 'public_sale'
                      ? '매각결정일 (낙찰일)'
                      : '낙찰일 (매각기일)'}
                </label>
                <input
                  id="case-bid-date"
                  type="date"
                  className="input"
                  value={bidDate}
                  onChange={(e) => setBidDate(e.target.value)}
                />
              </div>

              <div className="form-field">
                <label className="form-label" htmlFor="case-balance-date">
                  <span>{saleType === 'general_sale' ? '잔금 예정일' : '잔금 납부기한'}</span>
                  {estimatedSchedule && (
                    <button
                      type="button"
                      className="chip-btn"
                      style={{ height: 26, padding: '0 10px', fontSize: 11.5 }}
                      onClick={() => setBalanceDueDate(estimatedSchedule.suggestedBalanceDueDate)}
                    >
                      <CalendarClock size={12} />
                      기한 자동 추천
                    </button>
                  )}
                </label>
                <input
                  id="case-balance-date"
                  type="date"
                  className="input"
                  value={balanceDueDate}
                  onChange={(e) => setBalanceDueDate(e.target.value)}
                />
              </div>

              {estimatedSchedule && (
                <div className="form-field full">
                  <div
                    style={{
                      fontSize: 12.5,
                      color: 'var(--secondary-text)',
                      background: 'var(--secondary-soft)',
                      padding: '8px 12px',
                      borderRadius: 'var(--radius-md)',
                    }}
                  >
                    <strong>일정 참고:</strong>{' '}
                    {estimatedSchedule.approvalDate && (
                      <>
                        매각허가결정 예상 <span className="tabular">{estimatedSchedule.approvalDate}</span> · 확정 예상{' '}
                        <span className="tabular">{estimatedSchedule.confirmDate}</span> ·{' '}
                      </>
                    )}
                    추천 잔금기한 <span className="tabular">{estimatedSchedule.suggestedBalanceDueDate}</span> ({estimatedSchedule.note})
                  </div>
                </div>
              )}

              <div className="form-field full">
                <label className="form-label" htmlFor="case-status">
                  현재 진행 단계
                </label>
                <select
                  id="case-status"
                  className="select"
                  value={status}
                  onChange={(e) => setStatus(e.target.value as CaseStatus)}
                >
                  {(Object.keys(CASE_STATUS_LABELS) as CaseStatus[]).map((k) => (
                    <option key={k} value={k}>
                      {CASE_STATUS_LABELS[k]}
                    </option>
                  ))}
                </select>
              </div>

              {/* Asset-specific extended fields */}
              {assetType === 'real_estate' && (
                <>
                  <div className="form-field">
                    <label className="form-label" htmlFor="re-subtype">
                      부동산 종류
                    </label>
                    <select
                      id="re-subtype"
                      className="select"
                      value={propertySubtype}
                      onChange={(e) =>
                        setPropertySubtype(e.target.value as NonNullable<CaseMetadata['propertySubtype']>)
                      }
                    >
                      <option value="apartment">아파트</option>
                      <option value="villa">다세대/빌라/단독주택</option>
                      <option value="officetel">오피스텔</option>
                      <option value="commercial">상가/근린시설</option>
                      <option value="land">토지</option>
                      <option value="other">기타 부동산</option>
                    </select>
                  </div>
                  <div className="form-field">
                    <label className="form-label" htmlFor="re-area">
                      전용면적 (㎡)
                    </label>
                    <input
                      id="re-area"
                      className="input tabular"
                      type="number"
                      step="0.01"
                      placeholder="예: 84.9"
                      value={exclusiveAreaSqm}
                      onChange={(e) => setExclusiveAreaSqm(e.target.value)}
                    />
                  </div>
                  <div className="form-field full">
                    <label className="form-label" htmlFor="re-purpose">
                      취득 · 보유 목적 (복식부기 계정 및 부가세 판정 기준)
                    </label>
                    <select
                      id="re-purpose"
                      className="select"
                      value={acquisitionPurpose}
                      onChange={(e) =>
                        setAcquisitionPurpose(
                          e.target.value as NonNullable<CaseMetadata['acquisitionPurpose']>
                        )
                      }
                    >
                      <option value="trading">매매 · 단기매각용 (재고자산 146 판매용부동산)</option>
                      <option value="rental">임대 · 보유수익용 (고정자산 202 건물·부동산 / 주택임대 면세)</option>
                      <option value="self_use">자가 사용 · 사업장용 (고정자산 202 건물·부동산)</option>
                    </select>
                    <span className="field-hint">
                      주택 임대용은 전용면적과 무관하게 부가가치세 면세(매입세액 불공제)로 처리됩니다.
                    </span>
                  </div>
                </>
              )}

              {assetType === 'vehicle' && (
                <>
                  <div className="form-field">
                    <label className="form-label" htmlFor="veh-plate">
                      차량번호
                    </label>
                    <input
                      id="veh-plate"
                      className="input"
                      placeholder="예: 123가4567"
                      value={plateNumber}
                      onChange={(e) => setPlateNumber(e.target.value)}
                    />
                  </div>
                  <div className="form-field">
                    <label className="form-label" htmlFor="veh-year">
                      차종 / 연식
                    </label>
                    <input
                      id="veh-year"
                      className="input"
                      placeholder="예: 그랜저 IG 2022년식"
                      value={modelYear}
                      onChange={(e) => setModelYear(e.target.value)}
                    />
                  </div>
                  <div className="form-field full">
                    <label className="form-label" htmlFor="veh-vin">
                      차대번호 (VIN)
                    </label>
                    <input
                      id="veh-vin"
                      className="input"
                      placeholder="선택 입력"
                      value={vin}
                      onChange={(e) => setVin(e.target.value)}
                    />
                  </div>
                  <div className="form-field full">
                    <label style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 14 }}>
                      <input
                        type="checkbox"
                        checked={isNonBusinessPassengerCar}
                        onChange={(e) => setIsNonBusinessPassengerCar(e.target.checked)}
                      />
                      비영업용 승용자동차 (8인승 이하 개별소비세 과세대상 — 부가세 매입세액 불공제)
                    </label>
                  </div>
                </>
              )}

              {(assetType === 'movable' || assetType === 'other') && (
                <>
                  <div className="form-field">
                    <label className="form-label" htmlFor="mov-item">
                      주요 품목명
                    </label>
                    <input
                      id="mov-item"
                      className="input"
                      placeholder="예: 산업용 장비 / 귀금속 / 기계류"
                      value={itemDescription}
                      onChange={(e) => setItemDescription(e.target.value)}
                    />
                  </div>
                  <div className="form-field">
                    <label className="form-label" htmlFor="mov-qty">
                      수량
                    </label>
                    <input
                      id="mov-qty"
                      type="number"
                      min="1"
                      className="input tabular"
                      value={quantity}
                      onChange={(e) => setQuantity(e.target.value)}
                    />
                  </div>
                  <div className="form-field full">
                    <label className="form-label" htmlFor="mov-loc">
                      보관 장소
                    </label>
                    <input
                      id="mov-loc"
                      className="input"
                      placeholder="예: 경기 화성 물류창고"
                      value={storageLocation}
                      onChange={(e) => setStorageLocation(e.target.value)}
                    />
                  </div>
                </>
              )}
            </div>
          </div>

          <div className="modal-footer">
            <button type="button" className="btn btn-secondary" onClick={onClose} disabled={saving || ocrRunning}>
              취소
            </button>
            <button type="submit" className="btn btn-primary" disabled={saving || ocrRunning}>
              {saving ? '저장 중...' : editingCase ? '변경사항 저장' : '물건 등록하기'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
