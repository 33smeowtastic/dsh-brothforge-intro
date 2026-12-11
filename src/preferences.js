const KEY = 'brothforge.intro.v1.preferences';
const MAX_BYTES = 1_400_000;
const MEDIA_TYPES = 'png|jpeg|webp|gif|svg\\+xml|bmp|avif|x-icon|vnd\\.microsoft\\.icon';
const IMAGE_TYPES = new RegExp(`^image/(?:${MEDIA_TYPES})$`, 'iu');
const IMAGE_URL = new RegExp(`^data:image/(?:${MEDIA_TYPES});base64,[A-Za-z0-9+/]+=*$`, 'iu');
export const MEDIA_ACCEPT = 'image/png,image/jpeg,image/webp,image/gif,image/svg+xml,image/bmp,image/avif,image/x-icon,.ico';

export function workshopHostLanguage(language) {
  const base = language?.toLowerCase().split('-')[0];
  return base === 'zh' || base === 'ja' ? base : 'en';
}

export function workshopText(language, zh, en, ja) {
  return language === 'zh' ? zh : language === 'ja' ? ja ?? en : en;
}

function safeURL(value) {
  return typeof value === 'string' && value.length <= MAX_BYTES * 1.5 && IMAGE_URL.test(value) ? value : null;
}

export function readPrefs(win) {
  try {
    const value = JSON.parse(win.localStorage.getItem(KEY) || '{}');
    return {separateCore:value?.separateCore === true, coreImage:safeURL(value?.coreImage)};
  } catch {
    return {separateCore:false,coreImage:null};
  }
}

export function savePrefs(win, value) {
  try { win.localStorage.setItem(KEY,JSON.stringify(value)); return true; }
  catch (error) { return error?.name === 'SecurityError'; }
}

// Data URLs are used only as images, not injected as markup or navigated to.
export function validateImage(win,file) {
  if (!file || file.size > MAX_BYTES || !IMAGE_TYPES.test(file.type)) return Promise.resolve(null);
  return new Promise(resolve => {
    const reader = new win.FileReader();
    reader.onload = () => {
      const url = safeURL(reader.result);
      if (!url) return resolve(null);
      const img = new win.Image();
      img.onload = () => resolve(img.naturalWidth * img.naturalHeight <= 25_000_000 ? url : null);
      img.onerror = () => resolve(null);
      img.src = url;
    };
    reader.onerror = () => resolve(null);
    reader.readAsDataURL(file);
  });
}
