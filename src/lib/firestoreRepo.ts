import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type DocumentReference,
  type Unsubscribe,
} from 'firebase/firestore';
import { db, formatFirestoreError, handleFirestoreError, OperationType } from './firebase';
import type {
  AuctionCase,
  AuctionDocument,
  BusinessEntity,
  DocumentBlob,
  ExportBatch,
  LedgerEntry,
  UserProfile,
} from '../types/domain';

type ErrorCallback = (err: Error) => void;

const BATCH_DELETE_CHUNK = 400;

async function commitDeleteRefsInChunks(refs: DocumentReference[]): Promise<void> {
  for (let i = 0; i < refs.length; i += BATCH_DELETE_CHUNK) {
    const chunk = refs.slice(i, i + BATCH_DELETE_CHUNK);
    const batch = writeBatch(db);
    for (const ref of chunk) {
      batch.delete(ref);
    }
    await batch.commit();
  }
}

export function subscribeUserProfile(
  uid: string,
  onData: (profile: UserProfile | null) => void,
  onError?: ErrorCallback
): Unsubscribe {
  const ref = doc(db, 'user_profiles', uid);
  return onSnapshot(
    ref,
    (snap) => {
      onData(snap.exists() ? (snap.data() as UserProfile) : null);
    },
    (err) => {
      const formatted = formatFirestoreError(err, OperationType.GET, `user_profiles/${uid}`);
      onError?.(formatted);
    }
  );
}

export async function saveUserProfile(uid: string, profile: Omit<UserProfile, 'ownerId' | 'updatedAt'>): Promise<void> {
  const path = `user_profiles/${uid}`;
  try {
    await setDoc(
      doc(db, 'user_profiles', uid),
      {
        ...profile,
        ownerId: uid,
        updatedAt: new Date().toISOString(),
      },
      { merge: true }
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export function subscribeBusinesses(
  uid: string,
  onData: (businesses: BusinessEntity[]) => void,
  onError?: ErrorCallback
): Unsubscribe {
  const q = query(collection(db, 'business_entities'), where('ownerId', '==', uid));
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<BusinessEntity, 'id'>) }))
        .sort((a, b) => (a.createdAt || '').localeCompare(b.createdAt || ''));
      onData(items);
    },
    (err) => {
      const formatted = formatFirestoreError(err, OperationType.LIST, 'business_entities');
      onError?.(formatted);
    }
  );
}

export async function createBusinessEntity(
  uid: string,
  data: Omit<BusinessEntity, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>
): Promise<string> {
  try {
    const now = new Date().toISOString();
    const clean: Record<string, unknown> = {
      ...data,
      ownerId: uid,
      createdAt: now,
      updatedAt: now,
    };
    Object.keys(clean).forEach((k) => {
      if (clean[k] === undefined) delete clean[k];
    });
    const ref = await addDoc(collection(db, 'business_entities'), clean);
    return ref.id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, 'business_entities');
  }
}

export async function updateBusinessEntity(
  businessId: string,
  patch: Partial<Omit<BusinessEntity, 'id' | 'ownerId' | 'createdAt'>>
): Promise<void> {
  try {
    const clean: Record<string, unknown> = {
      ...patch,
      updatedAt: new Date().toISOString(),
    };
    Object.keys(clean).forEach((k) => {
      if (clean[k] === undefined) delete clean[k];
    });
    await updateDoc(doc(db, 'business_entities', businessId), clean);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `business_entities/${businessId}`);
  }
}

export async function deleteBusinessEntity(businessId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'business_entities', businessId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `business_entities/${businessId}`);
  }
}

export function subscribeAuctionCases(
  uid: string,
  onData: (cases: AuctionCase[]) => void,
  onError?: ErrorCallback
): Unsubscribe {
  const q = query(collection(db, 'auction_cases'), where('ownerId', '==', uid));
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<AuctionCase, 'id'>) }))
        .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
      onData(items);
    },
    (err) => {
      const formatted = formatFirestoreError(err, OperationType.LIST, 'auction_cases');
      onError?.(formatted);
    }
  );
}

export async function createAuctionCase(
  uid: string,
  data: Omit<AuctionCase, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>
): Promise<string> {
  try {
    const now = new Date().toISOString();
    const ref = await addDoc(collection(db, 'auction_cases'), {
      ...data,
      ownerId: uid,
      createdAt: now,
      updatedAt: now,
    });
    return ref.id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, 'auction_cases');
  }
}

export async function updateAuctionCase(
  caseId: string,
  patch: Partial<Omit<AuctionCase, 'id' | 'ownerId' | 'createdAt'>>
): Promise<void> {
  try {
    await updateDoc(doc(db, 'auction_cases', caseId), {
      ...patch,
      updatedAt: new Date().toISOString(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `auction_cases/${caseId}`);
  }
}

export async function deleteAuctionCase(caseId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'auction_cases', caseId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `auction_cases/${caseId}`);
  }
}

/** 물건 삭제 시 연결된 장부·증빙·이미지 블롭까지 원자적으로 일괄 삭제하여 고아 레코드 방지 */
export async function deleteAuctionCaseCascade(uid: string, caseId: string): Promise<void> {
  try {
    const [entriesSnap, docsSnap, blobsSnap] = await Promise.all([
      getDocs(query(collection(db, 'ledger_entries'), where('ownerId', '==', uid), where('caseId', '==', caseId))),
      getDocs(query(collection(db, 'documents'), where('ownerId', '==', uid), where('caseId', '==', caseId))),
      getDocs(query(collection(db, 'document_blobs'), where('ownerId', '==', uid), where('caseId', '==', caseId))),
    ]);

    const refs: DocumentReference[] = [
      ...entriesSnap.docs.map((d) => d.ref),
      ...docsSnap.docs.map((d) => d.ref),
      ...blobsSnap.docs.map((d) => d.ref),
      doc(db, 'auction_cases', caseId),
    ];
    await commitDeleteRefsInChunks(refs);
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `auction_cases/${caseId}`);
  }
}

/** Play Store 사용자 데이터 삭제 정책 준수: 계정 내 모든 Firestore 데이터 완전 삭제 */
export async function deleteAllUserData(uid: string): Promise<number> {
  try {
    const collectionNames = [
      'ledger_entries',
      'documents',
      'document_blobs',
      'auction_cases',
      'export_batches',
      'business_entities',
    ] as const;

    const snaps = await Promise.all(
      collectionNames.map((name) => getDocs(query(collection(db, name), where('ownerId', '==', uid))))
    );

    const refs: DocumentReference[] = [];
    for (const snap of snaps) {
      for (const d of snap.docs) refs.push(d.ref);
    }
    refs.push(doc(db, 'user_profiles', uid));

    await commitDeleteRefsInChunks(refs);
    return refs.length;
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `user_data/${uid}`);
  }
}

export function subscribeDocuments(
  uid: string,
  onData: (docs: AuctionDocument[]) => void,
  onError?: ErrorCallback
): Unsubscribe {
  const q = query(collection(db, 'documents'), where('ownerId', '==', uid));
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<AuctionDocument, 'id'>) }))
        .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
      onData(items);
    },
    (err) => {
      const formatted = formatFirestoreError(err, OperationType.LIST, 'documents');
      onError?.(formatted);
    }
  );
}

export async function createDocumentWithBlob(params: {
  uid: string;
  docData: Omit<AuctionDocument, 'id' | 'ownerId' | 'blobId' | 'createdAt'>;
  imageDataUrl?: string;
  imageMimeType?: string;
  imageByteSize?: number;
}): Promise<{ documentId: string; blobId?: string }> {
  const now = new Date().toISOString();
  try {
    const batch = writeBatch(db);
    const docRef = doc(collection(db, 'documents'));
    let blobId: string | undefined;

    if (params.imageDataUrl && params.imageMimeType && params.imageByteSize) {
      const blobRef = doc(collection(db, 'document_blobs'));
      blobId = blobRef.id;
      batch.set(blobRef, {
        ownerId: params.uid,
        documentId: docRef.id,
        caseId: params.docData.caseId,
        dataUrl: params.imageDataUrl,
        mimeType: params.imageMimeType,
        byteSize: params.imageByteSize,
        createdAt: now,
      });
    }

    const payload: Record<string, unknown> = {
      ...params.docData,
      ownerId: params.uid,
      createdAt: now,
    };
    if (blobId) payload.blobId = blobId;

    batch.set(docRef, payload);
    await batch.commit();
    return { documentId: docRef.id, blobId };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, 'documents');
  }
}

export async function fetchDocumentBlob(blobId: string): Promise<DocumentBlob | null> {
  try {
    const snap = await getDoc(doc(db, 'document_blobs', blobId));
    if (!snap.exists()) return null;
    return { id: snap.id, ...(snap.data() as Omit<DocumentBlob, 'id'>) };
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `document_blobs/${blobId}`);
  }
}

/** PDF/ZIP 내보내기 시 필요한 증빙 이미지 블롭만 선택적으로 병렬 조회 (전체 컬렉션 OOM 방지) */
export async function fetchBlobsByIds(blobIds: string[]): Promise<Record<string, DocumentBlob>> {
  const uniqueIds = Array.from(new Set(blobIds.filter(Boolean)));
  const map: Record<string, DocumentBlob> = {};
  const CONCURRENCY = 6;

  for (let i = 0; i < uniqueIds.length; i += CONCURRENCY) {
    const slice = uniqueIds.slice(i, i + CONCURRENCY);
    const results = await Promise.all(
      slice.map(async (id) => {
        try {
          return await fetchDocumentBlob(id);
        } catch {
          return null;
        }
      })
    );
    for (const blob of results) {
      if (blob) map[blob.documentId] = blob;
    }
  }
  return map;
}

export async function updateDocument(
  docId: string,
  patch: Partial<Omit<AuctionDocument, 'id' | 'ownerId' | 'createdAt'>>
): Promise<void> {
  try {
    const clean: Record<string, unknown> = { ...patch };
    Object.keys(clean).forEach((k) => {
      if (clean[k] === undefined) delete clean[k];
    });
    await updateDoc(doc(db, 'documents', docId), clean);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `documents/${docId}`);
  }
}

export async function deleteDocumentAndBlob(docItem: AuctionDocument): Promise<void> {
  try {
    const batch = writeBatch(db);
    if (docItem.blobId) {
      batch.delete(doc(db, 'document_blobs', docItem.blobId));
    }
    batch.delete(doc(db, 'documents', docItem.id));
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `documents/${docItem.id}`);
  }
}

export function subscribeLedgerEntries(
  uid: string,
  onData: (entries: LedgerEntry[]) => void,
  onError?: ErrorCallback
): Unsubscribe {
  const q = query(collection(db, 'ledger_entries'), where('ownerId', '==', uid));
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<LedgerEntry, 'id'>) }))
        .sort((a, b) => {
          const dateCmp = (b.transactionDate || '').localeCompare(a.transactionDate || '');
          if (dateCmp !== 0) return dateCmp;
          return (b.evidenceCode || '').localeCompare(a.evidenceCode || '');
        });
      onData(items);
    },
    (err) => {
      const formatted = formatFirestoreError(err, OperationType.LIST, 'ledger_entries');
      onError?.(formatted);
    }
  );
}

export async function createLedgerEntry(
  uid: string,
  data: Omit<LedgerEntry, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>
): Promise<string> {
  try {
    const now = new Date().toISOString();
    const cleanData: Record<string, unknown> = {
      ...data,
      ownerId: uid,
      createdAt: now,
      updatedAt: now,
    };
    Object.keys(cleanData).forEach((k) => {
      if (cleanData[k] === undefined) delete cleanData[k];
    });
    const ref = await addDoc(collection(db, 'ledger_entries'), cleanData);
    return ref.id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, 'ledger_entries');
  }
}

export async function updateLedgerEntry(
  entryId: string,
  patch: Partial<Omit<LedgerEntry, 'id' | 'ownerId' | 'createdAt'>>
): Promise<void> {
  try {
    const cleanPatch: Record<string, unknown> = {
      ...patch,
      updatedAt: new Date().toISOString(),
    };
    Object.keys(cleanPatch).forEach((k) => {
      if (cleanPatch[k] === undefined) delete cleanPatch[k];
    });
    await updateDoc(doc(db, 'ledger_entries', entryId), cleanPatch);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `ledger_entries/${entryId}`);
  }
}

export async function deleteLedgerEntry(entryId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'ledger_entries', entryId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `ledger_entries/${entryId}`);
  }
}

export function subscribeExportBatches(
  uid: string,
  onData: (batches: ExportBatch[]) => void,
  onError?: ErrorCallback
): Unsubscribe {
  const q = query(collection(db, 'export_batches'), where('ownerId', '==', uid));
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<ExportBatch, 'id'>) }))
        .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
      onData(items);
    },
    (err) => {
      const formatted = formatFirestoreError(err, OperationType.LIST, 'export_batches');
      onError?.(formatted);
    }
  );
}

export async function createExportBatch(
  uid: string,
  data: Omit<ExportBatch, 'id' | 'ownerId' | 'createdAt'>
): Promise<string> {
  try {
    const cleanData: Record<string, unknown> = {
      ...data,
      ownerId: uid,
      createdAt: new Date().toISOString(),
    };
    Object.keys(cleanData).forEach((k) => {
      if (cleanData[k] === undefined) delete cleanData[k];
    });
    const ref = await addDoc(collection(db, 'export_batches'), cleanData);
    return ref.id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, 'export_batches');
  }
}
