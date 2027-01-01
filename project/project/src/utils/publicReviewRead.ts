// Only for calls to the explicitly public free-release API. The read-only
// Worker rejects credentials by design; incidental same-origin cookies must
// not turn catalog/store discovery into an account request. Never use this on
// account or payment endpoints. Normal production request behavior is unchanged.
export function publicReviewRead(options: RequestInit = {}, review = import.meta.env.VITE_RELEASE_PREVIEW === 'true'): RequestInit {
  return review ? {...options, credentials:'omit'} : options;
}
