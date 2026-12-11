import React, { useLayoutEffect, useSyncExternalStore } from 'react';
import { defaultAppearance, observeShell, registerSlot } from './host.js';
import { OpeningStage } from './opening/OpeningStage';
import { CORE_MINERAL_URL } from './opening/dial-assets';
import { workshopHostLanguage, workshopText } from './preferences.js';
import { readPrefs, savePrefs, validateImage, MEDIA_ACCEPT } from './preferences.js';
import manrope400 from './opening/assets/manrope-latin-400-normal-W2P7FH6Q.woff2';
import manrope500 from './opening/assets/manrope-latin-500-normal-CQ46M34Y.woff2';
import standaloneSettingsCss from './opening/standalone-settings.css';

const PACKAGE = '@brothforge/dsh-intro';
const SEEN_KEY = 'brothforge.intro.v1.played';
const sessionSeen = (win) => { try { return win.sessionStorage.getItem(SEEN_KEY) === '1'; } catch { return false; } };
const markSeen = (win) => { try { win.sessionStorage.setItem(SEEN_KEY, '1'); } catch { /* optional storage */ } };
const make = (doc, tag, className='') => Object.assign(doc.createElement(tag), { className });
const fontCss = [[400,manrope400],[500,manrope500]].map(([weight,url]) =>
  `@font-face{font-family:Manrope;src:url("${url}") format("woff2");font-style:normal;font-weight:${weight};font-display:swap;}`).join('\n');

function settingsIcon(doc, type) {
  const svg = doc.createElementNS('http://www.w3.org/2000/svg', 'svg');
  for (const [attribute,value] of Object.entries({
    viewBox:'0 0 24 24', width:'14', height:'14', 'aria-hidden':'true', fill:'none',
    stroke:'currentColor', 'stroke-width':'2', 'stroke-linecap':'round', 'stroke-linejoin':'round',
  })) svg.setAttribute(attribute,value);
  const d = {
    play:['M7 4a1 1 0 0 1 1.5-.86l13 8a1 1 0 0 1 0 1.72l-13 8A1 1 0 0 1 7 20z'],
    upload:['M12 16V4','m7 9 5-5 5 5','M20 16v4H4v-4'],
    reset:['M3 12a9 9 0 1 1 9 9','M3 12V5','M3 12h7'],
  };
  d[type].forEach(value => {
    const path = doc.createElementNS(svg.namespaceURI, 'path');
    path.setAttribute('d',value);
    svg.append(path);
  });
  return svg;
}

function mountSettings(node, { read, update, replay, subscribe }, native = false) {
  const doc = node.ownerDocument;
  const root = make(doc,'div', native ? 'bfs-settings-body bfi-native-settings' : '');
  root.dataset.bfwIntroSettings = '';
  const btn = (icon) => {
    const button = make(doc,'button','bfs-settings-button');
    button.type = 'button';
    button.append(settingsIcon(doc,icon));
    return button;
  };
  const replayRow = make(doc,'div','bfs-settings-row');
  const replayTitle = make(doc,'span');
  const replayButton = btn('play');
  const replayCopy = make(doc,'span');
  replayButton.dataset.bfwIntroReplay = '';
  replayButton.append(replayCopy);
  replayButton.addEventListener('click', replay);
  replayRow.append(replayTitle,replayButton);

  const switchRow = make(doc,'label','bfs-settings-row');
  const switchLabel = make(doc,'span');
  const toggle = make(doc,'input','bfs-settings-switch');
  toggle.type = 'checkbox';
  toggle.setAttribute('role','switch');
  switchRow.append(switchLabel,toggle);

  const mediaBlock = make(doc,'div','bfs-settings-media-block');
  const mediaRow = make(doc,'div','bfs-settings-row bfs-settings-media-row');
  const info = make(doc,'div','bfs-settings-media-info');
  const preview = make(doc,'div','bfs-settings-media-preview');
  preview.dataset.round = 'true';
  const thumbnail = make(doc,'img');
  thumbnail.alt = '';
  preview.append(thumbnail);
  const meta = make(doc,'div','bfs-settings-media-meta');
  const label = make(doc,'strong');
  const hint = make(doc,'small');
  meta.append(label,hint);
  info.append(preview,meta);
  const actions = make(doc,'div','bfs-settings-media-actions');
  const picker = make(doc,'input');
  picker.type = 'file';
  picker.accept = MEDIA_ACCEPT;
  picker.hidden = true;
  const upload = btn('upload');
  const uploadCopy = make(doc,'span');
  upload.append(uploadCopy);
  const reset = btn('reset');
  actions.append(picker,upload,reset);
  mediaRow.append(info,actions);
  const status = make(doc,'p','bfs-settings-feedback');
  status.setAttribute('role','status');
  status.hidden = true;
  mediaBlock.append(mediaRow,status);
  if (native) root.append(replayRow);
  root.append(switchRow,mediaBlock);
  node.append(root);

  const text = (zh,en,ja) => workshopText(read().appearance.language,zh,en,ja);
  const report = (value = '') => {
    status.textContent = value;
    status.hidden = !value;
  };
  const store = async (patch,clear=false) => {
    const saved=await update(patch,clear);
    if(active)report(saved ? '' : text('无法保存图片，请重试。','Could not save the image. Try again.','画像を保存できませんでした。'));
  };
  let active = true;
  function render() {
    const {prefs,appearance,dialLayout,sharedDial,artwork} = read();
    root.dataset.bfsTheme = appearance.mode;
    replayTitle.textContent = text('预览当前开场动画效果','Preview opening animation','オープニング演出をプレビュー');
    replayCopy.textContent = text('重播','Replay','リプレイ');
    switchLabel.textContent = text('单独设置开场动画中央图片','Use a separate center image for opening animation','オープニングに別の中央画像を使う');
    toggle.checked = prefs.separateCore;
    const locked=artwork.mode!=='local'&&(!artwork.ready||artwork.mode==='pocket'&&artwork.follow);
    mediaBlock.hidden = !prefs.separateCore && !(artwork.mode==='pocket'&&!artwork.follow&&artwork.hasOverride);
    toggle.disabled=reset.disabled=locked;
    upload.disabled=picker.disabled=locked||!prefs.separateCore;
    const url = prefs.coreImage ?? dialLayout?.coreUrl ?? sharedDial ?? CORE_MINERAL_URL;
    if (thumbnail.getAttribute('src') !== url) thumbnail.src = url;
    label.textContent = text('开场动画专属中央图片','Opening animation center image','オープニング専用の中央画像');
    hint.textContent = text('仅用于开场动画转盘中心；清空后自动回落与首页转盘一致。','Used only in opening animation; reset falls back to dial image.','オープニングにのみ使用。リセットするとダイヤルの画像に戻ります。');
    picker.setAttribute('aria-label',label.textContent);
    uploadCopy.textContent = text('上传图片','Upload','アップロード');
    const resetLabel = artwork.mode==='pocket'
      ? text('删除 Pocket 覆盖图','Remove Pocket override','Pocket の上書き画像を削除')
      : text('恢复默认','Reset to default','初期設定に戻す');
    reset.title = resetLabel;
    reset.setAttribute('aria-label',resetLabel);
    const removable=!locked&&(artwork.mode==='pocket'?artwork.hasOverride:Boolean(prefs.coreImage));
    if (removable && !actions.contains(reset)) actions.append(reset);
    if (!removable) reset.remove();
  }
  toggle.addEventListener('change', () => store({separateCore:toggle.checked}));
  upload.addEventListener('click',() => picker.click());
  reset.addEventListener('click',() => store({coreImage:null},true));
  picker.addEventListener('change', async () => {
    const file = picker.files?.[0];
    picker.value = '';
    if (!file) return;
    const url = await validateImage(doc.defaultView,file);
    if (!active) return;
    if (url) store({coreImage:url});
    else report(text('请选择不超过 1.4 MB 的有效图片。','Choose a valid image up to 1.4 MB.','1.4 MB 以下の有効な画像を選んでください。'));
  });
  const unsubscribe = subscribe(render);
  render();
  return () => { active = false; unsubscribe(); root.remove(); };
}

export const inject = ['slots', 'layout'];

export function apply(ctx) {
  const win = window;
  const prefersLight = win.matchMedia('(prefers-color-scheme: light)');
  const getFallback = () => Object.freeze({
    ...defaultAppearance, mode:prefersLight.matches ? 'light' : 'dark',
    language:workshopHostLanguage(win.navigator.language),
  });
  let fallback = getFallback(), bus = null, prefs = readPrefs(win);
  let open = !sessionSeen(win), run = 0;
  const pocketEntry=Boolean(win.document.querySelector('script[data-dsh-pocket-transport-shim="1"]'));
  const desktopEntry=win.location.protocol==='dsh-app:'&&win.location.hostname==='app';
  const defaultArtwork={mode:pocketEntry?'pocket':desktopEntry?'desktop':'local',ready:false,follow:true};
  let snapshot = Object.freeze({appearance:fallback,dialLayout:null,sharedDial:null,open,run,prefs,
    artwork:{...defaultArtwork,hasOverride:false}});
  const listeners = new Set<() => void>();
  const read = () => snapshot;
  const subscribe = (fn) => { listeners.add(fn); return () => { listeners.delete(fn); }; };
  function refresh() {
    const shared = bus?.getSnapshot();
    const appearance = shared?.appearance ?? fallback;
    const dialLayout = shared?.dialLayout ?? null;
    const artwork=bus?.artwork;
    const view=artwork?.snapshot()??defaultArtwork;
    const record=artwork?.effective('intro');
    const effective=view.mode==='pocket' ? {separateCore:record?.separateCore===true,coreImage:record?.image??null}
      : record ? {separateCore:record.separateCore??prefs.separateCore,
        coreImage:Object.hasOwn(record,'image')?record.image:prefs.coreImage} : prefs;
    const sharedDial=shared?.settings.some(slot=>slot.id==='dial') ? artwork?.effective('dial')?.image??null : null;
    const hasOverride=artwork?.hasOverride('intro')??false;
    if (appearance === snapshot.appearance && dialLayout === snapshot.dialLayout && sharedDial === snapshot.sharedDial &&
        open === snapshot.open && run === snapshot.run && effective.separateCore===snapshot.prefs.separateCore &&
        effective.coreImage===snapshot.prefs.coreImage && view.mode===snapshot.artwork.mode && view.ready===snapshot.artwork.ready &&
        view.follow===snapshot.artwork.follow&&hasOverride===snapshot.artwork.hasOverride) return;
    snapshot = Object.freeze({appearance,dialLayout,sharedDial,open,run,prefs:effective,artwork:{...view,hasOverride}});
    for (const fn of [...listeners]) fn();
  }
  const update = async (patch,clear=false) => {
    const artwork=bus?.artwork;
    const view=artwork?.snapshot()??defaultArtwork;
    if(view.mode!=='local') {
      if(!view.ready||!artwork)return false;
      const change={...(Object.hasOwn(patch,'coreImage')?{image:patch.coreImage}:{}),
        ...(Object.hasOwn(patch,'separateCore')?{separateCore:patch.separateCore}:{})};
      if(view.mode==='desktop'&&!artwork.base('intro')&&!Object.hasOwn(change,'separateCore'))change.separateCore=prefs.separateCore;
      try { await artwork.update('intro',change,{clear});return true; } catch { return false; }
    }
    prefs = {...prefs,...patch};
    const saved = savePrefs(win,prefs);
    refresh();
    return saved;
  };
  const replay = () => {
    if (bus) bus.openStage();
    else ctx.layout?.selectPanel(null);
    run++;
    open = true;
    refresh();
  };
  const progress = (value) => bus?.setIntroProgress(value);
  const finish = () => {
    open = false;
    markSeen(win);
    progress(null);
    refresh();
  };
  const controls = { read, update, replay, subscribe };
  let migratedWith;
  function artworkChanged() {
    refresh();
    const artwork=bus?.artwork;
    const view=artwork?.snapshot();
    if(view?.mode!=='desktop'||!view.ready||Object.hasOwn(artwork.base('intro')??{},'image')||!prefs.coreImage||migratedWith===artwork)return;
    migratedWith=artwork;
    void (async()=>{
      const legacy=prefs;
      const file=await (await win.fetch(legacy.coreImage)).blob();
      const image=await validateImage(win,file);
      if(image&&bus?.artwork===artwork)await artwork.update('intro',{image,separateCore:legacy.separateCore},{migrate:true});
    })().catch(()=>{});
  }

  ctx.effect(() => {
    const style = make(win.document,'style');
    style.textContent = fontCss + standaloneSettingsCss;
    win.document.head.append(style);
    const changed = () => { fallback = getFallback(); refresh(); };
    prefersLight.addEventListener('change',changed);
    return () => { style.remove(); prefersLight.removeEventListener('change',changed); };
  });
  ctx.effect(() => {
    let unmountSettings, unsubscribe, stopArtwork;
    const unobserve = observeShell((current) => {
      unsubscribe?.();
      stopArtwork?.();
      unmountSettings?.();
      bus?.setIntroProgress(null);
      bus = current;
      unmountSettings = bus?.registerSettings('intro', {
        title:{zh:'开场动画',en:'Opening Animation',ja:'オープニング演出'},
        replay,
        mount:(node) => mountSettings(node,controls),
      });
      unsubscribe = bus?.subscribe(refresh);
      stopArtwork = bus?.artwork?.subscribe(artworkChanged);
      if (open) progress(0);
      artworkChanged();
    });
    return () => { unobserve(); unsubscribe?.(); stopArtwork?.(); unmountSettings?.(); progress(null); bus = null; };
  });

  function Overlay() {
    const current = useSyncExternalStore(subscribe,read);
    useLayoutEffect(() => {
      if (current.open) progress(0);
    }, [current.open,current.run]);
    if (!current.open) return null;
    const {mode,language,primary,secondary,effects} = current.appearance;
    const {dialLayout,prefs} = current;
    const fit = bus?.colorFit;
    const cardInks = {
      '--bfi-card-icon-light': fit?.accent(primary, '#f0f1ea', 3) ?? '#191919',
      '--bfi-card-icon-dark': fit?.accent(primary, '#232527', 3) ?? '#f5f5f5',
      '--bfi-card-signal-light': fit?.accent(secondary, '#f0f1ea', 3) ?? '#505050',
      '--bfi-card-signal-dark': fit?.accent(secondary, '#232527', 3) ?? '#d0d0d0',
    };
    const coreImageUrl = (prefs.separateCore ? prefs.coreImage : null) ?? dialLayout?.coreUrl ?? current.sharedDial;
    return <OpeningStage
      key={current.run}
      language={language}
      theme={mode}
      backgroundTheme={mode}
      primaryHex={primary}
      secondaryHex={secondary}
      cssVars={{'--accent':primary,'--secondary-accent':secondary,...cardInks} as React.CSSProperties}
      soundEnabled={effects}
      coreImageUrl={coreImageUrl}
      alignToLiveDial={dialLayout !== null}
      dialLayout={dialLayout}
      onProgress={progress}
      onFinish={finish}
    />;
  }
  ctx.slots.inject('shell.overlay', () => ctx.slots.register({name:'shell.overlay', id:'brothforge-opening'},Overlay));
  registerSlot(ctx,'plugins.bundle.config',{key:PACKAGE,priority:0},
    (node, props) => props.view === 'page' ? mountSettings(node,controls,true) : undefined);
}
