// Icosahedron 3D projection, 140-shard barycentric fracture, spiral-converging
// accelerating ring, centripetal core intake, and timeline evaluator for the
// standalone DSH Brothforge Workshop opening plugin.

const TAU = Math.PI * 2;
const PHI = (1 + Math.sqrt(5)) / 2;

const RAW_VERTICES: readonly [number, number, number][] = [
  [-1, PHI, 0], [1, PHI, 0], [-1, -PHI, 0], [1, -PHI, 0],
  [0, -1, PHI], [0, 1, PHI], [0, -1, -PHI], [0, 1, -PHI],
  [PHI, 0, -1], [PHI, 0, 1], [-PHI, 0, -1], [-PHI, 0, 1],
];

const RAW_FACES: readonly [number, number, number][] = [
  [0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11],
  [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8],
  [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9],
  [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1],
];

const CAMERA_DISTANCE = 4.65;
const KEY_LIGHT: readonly [number, number, number] = [-0.38, 0.68, 0.63];
const RIM_LIGHT: readonly [number, number, number] = [0.64, -0.44, 0.63];
const SUBDIVISIONS_PER_FACE = 7; // 20 * 7 = 140 shards

export const HOLD_DURATION_MS = 2100;
export const IDLE_ANGULAR_SPEED = 0.00024; // rad/ms
export const MAX_HOLD_ANGULAR_SPEED = 0.0145; // rad/ms
export const ROLLBACK_TAU_MS = 380;
export const FINAL_LOCK_MS = 3220;
export const SEQUENCE_TOTAL_MS = 3520;

export const LED_COLUMNS = 5;
export const LED_ROWS = 7;

const LED_DIGITS: Record<number, readonly string[]> = {
  1: ['00100', '01100', '00100', '00100', '00100', '00100', '01110'],
  2: ['11110', '00001', '00001', '11110', '10000', '10000', '11111'],
  3: ['11110', '00001', '00001', '01110', '00001', '00001', '11110'],
};

export function ledPatternForDigit(digit: number | null): boolean[] {
  const rows = digit ? LED_DIGITS[digit] : undefined;
  if (!rows) return Array<boolean>(LED_COLUMNS * LED_ROWS).fill(false);
  return rows.flatMap((row) => [...row].map((cell) => cell === '1'));
}

export const clamp = (value: number, min = 0, max = 1) => Math.min(max, Math.max(min, value));
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;
export const smoothstep = (t: number) => {
  const x = clamp(t);
  return x * x * (3 - 2 * x);
};
export const easeOutCubic = (t: number) => 1 - (1 - clamp(t)) ** 3;
export const easeOutQuart = (t: number) => 1 - (1 - clamp(t)) ** 4;
export const easeInCubic = (t: number) => clamp(t) ** 3;
export const easeInOutCubic = (t: number) => {
  const x = clamp(t);
  return x < 0.5 ? 4 * x * x * x : 1 - ((-2 * x + 2) ** 3) / 2;
};

function sub(a: readonly number[], b: readonly number[]): [number, number, number] {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}
function dot(a: readonly number[], b: readonly number[]) {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}
function cross(a: readonly number[], b: readonly number[]): [number, number, number] {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
}
function normalize(v: readonly number[]): [number, number, number] {
  const len = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / len, v[1] / len, v[2] / len];
}

const UNIT_VERTICES: readonly [number, number, number][] = RAW_VERTICES.map(normalize);
const ORIENTED_FACES: readonly [number, number, number][] = RAW_FACES.map((face) => {
  const a = UNIT_VERTICES[face[0]];
  const b = UNIT_VERTICES[face[1]];
  const c = UNIT_VERTICES[face[2]];
  const n = cross(sub(b, a), sub(c, a));
  const center: [number, number, number] = [
    (a[0] + b[0] + c[0]) / 3,
    (a[1] + b[1] + c[1]) / 3,
    (a[2] + b[2] + c[2]) / 3,
  ];
  return dot(n, center) > 0 ? face : [face[0], face[2], face[1]];
});

function rotate3d(v: readonly [number, number, number], angleX: number, angleY: number, roll = 0): [number, number, number] {
  const cosX = Math.cos(angleX), sinX = Math.sin(angleX);
  const cosY = Math.cos(angleY), sinY = Math.sin(angleY);
  const ay0 = v[0];
  const ay1 = v[1] * cosX - v[2] * sinX;
  const ay2 = v[1] * sinX + v[2] * cosX;
  const bx0 = ay0 * cosY + ay2 * sinY;
  const bx1 = ay1;
  const bx2 = -ay0 * sinY + ay2 * cosY;
  const cosR = Math.cos(roll), sinR = Math.sin(roll);
  return [
    bx0 * cosR - bx1 * sinR,
    bx0 * sinR + bx1 * cosR,
    bx2,
  ];
}

// Official faceOnAngles(mesh, 0) from Brothforge Home icosahedron.mjs
const FACE0_ANGLES = (() => {
  const face = ORIENTED_FACES[0];
  const a = UNIT_VERTICES[face[0]];
  const b = UNIT_VERTICES[face[1]];
  const c = UNIT_VERTICES[face[2]];
  const n = normalize(cross(sub(b, a), sub(c, a)));
  const angleX = Math.atan2(n[1], n[2]);
  const rotatedZ = n[1] * Math.sin(angleX) + n[2] * Math.cos(angleX);
  const angleY = Math.atan2(-n[0], rotatedZ);
  const [alignedX, alignedY] = rotate3d(a, angleX, angleY, 0);
  const roll = Math.PI / 2 - Math.atan2(alignedY, alignedX);
  return { angleX, angleY, roll };
})();

function perimeterBarycentric(parameter: number, allocation: number): [number, number, number] {
  if (parameter >= 1) return [1, 0, 0];
  const e1 = Math.ceil(allocation / 3);
  const e2 = Math.ceil((allocation - e1) / 2);
  const e3 = allocation - e1 - e2;
  const interval = (((parameter % 1) + 1) % 1) * allocation;
  if (interval <= e1) {
    const local = interval / e1;
    return [1 - local, local, 0];
  }
  if (interval <= e1 + e2) {
    const local = (interval - e1) / e2;
    return [0, 1 - local, local];
  }
  const local = (interval - e1 - e2) / e3;
  return [local, 0, 1 - local];
}

function applyBarycentric(
  pts: readonly [{ x: number; y: number }, { x: number; y: number }, { x: number; y: number }],
  b: readonly [number, number, number],
) {
  return {
    x: pts[0].x * b[0] + pts[1].x * b[1] + pts[2].x * b[2],
    y: pts[0].y * b[0] + pts[1].y * b[1] + pts[2].y * b[2],
  };
}

function hash01(seed: number) {
  let x = (seed * 374761393 + 668265263) >>> 0;
  x = Math.imul(x ^ (x >>> 13), 1274126177) >>> 0;
  return ((x ^ (x >>> 16)) >>> 0) / 4294967295;
}

export function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.trim().replace(/^#/, '');
  if (/^[0-9a-f]{6}$/i.test(clean)) {
    return [
      parseInt(clean.slice(0, 2), 16),
      parseInt(clean.slice(2, 4), 16),
      parseInt(clean.slice(4, 6), 16),
    ];
  }
  return [191, 245, 92];
}

// Official Brothforge Home stage4cSourceFaceFill + neutralRgb luminance formula
function officialFacetGray(normalZ: number, depth: number, frontFacing: boolean): number {
  const facing = clamp((normalZ + 1) / 2);
  const depthNorm = clamp((depth + 1) / 2);
  const level = Math.round(clamp(18 + facing * 46 + depthNorm * 14 + (frontFacing ? 8 : 0), 18, 86));
  return Math.round((level - 5) * 0.2126 + level * 0.7152 + (level + 2) * 0.0722);
}

export interface ProjectedFace {
  faceIndex: number;
  points: [{ x: number; y: number; z: number }, { x: number; y: number; z: number }, { x: number; y: number; z: number }];
  depth: number;
  normalZ: number;
  diffuse: number;
  rim: number;
  specular: number;
  officialGray: number;
  frontFacing: boolean;
}

// Projects all 20 faces in exact official topology order (face-00..face-19) starting from FACE0_ANGLES
export function projectIcosahedron(rotation: number, tiltOffset = 0): ProjectedFace[] {
  const angleX = FACE0_ANGLES.angleX + Math.sin(rotation * 0.42) * 0.085 + tiltOffset;
  const angleY = FACE0_ANGLES.angleY + rotation;
  const roll = FACE0_ANGLES.roll;

  const rotated = UNIT_VERTICES.map((v) => rotate3d(v, angleX, angleY, roll));

  return ORIENTED_FACES.map((indices, faceIndex): ProjectedFace => {
    const a = rotated[indices[0]];
    const b = rotated[indices[1]];
    const c = rotated[indices[2]];
    const n = normalize(cross(sub(b, a), sub(c, a)));
    const center: [number, number, number] = [
      (a[0] + b[0] + c[0]) / 3,
      (a[1] + b[1] + c[1]) / 3,
      (a[2] + b[2] + c[2]) / 3,
    ];
    const diffuse = Math.max(0, dot(n, KEY_LIGHT));
    const rim = Math.max(0, dot(n, RIM_LIGHT));
    const specular = Math.pow(Math.max(0, n[2] * 0.89 + n[1] * 0.34 - n[0] * 0.29), 14);
    const frontFacing = n[2] > 0;
    const project = ([x, y, z]: [number, number, number]) => {
      const p = 4.8 / (4.8 - z);
      return { x: x * p, y: -y * p, z };
    };
    return {
      faceIndex,
      points: [project(a), project(b), project(c)],
      depth: center[2],
      normalZ: n[2],
      diffuse,
      rim,
      specular,
      officialGray: officialFacetGray(n[2], center[2], frontFacing),
      frontFacing,
    };
  });
}

export interface Shard {
  id: number;
  frontFacing: boolean;
  // Unit-space local triangle vertices centered on origin (x, y)
  originX: number;
  originY: number;
  localVerts: [{ x: number; y: number }, { x: number; y: number }, { x: number; y: number }];
  // Shatter outward trajectory (unit scale relative to dial radius)
  burstAngle: number;
  burstRadius: number;
  burstSpinSpeed: number;
  tumbleRate: number;
  tumblePhase: number;
  // Ordered ring slot
  ringSlotAngle: number;
  ringLayerOffset: number; // subtle +/- band width in ring
  ringBladeLength: number;
  ringBladeWidth: number;
  convergeStagger: number;
  absorbStagger: number;
  // Material identity
  diffuse: number;
  specular: number;
  officialGray: number;
  ceramicRatio: number; // 0 = obsidian dark, 1 = ceramic ivory
  accentEdge: boolean;
}

export function buildShardsFromPose(rotation: number, icoRadiusRatio: number): Shard[] {
  const faces = projectIcosahedron(rotation);
  const raw: Omit<Shard, 'ringSlotAngle'>[] = [];
  let id = 0;

  for (const face of faces) {
    for (let k = 0; k < SUBDIVISIONS_PER_FACE; k += 1) {
      const p0 = applyBarycentric(face.points, [1 / 3, 1 / 3, 1 / 3]);
      const p1 = applyBarycentric(face.points, perimeterBarycentric(k / SUBDIVISIONS_PER_FACE, SUBDIVISIONS_PER_FACE));
      const p2 = applyBarycentric(face.points, perimeterBarycentric((k + 1) / SUBDIVISIONS_PER_FACE, SUBDIVISIONS_PER_FACE));

      // Scale from icosahedron unit coords into dial-radius normalized coords
      const s = icoRadiusRatio;
      const ox = ((p0.x + p1.x + p2.x) / 3) * s;
      const oy = ((p0.y + p1.y + p2.y) / 3) * s;
      const v0 = { x: p0.x * s - ox, y: p0.y * s - oy };
      const v1 = { x: p1.x * s - ox, y: p1.y * s - oy };
      const v2 = { x: p2.x * s - ox, y: p2.y * s - oy };

      const r1 = hash01(id * 17 + 3);
      const r2 = hash01(id * 31 + 11);
      const r3 = hash01(id * 47 + 29);
      const baseAngle = Math.atan2(oy, ox) + (r1 - 0.5) * 0.44;
      const shell = id % 3;
      const burstRadius = (shell === 0 ? 1.24 : shell === 1 ? 1.52 : 1.78) + (r2 - 0.5) * 0.22;

      raw.push({
        id,
        frontFacing: face.frontFacing,
        originX: ox,
        originY: oy,
        localVerts: [v0, v1, v2],
        burstAngle: baseAngle,
        burstRadius,
        burstSpinSpeed: (r2 > 0.5 ? 1 : -1) * (2.6 + r3 * 5.2),
        tumbleRate: 3.0 + r1 * 5.5,
        tumblePhase: r3 * TAU,
        ringLayerOffset: (shell - 1) * 0.042 + (r3 - 0.5) * 0.02,
        ringBladeLength: 0.068 + r1 * 0.036,
        ringBladeWidth: 0.022 + r2 * 0.014,
        convergeStagger: shell * 0.055 + r1 * 0.06,
        absorbStagger: (2 - shell) * 0.045 + r2 * 0.05,
        diffuse: face.diffuse,
        specular: face.specular,
        officialGray: face.officialGray,
        ceramicRatio: (id % 5 === 0 || face.diffuse > 0.56) ? 0.85 : 0.12,
        accentEdge: id % 7 === 0,
      });
      id += 1;
    }
  }

  // Sort by burstAngle so every shard sweeps smoothly into its nearest ring slot without tangling
  const sortedIndices = raw
    .map((shard, index) => ({ index, angle: shard.burstAngle }))
    .sort((a, b) => a.angle - b.angle);

  const shards: Shard[] = new Array(raw.length);
  const total = sortedIndices.length;
  for (let rank = 0; rank < total; rank += 1) {
    const { index } = sortedIndices[rank];
    shards[index] = {
      ...raw[index],
      ringSlotAngle: (rank / total) * TAU - Math.PI,
    };
  }
  return shards;
}

export interface DialPose {
  phase: 'shatter' | 'converge' | 'absorb' | 'dial' | 'cards' | 'settled';
  ringAngularSpeed: number; // rad/s (for audio synchronization)
  ringRadiusRatio: number;
  ringIntensity: number; // 0..1 visibility of accelerating ring
  absorbProgress: number; // 0..1
  coreOpacity: number;
  coreScale: number;
  holoOpacity: number;
  holoSpinAngle: number; // deg
  scaleOpacity: number;
  scaleScale: number;
  scaleAngle: number; // deg
  mountOpacity: number;
  mountScale: number;
  mountAngle: number; // deg (counter-clockwise: negative -> 0)
  faceOpacity: number;
  faceScale: number;
  faceAngle: number; // deg (clockwise: positive -> 0)
  indexOpacity: number;
  indexShiftY: number; // px
  cards: readonly {
    opacity: number;
    scale: number;
    orbitRadiusCqi: number;
    angleOffsetDeg: number;
  }[];
  lockPulse: number; // 0..1 at final lock
  done: boolean;
}

// Variable-speed ring angular velocity curve (rad/s):
// 0..340ms: shatter momentum carries & breathes briefly at outer apex
// 340..1580ms: converges inward and accelerates exponentially into a blazing ring
// 1580..1980ms: tight centripetal whip as shards pull into the core
export function sampleRingAngularSpeed(elapsedMs: number): number {
  if (elapsedMs <= 0) return 4.2;
  if (elapsedMs < 360) {
    const u = elapsedMs / 360;
    return mix(4.6, 2.15, smoothstep(u));
  }
  if (elapsedMs < 1580) {
    const u = (elapsedMs - 360) / 1220;
    // Accelerates nonlinearly ("变速排一个越转越快的圆环"): slow catch -> crisp mid-ramp -> turbine surge
    return 2.15 + 4.4 * Math.pow(u, 1.55) + 14.2 * Math.pow(u, 3.1);
  }
  if (elapsedMs < 1980) {
    const u = (elapsedMs - 1580) / 400;
    return 20.75 + 6.5 * smoothstep(u);
  }
  const u = clamp((elapsedMs - 1980) / 420);
  return mix(27.25, 0, easeOutCubic(u));
}

export function evaluateDialPose(elapsedMs: number): DialPose {
  const t = Math.max(0, elapsedMs);
  const ringAngularSpeed = sampleRingAngularSpeed(t);

  const phase: DialPose['phase'] =
    t < 420 ? 'shatter'
      : t < 1560 ? 'converge'
        : t < 1920 ? 'absorb'
          : t < 2560 ? 'dial'
            : t < 3320 ? 'cards'
              : 'settled';

  const ringIntensity = smoothstep((t - 420) / 460) * (1 - smoothstep((t - 1820) / 170));
  const absorbProgress = clamp((t - 1540) / 420);

  // Average ring radius ratio for telemetry & intake halo
  const convergeR = mix(1.52, 0.855, easeInOutCubic((t - 380) / 960));
  const ringRadiusRatio = t < 1540
    ? convergeR
    : mix(0.855, 0.08, easeInCubic(absorbProgress));

  // Core & holographic reticles awaken right as the ring is absorbed into the center
  const coreU = clamp((t - 1720) / 520);
  const coreOpacity = smoothstep(coreU * 1.15);
  const coreScale = mix(0.56, 1, easeOutQuart(coreU));

  const holoU = clamp((t - 1780) / 760);
  const holoOpacity = smoothstep((t - 1780) / 360);
  const holoSpinAngle = (1 - easeOutQuart(holoU)) * 130;

  // Outer compass scale.svg expands delicately around the collars
  const scaleU = clamp((t - 1900) / 740);
  const scaleOpacity = smoothstep((t - 1900) / 440);
  const scaleScale = mix(0.88, 1, easeOutCubic(scaleU));
  const scaleAngle = -(1 - easeOutQuart(scaleU)) * 34;

  // Lower obsidian collar (mount.svg) rotates out counter-clockwise (-215° -> 0°)
  const mountU = clamp((t - 1800) / 960);
  const mountEase = 1 - Math.pow(1 - mountU, 3.35);
  const mountSettle = mountU > 0.72 ? Math.sin(((mountU - 0.72) / 0.28) * Math.PI) * 0.9 * (1 - mountU) : 0;
  const mountOpacity = smoothstep((t - 1800) / 280);
  const mountScale = mix(0.76, 1, easeOutQuart(clamp((t - 1800) / 680)));
  const mountAngle = -(1 - mountEase) * 215 + mountSettle;

  // Upper ceramic collar (face.svg) follows ~220ms later, rotating out clockwise (+195° -> 0°)
  const faceU = clamp((t - 2020) / 1020);
  const faceEase = 1 - Math.pow(1 - faceU, 3.3);
  const faceSettle = faceU > 0.74 ? -Math.sin(((faceU - 0.74) / 0.26) * Math.PI) * 0.85 * (1 - faceU) : 0;
  const faceOpacity = smoothstep((t - 2020) / 280);
  const faceScale = mix(0.82, 1, easeOutQuart(clamp((t - 2020) / 700)));
  const faceAngle = (1 - faceEase) * 195 + faceSettle;

  // Top vernier alignment scale
  const indexU = clamp((t - 2340) / 440);
  const indexOpacity = smoothstep(indexU);
  const indexShiftY = mix(8, 0, easeOutCubic(indexU));

  // Four chamfered cards unfurl in clockwise order right as the twin collars decelerate!
  // Order: tasks (-135°), ledger (-45°), governance (+45°), chat (+135°)
  const cardStarts = [2560, 2655, 2750, 2845];
  const cardDur = 440;
  const cards = cardStarts.map((start) => {
    const cu = clamp((t - start) / cardDur);
    const ce = easeOutQuart(cu);
    return {
      opacity: smoothstep(cu * 1.35),
      scale: mix(0.82, 1, ce),
      orbitRadiusCqi: mix(34.5, 43.4, ce),
      angleOffsetDeg: (1 - ce) * 18,
    };
  });

  const lockU = clamp((t - FINAL_LOCK_MS) / 300);
  const lockPulse = lockU > 0 && lockU < 1 ? Math.sin(lockU * Math.PI) : 0;

  return {
    phase,
    ringAngularSpeed,
    ringRadiusRatio,
    ringIntensity,
    absorbProgress,
    coreOpacity,
    coreScale,
    holoOpacity,
    holoSpinAngle,
    scaleOpacity,
    scaleScale,
    scaleAngle,
    mountOpacity,
    mountScale,
    mountAngle,
    faceOpacity,
    faceScale,
    faceAngle,
    indexOpacity,
    indexShiftY,
    cards,
    lockPulse,
    done: t >= SEQUENCE_TOTAL_MS,
  };
}

export interface CanvasRenderParams {
  ctx: CanvasRenderingContext2D;
  width: number;
  height: number;
  cx: number;
  cy: number;
  dialRadius: number;
  theme: 'light' | 'dark';
  backgroundTheme: 'light' | 'dark';
  accentHex: string;
  secondaryHex: string;
  mode: 'idle' | 'holding' | 'rollback' | 'sequence';
  hold: number;
  rotation: number;
  idleTimeSec: number;
  elapsedMs: number;
  ringAngleRad: number;
  shards: Shard[] | null;
}

export function renderIntroCanvas(params: CanvasRenderParams) {
  const {
    ctx, width, height, cx, cy, dialRadius, theme, backgroundTheme, accentHex,
    secondaryHex, mode, hold, rotation, idleTimeSec, elapsedMs, ringAngleRad, shards,
  } = params;

  ctx.clearRect(0, 0, width, height);
  const accent = hexToRgb(accentHex);
  const dark = theme === 'dark';
  const icoRadius = dialRadius * 0.49;

  // --- PRE-FRACTURE: 20-hedron + precision calibration reticle ---
  if (mode !== 'sequence') {
    const tremor = mode === 'holding' && hold > 0.65
      ? (hold - 0.65) * 2.8 * Math.sin(idleTimeSec * 72)
      : 0;
    const bobY = mode === 'idle' ? Math.sin(idleTimeSec * 1.45) * 3.2 : 0;
    const scalePulse = mode === 'holding' ? 1 - 0.055 * smoothstep(hold) + 0.025 * Math.pow(hold, 4) : 1;
    const drawCx = cx + tremor;
    const drawCy = cy + bobY;
    const drawR = icoRadius * scalePulse;

    // Subtle matte studio drop shadow under the suspended polyhedron
    const shadowGrad = ctx.createRadialGradient(drawCx, drawCy + icoRadius * 1.24, 2, drawCx, drawCy + icoRadius * 1.24, icoRadius * 0.92);
    shadowGrad.addColorStop(0, dark ? 'rgba(0,0,0,0.42)' : 'rgba(20,26,28,0.22)');
    shadowGrad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.save();
    ctx.translate(drawCx, drawCy + icoRadius * 1.24);
    ctx.scale(1, 0.22);
    ctx.translate(-drawCx, -(drawCy + icoRadius * 1.24));
    ctx.fillStyle = shadowGrad;
    ctx.beginPath();
    ctx.arc(drawCx, drawCy + icoRadius * 1.24, icoRadius * 0.92, 0, TAU);
    ctx.fill();
    ctx.restore();

    // Precision outer calibration compass ring (foreshadows scale.svg)
    const reticleR = dialRadius * 0.855;
    const darkBackground = backgroundTheme === 'dark';
    ctx.save();
    ctx.translate(cx, cy);

    // Subtle dashed outer ring
    ctx.save();
    ctx.rotate(idleTimeSec * 0.045 + hold * 0.55);
    ctx.strokeStyle = darkBackground ? 'rgba(218,224,220,0.16)' : 'rgba(42,50,52,0.34)';
    ctx.lineWidth = 1;
    ctx.setLineDash([42, 14, 6, 8]);
    ctx.beginPath();
    ctx.arc(0, 0, reticleR, 0, TAU);
    ctx.stroke();
    ctx.setLineDash([]);

    // 48 machined compass ticks
    for (let i = 0; i < 48; i += 1) {
      const a = (i / 48) * TAU;
      const major = i % 6 === 0;
      const r0 = reticleR + (major ? 4 : 5);
      const r1 = reticleR + (major ? 12 : 8.5);
      ctx.strokeStyle = major
        ? (darkBackground ? 'rgba(235,240,234,0.34)' : 'rgba(26,33,35,0.48)')
        : (darkBackground ? 'rgba(210,216,212,0.15)' : 'rgba(42,50,52,0.28)');
      ctx.lineWidth = major ? 1.15 : 0.75;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * r0, Math.sin(a) * r0);
      ctx.lineTo(Math.cos(a) * r1, Math.sin(a) * r1);
      ctx.stroke();
    }
    ctx.restore();

    // Inner charge guide ring + active progress arc
    const gaugeR = dialRadius * 0.74;
    ctx.strokeStyle = darkBackground ? 'rgba(255,255,255,0.09)' : 'rgba(20,26,28,0.25)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(0, 0, gaugeR, 0, TAU);
    ctx.stroke();

    if (hold > 0.004) {
      // Soft halo under active progress arc
      ctx.strokeStyle = `rgba(${accent[0]},${accent[1]},${accent[2]},${dark ? 0.34 : 0.28})`;
      ctx.lineWidth = 5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(0, 0, gaugeR, -Math.PI / 2, -Math.PI / 2 + TAU * hold);
      ctx.stroke();

      // Crisp precision arc
      ctx.strokeStyle = dark
        ? `rgb(${accent[0]},${accent[1]},${accent[2]})`
        : `rgb(${Math.round(mix(accent[0], 34, 0.28))},${Math.round(mix(accent[1], 46, 0.28))},${Math.round(mix(accent[2], 24, 0.28))})`;
      ctx.lineWidth = 1.9;
      ctx.beginPath();
      ctx.arc(0, 0, gaugeR, -Math.PI / 2, -Math.PI / 2 + TAU * hold);
      ctx.stroke();

      // Leading bright head dot
      const headAngle = -Math.PI / 2 + TAU * hold;
      ctx.fillStyle = `rgb(${accent[0]},${accent[1]},${accent[2]})`;
      ctx.beginPath();
      ctx.arc(Math.cos(headAngle) * gaugeR, Math.sin(headAngle) * gaugeR, 3.2, 0, TAU);
      ctx.fill();
    }
    ctx.restore();

    // Draw all 20 faces in exact official topology order (face-00..face-19) with 100% opaque
    // stage4cSourceFaceFill + neutralRgb obsidian shading — exact pixel-level match to Brothforge Home!
    const faces = projectIcosahedron(rotation, mode === 'holding' ? hold * 0.14 : 0);
    ctx.save();
    ctx.globalAlpha = 1;
    ctx.lineJoin = 'round';

    for (const face of faces) {
      const pts = face.points.map((p) => ({
        x: drawCx + p.x * drawR,
        y: drawCy + p.y * drawR,
      }));

      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      ctx.lineTo(pts[1].x, pts[1].y);
      ctx.lineTo(pts[2].x, pts[2].y);
      ctx.closePath();

      const g = face.officialGray;
      const fill = `rgb(${g},${g},${g})`;
      ctx.fillStyle = fill;
      ctx.fill();
    }
    ctx.restore();
    return;
  }

  // --- POST-FRACTURE SEQUENCE (SHATTER -> CONVERGE ACCELERATING RING -> ABSORB INTO CORE) ---
  if (!shards) return;
  const intakeAccent = hexToRgb(secondaryHex);

  // Brief crisp fracture shockwave hairline right at rupture
  if (elapsedMs < 560) {
    const waveU = elapsedMs / 560;
    const waveR = mix(icoRadius * 0.92, dialRadius * 1.48, easeOutQuart(waveU));
    const waveAlpha = (1 - waveU) * (1 - waveU) * 0.55;
    ctx.save();
    ctx.strokeStyle = `rgba(${accent[0]},${accent[1]},${accent[2]},${waveAlpha})`;
    ctx.lineWidth = mix(2.2, 0.5, waveU);
    ctx.beginPath();
    ctx.arc(cx, cy, waveR, 0, TAU);
    ctx.stroke();
    ctx.restore();
  }

  // Accelerating ring motion-streak halo ("越转越快的圆环" kinetic blur trails + machined race guides)
  const pose = evaluateDialPose(elapsedMs);
  const speedNorm = clamp((pose.ringAngularSpeed - 3.5) / 18);
  if (pose.ringIntensity > 0.01 && speedNorm > 0.04) {
    const streakR = pose.ringRadiusRatio * dialRadius;
    const arcCount = 20;
    ctx.save();
    ctx.translate(cx, cy);

    // Subtle concentric machined bearing-race guide rings framing the accelerating shard band
    const raceAlpha = pose.ringIntensity * speedNorm * 0.28;
    ctx.strokeStyle = dark ? `rgba(224,230,226,${raceAlpha})` : `rgba(26,34,35,${raceAlpha})`;
    ctx.lineWidth = 0.75;
    ctx.beginPath();
    ctx.arc(0, 0, Math.max(4, streakR + dialRadius * 0.068), 0, TAU);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, 0, Math.max(4, streakR - dialRadius * 0.068), 0, TAU);
    ctx.stroke();

    ctx.rotate(ringAngleRad);
    for (let i = 0; i < arcCount; i += 1) {
      const a0 = (i / arcCount) * TAU;
      const span = (0.16 + speedNorm * 0.48) * (i % 2 === 0 ? 1 : 0.68);
      const rOff = ((i % 3) - 1) * dialRadius * 0.036;
      const isAccent = i % 3 === 0;
      const alpha = pose.ringIntensity * speedNorm * (isAccent ? 0.56 : 0.34);
      ctx.strokeStyle = isAccent
        ? `rgba(${accent[0]},${accent[1]},${accent[2]},${alpha})`
        : (dark ? `rgba(240,244,238,${alpha})` : `rgba(28,35,36,${alpha})`);
      ctx.lineWidth = isAccent ? 1.55 : 1.05;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(0, 0, Math.max(4, streakR + rOff), a0 - span, a0);
      ctx.stroke();
    }
    ctx.restore();
  }

  // Centripetal radial intake streaks pulling into the core during absorption
  if (elapsedMs >= 1560 && elapsedMs <= 1980) {
    const intakeU = (elapsedMs - 1560) / 420;
    const intakeBell = Math.sin(intakeU * Math.PI);
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(ringAngleRad * 0.45);
    const rays = 24;
    for (let i = 0; i < rays; i += 1) {
      const a = (i / rays) * TAU;
      const outerR = mix(dialRadius * 0.92, dialRadius * 0.42, easeInCubic(intakeU));
      const innerR = Math.max(dialRadius * 0.24, outerR - dialRadius * (0.14 + (i % 3) * 0.04));
      const isAccent = i % 4 === 0;
      const alpha = intakeBell * (isAccent ? 0.48 : 0.24);
      ctx.strokeStyle = isAccent
        ? `rgba(${intakeAccent[0]},${intakeAccent[1]},${intakeAccent[2]},${alpha})`
        : (dark ? `rgba(236,240,234,${alpha})` : `rgba(24,30,32,${alpha})`);
      ctx.lineWidth = isAccent ? 1.25 : 0.8;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * outerR, Math.sin(a) * outerR);
      ctx.lineTo(Math.cos(a) * innerR, Math.sin(a) * innerR);
      ctx.stroke();
    }
    ctx.restore();
  }

  // Draw all 140 shards through Shatter -> Spiral Converge -> Accelerating Ring -> Centripetal Absorption
  if (elapsedMs < 2040) {
    const ringTargetBase = 0.855;
    ctx.save();
    ctx.lineJoin = 'round';

    for (let i = 0; i < shards.length; i += 1) {
      const s = shards[i];

      // 1. Outward shatter displacement (0..440ms)
      const shatterU = easeOutQuart(clamp(elapsedMs / 440));
      const burstX = Math.cos(s.burstAngle) * s.burstRadius;
      const burstY = Math.sin(s.burstAngle) * s.burstRadius;
      const sx = mix(s.originX, burstX, shatterU);
      const sy = mix(s.originY, burstY, shatterU);
      const shatterR = Math.hypot(sx, sy);
      const shatterA = Math.atan2(sy, sx);

      // 2. Spiral convergence into ordered ring (340..1360ms with per-shard stagger)
      const convStart = 330 + s.convergeStagger * 480;
      const convU = easeInOutCubic(clamp((elapsedMs - convStart) / 920));
      const targetRingR = ringTargetBase + s.ringLayerOffset;

      // Shortest angular path from shatter angle to ordered slot angle, plus global integrated ringAngleRad!
      let deltaA = s.ringSlotAngle - shatterA;
      while (deltaA > Math.PI) deltaA -= TAU;
      while (deltaA < -Math.PI) deltaA += TAU;
      const spiralLag = Math.sin(convU * Math.PI) * (0.28 + s.convergeStagger * 0.9);
      const orbitAngle = shatterA + deltaA * convU + ringAngleRad + spiralLag;

      let currentR = mix(shatterR, targetRingR, convU);

      // 3. Centripetal absorption into core (1540..1980ms with stagger)
      const absStart = 1530 + s.absorbStagger * 210;
      const absU = clamp((elapsedMs - absStart) / 390);
      const absEase = easeInCubic(absU);
      if (absU > 0) {
        currentR = mix(currentR, 0.04, absEase);
      }

      const px = cx + Math.cos(orbitAngle) * currentR * dialRadius;
      const py = cy + Math.sin(orbitAngle) * currentR * dialRadius;

      // Visibility: back faces fade in immediately on shatter; all shards dissolve cleanly at core center
      const backReveal = s.frontFacing ? 1 : smoothstep(elapsedMs / 160);
      const absorbFade = 1 - smoothstep((absU - 0.56) / 0.44);
      const alpha = backReveal * absorbFade;
      if (alpha <= 0.008) continue;

      // Morph shard shape from its original 3D triangle -> sleek tangential turbine blade in the ring
      const bladeMorph = smoothstep((convU - 0.2) / 0.8);
      const speedStretch = 1 + speedNorm * 1.15 * bladeMorph;
      const sizeScale = (1 - absEase * 0.72) * dialRadius;

      // Compute vertices in local shard frame
      const tangentAngle = orbitAngle + Math.PI / 2;
      const tumbleRot = s.burstSpinSpeed * (elapsedMs / 1000) * (1 - bladeMorph);
      const finalRot = tangentAngle * bladeMorph + tumbleRot * (1 - bladeMorph);
      const foreshorten = mix(0.45 + 0.55 * Math.abs(Math.cos(s.tumblePhase + (elapsedMs / 1000) * s.tumbleRate)), 1, bladeMorph);

      const bladeL = s.ringBladeLength * speedStretch;
      const bladeW = s.ringBladeWidth * (1 - speedNorm * 0.25);
      // Sleek asymmetric arrow/chevron triangle pointing along tangent
      const bladeVerts = [
        { x: bladeL * 0.85, y: 0 },
        { x: -bladeL * 0.55, y: -bladeW * 0.85 },
        { x: -bladeL * 0.35, y: bladeW * 0.85 },
      ];

      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(finalRot);
      ctx.scale(1, foreshorten);

      ctx.beginPath();
      for (let v = 0; v < 3; v += 1) {
        const vx = mix(s.localVerts[v].x, bladeVerts[v].x, bladeMorph) * sizeScale;
        const vy = mix(s.localVerts[v].y, bladeVerts[v].y, bladeMorph) * sizeScale;
        if (v === 0) ctx.moveTo(vx, vy);
        else ctx.lineTo(vx, vy);
      }
      ctx.closePath();

      // Color starts from exact official obsidian facet gray -> evolves into dual obsidian/ceramic ring palette
      const icoTone = s.officialGray;
      const targetCeramic = s.ceramicRatio > 0.5 ? 241 : (dark ? 34 : 25);
      const tone = mix(icoTone, targetCeramic, bladeMorph * 0.85);

      // Subtle luminous accent tint on select leading shards at high velocity
      const accentMix = s.accentEdge ? bladeMorph * (0.28 + speedNorm * 0.65) : 0;
      const cr = Math.round(mix(tone * 0.98, accent[0], accentMix));
      const cg = Math.round(mix(tone, accent[1], accentMix));
      const cb = Math.round(mix(tone * 0.99, accent[2], accentMix));

      ctx.fillStyle = `rgba(${cr},${cg},${cb},${alpha})`;
      ctx.fill();

      if (s.accentEdge && bladeMorph > 0.3) {
        ctx.strokeStyle = `rgba(${accent[0]},${accent[1]},${accent[2]},${alpha * (0.45 + speedNorm * 0.45)})`;
        ctx.lineWidth = 0.8;
        ctx.stroke();
      } else if (bladeMorph > 0.15) {
        ctx.strokeStyle = dark
          ? `rgba(230,236,232,${alpha * 0.22 * bladeMorph})`
          : `rgba(250,252,248,${alpha * 0.24 * bladeMorph})`;
        ctx.lineWidth = 0.55;
        ctx.stroke();
      }
      ctx.restore();
    }
    ctx.restore();
  }

  // --- CENTRIPETAL INTAKE APERTURE FLASH (1680..2160ms) ---
  if (elapsedMs >= 1660 && elapsedMs <= 2180) {
    const pulseU = (elapsedMs - 1660) / 520;
    const bell = Math.sin(pulseU * Math.PI);
    const coreR = dialRadius * 0.59;
    const flashR = mix(coreR * 1.18, coreR * 0.96, easeOutCubic(pulseU));

    ctx.save();
    // Subtle core glow
    const glow = ctx.createRadialGradient(cx, cy, coreR * 0.35, cx, cy, coreR * 1.35);
    glow.addColorStop(0, `rgba(${intakeAccent[0]},${intakeAccent[1]},${intakeAccent[2]},${bell * 0.22})`);
    glow.addColorStop(0.65, `rgba(246,246,240,${bell * 0.14})`);
    glow.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(cx, cy, coreR * 1.35, 0, TAU);
    ctx.fill();

    // Precision aperture ring snap
    ctx.strokeStyle = `rgba(${intakeAccent[0]},${intakeAccent[1]},${intakeAccent[2]},${bell * 0.72})`;
    ctx.lineWidth = 1.6 * bell + 0.5;
    ctx.beginPath();
    ctx.arc(cx, cy, flashR, 0, TAU);
    ctx.stroke();
    ctx.restore();
  }
}
