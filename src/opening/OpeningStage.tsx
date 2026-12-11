import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  FINAL_LOCK_MS,
  HOLD_DURATION_MS,
  IDLE_ANGULAR_SPEED,
  MAX_HOLD_ANGULAR_SPEED,
  ROLLBACK_TAU_MS,
  SEQUENCE_TOTAL_MS,
  buildShardsFromPose,
  clamp,
  evaluateDialPose,
  ledPatternForDigit,
  mix,
  renderIntroCanvas,
  type Shard,
} from './icosahedron';
import { ALIGNMENT_TICKS, CORE_MINERAL_URL, getDialSvgs, RING_PIVOT } from './dial-assets';
import { IntroSoundEngine } from './sound';
import { nativeSettingsOpen, nativeSettingsPriorityCss } from './native-settings';
import {
  computeHeroRect, defaultCard, dialRectAt, GLIDE_START_MS, matchDialCards,
  workshopLanguageTags, workshopText, type CardSpec, type DialLayout, type TargetRect, type WorkshopLanguage,
} from './layout';
import dialArtworkCss from './dial-artwork.css';
import introCss from './intro.css';

const DIAL_SAMPLE_START_MS = GLIDE_START_MS - 220;
const RETURN_AFTER_MS = 8_000;
const FAIL_OPEN_AFTER_MS = 18_000;

export interface OpeningStageProps {
  language: WorkshopLanguage;
  theme: 'light' | 'dark';
  backgroundTheme: 'light' | 'dark';
  primaryHex: string;
  secondaryHex: string;
  cssVars: React.CSSProperties;
  soundEnabled: boolean;
  coreImageUrl?: string | null;
  waitForLiveDial?: boolean;
  alignToLiveDial?: boolean;
  homeReady?: boolean;
  dialLayout?: DialLayout | null;
  onProgress?: (progress: number) => void;
  onFinish: () => void;
  autoCloseAfterSettleMs?: number;
}

type LiveDial = TargetRect & { element: HTMLElement };

function measureLiveDial(): LiveDial | null {
  const candidates = document.querySelectorAll<HTMLElement>('[data-bfw-dial-ring], [data-bfs-workshop-home][data-dial-active] .deck-assembly');
  for (const el of candidates) {
    if (el.closest('[data-rightbar-col]')) continue;
    const rect = el.getBoundingClientRect();
    if (rect.width >= 80 && rect.height >= 80 && rect.right > 0 && rect.left < innerWidth && rect.bottom > 0 && rect.top < innerHeight) {
      return {
        cx: rect.left + rect.width * 0.5,
        cy: rect.top + rect.height * 0.5,
        size: rect.width,
        matched: true,
        element: el,
      };
    }
  }
  return null;
}

export function OpeningStage({
  language,
  theme,
  backgroundTheme,
  primaryHex,
  secondaryHex,
  cssVars,
  soundEnabled,
  coreImageUrl,
  waitForLiveDial = false,
  alignToLiveDial = waitForLiveDial,
  homeReady = true,
  dialLayout = null,
  onProgress,
  onFinish,
  autoCloseAfterSettleMs = 520,
}: OpeningStageProps) {
  const text = useCallback((zh: string, en: string, ja?: string) => workshopText(language, zh, en, ja), [language]);
  const [reducedMotion, setReducedMotion] = useState(() =>
    typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)').matches : false,
  );
  useEffect(() => {
    if (typeof matchMedia !== 'function') return;
    const mq = matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = () => setReducedMotion(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  const [uiPhase, setUiPhase] = useState('idle');
  const [countdownDigit, setCountdownDigit] = useState<number | null>(null);
  const [waitState, setWaitState] = useState<'none' | 'waiting' | 'delayed'>('none');
  const [showDial, setShowDial] = useState(false);
  const [exiting, setExiting] = useState(false);
  const [liveCards, setLiveCards] = useState<readonly CardSpec[] | null>(null);
  const cards = liveCards ?? [defaultCard(language)];
  const cardsRef = useRef(cards);
  cardsRef.current = cards;

  const rootRef = useRef<HTMLDivElement>(null);
  const coverRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const holdRef = useRef<HTMLButtonElement>(null);
  const auraRef = useRef<HTMLDivElement>(null);
  const hudRef = useRef<HTMLDivElement>(null);
  const progressRef = useRef<HTMLDivElement>(null);

  const dialStageRef = useRef<HTMLDivElement>(null);
  const scaleRef = useRef<HTMLDivElement>(null);
  const mountRef = useRef<HTMLDivElement>(null);
  const coreRef = useRef<HTMLDivElement>(null);
  const outerRef = useRef<HTMLDivElement>(null);
  const middleRef = useRef<HTMLDivElement>(null);
  const innerRef = useRef<HTMLDivElement>(null);
  const faceRef = useRef<HTMLDivElement>(null);
  const indexRef = useRef<SVGSVGElement>(null);
  const cardSlotRefs = useRef<(HTMLDivElement | null)[]>([]);
  const cardBtnRefs = useRef<(HTMLDivElement | null)[]>([]);

  const soundRef = useRef<IntroSoundEngine | null>(null);
  if (!soundRef.current) soundRef.current = new IntroSoundEngine();

  useEffect(() => {
    soundRef.current?.setEnabled(soundEnabled && !document.hidden);
  }, [soundEnabled]);

  const engineRef = useRef({
    mode: 'idle' as 'idle' | 'holding' | 'rollback' | 'sequence',
    phase: 'idle',
    hold: 0,
    holdStartedAt: 0,
    pointerId: null as number | null,
    heldKey: null as string | null,
    countdownDigit: null as number | null,
    lastSoundDigit: null as number | null,
    rotation: 0,
    spinSpeed: IDLE_ANGULAR_SPEED,
    idleTimeSec: 0,
    sequenceElapsedMs: 0,
    ringAngleRad: 0,
    shards: null as Shard[] | null,
    lastFrameAt: null as number | null,
    raf: 0,
    absorbPlayed: false,
    upperCollarPlayed: false,
    cardsPlayed: [false, false, false, false],
    finalLockPlayed: false,
    finished: false,
    vw: typeof window !== 'undefined' ? window.innerWidth : 1280,
    vh: typeof window !== 'undefined' ? window.innerHeight : 800,
    heroRect: computeHeroRect(
      typeof window !== 'undefined' ? window.innerWidth : 1280,
      typeof window !== 'undefined' ? window.innerHeight : 800,
    ),
    targetRect: null as TargetRect | null,
    previousMeasurement: null as LiveDial | null,
    nextMeasurementAt: 0,
    targetStable: false,
    artworkRequested: false,
    waitingSince: null as number | null,
    skipRequested: false,
    escapeOffered: false,
  });

  const propsRef = useRef({ theme, backgroundTheme, primaryHex, secondaryHex, reducedMotion, autoCloseAfterSettleMs, onFinish, waitForLiveDial, alignToLiveDial, homeReady, dialLayout, language, onProgress, soundEnabled });
  useLayoutEffect(() => {
    propsRef.current = { theme, backgroundTheme, primaryHex, secondaryHex, reducedMotion, autoCloseAfterSettleMs, onFinish, waitForLiveDial, alignToLiveDial, homeReady, dialLayout, language, onProgress, soundEnabled };
  }, [theme, backgroundTheme, primaryHex, secondaryHex, reducedMotion, autoCloseAfterSettleMs, onFinish, waitForLiveDial, alignToLiveDial, homeReady, dialLayout, language, onProgress, soundEnabled]);

  useLayoutEffect(() => {
    const st = engineRef.current;
    st.targetStable = false;
    st.previousMeasurement = null;
    st.nextMeasurementAt = 0;
    if (!alignToLiveDial) {
      st.targetRect = null;
      setLiveCards(null);
    }
  }, [alignToLiveDial, dialLayout, language, theme, primaryHex, secondaryHex]);

  useLayoutEffect(() => {
    const node = rootRef.current;
    if (!node) return;
    if (typeof node.showPopover === 'function') {
      node.setAttribute('popover', 'manual');
      try { node.showPopover(); } catch { node.removeAttribute('popover'); }
    }
    if (!nativeSettingsOpen()) node.focus({ preventScroll: true });
    return () => {
      try {
        if (node.matches(':popover-open')) node.hidePopover();
        node.removeAttribute('popover');
      } catch { /* ignore */ }
    };
  }, []);

  const beginExit = useCallback((handoffCards = false) => {
    const st = engineRef.current;
    if (st.finished) return;
    st.finished = true;
    soundRef.current?.stopAllContinuous();
    if (handoffCards && st.targetRect) rootRef.current?.toggleAttribute('data-cards-handed-off', true);
    setExiting(true);
  }, []);

  useEffect(() => {
    if (!exiting) return;
    const timeout = window.setTimeout(() => propsRef.current.onFinish(), reducedMotion ? 0 : 450);
    return () => window.clearTimeout(timeout);
  }, [exiting, reducedMotion]);

  const applyDialFrame = useCallback((elapsedMs: number) => {
    const st = engineRef.current;
    const pose = evaluateDialPose(elapsedMs);
    const { cx: currentCx, cy: currentCy, size: currentSize } = dialRectAt(st.heroRect, st.targetRect, elapsedMs);

    const stage = dialStageRef.current;
    if (stage) {
      stage.style.left = `${currentCx}px`;
      stage.style.top = `${currentCy}px`;
      stage.style.width = `${currentSize}px`;
      stage.style.height = `${currentSize}px`;
    }
    if (scaleRef.current) {
      scaleRef.current.style.opacity = pose.scaleOpacity.toFixed(4);
      scaleRef.current.style.transform = `scale(${pose.scaleScale.toFixed(4)}) rotate(${pose.scaleAngle.toFixed(2)}deg)`;
    }
    if (mountRef.current) {
      mountRef.current.style.opacity = pose.mountOpacity.toFixed(4);
      mountRef.current.style.transform = `scale(${pose.mountScale.toFixed(4)}) rotate(${pose.mountAngle.toFixed(2)}deg)`;
    }
    if (coreRef.current) {
      coreRef.current.style.opacity = pose.coreOpacity.toFixed(4);
      coreRef.current.style.transform = `scale(${pose.coreScale.toFixed(4)})`;
    }

    const holoIdle = Math.max(0, elapsedMs - 1800) / 1000;
    if (outerRef.current) {
      outerRef.current.style.opacity = pose.holoOpacity.toFixed(4);
      outerRef.current.style.transform = `scale(${pose.coreScale.toFixed(4)}) rotate(${(-pose.holoSpinAngle - (holoIdle * 360) / 43).toFixed(2)}deg)`;
    }
    if (middleRef.current) {
      middleRef.current.style.opacity = pose.holoOpacity.toFixed(4);
      middleRef.current.style.transform = `scale(${pose.coreScale.toFixed(4)}) rotate(${(pose.holoSpinAngle * 1.15 + (holoIdle * 360) / 31).toFixed(2)}deg)`;
    }
    if (innerRef.current) {
      innerRef.current.style.opacity = pose.holoOpacity.toFixed(4);
      innerRef.current.style.transform = `scale(${pose.coreScale.toFixed(4)}) rotate(${(-pose.holoSpinAngle * 1.35 - (holoIdle * 360) / 22).toFixed(2)}deg)`;
    }
    if (faceRef.current) {
      faceRef.current.style.opacity = pose.faceOpacity.toFixed(4);
      faceRef.current.style.transform = `scale(${pose.faceScale.toFixed(4)}) rotate(${pose.faceAngle.toFixed(2)}deg)`;
    }
    if (indexRef.current) {
      indexRef.current.style.opacity = pose.indexOpacity.toFixed(4);
      indexRef.current.style.transform = `translateY(${pose.indexShiftY.toFixed(2)}px)`;
    }

    for (let i = 0; i < cardsRef.current.length; i += 1) {
      const slot = cardSlotRefs.current[i];
      const card = cardBtnRefs.current[i];
      const cPose = pose.cards[Math.min(i, pose.cards.length - 1)];
      const spec = cardsRef.current[i];
      const liveCard = spec.layout;
      const bearing = (liveCard?.bearing ?? 45) + pose.faceAngle * 0.35 + cPose.angleOffsetDeg;
      const radius = liveCard ? liveCard.radius * currentSize * cPose.orbitRadiusCqi / 43.4 : currentSize * cPose.orbitRadiusCqi / 100;
      if (slot) {
        slot.style.opacity = cPose.opacity.toFixed(4);
        slot.style.transform = `rotate(${bearing.toFixed(2)}deg) translateX(${radius.toFixed(2)}px)`;
      }
      if (card) {
        if (liveCard) {
          card.style.boxSizing = 'border-box';
          card.style.width = `${(liveCard.width * currentSize).toFixed(2)}px`;
          card.style.height = `${(liveCard.height * currentSize).toFixed(2)}px`;
          for (const [metric, ratio] of Object.entries(spec.sizing ?? {})) {
            card.style.setProperty(metric, `${(ratio * currentSize).toFixed(2)}px`);
          }
        }
        card.style.transform = `translate(-50%, -50%) rotate(${(-bearing).toFixed(2)}deg) scale(${cPose.scale.toFixed(4)})`;
      }
    }
  }, []);

  const paintFrame = useCallback(() => {
    const st = engineRef.current;
    // The feathered veil stays in place so the desktop appears from its edges.
    if (coverRef.current && !st.skipRequested && !propsRef.current.reducedMotion) {
      coverRef.current.style.opacity = (1 - st.hold).toFixed(4);
    }
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;

    // Keep the full-window backing buffer from competing with DSH's startup.
    const dpr = Math.min(2, window.devicePixelRatio || 1, Math.sqrt(2_600_000 / (st.vw * st.vh)));
    const targetW = Math.max(1, Math.round(st.vw * dpr));
    const targetH = Math.max(1, Math.round(st.vh * dpr));
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const { theme: activeTheme, backgroundTheme: activeBackground, primaryHex: accentHex, secondaryHex: secHex } = propsRef.current;
    const { cx: boxCx, cy: boxCy, size: boxSize } = st.mode === 'sequence'
      ? dialRectAt(st.heroRect, st.targetRect, st.sequenceElapsedMs) : st.heroRect;

    const cx = boxCx + (RING_PIVOT.x - 0.5) * boxSize;
    const cy = boxCy + (RING_PIVOT.y - 0.5) * boxSize;
    const dialRadius = boxSize * 0.5;
    // The theme glow shares the current ring pivot, including the handoff glide.
    if (auraRef.current) {
      auraRef.current.style.left = `${cx}px`;
      auraRef.current.style.top = `${cy}px`;
    }

    renderIntroCanvas({
      ctx,
      width: st.vw,
      height: st.vh,
      cx,
      cy,
      dialRadius,
      theme: activeTheme,
      backgroundTheme: activeBackground,
      accentHex,
      secondaryHex: secHex,
      mode: st.mode,
      hold: st.hold,
      rotation: st.rotation,
      idleTimeSec: st.idleTimeSec,
      elapsedMs: st.sequenceElapsedMs,
      ringAngleRad: st.ringAngleRad,
      shards: st.shards,
    });

    if (dialStageRef.current) {
      applyDialFrame(st.sequenceElapsedMs);
    }
    if (progressRef.current) progressRef.current.style.transform = `scaleX(${st.hold})`;
  }, [applyDialFrame]);

  const positionControls = useCallback(() => {
    const { heroRect: { cx, cy, size }, vh } = engineRef.current;
    const pivotX = cx + (RING_PIVOT.x - .5) * size;
    const pivotY = cy + (RING_PIVOT.y - .5) * size;
    if (holdRef.current) {
      const diameter = Math.max(150, size * .74);
      Object.assign(holdRef.current.style, {
        left: `${pivotX}px`, top: `${pivotY}px`, width: `${diameter}px`, height: `${diameter}px`,
      });
    }
    if (hudRef.current) {
      hudRef.current.style.left = `${pivotX}px`;
      hudRef.current.style.top = `${Math.min(vh - 110, pivotY + size * .46)}px`;
    }
  }, []);

  useLayoutEffect(() => {
    positionControls();
    paintFrame();
  }, [paintFrame, positionControls]);

  const startSequence = useCallback((jumpToMs = 0) => {
    const st = engineRef.current;
    if (st.finished || st.mode === 'sequence') return;

    st.mode = 'sequence';
    st.hold = 1;
    st.pointerId = null;
    st.heldKey = null;
    setCountdownDigit(null);
    st.sequenceElapsedMs = jumpToMs;
    st.ringAngleRad = 0;
    st.shards = jumpToMs === 0 ? buildShardsFromPose(st.rotation, 0.49) : null;
    st.absorbPlayed = jumpToMs >= 1560;
    st.upperCollarPlayed = jumpToMs >= 2020;
    st.cardsPlayed = [jumpToMs >= 2560, jumpToMs >= 2655, jumpToMs >= 2750, jumpToMs >= 2845];
    st.finalLockPlayed = jumpToMs >= FINAL_LOCK_MS;

    if (jumpToMs > 0) {
      if (st.finalLockPlayed) rootRef.current?.setAttribute('data-final-lock', '');
      st.artworkRequested = true;
      setShowDial(true);
    }
    const initialPose = evaluateDialPose(jumpToMs);
    st.phase = initialPose.phase;
    setUiPhase(initialPose.phase);
    if (jumpToMs === 0) soundRef.current?.playShatter();
  }, []);

  const beginHold = useCallback(() => {
    const st = engineRef.current;
    if (st.finished || (st.mode !== 'idle' && st.mode !== 'rollback')) return false;
    soundRef.current?.unlock();
    if (propsRef.current.reducedMotion) {
      startSequence(SEQUENCE_TOTAL_MS);
      return false;
    }
    st.mode = 'holding';
    st.phase = 'holding';
    st.holdStartedAt = performance.now() - st.hold * HOLD_DURATION_MS;
    const digit = st.hold < 1 / 3 ? 3 : st.hold < 2 / 3 ? 2 : 1;
    st.countdownDigit = digit;
    st.lastSoundDigit = null;
    setUiPhase('holding');
    setCountdownDigit(digit);
    return true;
  }, [startSequence]);

  const cancelHold = useCallback(() => {
    const st = engineRef.current;
    if (st.mode !== 'holding') return;
    st.pointerId = null;
    st.heldKey = null;
    st.mode = 'rollback';
    st.phase = 'rollback';
    setUiPhase('rollback');
    setCountdownDigit(null);
    soundRef.current?.playRollback();
  }, []);

  const requestSkip = useCallback(() => {
    const st = engineRef.current;
    if ((propsRef.current.homeReady && !propsRef.current.waitForLiveDial) || st.escapeOffered) {
      beginExit();
      return;
    }
    if (st.skipRequested) return;
    st.skipRequested = true;
    soundRef.current?.stopAllContinuous();
    startSequence(SEQUENCE_TOTAL_MS);
  }, [beginExit, startSequence]);

  useEffect(() => {
    const st = engineRef.current;
    const root = rootRef.current;
    if (!root) return;
    const viewport = window.visualViewport;
    let lastViewport = '';
    const resize = () => {
      // DSH may apply a layout zoom to the document. A top-layer 100vw
      // still gets painted at that zoom, so measure in viewport pixels and
      // convert to the portal's own CSS coordinate system before laying out.
      const measuredZoom = (root as HTMLElement & { currentCSSZoom?: number }).currentCSSZoom;
      const inheritedZoom = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('zoom'));
      const zoom = Number.isFinite(measuredZoom) && measuredZoom! > 0 ? measuredZoom! : inheritedZoom > 0 ? inheritedZoom : 1;
      const width = viewport?.width || document.documentElement.clientWidth || window.innerWidth;
      const height = viewport?.height || window.innerHeight;
      const left = (viewport?.offsetLeft ?? 0) / zoom;
      const top = (viewport?.offsetTop ?? 0) / zoom;
      if (width < 1 || height < 1) return;
      const signature = [width, height, left, top, zoom].join('/');
      if (signature === lastViewport) return;
      lastViewport = signature;
      st.vw = width / zoom;
      st.vh = height / zoom;
      root.style.width = st.vw + 'px';
      root.style.height = st.vh + 'px';
      root.style.left = left + 'px';
      root.style.top = top + 'px';
      st.heroRect = computeHeroRect(st.vw, st.vh);
      st.targetStable = false;
      st.previousMeasurement = null;
      st.nextMeasurementAt = 0;
      positionControls();
      paintFrame();
    };

    let lastPaintAt = 0;
    const tick = (now: number) => {
      const dtMs = st.lastFrameAt === null ? 16.67 : Math.min(48, Math.max(0, now - st.lastFrameAt));
      st.lastFrameAt = now;
      const dtSec = dtMs / 1000;
      st.idleTimeSec += dtSec;

      const { reducedMotion, waitForLiveDial, alignToLiveDial, homeReady } = propsRef.current;
      if (st.mode === 'holding') {
        st.hold = clamp((now - st.holdStartedAt) / HOLD_DURATION_MS);
        st.spinSpeed = mix(IDLE_ANGULAR_SPEED, MAX_HOLD_ANGULAR_SPEED, st.hold ** 1.65);
        st.rotation += st.spinSpeed * dtMs;
        soundRef.current?.updateHold(st.hold, true);
        if (reducedMotion) startSequence(SEQUENCE_TOTAL_MS);
        else if (st.hold >= 1) startSequence();
        else {
          const digit = st.hold < 1 / 3 ? 3 : st.hold < 2 / 3 ? 2 : 1;
          if (digit !== st.countdownDigit) {
            st.countdownDigit = digit;
            setCountdownDigit(digit);
          }
          if (digit !== st.lastSoundDigit && soundRef.current?.playCountdownTick(digit)) st.lastSoundDigit = digit;
        }
      } else if (st.mode === 'rollback') {
        st.hold = Math.max(0, st.hold - dtMs / 520);
        st.spinSpeed = mix(IDLE_ANGULAR_SPEED, st.spinSpeed, Math.exp(-dtMs / ROLLBACK_TAU_MS));
        if (!reducedMotion) st.rotation += st.spinSpeed * dtMs;
        if (st.hold === 0 && st.spinSpeed - IDLE_ANGULAR_SPEED < .00004) {
          st.mode = 'idle';
          st.phase = 'idle';
          setUiPhase('idle');
        }
      } else if (st.mode === 'idle') {
        if (!reducedMotion) st.rotation += IDLE_ANGULAR_SPEED * dtMs;
      } else {
        if (!st.artworkRequested && st.sequenceElapsedMs >= 670) {
          st.artworkRequested = true;
          setShowDial(true);
        }
        if (alignToLiveDial && homeReady && (!st.finalLockPlayed || st.skipRequested || reducedMotion) &&
            st.sequenceElapsedMs >= DIAL_SAMPLE_START_MS &&
            !st.targetStable && now >= st.nextMeasurementAt) {
          const live = measureLiveDial();
          const previous = st.previousMeasurement;
          st.targetStable = !!live && !!previous && live.element === previous.element &&
            Math.abs(live.cx - previous.cx) < .5 && Math.abs(live.cy - previous.cy) < .5 &&
            Math.abs(live.size - previous.size) < .5;
          st.previousMeasurement = live;
          st.nextMeasurementAt = live ? now : now + 80;
          if (live && st.targetStable) {
            const bounds = root.getBoundingClientRect();
            const scale = bounds.width ? st.vw / bounds.width : 1;
            st.targetRect = { cx: (live.cx - bounds.left) * scale, cy: (live.cy - bounds.top) * scale,
              size: live.size * scale, matched: true };
            const measuredLayout = { compact: false, showTagline: true, ...propsRef.current.dialLayout,
              cx: live.cx, cy: live.cy, size: live.size };
            setLiveCards(matchDialCards(live.element, measuredLayout, RING_PIVOT, propsRef.current.language));
            root.dataset.aligned = 'true';
          }
        }

        // Start the glide only once we have the actual destination. Both the
        // settings replay and a standalone opening may legitimately have none.
        const prevElapsed = st.sequenceElapsedMs;
        const elapsed = prevElapsed + dtMs;
        const handoffReady = homeReady && (!waitForLiveDial || st.targetStable);
        const waiting = !handoffReady && (st.skipRequested || elapsed >= GLIDE_START_MS);
        if (waiting) {
          if (st.waitingSince === null) {
            st.waitingSince = now;
            setWaitState('waiting');
          } else if (now - st.waitingSince >= FAIL_OPEN_AFTER_MS) {
            beginExit();
            return;
          } else if (!st.escapeOffered && now - st.waitingSince >= RETURN_AFTER_MS) {
            st.escapeOffered = true;
            setWaitState('delayed');
          }
          st.sequenceElapsedMs = Math.max(prevElapsed, Math.min(GLIDE_START_MS, elapsed));
        } else {
          st.sequenceElapsedMs = elapsed;
          if (st.waitingSince !== null) {
            st.waitingSince = null;
            st.escapeOffered = false;
            setWaitState('none');
          }
        }
        const prevPose = evaluateDialPose(prevElapsed);
        const pose = evaluateDialPose(st.sequenceElapsedMs);
        if (!reducedMotion) st.ringAngleRad += pose.ringAngularSpeed * dtSec;

        if (pose.phase !== st.phase) {
          st.phase = pose.phase;
          setUiPhase(pose.phase);
        }

        if (st.sequenceElapsedMs < 1940) {
          soundRef.current?.updateRingMotion(st.ringAngleRad, pose.ringAngularSpeed, pose.ringIntensity);
        }
        if (!st.absorbPlayed && st.sequenceElapsedMs >= 1560) {
          st.absorbPlayed = true;
          soundRef.current?.playAbsorb();
        }
        if (!st.upperCollarPlayed && st.sequenceElapsedMs >= 2020) {
          st.upperCollarPlayed = true;
          soundRef.current?.playUpperCollarEngage();
        }
        if (st.sequenceElapsedMs >= 1820 && st.sequenceElapsedMs <= 3180) {
          const dMount = Math.abs(pose.mountAngle - prevPose.mountAngle);
          const dFace = Math.abs(pose.faceAngle - prevPose.faceAngle);
          soundRef.current?.updateCollarMotion(Math.abs(pose.mountAngle) + Math.abs(pose.faceAngle), (dMount + dFace) / Math.max(0.001, dtSec));
        }
        const cardStarts = [2560, 2655, 2750, 2845];
        for (let i = 0; i < Math.min(cardStarts.length, cardsRef.current.length); i += 1) {
          if (!st.cardsPlayed[i] && st.sequenceElapsedMs >= cardStarts[i]) {
            st.cardsPlayed[i] = true;
            soundRef.current?.playCardReveal(i);
          }
        }
        if (!st.finalLockPlayed && st.sequenceElapsedMs >= FINAL_LOCK_MS) {
          st.finalLockPlayed = true;
          soundRef.current?.playFinalLock();
          root.toggleAttribute('data-final-lock', true);
          if (st.targetRect) root.toggleAttribute('data-cards-handed-off', true);
        }
        propsRef.current.onProgress?.(clamp(st.sequenceElapsedMs / SEQUENCE_TOTAL_MS));
        if (handoffReady && (st.skipRequested || reducedMotion)) {
          st.sequenceElapsedMs = SEQUENCE_TOTAL_MS;
          paintFrame();
          beginExit();
          return;
        }
        const settleMs = st.targetRect ? 240 : propsRef.current.autoCloseAfterSettleMs;
        if (handoffReady && pose.done && st.sequenceElapsedMs >= SEQUENCE_TOTAL_MS + settleMs) beginExit(true);
      }

      if (st.mode !== 'idle' || (!reducedMotion && now - lastPaintAt >= 30)) {
        paintFrame();
        lastPaintAt = now;
      }
      if (!st.finished) st.raf = requestAnimationFrame(tick);
    };

    const onKeyDownGlobal = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !nativeSettingsOpen()) {
        event.preventDefault();
        event.stopPropagation();
        requestSkip();
      }
    };
    const onKeyUp = (event: KeyboardEvent) => {
      if (event.key !== st.heldKey || nativeSettingsOpen()) return;
      event.preventDefault();
      cancelHold();
    };
    const onVisibilityChange = () => {
      soundRef.current?.setEnabled(propsRef.current.soundEnabled && !document.hidden);
      if (document.hidden) {
        cancelHold();
        if (st.raf) cancelAnimationFrame(st.raf);
        st.raf = 0;
        st.lastFrameAt = null;
      } else if (!st.raf && !st.finished) {
        st.raf = requestAnimationFrame(tick);
      }
    };

    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(root);
    const hostZoomObserver = new MutationObserver(resize);
    hostZoomObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['style', 'class'] });
    window.addEventListener('resize', resize);
    viewport?.addEventListener('resize', resize);
    viewport?.addEventListener('scroll', resize);
    if (!document.hidden) st.raf = requestAnimationFrame(tick);
    window.addEventListener('blur', cancelHold);
    window.addEventListener('keydown', onKeyDownGlobal, true);
    window.addEventListener('keyup', onKeyUp);
    document.addEventListener('visibilitychange', onVisibilityChange);

    return () => {
      if (st.raf) cancelAnimationFrame(st.raf);
      observer.disconnect();
      hostZoomObserver.disconnect();
      window.removeEventListener('resize', resize);
      viewport?.removeEventListener('resize', resize);
      viewport?.removeEventListener('scroll', resize);
      window.removeEventListener('blur', cancelHold);
      window.removeEventListener('keydown', onKeyDownGlobal, true);
      window.removeEventListener('keyup', onKeyUp);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      soundRef.current?.dispose();
    };
  }, [beginExit, cancelHold, paintFrame, positionControls, requestSkip, startSequence]);

  useLayoutEffect(() => {
    if (reducedMotion && engineRef.current.mode === 'idle') paintFrame();
  }, [theme, backgroundTheme, primaryHex, secondaryHex, reducedMotion, paintFrame]);

  const dialSvgs = showDial ? getDialSvgs() : null;
  const ledCells = useMemo(() => ledPatternForDigit(countdownDigit), [countdownDigit]);
  const inSequence = uiPhase !== 'idle' && uiPhase !== 'holding' && uiPhase !== 'rollback';
  const reveal = exiting || uiPhase === 'cards' || uiPhase === 'settled' ? 'open' : uiPhase === 'dial' ? 'opening' : 'veiled';
  const [promptZh, promptEn, promptJa] = uiPhase === 'holding' ? ['继续按住 · 展开转盘', 'KEEP HOLDING', '長押しを続けてください']
    : reducedMotion ? ['点击展开机械转盘', 'CLICK TO LAUNCH', 'クリックして起動'] : ['长按启动', 'HOLD TO LAUNCH', '長押しで起動'];
  const beginKeyboardHold = (event: React.KeyboardEvent) => {
    if (event.key !== ' ' && event.key !== 'Enter') return;
    if (reducedMotion && event.currentTarget !== rootRef.current) return;
    event.preventDefault();
    if (!event.repeat && beginHold()) engineRef.current.heldKey = event.key;
  };

  // This is a top-layer popover, not an inert modal. Marking it aria-modal
  // makes Pocket apply its narrow native dialog layout to the full viewport.
  return createPortal(
    <div
      ref={rootRef}
      className="bfi-root"
      data-bfw-intro=""
      data-theme={theme}
      data-background-theme={backgroundTheme}
      data-phase={uiPhase}
      data-assembling={inSequence ? '' : undefined}
      data-reveal={reveal}
      data-exiting={exiting ? 'true' : undefined}
      data-live-dial-handoff={alignToLiveDial ? '' : undefined}
      data-compact={String(dialLayout?.compact ?? (engineRef.current.vw <= 560))}
      data-show-tagline={String(dialLayout?.showTagline ?? false)}
      lang={workshopLanguageTags[language]}
      style={cssVars}
      role="dialog"
      aria-label={text('骨汤工坊开场动画', 'Brothforge Workshop opening animation', '工房のオープニング演出')}
      tabIndex={-1}
      onKeyDown={event => {
        if (event.target === event.currentTarget) beginKeyboardHold(event);
      }}
    >
      <style>{introCss + dialArtworkCss + nativeSettingsPriorityCss}</style>
      <div ref={coverRef} className="bfi-hold-cover" aria-hidden="true" />
      <div className="bfi-veil" aria-hidden="true" />
      <div ref={auraRef} className="bfi-center-aura" aria-hidden="true" />

      <div className="bfi-skip-corner">
        <button
          type="button"
          className="bfi-skip-btn"
          data-bfw-intro-skip=""
          onClick={requestSkip}
          aria-label={waitState === 'delayed' ? text('返回 DSH', 'Return to DSH', 'DSH に戻る') : text('跳过开场动画', 'Skip opening animation', 'オープニングをスキップ')}
        >
          {waitState === 'delayed' ? text('返回 DSH · ESC', 'Return to DSH · ESC', 'DSH に戻る · ESC') : text('跳过 · ESC', 'SKIP · ESC', 'スキップ · ESC')}
        </button>
        {waitState !== 'none' && <span className="bfi-delay" role="status">{text('正在加载首页转盘', 'Loading the home dial', 'ダイヤルを読み込み中')}</span>}
      </div>

      <canvas ref={canvasRef} className="bfi-canvas" aria-hidden="true" />

      {!inSequence && (
        <button
          ref={holdRef}
          type="button"
          className="bfi-hold-zone"
          data-bfw-intro-trigger=""
          aria-label={reducedMotion ? text('展开机械转盘', 'Open the mechanical dial', 'ダイヤルを開く')
            : text('长按二十面体，展开机械转盘', 'Hold the icosahedron to open the mechanical dial', '二十面体を長押ししてダイヤルを開く')}
          onPointerDown={event => {
            if (reducedMotion || event.button !== 0 || !event.isPrimary || !beginHold()) return;
            engineRef.current.pointerId = event.pointerId;
            event.currentTarget.setPointerCapture(event.pointerId);
          }}
          onLostPointerCapture={event => {
            if (event.pointerId === engineRef.current.pointerId) cancelHold();
          }}
          onPointerUp={event => {
            if (event.pointerId === engineRef.current.pointerId) cancelHold();
          }}
          onPointerCancel={event => {
            if (event.pointerId === engineRef.current.pointerId) cancelHold();
          }}
          onKeyDown={beginKeyboardHold}
          onBlur={() => {
            if (engineRef.current.heldKey !== null) cancelHold();
          }}
          onClick={() => {
            if (reducedMotion) beginHold();
          }}
        />
      )}
      <div ref={hudRef} className="bfi-hud" data-hidden={inSequence ? 'true' : undefined} aria-hidden="true">
        <div className="bfi-led-matrix" data-active={countdownDigit !== null ? 'true' : undefined}>
          {ledCells.map((on, idx) => <span key={idx} className="bfi-led-dot" data-on={on ? 'true' : undefined} />)}
        </div>
        <div className="bfi-prompt-copy">
          <span className="bfi-prompt-zh" lang={language === 'ja' ? 'ja' : 'zh-CN'}>{language === 'ja' ? promptJa : promptZh}</span>
          <span className="bfi-prompt-en" lang="en">{promptEn}</span>
        </div>
        <div className="bfi-progress-track">
          <div ref={progressRef} className="bfi-progress-fill" />
        </div>
      </div>
      <span className="bfi-sr-only" role="status">
        {countdownDigit !== null ? text(`长按倒计时 ${countdownDigit}`, `Hold countdown ${countdownDigit}`,
          `長押しカウントダウン ${countdownDigit}`) : ''}
      </span>

      {dialSvgs && <div ref={dialStageRef} className="bfi-dial-stage" aria-hidden="true">
        <div className="bfi-ring-artwork">
          <div ref={scaleRef} className="bfi-ring-vector bfi-ring-pivot bfi-ring-scale" data-ring-part="scale" style={{ opacity: 0 }} dangerouslySetInnerHTML={{ __html: dialSvgs.scale }} />
          <div ref={mountRef} className="bfi-ring-vector bfi-ring-pivot" data-ring-part="mount" style={{ opacity: 0 }} dangerouslySetInnerHTML={{ __html: dialSvgs.mount }} />
          <div
            ref={coreRef}
            className="bfi-ring-core bfs-dial-core"
            style={{ opacity: 0, '--bfs-core-bleed': `url("${coreImageUrl || CORE_MINERAL_URL}")` } as React.CSSProperties}
          >
            <img src={coreImageUrl || CORE_MINERAL_URL} alt="" draggable={false} />
          </div>
          <div ref={outerRef} className="bfi-ring-vector bfi-ring-pivot" data-ring-part="outer" style={{ opacity: 0 }} dangerouslySetInnerHTML={{ __html: dialSvgs.outer }} />
          <div ref={middleRef} className="bfi-ring-vector bfi-ring-pivot" data-ring-part="middle" style={{ opacity: 0 }} dangerouslySetInnerHTML={{ __html: dialSvgs.middle }} />
          <div ref={innerRef} className="bfi-ring-vector bfi-ring-pivot" data-ring-part="inner" style={{ opacity: 0 }} dangerouslySetInnerHTML={{ __html: dialSvgs.inner }} />
          <div ref={faceRef} className="bfi-ring-vector bfi-ring-pivot" data-ring-part="face" style={{ opacity: 0 }} dangerouslySetInnerHTML={{ __html: dialSvgs.face }} />
        </div>

        <svg ref={indexRef} className="bfi-ring-index" viewBox="0 0 144 24" style={{ opacity: 0 }}>
          {ALIGNMENT_TICKS.map((tick, idx) => (
            <line key={idx} x1={tick.x1} y1={tick.y1} x2={tick.x2} y2={tick.y2}
              data-major={tick.major ? 'true' : undefined} data-center={tick.center ? 'true' : undefined} />
          ))}
        </svg>

        <div className="bfi-ring-entries">
          {cards.map((card, index) => (
            <div key={card.id} ref={el => { cardSlotRefs.current[index] = el; }} className="bfi-ring-slot" style={{ opacity: 0 }}>
              <div ref={el => { cardBtnRefs.current[index] = el; }} className="bfi-ring-entry" data-entry={card.id}
                data-live-card={card.presentation?.['--bfi-live-fill'] ? '' : undefined}
                data-register={String(card.registerVisible ?? true)} style={card.presentation as React.CSSProperties}>
                <svg className="bfi-entry-surface" viewBox="0 0 180 102" preserveAspectRatio="none">
                  <path d={card.outline} vectorEffect="non-scaling-stroke" />
                </svg>
                <span className="bfi-entry-tools">
                  <svg className="bfi-entry-icon" viewBox="0 0 24 24">
                    {card.iconPaths.map(d => <path key={d} d={d} />)}
                  </svg>
                  <svg className="bfi-entry-etch" viewBox="0 0 22 10">
                    <path className="bfi-etch-marks" d="M3 8l3-6m2 6 3-6m2 6 3-6m2 6 3-6" />
                    <g className="bfi-etch-register">
                      <path d="M2.5 6.4h3.4m2 0h1.1m1.65 0H12.25" vectorEffect="non-scaling-stroke" />
                      <circle cx="15.7" cy="6.4" r="2.15" vectorEffect="non-scaling-stroke" />
                    </g>
                  </svg>
                </span>
                <strong className="bfi-entry-title">{card.title}</strong>
                <span className="bfi-entry-foot" data-visible={String(card.layout?.detailVisible ?? !(dialLayout?.compact ?? engineRef.current.vw <= 560))}>
                  <span>{card.detail}</span>
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
                    <path d="m9 18 6-6-6-6" />
                  </svg>
                </span>
              </div>
            </div>
          ))}
        </div>
      </div>}
    </div>,
    document.documentElement,
  );
}
