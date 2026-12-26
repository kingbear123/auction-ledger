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
  type Unsubscribe,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';
import type {
  AuctionCase,
  AuctionDocument,
  BusinessEntity,
  DocumentBlob,
  ExportBatch,
  LedgerEntry,
  UserProfile,
} from '../types/domain';

export function subscribeUserProfile(
  uid: string,
  onData: (profile: UserProfile | null) => void
): Unsubscribe {
  const ref = doc(db, 'user_profiles', uid);
  return onSnapshot(
    ref,
    (snap) => {
      onData(snap.exists() ? (snap.data() as UserProfile) : null);
    },
    (err) => handleFirestoreError(err, OperationType.GET, `user_profiles/${uid}`)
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
  onData: (businesses: BusinessEntity[]) => void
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
    (err) => handleFirestoreError(err, OperationType.LIST, 'business_entities')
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
  onData: (cases: AuctionCase[]) => void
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
    (err) => handleFirestoreError(err, OperationType.LIST, 'auction_cases')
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

export function subscribeDocuments(
  uid: string,
  onData: (docs: AuctionDocument[]) => void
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
    (err) => handleFirestoreError(err, OperationType.LIST, 'documents')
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
    const docRef = doc(collection(db, 'documents'));
    let blobId: string | undefined;

    if (params.imageDataUrl && params.imageMimeType && params.imageByteSize) {
      const blobRef = doc(collection(db, 'document_blobs'));
      blobId = blobRef.id;
      await setDoc(blobRef, {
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

    await setDoc(docRef, payload);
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

export async function fetchAllUserBlobsByDocId(uid: string): Promise<Record<string, DocumentBlob>> {
  try {
    const q = query(collection(db, 'document_blobs'), where('ownerId', '==', uid));
    const snap = await getDocs(q);
    const map: Record<string, DocumentBlob> = {};
    for (const d of snap.docs) {
      const data = { id: d.id, ...(d.data() as Omit<DocumentBlob, 'id'>) };
      map[data.documentId] = data;
    }
    return map;
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'document_blobs');
  }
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
    if (docItem.blobId) {
      await deleteDoc(doc(db, 'document_blobs', docItem.blobId));
    }
    await deleteDoc(doc(db, 'documents', docItem.id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `documents/${docItem.id}`);
  }
}

export function subscribeLedgerEntries(
  uid: string,
  onData: (entries: LedgerEntry[]) => void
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
    (err) => handleFirestoreError(err, OperationType.LIST, 'ledger_entries')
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
  onData: (batches: ExportBatch[]) => void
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
    (err) => handleFirestoreError(err, OperationType.LIST, 'export_batches')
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
