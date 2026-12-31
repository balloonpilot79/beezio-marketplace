import { couponPlacement } from './couponPlacement.ts';
/** Branded, byte-light illustrations for deals without a licensed product photo. */
export function couponIllustration(kind?: string) {
  const k=(kind||'').toLowerCase();
  const placement=couponPlacement(kind);
  const scene=placement==='lodging'
    ? '<rect x="19" y="32" width="82" height="49" rx="7" fill="#f6ecdb"/><path d="M18 34h12v63H18zm82 20h8v43h-8z" fill="#183d56"/><rect x="30" y="49" width="65" height="26" rx="4" fill="#85b5d3"/><rect x="31" y="38" width="24" height="15" rx="5" fill="#fff"/>'
    : placement==='attractions'
    ? '<circle cx="60" cy="49" r="34" fill="#fff5d5" stroke="#133c51" stroke-width="4"/><path d="M60 15v68M26 49h68M36 25l48 48M84 25L36 73M44 97l16-48 16 48" stroke="#133c51" stroke-width="3" fill="none"/><g fill="#ec974a"><circle cx="60" cy="15" r="6"/><circle cx="94" cy="49" r="6"/><circle cx="60" cy="83" r="6"/><circle cx="26" cy="49" r="6"/></g>'
    : /fuel|gas/.test(k)
    ? '<rect x="24" y="17" width="49" height="80" rx="7" fill="#f8f9fa" stroke="#183d56" stroke-width="4"/><rect x="34" y="28" width="29" height="24" rx="2" fill="#98c6e2"/><path d="M42 65h15M73 45c20-12 7 39 24 40 15 1 8-27 8-39" fill="none" stroke="#183d56" stroke-width="5" stroke-linecap="round"/><path d="m98 31 10 11-5 8-9-14z" fill="#ec974a"/>'
    : /grocery|groceries/.test(k)
    ? '<path d="m26 50 13-23 9 4-8 19m46 0L74 18l-9 4 11 28" stroke="#497a56" stroke-width="9" fill="none"/><circle cx="58" cy="42" r="15" fill="#d56847"/><path d="M18 49h84L92 91H28z" fill="#e4b65e" stroke="#93642b" stroke-width="3"/><path d="M40 57l5 25m15-25v25m20-25-5 25" stroke="#93642b" stroke-width="3"/>'
    : /food|restaurant/.test(k)
    ? '<ellipse cx="60" cy="87" rx="47" ry="9" fill="#d7c5ab"/><path d="M17 46a43 30 0 0 1 86 0Z" fill="#e9a445" stroke="#a56531" stroke-width="2"/><path d="M20 53h80l-14 9H36Z" fill="#7da752"/><rect x="23" y="60" width="74" height="10" rx="5" fill="#82472d"/><path d="M20 72h80a15 15 0 0 1-15 12H35a15 15 0 0 1-15-12" fill="#e9a445"/><path d="m40 30 4 2m13-7 4 2m17 5 4 2" stroke="#fff0cd" stroke-width="3" stroke-linecap="round"/>'
    : '<path d="M19 29h52l30 30-31 31-51-51z" fill="#f4bb50" stroke="#183d56" stroke-width="4"/><circle cx="37" cy="43" r="6" fill="#fff8e9"/><path d="m57 67 18-18m-16 0h.1m16 18h.1" stroke="#183d56" stroke-width="5" stroke-linecap="round"/>';
  return '<svg viewBox="0 0 120 108" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false">'+scene+'</svg>';
}
