export type DocumentStatus = "pending" | "archived" | "duplicate" | "error";

export type DocumentKind = "pdf" | "image" | "text" | "archive" | "other";

export type AppView = "inbox" | "library" | "activity" | "settings";

export interface DocumentRecord {
  id: number;
  name: string;
  path: string;
  extension: string;
  kind: DocumentKind;
  mimeType: string;
  size: number;
  importedAt: string;
  modifiedAt: string;
  status: DocumentStatus;
  extractedText: string;
  excerpt: string;
  pageCount?: number;
  tags: string[];
  suggestedName: string;
  suggestedFolder: string;
  suggestionReasons: string[];
  confidence: number;
  duplicateOf?: number;
  extractionMethod: string;
  thumbnailDataUrl?: string;
}

export interface FolderPreference {
  signature: string;
  folder: string;
  useCount: number;
  updatedAt: string;
}

export interface ArchiveInput {
  id: number;
  suggestedName: string;
  suggestedFolder: string;
  tags: string[];
}

export interface ArchiveResult {
  document: DocumentRecord;
  activity: ActivityRecord;
}

export interface ActivityRecord {
  id: number;
  documentId: number;
  action: "imported" | "archived" | "renamed" | "tagged" | "undone";
  title: string;
  detail: string;
  fromPath?: string;
  toPath?: string;
  createdAt: string;
  undone: boolean;
}

export interface SearchHit extends DocumentRecord {
  matchExcerpt?: string;
}

export interface AppSettings {
  archiveRoot: string;
  inboxFolder: string;
  watchDownloads: boolean;
  localModel: string;
  localModelAvailable: boolean;
  databasePath: string;
}

export interface PreviewPayload {
  kind: "image" | "text" | "unavailable";
  dataUrl?: string;
  text?: string;
  message?: string;
}

export interface ImportProgress {
  current: number;
  total: number;
  name: string;
}

export interface DownloadCandidate {
  path: string;
  name: string;
  extension: string;
  kind: DocumentKind;
  mimeType: string;
  size: number;
  modifiedAt: string;
  extractionCapability: "content" | "metadata";
  defaultSelected: boolean;
  note: string;
}

export interface DownloadsScanResult {
  folder: string;
  files: DownloadCandidate[];
  skippedHidden: number;
  skippedIncomplete: number;
  skippedImported: number;
}
