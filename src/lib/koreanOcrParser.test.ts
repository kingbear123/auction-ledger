import { describe, expect, test } from 'bun:test';
import { parseAuctionCaseNoticeText } from './koreanOcrParser';

describe('Auction Site Copy-Paste & Court Notice Parser', () => {
  test('AN-1: Parses real GGAuction/GoodAuction spaced labels (소 재 지, 감 정 가, 최 저 가, 건 물 면 적) and strips map button junk', () => {
    const realCopy = `2024타경37338
창원지방법원 진주지원  매각기일 : 2026.02.23(月) (10:00)  경매 4계(전화:055-760-3254)
소 재 지   경상남도 사천시 용강동 123-4 외 2필지, 비룡벨로체 101동 502호 다음지도 네이버지도 구글지도 주소복사
새 주 소   경상남도 사천시 주공로 45, 비룡벨로체
물 건 종 별   아파트
건 물 면 적   84.95㎡ (25.7평)
감 정 가
185,000,000원
최 저 가   (70%) 129,500,000원
입 찰 보 증 금   (10%) 12,950,000원
2026.02.23  낙찰  142,100,000원 (76.8%)`;

    const parsed = parseAuctionCaseNoticeText(realCopy, 0.98);
    expect(parsed.caseNumber).toBe('2024타경37338');
    expect(parsed.courtName).toBe('창원지방법원 진주지원');
    expect(parsed.bidDate).toBe('2026-02-23');
    expect(parsed.address).toBe('경상남도 사천시 용강동 123-4 외 2필지, 비룡벨로체 101동 502호');
    expect(parsed.address.includes('다음지도')).toBe(false);
    expect(parsed.address.includes('소 재 지')).toBe(false);
    expect(parsed.propertySubtype).toBe('apartment');
    expect(parsed.exclusiveAreaSqm).toBe(84.95);
    expect(parsed.appraisalAmount).toBe(185_000_000);
    expect(parsed.minimumBidAmount).toBe(129_500_000);
    expect(parsed.depositAmount).toBe(12_950_000);
    expect(parsed.winningBidAmount).toBe(142_100_000);
    expect(parsed.extractedCount).toBeGreaterThan(6);
  });

  test('AN-2: Parses court 매각허가결정문 spaced Korean legal format cleanly', () => {
    const courtDecision = `창 원 지 방 법 원  진 주 지 원
매 각 허 가 결 정
사 건  2024 타경 37338  부동산임의경매
부 동 산 의 표 시  경상남도 사천시 용강동 123-4 비룡벨로체 101동 502호
매 각 가 격  금 142,100,000원
매 각 결 정 일  2026. 03. 02.
대 금 지 급 기 한  2026. 04. 10.`;

    const parsed = parseAuctionCaseNoticeText(courtDecision, 0.95);
    expect(parsed.detectedSource).toBe('court_notice');
    expect(parsed.caseNumber).toBe('2024타경37338');
    expect(parsed.courtName).toBe('창원지방법원 진주지원');
    expect(parsed.address).toBe('경상남도 사천시 용강동 123-4 비룡벨로체 101동 502호');
    expect(parsed.winningBidAmount).toBe(142_100_000);
    expect(parsed.bidDate).toBe('2026-03-02');
    expect(parsed.balanceDueDate).toBe('2026-04-10');
  });

  test('AN-3: Strips 도로명검색 from address, ignores 대지권 area in favor of 전용/전유/건물, and parses 매각(금액) winning bid', () => {
    const tankStyle = `2025타경10234
수원지방법원 성남지원 경매2계
소재지  경기도 성남시 분당구 정자동 178-1 파크뷰 602동 1502호 도로명검색 실거래가 등기부열람
대지권  41.25㎡ (12.48평)
전유부분  84.92㎡ (25.69평)
감정가  520,000,000원
최저가  (70%) 364,000,000원
기일내역
2026.01.19  유찰  520,000,000원
2026.02.23  매각(416,500,000원)  80.1%`;

    const parsed = parseAuctionCaseNoticeText(tankStyle, 0.98);
    expect(parsed.address).toBe('경기도 성남시 분당구 정자동 178-1 파크뷰 602동 1502호');
    expect(parsed.address.includes('도로명')).toBe(false);
    expect(parsed.exclusiveAreaSqm).toBe(84.92); // Must NOT pick 대지권 41.25!
    expect(parsed.appraisalAmount).toBe(520_000_000);
    expect(parsed.minimumBidAmount).toBe(364_000_000);
    expect(parsed.winningBidAmount).toBe(416_500_000); // Parenthesized 매각(...) parsed!
  });

  test('AN-4: Never falls back to 대지권 area when only 대지권 is present, and parses 3-line multiline 낙찰가 card', () => {
    const multilineCard = `2025타경99881
서울중앙지방법원
소재지: 서울특별시 강남구 대치동 506 선경아파트 3동 802호 도로명주소 지도보기
대지권면적 52.3㎡ (15.8평)
건물(전용) 114.85㎡ (34.7평)
감정가
2,400,000,000원
낙찰가
(89.5%)
2,148,000,000원`;

    const parsed = parseAuctionCaseNoticeText(multilineCard, 0.98);
    expect(parsed.address).toBe('서울특별시 강남구 대치동 506 선경아파트 3동 802호');
    expect(parsed.exclusiveAreaSqm).toBe(114.85);
    expect(parsed.appraisalAmount).toBe(2_400_000_000);
    expect(parsed.winningBidAmount).toBe(2_148_000_000);

    // If ONLY 대지권 exists without any building area, exclusiveAreaSqm must remain undefined (never wrongly filled with land share!)
    const landShareOnly = `2025타경99882
서울중앙지방법원
소재지: 서울특별시 강남구 대치동 506 선경아파트 3동 802호 도로명검색
대지권 52.3㎡ (15.8평)`;
    const parsedLandOnly = parseAuctionCaseNoticeText(landShareOnly, 0.98);
    expect(parsedLandOnly.exclusiveAreaSqm).toBe(undefined);
  });
});
