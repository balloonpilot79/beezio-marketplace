import './dealImageCredit.css';

/** Compact, keyboard-operable attribution. Full unmodified provenance and the
 *  license link remain reachable directly beneath the uncropped image. */
export default function DealImageCredit({source,credit,license,licenseLabel,kind='Photo'}:{source:string;credit?:string;license?:string;licenseLabel?:string;kind?:string}) {
  const label=licenseLabel || 'License';
  const suffix=' · '+label;
  const attribution=license && credit?.endsWith(suffix) ? credit.slice(0,-suffix.length) : credit;
  return <figcaption className="bz-image-credit"><details><summary>Image credit</summary><div className="bz-credit-full"><a href={source} rel="noreferrer">{kind}: {attribution || 'Source record'}</a>{license && <> · <a href={license} rel="noreferrer">{label}</a></>}</div></details></figcaption>;
}
