import { createElement, useLayoutEffect, useRef } from 'react';

export const shellKey = '__BROTHFORGE_WORKSHOP_SHELL__';
export const shellEvent = 'brothforge-workshop-shell:change';
export const defaultAppearance = Object.freeze({
  mode: 'dark', primary: '#BFF55C', secondary: '#EBBC63', effects: true, language: 'zh', fontScale: 100,
});

export function observeShell(fn) {
  let current;
  const sync = () => {
    const next = window[shellKey] ?? null;
    if (current === next) return;
    current = next;
    fn(next);
  };
  window.addEventListener(shellEvent, sync);
  sync();
  return () => window.removeEventListener(shellEvent, sync);
}

export function fallbackLayout(width, height) {
  const compact = width <= 560 || height <= 480;
  const maxSize = compact
    ? Math.min(288, width - 36, height - 128)
    : Math.min(480, Math.max(280, Math.min(width * .72, height * .50)), width - 48);
  const size = Math.max(1, maxSize * .96);
  return {cx: width * .50, cy: height * .49, size, compact, showTagline: !compact};
}

// Preserve the host's conversation subtree. Its native frame remains in charge
// of the composer, draft, scrolling and view lifecycle.
export function registerSlot(ctx, name, metadata, mount) {
  const isFrame = name === 'conversation.hero.frame';
  function Component(props) {
    const ref = useRef(null);
    const latest = useRef(props);
    latest.current = props;
    useLayoutEffect(() => {
      if (name === 'plugins.bundle.config' && props.view !== 'page') return;
      if (isFrame && !props.hero) return;
      return mount(ref.current, latest.current);
    }, [Boolean(props.hero), props.view]);
    const region = createElement('div', {ref, className: 'bfw-slot-mount', 'data-bfw-slot': name});
    return isFrame ? createElement('div', {style: {display: 'contents'}}, region, props.children) : region;
  }
  return ctx.slots.inject(name, () => ctx.slots.register({name, ...metadata}, Component));
}
