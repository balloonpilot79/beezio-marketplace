export const isDigitalMarketplaceProduct = (product: { is_digital?: boolean | null; category?: string; category_slug?: string | null }) => {
  if (product.is_digital === true) return true;
  const categorySignals = [
    product.category,
    product.category_slug,
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();

  return (
    categorySignals.includes('digital') ||
    categorySignals.includes('download') ||
    categorySignals.includes('ebook') ||
    categorySignals.includes('software') ||
    categorySignals.includes('course')
  );
};
