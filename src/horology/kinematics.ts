/**
 * Pure horological kinematics and geometric architecture for a skeletonized
 * Caliber 3255 inspired mechanical Day-Date movement.
 *
 * Every meshing gear pair satisfies strict pitch-circle tangency:
 *   hypot(xB - xA, yB - yA) === R_A + R_B
 * with identical tooth modules, alternating rotation directions, and
 * tooth-to-valley phase alignment at every instant of time.
 */

export const MOVEMENT_RADIUS = 500;
export const BEATS_PER_SECOND = 8; // 28,800 vph = 4 Hz = 8 beats/sec
export const BEAT_DURATION_MS = 1000 / BEATS_PER_SECOND; // 125 ms
export const BALANCE_FREQ_HZ = 4;
export const MIDNIGHT_SNAP_MS = 185;

export const WEEKDAYS = [
  'SUNDAY',
  'MONDAY',
  'TUESDAY',
  'WEDNESDAY',
  'THURSDAY',
  'FRIDAY',
  'SATURDAY',
] as const;

export type GearId =
  | 'barrel'
  | 'centerPinion'
  | 'centerWheel'
  | 'thirdPinion'
  | 'thirdWheel'
  | 'fourthPinion'
  | 'fourthWheel'
  | 'escapePinion'
  | 'escapeWheel'
  | 'cannonPinion'
  | 'minuteWheel'
  | 'minutePinion'
  | 'hourWheel'
  | 'cal24Wheel';

export interface GearSpec {
  id: GearId;
  x: number;
  y: number;
  teeth: number;
  module: number;
  pitchRadius: number;
  /** +1 for clockwise (canvas +angle), -1 for counter-clockwise */
  direction: 1 | -1;
  /** Revolutions per hour (signed by direction) */
  revPerHour: number;
  /** Visual styling tier */
  kind: 'barrel' | 'wheel' | 'pinion' | 'escape' | 'calendar';
}

export interface MeshPair {
  driver: GearId;
  driven: GearId;
  module: number;
}

const DEG = Math.PI / 180;

// Exact center distances derived from tooth counts and horological modules:
// 1) Barrel (96t) <-> Center Pinion (12t): m = 2.40 -> R = 115.2 + 14.4 = 129.6
const M_BARREL = 2.4;
const D_BARREL = (M_BARREL * (96 + 12)) / 2; // 129.6
const ANG_BARREL = -132 * DEG; // ~10:30 o'clock

// 2) Center Wheel (80t) <-> Third Pinion (10t) AND Third Wheel (75t) <-> Fourth Pinion (10t)
//    Shared center distance D_C3 = 94.5 (distinct concentric radius from Fourth Wheel!)
const D_C3 = 94.5;
const M_CENTER_THIRD = D_C3 / ((80 + 10) / 2); // 2.10 exactly -> R_center = 84.0, R_thirdPinion = 10.5
const M_THIRD_FOURTH = D_C3 / ((75 + 10) / 2); // 2.2235294... -> R_thirdWheel = 83.382, R_fourthPinion = 11.118
const ANG_THIRD = 156 * DEG; // ~8:15 o'clock (clears the entire 5-7 o'clock escapement!)

// 3) Fourth Wheel (96t) <-> Escape Pinion (8t): m = 2.20 -> R = 105.6 + 8.8 = 114.4
const M_FOURTH_ESCAPE = 2.2;
const D_4E = (M_FOURTH_ESCAPE * (96 + 8)) / 2; // 114.4
const ANG_ESCAPE = 40 * DEG; // ~4:20 o'clock (100% clear of Balance Wheel rim!)

// 4) Motion Works: Cannon Pinion (12t) <-> Minute Wheel (36t) AND Minute Pinion (10t) <-> Hour Wheel (40t)
//    Shared center distance D_CM = 60.0
const D_CM = 60.0;
const M_CANNON_MIN = D_CM / ((12 + 36) / 2); // 2.50 exactly -> R_cannon = 15.0, R_minute = 45.0
const M_MIN_HOUR = D_CM / ((10 + 40) / 2); // 2.40 exactly -> R_minPinion = 12.0, R_hour = 48.0
const ANG_MINUTE = -102 * DEG; // ~11:35 o'clock

// 5) Calendar 24-Hour Intermediate Wheel (80t) <-> Hour Wheel (40t): m = 2.40 -> R = 48.0 + 96.0 = 144.0
const D_H24 = (M_MIN_HOUR * (40 + 80)) / 2; // 144.0
const ANG_CAL24 = -22 * DEG; // ~2:15 o'clock (clean separation from escape wheel, meshes toward calendar teeth)

const BARREL_X = D_BARREL * Math.cos(ANG_BARREL);
const BARREL_Y = D_BARREL * Math.sin(ANG_BARREL);
const THIRD_X = D_C3 * Math.cos(ANG_THIRD);
const THIRD_Y = D_C3 * Math.sin(ANG_THIRD);
const ESCAPE_X = D_4E * Math.cos(ANG_ESCAPE);
const ESCAPE_Y = D_4E * Math.sin(ANG_ESCAPE);
const MINUTE_X = D_CM * Math.cos(ANG_MINUTE);
const MINUTE_Y = D_CM * Math.sin(ANG_MINUTE);
const CAL24_X = D_H24 * Math.cos(ANG_CAL24);
const CAL24_Y = D_H24 * Math.sin(ANG_CAL24);

export const GEARS: Record<GearId, GearSpec> = {
  barrel: {
    id: 'barrel',
    x: BARREL_X,
    y: BARREL_Y,
    teeth: 96,
    module: M_BARREL,
    pitchRadius: (M_BARREL * 96) / 2,
    direction: -1,
    revPerHour: -1 / 8,
    kind: 'barrel',
  },
  centerPinion: {
    id: 'centerPinion',
    x: 0,
    y: 0,
    teeth: 12,
    module: M_BARREL,
    pitchRadius: (M_BARREL * 12) / 2,
    direction: 1,
    revPerHour: 1,
    kind: 'pinion',
  },
  centerWheel: {
    id: 'centerWheel',
    x: 0,
    y: 0,
    teeth: 80,
    module: M_CENTER_THIRD,
    pitchRadius: (M_CENTER_THIRD * 80) / 2,
    direction: 1,
    revPerHour: 1,
    kind: 'wheel',
  },
  thirdPinion: {
    id: 'thirdPinion',
    x: THIRD_X,
    y: THIRD_Y,
    teeth: 10,
    module: M_CENTER_THIRD,
    pitchRadius: (M_CENTER_THIRD * 10) / 2,
    direction: -1,
    revPerHour: -8,
    kind: 'pinion',
  },
  thirdWheel: {
    id: 'thirdWheel',
    x: THIRD_X,
    y: THIRD_Y,
    teeth: 75,
    module: M_THIRD_FOURTH,
    pitchRadius: (M_THIRD_FOURTH * 75) / 2,
    direction: -1,
    revPerHour: -8,
    kind: 'wheel',
  },
  fourthPinion: {
    id: 'fourthPinion',
    x: 0,
    y: 0,
    teeth: 10,
    module: M_THIRD_FOURTH,
    pitchRadius: (M_THIRD_FOURTH * 10) / 2,
    direction: 1,
    revPerHour: 60,
    kind: 'pinion',
  },
  fourthWheel: {
    id: 'fourthWheel',
    x: 0,
    y: 0,
    teeth: 96,
    module: M_FOURTH_ESCAPE,
    pitchRadius: (M_FOURTH_ESCAPE * 96) / 2,
    direction: 1,
    revPerHour: 60,
    kind: 'wheel',
  },
  escapePinion: {
    id: 'escapePinion',
    x: ESCAPE_X,
    y: ESCAPE_Y,
    teeth: 8,
    module: M_FOURTH_ESCAPE,
    pitchRadius: (M_FOURTH_ESCAPE * 8) / 2,
    direction: -1,
    revPerHour: -720, // 12 RPM
    kind: 'pinion',
  },
  escapeWheel: {
    id: 'escapeWheel',
    x: ESCAPE_X,
    y: ESCAPE_Y,
    teeth: 20,
    module: 5.0,
    pitchRadius: 50.0,
    direction: -1,
    revPerHour: -720, // 12 RPM -> 4 teeth/sec -> 0.5 teeth/beat
    kind: 'escape',
  },
  cannonPinion: {
    id: 'cannonPinion',
    x: 0,
    y: 0,
    teeth: 12,
    module: M_CANNON_MIN,
    pitchRadius: (M_CANNON_MIN * 12) / 2,
    direction: 1,
    revPerHour: 1,
    kind: 'pinion',
  },
  minuteWheel: {
    id: 'minuteWheel',
    x: MINUTE_X,
    y: MINUTE_Y,
    teeth: 36,
    module: M_CANNON_MIN,
    pitchRadius: (M_CANNON_MIN * 36) / 2,
    direction: -1,
    revPerHour: -1 / 3,
    kind: 'wheel',
  },
  minutePinion: {
    id: 'minutePinion',
    x: MINUTE_X,
    y: MINUTE_Y,
    teeth: 10,
    module: M_MIN_HOUR,
    pitchRadius: (M_MIN_HOUR * 10) / 2,
    direction: -1,
    revPerHour: -1 / 3,
    kind: 'pinion',
  },
  hourWheel: {
    id: 'hourWheel',
    x: 0,
    y: 0,
    teeth: 40,
    module: M_MIN_HOUR,
    pitchRadius: (M_MIN_HOUR * 40) / 2,
    direction: 1,
    revPerHour: 1 / 12,
    kind: 'wheel',
  },
  cal24Wheel: {
    id: 'cal24Wheel',
    x: CAL24_X,
    y: CAL24_Y,
    teeth: 80,
    module: M_MIN_HOUR,
    pitchRadius: (M_MIN_HOUR * 80) / 2,
    direction: -1,
    revPerHour: -1 / 24,
    kind: 'calendar',
  },
};

export const MESH_PAIRS: readonly MeshPair[] = [
  { driver: 'barrel', driven: 'centerPinion', module: M_BARREL },
  { driver: 'centerWheel', driven: 'thirdPinion', module: M_CENTER_THIRD },
  { driver: 'thirdWheel', driven: 'fourthPinion', module: M_THIRD_FOURTH },
  { driver: 'fourthWheel', driven: 'escapePinion', module: M_FOURTH_ESCAPE },
  { driver: 'cannonPinion', driven: 'minuteWheel', module: M_CANNON_MIN },
  { driver: 'minutePinion', driven: 'hourWheel', module: M_MIN_HOUR },
  { driver: 'hourWheel', driven: 'cal24Wheel', module: M_MIN_HOUR },
];

// Swiss lever escapement geometry (wide open in 4:20 - 6:30 lower arena, zero rim overlap)
const ESC_TO_PALLET_DIST = 64.0;
const ESC_TO_PALLET_ANGLE = 132 * DEG;

export const ESCAPEMENT = {
  escapeX: ESCAPE_X,
  escapeY: ESCAPE_Y,
  escapeRadius: 50.0,
  palletX: ESCAPE_X + ESC_TO_PALLET_DIST * Math.cos(ESC_TO_PALLET_ANGLE),
  palletY: ESCAPE_Y + ESC_TO_PALLET_DIST * Math.sin(ESC_TO_PALLET_ANGLE),
  balanceX: 0,
  balanceY: 186,
  balanceRadius: 90,
  palletMaxSwingRad: 12.0 * DEG,
  balanceAmplitudeRad: 155 * DEG,
};

export const CALENDAR_GEOMETRY = {
  dayInnerTeethRadius: 277,
  dayInnerRadius: 290,
  dayOuterRadius: 334,
  dateInnerTeethRadius: 337,
  dateInnerRadius: 350,
  dateOuterRadius: 400,
  trackInnerRadius: 404,
  trackOuterRadius: 444,
  bezelInnerRadius: 444,
  bezelOuterRadius: 500,
};

/**
 * Computes exact meshing angle for gear B (zB teeth) given gear A (zA teeth)
 * at rotation thetaA, where phiAB = atan2(yB - yA, xB - xA).
 * Guarantees tooth tips of A align identically with tooth valleys of B.
 */
export function computeMeshingAngle(
  thetaA: number,
  phiAB: number,
  zA: number,
  zB: number,
): number {
  return phiAB + Math.PI - (zA / zB) * (thetaA - phiAB) - Math.PI / zB;
}

/**
 * Returns the phase error in tooth fractions [0, 0.5] from ideal tooth-to-valley
 * interlocking (0 means exact interlocking).
 */
export function computeMeshingPhaseError(
  thetaA: number,
  thetaB: number,
  phiAB: number,
  zA: number,
  zB: number,
): number {
  const twoPi = Math.PI * 2;
  const phaseA = ((phiAB - thetaA) * zA) / twoPi;
  const phaseB = ((phiAB + Math.PI - thetaB) * zB) / twoPi;
  let sumMod = (phaseA + phaseB) % 1;
  if (sumMod < 0) sumMod += 1;
  return Math.abs(sumMod - 0.5);
}

/**
 * Overdamped mechanical escapement snap easing for a single 125ms beat (u in [0, 1]).
 * The wheel advances briskly over the impulse window (u in [0, 0.36]) and arrests
 * cleanly against the pallet stone with zero synthetic rubber bounce.
 */
const SNAP_DECAY = 8.5;
const SNAP_NORM = 1 - Math.exp(-SNAP_DECAY) * (1 + SNAP_DECAY);

export function mechanicalBeatSnap(u: number): number {
  if (u <= 0) return 0;
  if (u >= 1) return 1;
  const tau = Math.min(1, u / 0.36);
  if (tau >= 1) return 1;
  const raw = 1 - Math.exp(-SNAP_DECAY * tau) * (1 + SNAP_DECAY * tau);
  return raw / SNAP_NORM;
}

/**
 * Overdamped mechanical snap for the midnight Day/Date calendar jump (u in [0, 1]).
 */
const CAL_DECAY = 7.2;
const CAL_NORM = 1 - Math.exp(-CAL_DECAY) * (1 + CAL_DECAY);

export function calendarSnapEasing(u: number): number {
  if (u <= 0) return 0;
  if (u >= 1) return 1;
  const raw = 1 - Math.exp(-CAL_DECAY * u) * (1 + CAL_DECAY * u);
  return raw / CAL_NORM;
}

export interface MovementState {
  /** Quantized gear angles in radians (canvas CW = positive) */
  angles: Record<GearId, number>;
  /** Hand angles in radians (12 o'clock = -PI/2, CW = positive) */
  hands: {
    hour: number;
    minute: number;
    second: number;
  };
  /** Escapement live kinematics */
  escapement: {
    balanceAngle: number;
    hairspringBreath: number; // [-1, 1] radial expansion/contraction factor
    palletAngle: number; // relative swing angle around rest centerline
    beatIndex: number;
    beatFrac: number;
    isImpulse: boolean;
  };
  /** Calendar rings and instantaneous midnight jump kinematics */
  calendar: {
    dateNumber: number; // 1..31
    dayIndex: number; // 0..6 (0=SUNDAY)
    dateRingAngle: number; // radians; puts active date at 3 o'clock (0 rad)
    dayRingAngle: number; // radians; puts active day at 12 o'clock (-PI/2 rad)
    drivingFingerAngle: number; // world angle on cal24Wheel
    jumperDeflection: number; // [0, 1] outward deflection of ruby-tipped jumper springs
    midnightSnapProgress: number; // 0 when idle, (0..1) during 00:00:00 snap
    preMidnightTension: number; // [0, 1] spring cam build-up before midnight
  };
}

// Precompute center-to-center angles once
const PHI_CENTER_TO_BARREL = Math.atan2(BARREL_Y, BARREL_X);
const PHI_CENTER_TO_THIRD = Math.atan2(THIRD_Y, THIRD_X);
const PHI_CENTER_TO_ESCAPE = Math.atan2(ESCAPE_Y, ESCAPE_X);
const PHI_CENTER_TO_MINUTE = Math.atan2(MINUTE_Y, MINUTE_X);
const PHI_CENTER_TO_CAL24 = Math.atan2(CAL24_Y, CAL24_X);

// Midnight reference angle of the 24-hour wheel so the driving finger aligns
// directly with the calendar teeth at 00:00:00.
const MIDNIGHT_HOUR_ANGLE = -Math.PI / 2;
const MIDNIGHT_CAL24_ANGLE = computeMeshingAngle(
  MIDNIGHT_HOUR_ANGLE,
  PHI_CENTER_TO_CAL24,
  GEARS.hourWheel.teeth,
  GEARS.cal24Wheel.teeth,
);
// Direction from Cal24 center out toward the calendar tooth engagement zone (~2 o'clock)
const CAL24_ENGAGE_WORLD_ANGLE = -18 * DEG;
export const CAL24_FINGER_LOCAL_OFFSET =
  CAL24_ENGAGE_WORLD_ANGLE - MIDNIGHT_CAL24_ANGLE;

/**
 * Deterministic computation of every gear, hand, escapement, and calendar
 * angle directly from a JavaScript Date instance. Never accumulates drift.
 */
export function computeMovementState(date: Date): MovementState {
  const hours = date.getHours();
  const minutes = date.getMinutes();
  const seconds = date.getSeconds();
  const millis = date.getMilliseconds();

  const msOfDay = ((hours * 3600 + minutes * 60 + seconds) * 1000) + millis;
  const beatIndex = Math.floor(msOfDay / BEAT_DURATION_MS);
  const beatFrac = (msOfDay - beatIndex * BEAT_DURATION_MS) / BEAT_DURATION_MS;

  // Quantize going train time to 8 Hz escapement beats with crisp mechanical snap
  const snappedBeat = beatIndex + mechanicalBeatSnap(beatFrac);
  const quantizedSecondsOfDay = snappedBeat / BEATS_PER_SECOND;

  const twoPi = Math.PI * 2;
  const baseOffset = -Math.PI / 2; // 12 o'clock

  // Exact clock hand angles from quantized 8 Hz escapement steps
  const secondAngle = baseOffset + (quantizedSecondsOfDay / 60) * twoPi;
  const minuteAngle = baseOffset + (quantizedSecondsOfDay / 3600) * twoPi;
  // Continuous 24-hour angle (2 revolutions of hour hand per day) so Cal24 stays exact
  const hour24Angle = baseOffset + (quantizedSecondsOfDay / 43200) * twoPi;

  // Center arbor gears
  const thetaCenter = minuteAngle;
  const thetaFourth = secondAngle;
  const thetaHour = hour24Angle;

  // Derive every meshing gear angle via exact tooth-to-valley phase equation
  const thetaBarrel = computeMeshingAngle(
    thetaCenter,
    PHI_CENTER_TO_BARREL,
    GEARS.centerPinion.teeth,
    GEARS.barrel.teeth,
  );
  const thetaThirdPinion = computeMeshingAngle(
    thetaCenter,
    PHI_CENTER_TO_THIRD,
    GEARS.centerWheel.teeth,
    GEARS.thirdPinion.teeth,
  );
  const thetaThirdWheel = computeMeshingAngle(
    thetaFourth,
    PHI_CENTER_TO_THIRD,
    GEARS.fourthPinion.teeth,
    GEARS.thirdWheel.teeth,
  );
  const thetaEscapePinion = computeMeshingAngle(
    thetaFourth,
    PHI_CENTER_TO_ESCAPE,
    GEARS.fourthWheel.teeth,
    GEARS.escapePinion.teeth,
  );
  // Escape wheel is rigidly mounted on escape pinion arbor; align phase so club teeth
  // sit squarely against the entry/exit ruby pallet stones during lock.
  const thetaEscapeWheel = thetaEscapePinion;

  const thetaMinuteWheel = computeMeshingAngle(
    thetaCenter,
    PHI_CENTER_TO_MINUTE,
    GEARS.cannonPinion.teeth,
    GEARS.minuteWheel.teeth,
  );
  const thetaMinutePinion = computeMeshingAngle(
    thetaHour,
    PHI_CENTER_TO_MINUTE,
    GEARS.hourWheel.teeth,
    GEARS.minutePinion.teeth,
  );
  const thetaCal24 = computeMeshingAngle(
    thetaHour,
    PHI_CENTER_TO_CAL24,
    GEARS.hourWheel.teeth,
    GEARS.cal24Wheel.teeth,
  );

  // 4 Hz Balance wheel sinusoidal oscillation (zero crossing at every beatFrac === 0)
  const balancePhase = (msOfDay / (1000 / BALANCE_FREQ_HZ)) * twoPi;
  const balanceSine = Math.sin(balancePhase);
  const balanceAngle = ESCAPEMENT.balanceAmplitudeRad * balanceSine;

  // Pallet fork switches banking pins briskly at start of each beat
  const forkFlipT = Math.min(1, beatFrac / 0.26);
  const forkEase = mechanicalBeatSnap(forkFlipT * 0.36);
  const evenBeat = (beatIndex & 1) === 0;
  const forkSign = evenBeat ? -1 + 2 * forkEase : 1 - 2 * forkEase;
  const palletAngle = forkSign * ESCAPEMENT.palletMaxSwingRad;

  // Calendar rings (31-day Date at 3 o'clock, 7-day Weekday at 12 o'clock)
  const dateNumber = date.getDate(); // 1..31
  const dayIndex = date.getDay(); // 0..6

  const dateStep = twoPi / 31;
  const dayStep = twoPi / 7;

  let dateRingAngle = -(dateNumber - 1) * dateStep;
  let dayRingAngle = -dayIndex * dayStep;
  let jumperDeflection = 0;
  let midnightSnapProgress = 0;

  // Pre-midnight spring cam tension build-up (23:45:00 -> 23:59:59.999)
  const secondsToMidnight = 86400 - msOfDay / 1000;
  const preMidnightTension =
    secondsToMidnight > 0 && secondsToMidnight <= 900
      ? 1 - secondsToMidnight / 900
      : 0;

  // Instantaneous midnight snap right after 00:00:00.000 -> 00:00:00.185
  if (msOfDay < MIDNIGHT_SNAP_MS) {
    midnightSnapProgress = msOfDay / MIDNIGHT_SNAP_MS;
    const snapEased = calendarSnapEasing(midnightSnapProgress);

    // Previous day & date for smooth mechanical snap transition
    const prevDateObj = new Date(date.getTime() - 86400000);
    const prevDateNum = prevDateObj.getDate();
    const prevDayIdx = prevDateObj.getDay();

    // Forward angular distance on 31-day ring (CCW = negative angle)
    const dateDeltaSlots =
      dateNumber >= prevDateNum
        ? dateNumber - prevDateNum
        : 31 - prevDateNum + dateNumber;
    const startDateAngle = dateRingAngle + dateDeltaSlots * dateStep;
    dateRingAngle = startDateAngle - dateDeltaSlots * dateStep * snapEased;

    // Forward 1-day step on 7-day ring (CCW = negative angle)
    const dayDeltaSlots = (dayIndex - prevDayIdx + 7) % 7 || 1;
    const startDayAngle = dayRingAngle + dayDeltaSlots * dayStep;
    dayRingAngle = startDayAngle - dayDeltaSlots * dayStep * snapEased;

    // Ruby-tipped jumper springs lift outward over tooth crest and snap into valley
    jumperDeflection = Math.sin(Math.min(1, snapEased) * Math.PI);
  } else if (preMidnightTension > 0.92) {
    // Tiny subtle pre-lift right before midnight release
    jumperDeflection = ((preMidnightTension - 0.92) / 0.08) * 0.18;
  }

  // Spring-loaded driving finger kicks forward slightly during midnight release
  const fingerKick =
    midnightSnapProgress > 0 && midnightSnapProgress < 1
      ? -0.22 * Math.sin(midnightSnapProgress * Math.PI)
      : 0.14 * preMidnightTension;
  const drivingFingerAngle =
    thetaCal24 + CAL24_FINGER_LOCAL_OFFSET + fingerKick;

  return {
    angles: {
      barrel: thetaBarrel,
      centerPinion: thetaCenter,
      centerWheel: thetaCenter,
      thirdPinion: thetaThirdPinion,
      thirdWheel: thetaThirdWheel,
      fourthPinion: thetaFourth,
      fourthWheel: thetaFourth,
      escapePinion: thetaEscapePinion,
      escapeWheel: thetaEscapeWheel,
      cannonPinion: thetaCenter,
      minuteWheel: thetaMinuteWheel,
      minutePinion: thetaMinutePinion,
      hourWheel: thetaHour,
      cal24Wheel: thetaCal24,
    },
    hands: {
      hour: hour24Angle,
      minute: minuteAngle,
      second: secondAngle,
    },
    escapement: {
      balanceAngle,
      hairspringBreath: balanceSine,
      palletAngle,
      beatIndex,
      beatFrac,
      isImpulse: beatFrac < 0.36,
    },
    calendar: {
      dateNumber,
      dayIndex,
      dateRingAngle,
      dayRingAngle,
      drivingFingerAngle,
      jumperDeflection,
      midnightSnapProgress,
      preMidnightTension,
    },
  };
}

export type LightingMode = 'auto' | 'day' | 'night';

export interface CircadianLighting {
  /** Ambient metal & backdrop luminance [0.38..1.0] (1.0 = full studio day, 0.38 = moonlight night) */
  ambient: number;
  /** Warm golden-hour studio specular tint [0..1] (peaks in evening & dawn transitions) */
  warmth: number;
  /** Cool silver-blue moonlight tint [0..1] (peaks during night) */
  moonCoolness: number;
  /** Vintage radium-green photoluminescent glow [0..1] (smoothly fades in below 70% ambient) */
  lumeIntensity: number;
}

export const NIGHT_AMBIENT_FLOOR = 0.38;
export const LUME_ACTIVATION_AMBIENT = 0.7;

function smoothstep01(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return c * c * (3 - 2 * c);
}

/**
 * Pure deterministic circadian lighting curve derived from local system time:
 *  - Day     (07:00–17:00): 100% crisp studio ambient, unlit vintage cream lume
 *  - Evening (17:00–20:30): Smooth warm specular transition dimming toward night
 *  - Night   (20:30–05:30): 38% atmospheric moonlight ambient, full radium-green glow
 *  - Dawn    (05:30–07:00): Smooth transition back to full studio daylight
 */
export function computeCircadianLighting(
  date: Date,
  mode: LightingMode = 'auto',
): CircadianLighting {
  if (mode === 'day') {
    return { ambient: 1.0, warmth: 0, moonCoolness: 0, lumeIntensity: 0 };
  }
  if (mode === 'night') {
    return {
      ambient: NIGHT_AMBIENT_FLOOR,
      warmth: 0,
      moonCoolness: 1,
      lumeIntensity: 1,
    };
  }

  const hoursOfDay =
    date.getHours() +
    date.getMinutes() / 60 +
    date.getSeconds() / 3600 +
    date.getMilliseconds() / 3600000;

  let ambient = 1.0;
  let warmth = 0.0;

  if (hoursOfDay >= 7.0 && hoursOfDay < 17.0) {
    // Full crisp studio daylight
    ambient = 1.0;
    warmth = 0.0;
  } else if (hoursOfDay >= 17.0 && hoursOfDay < 20.5) {
    // Evening transition (17:00 -> 20:30): warmer specular highlights as ambient dims
    const u = (hoursOfDay - 17.0) / 3.5;
    const s = smoothstep01(u);
    ambient = 1.0 - (1.0 - NIGHT_AMBIENT_FLOOR) * s;
    warmth = Math.sin(u * Math.PI) * 0.85;
  } else if (hoursOfDay >= 5.5 && hoursOfDay < 7.0) {
    // Dawn transition (05:30 -> 07:00): smooth return to crisp daylight
    const u = (hoursOfDay - 5.5) / 1.5;
    const s = smoothstep01(u);
    ambient = NIGHT_AMBIENT_FLOOR + (1.0 - NIGHT_AMBIENT_FLOOR) * s;
    warmth = Math.sin(u * Math.PI) * 0.55;
  } else {
    // Night (20:30 -> 05:30): atmospheric low-ambient moonlight (~38%, never pitch black)
    ambient = NIGHT_AMBIENT_FLOOR;
    warmth = 0.0;
  }

  // Soft radium photoluminescent glow fades in smoothly once ambient drops below 70%
  const rawLume =
    ambient < LUME_ACTIVATION_AMBIENT
      ? (LUME_ACTIVATION_AMBIENT - ambient) /
        (LUME_ACTIVATION_AMBIENT - NIGHT_AMBIENT_FLOOR)
      : 0;
  const lumeIntensity = smoothstep01(rawLume);

  // Subtle cool moonlight tint builds as night settles in
  const moonCoolness = smoothstep01(
    (0.75 - ambient) / (0.75 - NIGHT_AMBIENT_FLOOR),
  );

  return {
    ambient,
    warmth,
    moonCoolness,
    lumeIntensity,
  };
}

