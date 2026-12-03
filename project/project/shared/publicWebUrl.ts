export function publicWebUrl(value: unknown): string | undefined {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > 2048 || /\s/.test(value.trim())) return;
  try {
    const url = new URL(value.trim());
    if (url.protocol === 'https:' && !url.username && !url.password && url.href.length <= 2048) return url.href;
  } catch {
    return;
  }
}
