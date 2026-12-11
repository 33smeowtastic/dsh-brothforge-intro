import rawScale from './assets/scale.svg';
import rawMount from './assets/mount.svg';
import rawOuter from './assets/outer.svg';
import rawMiddle from './assets/middle.svg';
import rawInner from './assets/inner.svg';
import rawFace from './assets/face.svg';
import coreMineralUrl from './assets/carl-mineral-core-SG3OPISY.jpg';

export const RING_PIVOT = { x: 309.45 / 620, y: 316.05 / 620 };
export const COLLAR_VIEWBOX = '-34.45 -41.05 620 620';

function scopeSvgIds(svg: string, prefix: string, overrideViewBox?: string): string {
  let out = svg
    .replace(/\bid="([^"]+)"/g, (_, id) => `id="${prefix}${id}"`)
    .replace(/\b((?:xlink:)?href)="#([^"]+)"/g, (_, attr, id) => `${attr}="#${prefix}${id}"`)
    .replace(/url\(#([^)]+)\)/g, (_, id) => `url(#${prefix}${id})`);
  if (overrideViewBox) {
    out = out.replace(/viewBox="[^"]+"/, `viewBox="${overrideViewBox}"`);
  }
  return out;
}

let dialSvgs: Readonly<Record<'scale' | 'mount' | 'outer' | 'middle' | 'inner' | 'face', string>> | undefined;

export function getDialSvgs() {
  return dialSvgs ??= Object.freeze({
    scale: scopeSvgIds(rawScale, 'bfi-scale-'),
    mount: scopeSvgIds(rawMount, 'bfi-mount-', COLLAR_VIEWBOX),
    outer: scopeSvgIds(rawOuter, 'bfi-outer-'),
    middle: scopeSvgIds(rawMiddle, 'bfi-middle-'),
    inner: scopeSvgIds(rawInner, 'bfi-inner-'),
    face: scopeSvgIds(rawFace, 'bfi-face-', COLLAR_VIEWBOX),
  });
}

export const CORE_MINERAL_URL = coreMineralUrl;

export const ALIGNMENT_TICKS = Array.from({ length: 31 }, (_, index) => {
  const radians = ((index - 15) * Math.PI) / 135;
  const innerRadius = index % 5 === 0 ? 185 : 190;
  return {
    x1: 72 + 194 * Math.sin(radians),
    y1: 197 - 194 * Math.cos(radians),
    x2: 72 + innerRadius * Math.sin(radians),
    y2: 197 - innerRadius * Math.cos(radians),
    major: index % 5 === 0,
    center: index === 15,
  };
});
