// Recovery is a browser implementation detail, not a public content URL.
export const BOOT_RETRY_SESSION_KEY = 'beezio_startup_retry_once';

export function cleanBootRecoveryPath(value: Pick<Location, 'pathname'|'search'|'hash'>): string|null {
  if(!value.search)return null;
  const parts=value.search.slice(1).split('&');
  const kept=parts.filter(part=>{
    try{return !['boot_retry','boot_bust'].includes(decodeURIComponent(part.split('=',1)[0]));}
    catch{return true;} // Keep any unrelated or unusual encoded query exactly intact.
  });
  if(parts.length===kept.length)return null;
  return value.pathname+(kept.length?'?'+kept.join('&'):'')+value.hash;
}

export function finishBootRecovery(target: Pick<Window,'location'|'history'|'sessionStorage'>) {
  try{target.sessionStorage.removeItem(BOOT_RETRY_SESSION_KEY);}catch{/* storage may be unavailable */}
  try{
    const clean=cleanBootRecoveryPath(target.location);
    if(clean!==null)target.history.replaceState(target.history.state,'',clean);
  }catch{/* boot must proceed even on restricted history */}
}
