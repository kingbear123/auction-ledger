/**
 * Resolves the competent South Korean District Court / Branch (지방법원 / 지원)
 * from a property address string for real estate / court auctions.
 */

export interface CourtResolution {
  courtName: string;
  matchedRegion: string;
}

const SEOUL_GU_MAP: Array<[RegExp, string, string]> = [
  [/(종로구|중구|강남구|서초구|관악구|동작구)/, '서울중앙지방법원', '서울(중앙관할)'],
  [/(성동구|광진구|강동구|송파구)/, '서울동부지방법원', '서울(동부관할)'],
  [/(영등포구|강서구|양천구|구로구|금천구)/, '서울남부지방법원', '서울(남부관할)'],
  [/(동대문구|중랑구|성북구|강북구|도봉구|노원구)/, '서울북부지방법원', '서울(북부관할)'],
  [/(용산구|마포구|서대문구|은평구)/, '서울서부지방법원', '서울(서부관할)'],
];

const BUSAN_GU_MAP: Array<[RegExp, string, string]> = [
  [/(해운대구|수영구|기장군)/, '부산지방법원 동부지원', '부산(동부관할)'],
  [/(서구|사하구|강서구|북구|사상구)/, '부산지방법원 서부지원', '부산(서부관할)'],
  [/(중구|동구|영도구|부산진구|동래구|남구|연제구|금정구)/, '부산지방법원', '부산(본원관할)'],
];

const DAEGU_GU_MAP: Array<[RegExp, string, string]> = [
  [/(서구|달서구|달성군)/, '대구지방법원 서부지원', '대구(서부관할)'],
  [/(중구|동구|남구|북구|수성구|군위군)/, '대구지방법원', '대구(본원관할)'],
];

const GENERAL_RULES: Array<[RegExp, string]> = [
  // 경기 / 인천
  [/(부천시|부천\s)/, '인천지방법원 부천지원'],
  [/(인천|김포시|김포\s)/, '인천지방법원'],
  [/(고양시|고양\s|파주시|파주\s)/, '의정부지방법원 고양지원'],
  [/(남양주시|남양주\s|구리시|구리\s|가평군|가평\s)/, '의정부지방법원 남양주지원'],
  [/(의정부시|의정부\s|동두천시|동두천\s|양주시|양주\s|포천시|포천\s|연천군|철원군)/, '의정부지방법원'],
  [/(성남시|성남\s|분당구|수정구|중원구|하남시|하남\s)/, '수원지방법원 성남지원'],
  [/(여주시|여주\s|이천시|이천\s|양평군|양평\s)/, '수원지방법원 여주지원'],
  [/(평택시|평택\s|안성시|안성\s)/, '수원지방법원 평택지원'],
  [/(안산시|안산\s|광명시|광명\s|시흥시|시흥\s)/, '수원지방법원 안산지원'],
  [/(안양시|안양\s|과천시|과천\s|의왕시|의왕\s|군포시|군포\s)/, '수원지방법원 안양지원'],
  [/(수원시|수원\s|용인시|용인\s|화성시|화성\s|오산시|오산\s)/, '수원지방법원'],

  // 강원
  [/(강릉시|강릉\s|동해시|동해\s|삼척시|삼척\s)/, '춘천지방법원 강릉지원'],
  [/(원주시|원주\s|횡성군)/, '춘천지방법원 원주지원'],
  [/(속초시|속초\s|양양군)/, '춘천지방법원 속초지원'],
  [/(영월군|정선군|태백시|평창군)/, '춘천지방법원 영월지원'],
  [/(춘천시|춘천\s|화천군|양구군|인제군|홍천군)/, '춘천지방법원'],

  // 대전 / 세종 / 충남 / 충북
  [/(천안시|천안\s|아산시|아산\s)/, '대전지방법원 천안지원'],
  [/(서산시|서산\s|태안군|당진시|당진\s)/, '대전지방법원 서산지원'],
  [/(홍성군|보령시|서천군|예산군)/, '대전지방법원 홍성지원'],
  [/(공주시|공주\s|청양군)/, '대전지방법원 공주지원'],
  [/(논산시|논산\s|계룡시|부여군)/, '대전지방법원 논산지원'],
  [/(대전|세종|금산군)/, '대전지방법원'],
  [/(충주시|충주\s|음성군)/, '청주지방법원 충주지원'],
  [/(제천시|제천\s|단양군)/, '청주지방법원 제천지원'],
  [/(영동군|옥천군)/, '청주지방법원 영동지원'],
  [/(청주시|청주\s|진천군|보은군|괴산군|증평군)/, '청주지방법원'],

  // 경북
  [/(안동시|안동\s|영주시|영주\s|봉화군)/, '대구지방법원 안동지원'],
  [/(경주시|경주\s)/, '대구지방법원 경주지원'],
  [/(포항시|포항\s|울릉군)/, '대구지방법원 포항지원'],
  [/(김천시|김천\s|구미시|구미\s)/, '대구지방법원 김천지원'],
  [/(상주시|상주\s|문경시|예천군)/, '대구지방법원 상주지원'],
  [/(의성군|청송군)/, '대구지방법원 의성지원'],
  [/(영덕군|영양군|울진군)/, '대구지방법원 영덕지원'],
  [/(성주군|고령군)/, '대구지방법원 서부지원'],
  [/(경산시|경산\s|청도군|영천시|칠곡군)/, '대구지방법원'],

  // 울산 / 경남
  [/(울산|양산시|양산\s)/, '울산지방법원'],
  [/(마산합포구|마산회원구|마산|함안군|의령군)/, '창원지방법원 마산지원'],
  [/(진주시|진주\s|사천시|남해군|하동군|산청군)/, '창원지방법원 진주지원'],
  [/(통영시|통영\s|거제시|거제\s)/, '창원지방법원 통영지원'],
  [/(밀양시|밀양\s|창녕군)/, '창원지방법원 밀양지원'],
  [/(거창군|함양군|합천군)/, '창원지방법원 거창지원'],
  [/(창원시|창원\s|김해시|김해\s)/, '창원지방법원'],

  // 전남 / 전북 / 제주
  [/(목포시|목포\s|무안군|신안군|영암군)/, '광주지방법원 목포지원'],
  [/(장흥군|강진군)/, '광주지방법원 장흥지원'],
  [/(순천시|순천\s|여수시|여수\s|광양시|광양\s|구례군|고흥군|보성군)/, '광주지방법원 순천지원'],
  [/(해남군|완도군|진도군)/, '광주지방법원 해남지원'],
  [/(나주시|나주\s|화순군|장성군|담양군|곡성군|영광군|함평군)/, '광주지방법원'],
  [/(군산시|군산\s|익산시|익산\s)/, '전주지방법원 군산지원'],
  [/(정읍시|정읍\s|부안군|고창군)/, '전주지방법원 정읍지원'],
  [/(남원시|남원\s|장수군|순창군)/, '전주지방법원 남원지원'],
  [/(전주시|전주\s|김제시|완주군|임실군|진안군|무주군)/, '전주지방법원'],
  [/(제주|서귀포)/, '제주지방법원'],
];

export function resolveKoreanCourtByAddress(rawAddress: string): CourtResolution | null {
  const addr = rawAddress.trim();
  if (addr.length < 2) return null;

  // Disambiguate Gyeonggi Gwangju vs Gwangju Metropolitan City
  if (/경기/.test(addr) && /광주/.test(addr)) {
    return { courtName: '수원지방법원 성남지원', matchedRegion: '경기 광주시' };
  }
  if (/광주광역시|광주\s*(동구|서구|남구|북구|광산구)/.test(addr)) {
    return { courtName: '광주지방법원', matchedRegion: '광주광역시' };
  }

  // Disambiguate Gangwon Goseong vs Gyeongnam Goseong
  if (/고성/.test(addr)) {
    if (/강원/.test(addr)) {
      return { courtName: '춘천지방법원 속초지원', matchedRegion: '강원 고성군' };
    }
    if (/경남|경상남도/.test(addr)) {
      return { courtName: '창원지방법원 통영지원', matchedRegion: '경남 고성군' };
    }
  }

  // Disambiguate Busan before Seoul (e.g., 강서구, 중구, 동구, 남구, 북구, 서구)
  if (/부산/.test(addr)) {
    for (const [re, courtName, matchedRegion] of BUSAN_GU_MAP) {
      if (re.test(addr)) return { courtName, matchedRegion };
    }
    return { courtName: '부산지방법원', matchedRegion: '부산광역시' };
  }

  // Disambiguate Daegu
  if (/대구/.test(addr)) {
    for (const [re, courtName, matchedRegion] of DAEGU_GU_MAP) {
      if (re.test(addr)) return { courtName, matchedRegion };
    }
    return { courtName: '대구지방법원', matchedRegion: '대구광역시' };
  }

  // Disambiguate Seoul (explicit 서울 or unique Seoul district names)
  if (/서울/.test(addr)) {
    for (const [re, courtName, matchedRegion] of SEOUL_GU_MAP) {
      if (re.test(addr)) return { courtName, matchedRegion };
    }
    return { courtName: '서울중앙지방법원', matchedRegion: '서울특별시' };
  }

  // Unique Seoul district names without "서울" prefix (excluding ambiguous 중구/동구/서구/남구/북구/강서구)
  const uniqueSeoul: Array<[RegExp, string]> = [
    [/(종로구|강남구|서초구|관악구|동작구)/, '서울중앙지방법원'],
    [/(성동구|광진구|강동구|송파구)/, '서울동부지방법원'],
    [/(영등포구|양천구|구로구|금천구)/, '서울남부지방법원'],
    [/(동대문구|중랑구|성북구|강북구|도봉구|노원구)/, '서울북부지방법원'],
    [/(용산구|마포구|서대문구|은평구)/, '서울서부지방법원'],
  ];
  for (const [re, courtName] of uniqueSeoul) {
    const m = addr.match(re);
    if (m) return { courtName, matchedRegion: `서울 ${m[1]}` };
  }

  // General nationwide rules
  for (const [re, courtName] of GENERAL_RULES) {
    const m = addr.match(re);
    if (m) return { courtName, matchedRegion: m[1].trim() };
  }

  return null;
}
