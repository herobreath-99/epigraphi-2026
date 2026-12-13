export type OfflineSyncStatus =
  | "local_unsynced"
  | "syncing"
  | "synced"
  | "sync_failed"
  | "conflict";

export type FieldCoordinateStatus =
  | "gps_estimated"
  | "human_reviewed"
  | "site_approximate";

export type FieldNoteCategory =
  | "physical"
  | "preservation"
  | "fractures"
  | "visible_letters"
  | "illegible_zones"
  | "lighting"
  | "capture_difficulty"
  | "general";

export type FieldMediaRole =
  | "overview"
  | "closeup"
  | "raking_light"
  | "scale"
  | "video_poster";

export interface OfflineStructuredNote {
  noteId: string;
  category: FieldNoteCategory;
  content: string;
  createdAt: string;
}

export interface OfflineFieldMediaItem {
  mediaId: string;
  localId: string;
  role: FieldMediaRole;
  mimeType: string;
  /** Unedited high-resolution original capture preserved locally */
  originalDataUrl: string;
  thumbnailUrl?: string | null;
  perceptualHash?: string | null;
  width?: number | null;
  height?: number | null;
  caption?: string | null;
  capturedAt: string;
}

export interface OfflineFieldDraft {
  localId: string;
  userId: string;
  clientRequestId: string;
  remoteRecordId?: string | null;
  remoteRevision?: number | null;
  revision: number;
  title: string;
  description: string;
  siteName: string;
  siteSlug: string;
  region: string;
  discoverySource: string;
  civilization: string;
  periodEstimate: string;
  scriptType: string;
  language: string;
  material: string;
  surfaceState: string;
  inscriptionOrientation: string;
  researcherNotes: string;
  extractedTextHint: string;
  legacyIdHint: string;
  latitude: number;
  longitude: number;
  gpsAccuracyMeters: number | null;
  capturedAt: string;
  coordinateStatus: FieldCoordinateStatus;
  submitForReview: boolean;
  syncStatus: OfflineSyncStatus;
  lastError?: string | null;
  conflictRemoteUpdatedAt?: string | null;
  notes: OfflineStructuredNote[];
  mediaCount: number;
  createdAt: string;
  updatedAt: string;
}

const DB_NAME = "epigraphi_dz_field_offline_v1";
const DB_VERSION = 1;
const STORE_DRAFTS = "field_drafts";
const STORE_MEDIA = "field_media";

// In-memory fallback used ONLY when IndexedDB is unavailable in constrained environments
const memoryDrafts = new Map<string, OfflineFieldDraft>();
const memoryMedia = new Map<string, OfflineFieldMediaItem>();

function hasIndexedDb(): boolean {
  return typeof indexedDB !== "undefined";
}

function openFieldDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_DRAFTS)) {
        const draftStore = db.createObjectStore(STORE_DRAFTS, { keyPath: "localId" });
        draftStore.createIndex("byUserId", "userId", { unique: false });
      }
      if (!db.objectStoreNames.contains(STORE_MEDIA)) {
        const mediaStore = db.createObjectStore(STORE_MEDIA, { keyPath: "mediaId" });
        mediaStore.createIndex("byLocalId", "localId", { unique: false });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error("IndexedDB open failed"));
  });
}

export async function saveOfflineFieldDraft(
  draft: OfflineFieldDraft,
  mediaItems?: OfflineFieldMediaItem[],
): Promise<void> {
  const stamped: OfflineFieldDraft = {
    ...draft,
    mediaCount: mediaItems ? mediaItems.length : draft.mediaCount,
    updatedAt: new Date().toISOString(),
  };

  if (!hasIndexedDb()) {
    memoryDrafts.set(stamped.localId, stamped);
    if (mediaItems) {
      for (const [k, v] of memoryMedia.entries()) {
        if (v.localId === stamped.localId) memoryMedia.delete(k);
      }
      for (const m of mediaItems) {
        memoryMedia.set(m.mediaId, { ...m, localId: stamped.localId });
      }
    }
    return;
  }

  const db = await openFieldDb();
  await new Promise<void>((resolve, reject) => {
    const stores = mediaItems ? [STORE_DRAFTS, STORE_MEDIA] : [STORE_DRAFTS];
    const tx = db.transaction(stores, "readwrite");
    tx.objectStore(STORE_DRAFTS).put(stamped);

    if (mediaItems) {
      const mediaStore = tx.objectStore(STORE_MEDIA);
      const idx = mediaStore.index("byLocalId");
      const cursorReq = idx.openKeyCursor(IDBKeyRange.only(stamped.localId));
      cursorReq.onsuccess = () => {
        const cursor = cursorReq.result;
        if (cursor) {
          mediaStore.delete(cursor.primaryKey);
          cursor.continue();
        } else {
          for (const item of mediaItems) {
            mediaStore.put({ ...item, localId: stamped.localId });
          }
        }
      };
    }

    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error ?? new Error("Failed writing offline field draft"));
    };
  });
}

export async function listOfflineFieldDrafts(userId: string): Promise<OfflineFieldDraft[]> {
  if (!hasIndexedDb()) {
    return Array.from(memoryDrafts.values())
      .filter((d) => d.userId === userId)
      .sort((a, b) => (b.updatedAt > a.updatedAt ? 1 : -1));
  }

  const db = await openFieldDb();
  return new Promise<OfflineFieldDraft[]>((resolve, reject) => {
    const tx = db.transaction([STORE_DRAFTS], "readonly");
    const store = tx.objectStore(STORE_DRAFTS);
    const req = store.index("byUserId").getAll(IDBKeyRange.only(userId));
    req.onsuccess = () => {
      const rows = (Array.isArray(req.result) ? req.result : []) as OfflineFieldDraft[];
      rows.sort((a, b) => (b.updatedAt > a.updatedAt ? 1 : -1));
      db.close();
      resolve(rows);
    };
    req.onerror = () => {
      db.close();
      reject(req.error ?? new Error("Failed listing offline drafts"));
    };
  });
}

export async function getOfflineFieldMedia(localId: string): Promise<OfflineFieldMediaItem[]> {
  if (!hasIndexedDb()) {
    return Array.from(memoryMedia.values()).filter((m) => m.localId === localId);
  }

  const db = await openFieldDb();
  return new Promise<OfflineFieldMediaItem[]>((resolve, reject) => {
    const tx = db.transaction([STORE_MEDIA], "readonly");
    const req = tx.objectStore(STORE_MEDIA).index("byLocalId").getAll(IDBKeyRange.only(localId));
    req.onsuccess = () => {
      db.close();
      resolve((Array.isArray(req.result) ? req.result : []) as OfflineFieldMediaItem[]);
    };
    req.onerror = () => {
      db.close();
      reject(req.error ?? new Error("Failed reading offline media"));
    };
  });
}

export async function deleteOfflineFieldDraft(localId: string): Promise<void> {
  if (!hasIndexedDb()) {
    memoryDrafts.delete(localId);
    for (const [k, v] of memoryMedia.entries()) {
      if (v.localId === localId) memoryMedia.delete(k);
    }
    return;
  }

  const db = await openFieldDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction([STORE_DRAFTS, STORE_MEDIA], "readwrite");
    tx.objectStore(STORE_DRAFTS).delete(localId);
    const mediaStore = tx.objectStore(STORE_MEDIA);
    const cursorReq = mediaStore.index("byLocalId").openKeyCursor(IDBKeyRange.only(localId));
    cursorReq.onsuccess = () => {
      const cursor = cursorReq.result;
      if (cursor) {
        mediaStore.delete(cursor.primaryKey);
        cursor.continue();
      }
    };
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error ?? new Error("Failed deleting offline draft"));
    };
  });
}

export async function clearOfflineStoreForTests(): Promise<void> {
  memoryDrafts.clear();
  memoryMedia.clear();
}

export type SyncDraftHandler = (
  draft: OfflineFieldDraft,
  media: OfflineFieldMediaItem[],
) => Promise<{
  status: "synced" | "conflict";
  remoteRecordId?: string;
  remoteRevision?: number;
  conflictRemoteUpdatedAt?: string;
}>;

export interface SyncBatchSummary {
  syncedCount: number;
  failedCount: number;
  conflictCount: number;
}

/**
 * Safely syncs all pending/failed drafts without dropping local changes on error or overwriting conflicts.
 */
export async function syncPendingFieldDrafts(
  userId: string,
  handler: SyncDraftHandler,
): Promise<SyncBatchSummary> {
  const drafts = await listOfflineFieldDrafts(userId);
  const pending = drafts.filter(
    (d) => d.syncStatus === "local_unsynced" || d.syncStatus === "sync_failed",
  );

  let syncedCount = 0;
  let failedCount = 0;
  let conflictCount = 0;

  for (const draft of pending) {
    const syncingDraft: OfflineFieldDraft = { ...draft, syncStatus: "syncing", lastError: null };
    await saveOfflineFieldDraft(syncingDraft);

    try {
      const media = await getOfflineFieldMedia(draft.localId);
      const outcome = await handler(syncingDraft, media);
      if (outcome.status === "conflict") {
        conflictCount++;
        await saveOfflineFieldDraft({
          ...syncingDraft,
          syncStatus: "conflict",
          conflictRemoteUpdatedAt: outcome.conflictRemoteUpdatedAt ?? new Date().toISOString(),
          lastError: "Remote record has a newer revision; local draft preserved for manual merge.",
        });
      } else {
        syncedCount++;
        await saveOfflineFieldDraft({
          ...syncingDraft,
          syncStatus: "synced",
          remoteRecordId: outcome.remoteRecordId ?? draft.remoteRecordId ?? null,
          remoteRevision: outcome.remoteRevision ?? draft.revision,
          lastError: null,
        });
      }
    } catch (err) {
      failedCount++;
      await saveOfflineFieldDraft({
        ...draft,
        syncStatus: "sync_failed",
        lastError: err instanceof Error ? err.message : "Sync failed",
      });
    }
  }

  return { syncedCount, failedCount, conflictCount };
}
