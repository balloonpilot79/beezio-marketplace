/** Preview can point at production Storage/DB before the staged schema exists. */
export function isNetlifyDirectoryPreviewUrl(raw: string | undefined) {
  try {
    const url = new URL(raw || '');
    return url.protocol === 'https:' && /^deploy-preview-\d+--beezio(?:-marketplace)?\.netlify\.app$/.test(url.hostname);
  } catch {
    return false;
  }
}

export function missingDirectoryPreviewView(error: { code?: string } | null | undefined) {
  return error?.code === 'PGRST205' || error?.code === '42P01';
}
