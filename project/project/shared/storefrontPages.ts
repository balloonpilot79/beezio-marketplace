const STOREFRONT_PAGE_SIZE = 500;

// Callers provide a stable database order so rows on a page boundary are not skipped.
export async function readStorefrontPages<Row, QueryError>(
  getPage: (first: number, last: number) => PromiseLike<{ data: Row[] | null; error: QueryError | null }>,
): Promise<{ data: Row[] | null; error: QueryError | null }> {
  const rows: Row[] = [];
  for (let first = 0; ; first += STOREFRONT_PAGE_SIZE) {
    const { data, error } = await getPage(first, first + STOREFRONT_PAGE_SIZE - 1);
    if (error) return { data: null, error };
    if (data) rows.push(...data);
    if (!data || data.length < STOREFRONT_PAGE_SIZE) return { data: rows, error: null };
  }
}
