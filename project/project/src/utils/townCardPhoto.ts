// Town discovery uses real, published media. Navigation stays available without media.
export function townCardPhoto(...candidates: Array<string | null | undefined>): string | undefined {
  for (const candidate of candidates) {
    const value = candidate?.trim();
    if (!value || (!/^https?:\/\//i.test(value) && !/^\/(?!\/)/.test(value))) continue;
    try {
      const url = new URL(value, 'https://beezio.co');
      const path = decodeURIComponent(url.pathname);
      if (url.username || url.password || /(?:^|\/)(?:placeholder(?:[.\/-]|$)|bumblebee\.svg$|no[-_]image(?:[.\/-]|$))/i.test(path)) continue;
      return value;
    } catch { /* Ineligible URL. Try the next photo. */ }
  }
}
