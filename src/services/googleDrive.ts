import type { AuctionCase, BusinessEntity, DocCategory } from '../types/domain';
import { ASSET_TYPE_LABELS, getDriveSubfolderForCategory } from '../lib/taxBookkeepingEngine';
import {
  clearAccessToken,
  DRIVE_SCOPE_MISSING_MESSAGE,
  fetchWorkspaceApi,
  getAccessToken,
  isInsufficientDriveScopeError,
} from './googleAuth';

const DRIVE_API = 'https://www.googleapis.com/drive/v3';
const DRIVE_UPLOAD_API =
  'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,webViewLink';
const ARCHIVE_ROOT_NAME = '부동산장부_아카이브';

export interface DriveUploadResult {
  id: string;
  name: string;
  webViewLink: string;
}

function escapeDriveQuery(str: string): string {
  return str.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}

function sanitizeFolderName(raw: string, maxLen = 44): string {
  return raw.replace(/[\\/:*?"<>|]/g, '_').trim().slice(0, maxLen) || '기본사업자';
}

export function formatBusinessFolderName(business: BusinessEntity): string {
  const namePart = sanitizeFolderName(business.businessName, 36);
  const bizNoPart = business.bizRegNo ? sanitizeFolderName(business.bizRegNo, 20) : '';
  return bizNoPart ? `${namePart}_${bizNoPart}` : namePart;
}

async function isActiveDriveFolder(folderId: string): Promise<boolean> {
  try {
    const meta = await fetchWorkspaceApi<{ id: string; trashed?: boolean }>(
      `${DRIVE_API}/files/${encodeURIComponent(folderId)}?fields=id,trashed`
    );
    return Boolean(meta?.id) && !meta.trashed;
  } catch {
    return false;
  }
}

async function findOrCreateFolder(name: string, parentId?: string): Promise<string> {
  const parentFilter = parentId ? ` and '${escapeDriveQuery(parentId)}' in parents` : '';
  const q = `mimeType='application/vnd.google-apps.folder' and name='${escapeDriveQuery(name)}' and trashed=false${parentFilter}`;
  const list = await fetchWorkspaceApi<{ files?: Array<{ id: string; name: string }> }>(
    `${DRIVE_API}/files?q=${encodeURIComponent(q)}&fields=files(id,name)&pageSize=5`
  );
  if (list.files && list.files.length > 0) {
    return list.files[0].id;
  }

  const body: Record<string, unknown> = {
    name,
    mimeType: 'application/vnd.google-apps.folder',
  };
  if (parentId) body.parents = [parentId];

  const created = await fetchWorkspaceApi<{ id: string }>(`${DRIVE_API}/files?fields=id`, {
    method: 'POST',
    body: JSON.stringify(body),
  });
  return created.id;
}

export async function ensureArchiveRootFolder(existingRootId?: string): Promise<string> {
  if (existingRootId && (await isActiveDriveFolder(existingRootId))) {
    return existingRootId;
  }
  return findOrCreateFolder(ARCHIVE_ROOT_NAME);
}

export async function ensureBusinessDriveFolder(
  rootFolderId: string,
  business: BusinessEntity
): Promise<string> {
  if (business.driveFolderId && (await isActiveDriveFolder(business.driveFolderId))) {
    return business.driveFolderId;
  }
  const folderName = formatBusinessFolderName(business);
  return findOrCreateFolder(folderName, rootFolderId);
}

export async function ensureCaseDriveFolder(
  businessFolderId: string,
  auctionCase: AuctionCase
): Promise<string> {
  if (auctionCase.driveFolderId && (await isActiveDriveFolder(auctionCase.driveFolderId))) {
    return auctionCase.driveFolderId;
  }
  const safeTitle = sanitizeFolderName(auctionCase.title, 40);
  const folderName = `[${ASSET_TYPE_LABELS[auctionCase.assetType]}] ${auctionCase.caseNumber}_${safeTitle}`;
  return findOrCreateFolder(folderName, businessFolderId);
}

export function buildStandardEvidenceFilename(params: {
  transactionDate: string;
  evidenceCode: string;
  category: string;
  totalAmount: number;
  ext?: string;
}): string {
  const datePart = (params.transactionDate || '').replace(/-/g, '') || '00000000';
  const catPart = params.category.replace(/[\\/:*?"<>|\s]/g, '_').slice(0, 24);
  const ext = params.ext || 'jpg';
  return `${datePart}_${params.evidenceCode}_${catPart}_${Math.round(params.totalAmount)}원.${ext}`;
}

async function multipartUpload(
  folderId: string,
  filename: string,
  fileBlob: Blob,
  mimeType: string
): Promise<DriveUploadResult> {
  const token = await getAccessToken({ interactive: true });
  const metadata = {
    name: filename,
    parents: [folderId],
  };

  const boundary = `auction_ledger_${Date.now()}_${Math.random().toString(36).slice(2)}`;
  const metaPart =
    `--${boundary}\r\n` +
    `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
    `${JSON.stringify(metadata)}\r\n` +
    `--${boundary}\r\n` +
    `Content-Type: ${mimeType}\r\n\r\n`;
  const closing = `\r\n--${boundary}--`;

  const bodyBlob = new Blob([metaPart, fileBlob, closing], {
    type: `multipart/related; boundary=${boundary}`,
  });

  const res = await fetch(DRIVE_UPLOAD_API, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': `multipart/related; boundary=${boundary}`,
    },
    body: bodyBlob,
  });

  if (res.status === 401) {
    clearAccessToken();
    throw new Error('Google Drive 인증 토큰이 만료되었습니다. 설정에서 Google Drive를 다시 연결해 주세요.');
  }

  if (!res.ok) {
    const errText = (await res.text()) || res.statusText;
    if (isInsufficientDriveScopeError(res.status, errText)) {
      clearAccessToken();
      throw new Error(DRIVE_SCOPE_MISSING_MESSAGE);
    }
    throw new Error(`Google Drive 업로드 실패 (${res.status}): ${errText}`);
  }
  return (await res.json()) as DriveUploadResult;
}

export async function uploadEvidenceToDrive(params: {
  rootFolderId?: string;
  business: BusinessEntity;
  auctionCase: AuctionCase;
  docCategory: DocCategory;
  filename: string;
  fileBlob: Blob;
  mimeType: string;
}): Promise<{
  rootFolderId: string;
  businessFolderId: string;
  caseFolderId: string;
  file: DriveUploadResult;
}> {
  const rootFolderId = await ensureArchiveRootFolder(params.rootFolderId);
  const businessFolderId = await ensureBusinessDriveFolder(rootFolderId, params.business);
  const caseFolderId = await ensureCaseDriveFolder(businessFolderId, params.auctionCase);
  const subFolderName = getDriveSubfolderForCategory(params.docCategory);
  const subFolderId = await findOrCreateFolder(subFolderName, caseFolderId);
  const file = await multipartUpload(subFolderId, params.filename, params.fileBlob, params.mimeType);
  return { rootFolderId, businessFolderId, caseFolderId, file };
}

export async function uploadTaxPackageToDrive(params: {
  rootFolderId?: string;
  business: BusinessEntity;
  folderLabel: string;
  excelBlob: Blob;
  excelFilename: string;
  pdfBlob: Blob;
  pdfFilename: string;
}): Promise<{
  rootFolderId: string;
  businessFolderId: string;
  excel: DriveUploadResult;
  pdf: DriveUploadResult;
}> {
  const rootFolderId = await ensureArchiveRootFolder(params.rootFolderId);
  const businessFolderId = await ensureBusinessDriveFolder(rootFolderId, params.business);
  const exportsRoot = await findOrCreateFolder('_기간별_세무사전달패키지', businessFolderId);
  const batchFolder = await findOrCreateFolder(params.folderLabel, exportsRoot);

  const excel = await multipartUpload(
    batchFolder,
    params.excelFilename,
    params.excelBlob,
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  );
  const pdf = await multipartUpload(batchFolder, params.pdfFilename, params.pdfBlob, 'application/pdf');
  return { rootFolderId, businessFolderId, excel, pdf };
}

/** Upload mobile quick-capture receipt photos directly into the logged-in user's own Google Drive inbox folder */
export async function uploadInboxPhotoToDrive(params: {
  rootFolderId?: string;
  business: BusinessEntity;
  filename: string;
  fileBlob: Blob;
  mimeType: string;
}): Promise<{
  rootFolderId: string;
  businessFolderId: string;
  file: DriveUploadResult;
}> {
  const rootFolderId = await ensureArchiveRootFolder(params.rootFolderId);
  const businessFolderId = await ensureBusinessDriveFolder(rootFolderId, params.business);
  const inboxFolderId = await findOrCreateFolder('_모바일전송함', businessFolderId);
  const file = await multipartUpload(inboxFolderId, params.filename, params.fileBlob, params.mimeType);
  return { rootFolderId, businessFolderId, file };
}

/** Read a receipt image directly from the logged-in user's own Google Drive into browser memory as a Data URL (read-only) */
export async function downloadDriveFileAsDataUrl(
  fileId: string,
  fallbackMimeType = 'image/jpeg',
  interactive = true
): Promise<string> {
  const token = await getAccessToken({ interactive });
  const res = await fetch(`${DRIVE_API}/files/${encodeURIComponent(fileId)}?alt=media`, {
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });

  if (res.status === 401) {
    clearAccessToken();
    throw new Error('Google Drive 인증이 만료되었습니다. Google Drive에 다시 연결한 뒤 영수증을 열어 주세요.');
  }
  if (!res.ok) {
    const errText = (await res.text().catch(() => '')) || res.statusText;
    if (isInsufficientDriveScopeError(res.status, errText)) {
      clearAccessToken();
      throw new Error(DRIVE_SCOPE_MISSING_MESSAGE);
    }
    throw new Error(`Google Drive 영수증 불러오기 실패 (${res.status})`);
  }

  const rawBlob = await res.blob();
  const typedBlob = rawBlob.type ? rawBlob : new Blob([rawBlob], { type: fallbackMimeType });
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('영수증 이미지 변환에 실패했습니다.'));
    reader.readAsDataURL(typedBlob);
  });
}
