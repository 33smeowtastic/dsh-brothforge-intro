import { clamp, easeInOutCubic, mix } from './icosahedron.ts';

/* A linked opening projects the live card; standalone opening keeps its own fallback. */
export type WorkshopLanguage = 'zh' | 'en' | 'ja';
export const workshopLanguageTags = { zh: 'zh-CN', en: 'en', ja: 'ja' };

export function workshopText(language: WorkshopLanguage, zh: string, en: string, ja?: string) {
  return language === 'zh' ? zh : language === 'ja' ? ja ?? en : en;
}

export const GLIDE_START_MS = 1540;
export const GLIDE_DURATION_MS = 860;

export type TargetRect = { cx: number; cy: number; size: number; matched: boolean };
export type CardTarget = {
  id: string;
  bearing: number;
  radius: number;
  width: number;
  height: number;
  detailVisible: boolean;
};
type CardSpec = {
  id: string;
  title: string;
  detail: string;
  outline: string;
  iconPaths: readonly string[];
  layout?: CardTarget;
  sizing?: Readonly<Record<string, number>>;
  presentation?: Readonly<Record<string, string>>;
  registerVisible?: boolean;
};
export type DialLayout = Omit<TargetRect, 'matched'> & {
  compact: boolean;
  showTagline: boolean;
  cards?: readonly CardTarget[];
  coreUrl?: string | null;
};

export function computeHeroRect(vw: number, vh: number): TargetRect {
  const size = Math.round(Math.max(248, Math.min(vw * 0.42, vh * 0.6, 500)));
  return { cx: vw * 0.5, cy: vh * 0.49, size, matched: false };
}

export function dialRectAt(hero: TargetRect, target: TargetRect | null, elapsedMs: number): TargetRect {
  if (!target || elapsedMs <= GLIDE_START_MS) return hero;
  const glide = easeInOutCubic(clamp((elapsedMs - GLIDE_START_MS) / GLIDE_DURATION_MS));
  return {
    cx: mix(hero.cx, target.cx, glide),
    cy: mix(hero.cy, target.cy, glide),
    size: mix(hero.size, target.size, glide),
    matched: glide === 1,
  };
}

export const ENTRY_ID = 'dial-settings';
const defaultOutline = 'M17 1H106Q111 1 115 5L124 14H158Q164 14 168 18L177 27Q179 30 179 35V87Q179 91 175 95L169 99Q166 101 162 101H16Q11 101 7 97L4 94Q1 91 1 86V18Q1 13 5 9L11 3Q14 1 17 1Z';
const defaultIcon = ['M21 4h-7M10 4H3M21 12h-9M8 12H3M21 20h-5M12 20H3M14 2v4M8 10v4M16 18v4'];

export function defaultCard(language: WorkshopLanguage): CardSpec {
  return {
    id: ENTRY_ID,
    title: workshopText(language, '工坊设置', 'Workshop settings', '工房設定'),
    detail: workshopText(language, '盘心图片与背景', 'Core image & backdrop', '中心画像と背景'),
    outline: defaultOutline,
    iconPaths: defaultIcon,
  };
}

const allowPath = /^[\d\s.,eE+\-MmLlHhVvCcSsQqTtAaZz]+$/u;
const safePath = (p: string | null | undefined) => p && p.length < 4000 && allowPath.test(p) ? p : null;

const copySizes = [
  ['--bfi-card-pt', 'paddingTop'],
  ['--bfi-card-pr', 'paddingRight'],
  ['--bfi-card-pb', 'paddingBottom'],
  ['--bfi-card-pl', 'paddingLeft'],
] as const;

export function matchDialCards(dial: HTMLElement | null, layout: DialLayout | null, pivot: {x:number; y:number}, language: WorkshopLanguage): CardSpec[] {
  const fallback = defaultCard(language);
  if (!dial || !layout) return [fallback];
  const px = layout.cx + (pivot.x - .5) * layout.size;
  const py = layout.cy + (pivot.y - .5) * layout.size;
  return Array.from(dial.querySelectorAll<HTMLElement>('.deck-ring-entry[data-entry]')).flatMap(card => {
    const id = card.dataset.entry;
    const bounds = card.getBoundingClientRect();
    if (!id || !bounds.width || !bounds.height) return [];
    const title = card.querySelector('strong');
    const footer = card.querySelector<HTMLElement>('.deck-entry-foot');
    const detail = footer?.querySelector('span');
    const icon = card.querySelector<SVGSVGElement>('.deck-entry-icon');
    const etch = card.querySelector<SVGSVGElement>('.deck-entry-etch');
    const surface = card.querySelector<SVGPathElement>('.deck-entry-surface path');
    const register = card.querySelector<SVGGElement>('.deck-entry-register');
    const dot = register?.querySelector('circle');
    const outline = safePath(surface?.getAttribute('d')) ?? fallback.outline;
    const paths = Array.from(icon?.querySelectorAll('path') ?? []).map(path => safePath(path.getAttribute('d'))).filter(p => p !== null);
    const published = layout.cards?.find(entry => entry.id === id);
    const dx = bounds.left + bounds.width / 2 - px;
    const dy = bounds.top + bounds.height / 2 - py;
    const cardStyle = getComputedStyle(card);
    const sizing: Record<string, number> = {};
    function copySize(cssVar: string, value: string) {
      const number = parseFloat(value);
      if (Number.isFinite(number) && number >= 0) sizing[cssVar] = number / layout.size;
    }
    for (const [cssVar, prop] of copySizes) copySize(cssVar, cardStyle[prop]);
    if (title) copySize('--bfi-card-title', getComputedStyle(title).fontSize);
    if (footer) copySize('--bfi-card-detail', getComputedStyle(footer).fontSize);
    if (icon) copySize('--bfi-card-icon', getComputedStyle(icon).width);
    if (etch) copySize('--bfi-card-etch', getComputedStyle(etch).width);
    const presentation: Record<string, string> = {};
    const registerVisible = !!register && getComputedStyle(register).display !== 'none';
    if (title && icon && etch && surface) {
      // Use the rendered rectangles, not a second set of compact breakpoints.
      for (const [part, element] of [['title', title], ['icon', icon], ['etch', etch], ['foot', footer]] as const) {
        if (!element || getComputedStyle(element).display === 'none') continue;
        const r = element.getBoundingClientRect();
        for (const [k, v] of [['x', r.left - bounds.left], ['y', r.top - bounds.top], ['w', r.width], ['h', r.height]] as const) {
          sizing['--bfi-' + part + '-' + k] = v / layout.size;
        }
      }
      const surfaceStyle = getComputedStyle(surface), titleStyle = getComputedStyle(title), iconStyle = getComputedStyle(icon);
      const etchStyle = getComputedStyle(etch), footerStyle = footer ? getComputedStyle(footer) : titleStyle;
      Object.assign(presentation, {
        '--bfi-live-fill': surfaceStyle.fill, '--bfi-live-line': surfaceStyle.stroke, '--bfi-live-outline-width': surfaceStyle.strokeWidth,
        // Only the final-lock cue flips the matched card. Select the opposite
        // material from the actual live plate, not from the page background.
        ...(/^(?:rgb\(\s*240,\s*241,\s*234\s*\)|#f0f1ea)$/i.test(surfaceStyle.fill)
          ? { '--bfi-cue-fill': '#232527', '--bfi-cue-border': '#707276', '--bfi-cue-text': '#f5f5f5',
              '--bfi-cue-muted': '#d0d0d0', '--bfi-cue-icon': 'var(--bfi-card-icon-dark)', '--bfi-cue-dot': 'var(--bfi-card-signal-dark)' }
          : { '--bfi-cue-fill': '#f0f1ea', '--bfi-cue-border': '#bcbcbc', '--bfi-cue-text': '#191919',
              '--bfi-cue-muted': '#505050', '--bfi-cue-icon': 'var(--bfi-card-icon-light)', '--bfi-cue-dot': 'var(--bfi-card-signal-light)' }),
        '--bfi-live-text': titleStyle.color, '--bfi-live-font': titleStyle.fontFamily, '--bfi-live-weight': titleStyle.fontWeight,
        '--bfi-live-icon-ink': iconStyle.color, '--bfi-live-icon-stroke': iconStyle.strokeWidth,
        '--bfi-live-etch-ink': etchStyle.color, '--bfi-live-etch-stroke': etchStyle.strokeWidth,
        '--bfi-live-dot-fill': dot ? getComputedStyle(dot).fill : 'none',
        '--bfi-live-dot-ink': dot ? getComputedStyle(dot).stroke : etchStyle.color,
        '--bfi-live-detail-ink': footerStyle.color, '--bfi-live-foot-weight': footerStyle.fontWeight,
        '--bfi-live-foot-border': footerStyle.borderTopColor,
      });
      const unit = parseFloat(titleStyle.fontSize) || 1, footUnit = parseFloat(footerStyle.fontSize) || 1;
      presentation['--bfi-live-leading'] = String((parseFloat(titleStyle.lineHeight) || unit * 1.2) / unit);
      presentation['--bfi-live-foot-leading'] = String((parseFloat(footerStyle.lineHeight) || footUnit * 1.25) / footUnit);
      presentation['--bfi-live-tracking'] = ((parseFloat(titleStyle.letterSpacing) || 0) / unit) + 'em';
      copySize('--bfi-live-foot-pad', footerStyle.paddingTop);
      copySize('--bfi-live-foot-border-w', footerStyle.borderTopWidth);
      const shadow = surface.ownerSVGElement && getComputedStyle(surface.ownerSVGElement).filter;
      if (shadow?.startsWith('drop-shadow(') && !shadow.includes('url(')) presentation['--bfi-live-shadow'] = shadow;
    }
    return [{
      id,
      title: title?.textContent ?? card.getAttribute('aria-label') ?? fallback.title,
      detail: detail?.textContent ?? '',
      outline,
      iconPaths: paths.length ? paths : fallback.iconPaths,
      layout: {
        id: published?.id ?? id,
        bearing: Math.atan2(dy, dx) * 180 / Math.PI,
        radius: Math.hypot(dx, dy) / layout.size,
        width: bounds.width / layout.size,
        height: bounds.height / layout.size,
        detailVisible: published?.detailVisible ?? (Boolean(footer?.getClientRects().length) && !footer?.hidden),
      },
      sizing,
      presentation,
      registerVisible,
    }];
  });
}

export type { CardSpec };
