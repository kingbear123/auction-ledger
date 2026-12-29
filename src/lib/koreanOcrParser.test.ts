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
});
