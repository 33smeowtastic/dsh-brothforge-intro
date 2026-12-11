import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { dialArtworkAsset } from '../artwork-build.mjs';
import { computeHeroRect, defaultCard, dialRectAt, GLIDE_START_MS } from '../src/opening/layout.ts';
import { readPrefs } from '../src/preferences.js';
import {
  FINAL_LOCK_MS, HOLD_DURATION_MS, SEQUENCE_TOTAL_MS, buildShardsFromPose, evaluateDialPose, ledPatternForDigit, projectIcosahedron,
} from '../src/opening/icosahedron.ts';

test('held projection, 5×7 LED and 140-shard accelerated sequence preserve the lock cue', () => {
  assert.equal(HOLD_DURATION_MS, 2100);
  assert.equal(SEQUENCE_TOTAL_MS, 3520);
  assert.equal(FINAL_LOCK_MS, 3220);
  assert.equal(projectIcosahedron(.5).length, 20);
  assert.equal(buildShardsFromPose(.5, .49).length, 140);
  assert.equal(evaluateDialPose(0).done, false);
  assert.equal(evaluateDialPose(1700).done, false);
  const beforeLock = evaluateDialPose(FINAL_LOCK_MS - 1);
  assert.equal(beforeLock.faceAngle, 0);
  assert.equal(beforeLock.cards[0].opacity, 1);
  assert.equal(beforeLock.lockPulse, 0);
  assert.ok(evaluateDialPose(FINAL_LOCK_MS + 1).lockPulse > 0);
  const last = evaluateDialPose(SEQUENCE_TOTAL_MS);
  assert.equal(last.done, true);
  assert.equal(last.scaleScale, 1);
  assert.equal(last.coreScale, 1);
  assert.equal(last.faceScale, 1);
  assert.equal(ledPatternForDigit(2).length, 35);
  assert.ok(ledPatternForDigit(2).some(Boolean));
});

test('the measured dial cannot pull the hero off center before the 1540 ms glide', () => {
  const hero = computeHeroRect(1200,800);
  const target = {cx:795,cy:409,size:310,matched:true};
  assert.deepEqual(hero,{cx:600,cy:392,size:480,matched:false});
  assert.equal(GLIDE_START_MS,1540);
  assert.equal(dialRectAt(hero,target,0),hero);
  assert.equal(dialRectAt(hero,target,1540),hero);
  const glide = dialRectAt(hero,target,1970);
  assert.deepEqual(glide,{cx:697.5,cy:400.5,size:395,matched:false});
  assert.deepEqual(dialRectAt(hero,target,2400),target);
  const portrait = computeHeroRect(390,844);
  assert.deepEqual(portrait,{cx:195,cy:413.56,size:248,matched:false});
  assert.equal(dialRectAt(portrait,null,3220),portrait);
});

test('standalone default card is the same settings entry in the shared dial', () => {
  const zh = defaultCard('zh');
  const en = defaultCard('en');
  assert.deepEqual([zh.id,zh.title,zh.detail],['dial-settings','工坊设置','盘心图片与背景']);
  assert.deepEqual([en.id,en.title,en.detail],['dial-settings','Workshop settings','Core image & backdrop']);
  assert.equal(zh.outline,en.outline);
  assert.match(zh.outline,/^M17 1H106/);
});

test('independent core is local and corrupted preferences fall back', () => {
  const read = (value) => readPrefs({localStorage:{getItem:()=>value}});
  assert.deepEqual(read('{'), {separateCore:false,coreImage:null});
  assert.deepEqual(read('{"separateCore":true,"coreImage":"https://example.invalid/media"}'),
    {separateCore:true,coreImage:null});
  assert.deepEqual(read('{"separateCore":true,"coreImage":"data:text/html;base64,YQ=="}'),
    {separateCore:true,coreImage:null});
  assert.deepEqual(read('{"separateCore":true,"coreImage":"data:image/png;base64,YQ=="}'),
    {separateCore:true,coreImage:'data:image/png;base64,YQ=='});
});

test('the self-contained DSH client includes six authoritative layers, the mineral photo and sound cues', async () => {
  const {outputFiles:[compiled]} = await build({
    entryPoints:[fileURLToPath(new URL('../src/client.js',import.meta.url))],
    write:false, bundle:true, format:'cjs', platform:'browser', external:['react','react-dom'],
    loader:{'.svg':'text','.css':'text','.jpg':'dataurl','.woff2':'dataurl'},
    plugins:[dialArtworkAsset],
  });
  const module = {exports:{}};
  const externals = new Set();
  new Function('module','require',compiled.text)(module, (id) => {
    externals.add(id);
    assert.ok(id==='react' || id==='react-dom');
    return {};
  });
  assert.deepEqual(externals,new Set(['react','react-dom']));
  assert.equal(typeof module.exports.apply,'function');
  for (const layer of ['scale','mount','outer','middle','inner','face']) {
    assert.ok(compiled.text.includes('bfi-'+layer+'-'));
  }
  const photo = await readFile(new URL('../src/opening/assets/carl-mineral-core-SG3OPISY.jpg',import.meta.url));
  assert.ok(compiled.text.includes('data:image/jpeg;base64,'+photo.toString('base64')));
  for (const s of ['playAbsorb','playFinalLock','bfi-canvas','data-final-lock']) assert.ok(compiled.text.includes(s),s);
});
