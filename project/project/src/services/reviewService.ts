import { supabase } from '../lib/supabase';

export interface ProductReviewRecord {
  id: string;
  rating: number;
  title?: string | null;
  content?: string | null;
  review?: string | null;
  created_at?: string | null;
  verified_purchase?: boolean | null;
  reviewer_id?: string | null;
  buyer_id?: string | null;
  profiles?: {
    full_name?: string | null;
  } | null;
}

interface SubmitProductReviewInput {
  productId: string;
  userId: string;
  rating: number;
  content: string;
  title?: string;
}

const extractMissingColumnName = (message: string): string | null => {
  const msg = String(message || '');
  const pg = msg.match(/column\s+"([^"]+)"\s+of\s+relation\s+"[^"]+"\s+does\s+not\s+exist/i);
  if (pg?.[1]) return pg[1];
  const pgDot = msg.match(/column\s+([a-z0-9_]+\.[a-z0-9_]+)\s+does\s+not\s+exist/i);
  if (pgDot?.[1]) return pgDot[1].split('.').pop() || pgDot[1];
  const pgrst = msg.match(/Could not find the '([^']+)' column of '[^']+' in the schema cache/i);
  if (pgrst?.[1]) return pgrst[1];
  return null;
};

const isMissingColumnError = (error: any, columnName: string): boolean => {
  const missing = extractMissingColumnName(String(error?.message || ''));
  return String(missing || '').toLowerCase() === String(columnName || '').toLowerCase();
};

const userOwnsReviewByColumn = async (productId: string, userId: string, userColumn: 'reviewer_id' | 'buyer_id') => {
  const { data, error } = await supabase
    .from('product_reviews')
    .select('id')
    .eq('product_id', productId)
    .eq(userColumn, userId)
    .maybeSingle();

  if (error) {
    if (isMissingColumnError(error, userColumn)) {
      return { exists: false, missingColumn: true };
    }
    throw error;
  }

  return { exists: Boolean(data), missingColumn: false };
};

const userOwnsReviewByAuthId = async (productId: string, userId: string) => {
  const { data, error } = await supabase
    .from('product_reviews')
    .select('id')
    .eq('product_id', productId)
    .eq('reviewer_user_id', userId)
    .maybeSingle();
  if (error) {
    if (isMissingColumnError(error, 'reviewer_user_id')) return { exists: false, missingColumn: true };
    throw error;
  }
  return { exists: Boolean(data), missingColumn: false };
};

export async function hasExistingProductReview(productId: string, userId: string): Promise<boolean> {
  try {
    const authUserCheck = await userOwnsReviewByAuthId(productId, userId);
    if (authUserCheck.exists) return true;
    if (!authUserCheck.missingColumn) return false;

    const reviewerCheck = await userOwnsReviewByColumn(productId, userId, 'reviewer_id');
    if (reviewerCheck.exists) return true;
    if (!reviewerCheck.missingColumn) return false;

    const buyerCheck = await userOwnsReviewByColumn(productId, userId, 'buyer_id');
    return buyerCheck.exists;
  } catch {
    return false;
  }
}

export async function hasVerifiedPurchase(productId: string): Promise<boolean> {
  const { data, error } = await supabase.rpc('can_review_marketplace_purchase', { p_product_id: productId });
  if (error) throw error;
  return data === true;
}

export async function submitProductReview(input: SubmitProductReviewInput): Promise<{ verifiedPurchase: boolean }> {
  const productId = input.productId.trim();
  const userId = input.userId.trim();
  const content = input.content.trim();
  const rating = Number(input.rating);
  const title = (input.title?.trim() || content).slice(0, 100);

  if (!productId || !userId) throw new Error('Missing product or user information.');
  if (content.length < 5 || content.length > 4000 || !Number.isInteger(rating) || rating < 1 || rating > 5) {
    throw new Error('Choose a rating and write a review between 5 and 4,000 characters.');
  }
  if (!await hasVerifiedPurchase(productId)) {
    throw new Error('Only customers who purchased this product can leave a review.');
  }
  const { error } = await supabase.from('product_reviews').insert({
    product_id: productId, reviewer_user_id: userId, rating, title, content, verified_purchase: true,
  });
  if (error?.code === '23505') throw new Error('You already reviewed this product.');
  if (error) throw error;
  return { verifiedPurchase: true };
}

export async function getUserProductReviewStatus(productId: string, userId: string): Promise<{ hasReviewed: boolean; verifiedPurchase: boolean }> {
  const [hasReviewed, verifiedPurchase] = await Promise.all([
    hasExistingProductReview(productId, userId),
    hasVerifiedPurchase(productId),
  ]);

  return { hasReviewed, verifiedPurchase };
}

export async function fetchVerifiedReviewSummary(productId: string) {
  const { data, error } = await supabase.rpc('marketplace_verified_review_summary', { p_product_id: productId }).single();
  if (error) throw error;
  const summary = data as { review_count: number; average_rating: number } | null;
  return { count: Number(summary?.review_count || 0), average: Number(summary?.average_rating || 0) };
}

export async function fetchProductReviews(productId: string, limit: number = 20): Promise<ProductReviewRecord[]> {
  const buildRows = async (selectedColumns: string[]) => {
    return await supabase
      .from('product_reviews')
      .select(selectedColumns.join(','))
      .eq('product_id', productId)
      .order('created_at', { ascending: false })
      .limit(limit);
  };

  let selectedColumns = [
    'id',
    'rating',
    'title',
    'content',
    'review',
    'created_at',
    'verified_purchase',
    'reviewer_id',
    'buyer_id',
    'profiles:profile_directory!reviewer_id(full_name)',
  ];
  let lastError: any = null;

  for (let attempt = 0; attempt < 8; attempt += 1) {
    const { data, error } = await buildRows(selectedColumns);

    if (!error) {
      return ((data as ProductReviewRecord[]) || []).map((row) => ({
        ...row,
        title: row.title ?? null,
        content: row.content ?? row.review ?? null,
        review: row.review ?? row.content ?? null,
        profiles: row.profiles || { full_name: null },
      }));
    }

    lastError = error;
    const missing = extractMissingColumnName(String(error?.message || ''));
    if (missing && selectedColumns.includes(missing)) {
      selectedColumns = selectedColumns.filter((column) => column !== missing);
      continue;
    }

    const message = String(error?.message || '').toLowerCase();
    if (
      selectedColumns.includes('profiles:profile_directory!reviewer_id(full_name)') &&
      (message.includes('relationship') || message.includes('embed') || message.includes('reviewer_id'))
    ) {
      selectedColumns = selectedColumns.filter((column) => column !== 'profiles:profile_directory!reviewer_id(full_name)');
      continue;
    }

    throw new Error(`Failed to fetch product reviews: ${error.message}`);
  }

  throw new Error(`Failed to fetch product reviews: ${lastError?.message || 'Unknown error'}`);
}
