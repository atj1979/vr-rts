export const REVIEW_STORAGE_KEY = 'glassreach.assetReviews';

export const REVIEW_TAGS = [
  'too blocky',
  'unclear role',
  'needs glow',
  'weak silhouette',
  'muddy animation',
  'over budget',
  'reads clearly',
  'original',
] as const;

export type ReviewTag = (typeof REVIEW_TAGS)[number];

export interface AssetReview {
  assetId: string;
  version: string;
  verdict: 'approve' | 'reject';
  tags: string[];
  note: string;
  at: string;
}

export interface ReviewFile {
  format: 'glassreach.assetReviews.v1';
  reviews: AssetReview[];
}

export function emptyReviewFile(): ReviewFile {
  return { format: 'glassreach.assetReviews.v1', reviews: [] };
}

export function loadReviews(): AssetReview[] {
  const raw = readRaw();
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as Partial<ReviewFile>;
    if (!Array.isArray(parsed.reviews)) return [];
    return parsed.reviews.filter(isReview);
  } catch {
    return [];
  }
}

export function saveReviews(reviews: AssetReview[]): void {
  const store = browserStorage();
  if (!store) return;
  store.setItem(REVIEW_STORAGE_KEY, serializeReviews(reviews));
}

export function serializeReviews(reviews: AssetReview[]): string {
  const file: ReviewFile = { format: 'glassreach.assetReviews.v1', reviews };
  return `${JSON.stringify(file, null, 2)}\n`;
}

export function shortCode(json: string): string {
  let hash = 2166136261;
  for (let i = 0; i < json.length; i++) {
    hash ^= json.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

export function downloadReviews(reviews: AssetReview[]): void {
  if (typeof document === 'undefined') return;
  const blob = new Blob([serializeReviews(reviews)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = 'glassreach-reviews.json';
  link.click();
  URL.revokeObjectURL(url);
}

export async function copyReviews(reviews: AssetReview[]): Promise<boolean> {
  const json = serializeReviews(reviews);
  if (typeof navigator === 'undefined' || !navigator.clipboard?.writeText) return false;
  try {
    await navigator.clipboard.writeText(json);
    return true;
  } catch {
    return false;
  }
}

function readRaw(): string | null {
  const store = browserStorage();
  if (!store) return null;
  return store.getItem(REVIEW_STORAGE_KEY);
}

function browserStorage(): Storage | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    return localStorage;
  } catch {
    return null;
  }
}

function isReview(value: unknown): value is AssetReview {
  if (!value || typeof value !== 'object') return false;
  const review = value as Partial<AssetReview>;
  return (
    typeof review.assetId === 'string' &&
    typeof review.version === 'string' &&
    (review.verdict === 'approve' || review.verdict === 'reject') &&
    Array.isArray(review.tags) &&
    typeof review.note === 'string' &&
    typeof review.at === 'string'
  );
}
