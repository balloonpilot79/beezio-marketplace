import { releasePreviewPolicy } from '../../shared/releaseHostPolicy';
export { isBeezioProductionHost,isImmutableBeezioReviewHost,isBeezioMainPagesHost,releasePreviewPolicy } from '../../shared/releaseHostPolicy';
export function isReadOnlyReleasePreview(host=typeof location==='undefined'?'':location.hostname){
 return releasePreviewPolicy(host,import.meta.env.VITE_RELEASE_PREVIEW==='true',import.meta.env.VITE_PRODUCTION_STATIC_MIRROR==='true');
}
