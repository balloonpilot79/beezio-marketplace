type StorePreview = { slug: string; name?: string; description?: string };
let preview: StorePreview | undefined;

export function captureInitialStorePreview() {
  const heading = document.querySelector<HTMLElement>('[data-beezio-store-preview]');
  const slug = heading?.dataset.beezioStorePreview;
  if (!slug) return;
  preview = {
    slug,
    name: heading.querySelector('h1')?.textContent || undefined,
    description: heading.querySelector('p')?.textContent || undefined,
  };
}

export function initialStorePreview(slug: string) {
  return preview?.slug === slug ? preview : undefined;
}
