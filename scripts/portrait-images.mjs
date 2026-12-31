/** Presentation only. A missing world image must never rewrite a document.
 * Share failures across D616 portrait views so each combat update does not
 * retry the same URL. A different path works immediately, a restored file
 * at the same path is retried on a later render or after a page reload.
 */
export const PORTRAIT_FALLBACK='icons/svg/mystery-man.svg';
const RETRY_MS=120_000;
const failed=new Map();

export function portraitSource(src){
  if(!src)return PORTRAIT_FALLBACK;
  const retryAt=failed.get(src);
  if(retryAt===undefined)return src;
  if(Date.now()<retryAt)return PORTRAIT_FALLBACK;
  failed.delete(src);
  return src;
}

export function markPortraitUnavailable(src){
  if(!src||src===PORTRAIT_FALLBACK)return;
  if(failed.size>=128&&!failed.has(src))failed.delete(failed.keys().next().value);
  failed.set(src,Date.now()+RETRY_MS);
}

export function onPortraitError({target:img}){
  if(img?.tagName!=='IMG')return;
  const src=img.getAttribute('src');
  if(!src||src===PORTRAIT_FALLBACK)return;
  // A late event can arrive after the user has selected a different actor.
  if(img.complete===false || img.naturalWidth>0)return;
  markPortraitUnavailable(src);
  img.src=PORTRAIT_FALLBACK;
}

export function watchPortrait(img){
  if(!img)return;
  img.addEventListener('error',onPortraitError);
  // A cached failure can precede ApplicationV2's _onRender.
  if(img.complete&&img.naturalWidth===0)onPortraitError({target:img});
}
