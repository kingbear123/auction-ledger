# 낙찰장부 (AuctionLedger)

경매(법원 경매) 및 공매(온비드) 낙찰 이후 발생하는 **증빙 서류 촬영 · 자동 인식 · 국세청 간편장부 자동 기장 · Google Drive 사업자별 폴더 정리 · 세무사 전달용 엑셀 및 증빙 합본 PDF 생성**을 한 번에 처리하는 모바일 우선 웹앱(PWA)입니다.

- **라이브 서비스**: https://auction-ledger.cloud.run

## 주요 기능

- **다중 사업자 워크스페이스**: Google 계정 1개로 여러 사업자(일반·간이·면세·개인 비사업자)를 등록하고, 로그인 시 사업자를 선택해 독립된 장부와 Google Drive 폴더(`/낙찰장부_아카이브/{사업자명}_{사업자번호}/`)로 분리 관리합니다.
- **경매 · 공매 통합 사건 관리**:
  - **법원 경매 / 온비드 공매** 선택 및 전용 진행 체크리스트 자동 생성
  - **탱크옥션 최적화 복사·붙여넣기 파서** (`5억 2,000만원`, `2026타경45821[1]`, 전용면적, 단축 법원명 등 자동 추출) 및 **매각허가결정문·매각결정통지서 사진 OCR**
  - **다음(카카오) 도로명 주소 검색** + **전국 지방법원·지원 자동 매칭**
  - **감정가·낙찰가율(%)**, **입찰보증금(10%/20%)·예상 잔금 자동 계산**, **잔금 납부기한 D-Day 알림**
  - **낙찰가·잔금 원클릭 간편장부 기장**
- **현장 증빙 촬영 & 한국어 OCR 자동 기장**:
  - 모바일 카메라 즉시 촬영 / 파일 업로드로 거래일자, 거래처, 사업자번호, 금액, 증빙유형 자동 추출 (부가세는 자동 입력 없이 수동 입력)
  - 경매 특화 분류(취득원가 vs 당기비용, 자본적/수익적 지출) 및 세무 리스크(3만 원 초과 비적격증빙 등) 자동 경고
- **세무사 전달용 패키지 원클릭 생성**:
  - 4개 시트(`01_요약_안내`, `02_간편장부`, `03_사건별_취득원가`, `04_세무사_확인요청`) **간편장부 엑셀(`.xlsx`)**
  - 엑셀 `증빙번호(EV-ID)` 순서와 1:1 매칭되는 목차 + 영수증 원본 **증빙 합본 PDF(`.pdf`)** 및 **ZIP 일괄 다운로드 / Google Drive 저장**

## 기술 스택

- **Frontend**: React 19, TypeScript, Vite, Vanilla CSS (ShopVibe Design System), PWA
- **Server / Hosting**: Node.js, Express (`server.js`), Google Cloud Run
- **Auth & Database**: Firebase Authentication (Google Sign-In), Cloud Firestore (Enterprise)
- **External Integrations**: Google Drive API (`drive.file`), Daum/Kakao Postcode API
- **OCR & Export**: Tesseract.js (`kor+eng`), ExcelJS, pdf-lib, JSZip

## 로컬 실행 방법

```bash
bun install
bun run build
npm start
```
