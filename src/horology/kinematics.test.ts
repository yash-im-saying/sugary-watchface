import test from 'node:test';
import assert from 'node:assert/strict';
import {
  GEARS,
  MESH_PAIRS,
  BEATS_PER_SECOND,
  BEAT_DURATION_MS,
  MIDNIGHT_SNAP_MS,
  NIGHT_AMBIENT_FLOOR,
  LUME_ACTIVATION_AMBIENT,
  computeMeshingPhaseError,
  computeMovementState,
  computeCircadianLighting,
  mechanicalBeatSnap,
  calendarSnapEasing,
} from './kinematics';

test('every meshing gear pair has strictly tangent pitch circles (dist === R1 + R2) and matching modules', () => {
  for (const pair of MESH_PAIRS) {
    const a = GEARS[pair.driver];
    const b = GEARS[pair.driven];
    const dist = Math.hypot(b.x - a.x, b.y - a.y);
    const sumRadii = a.pitchRadius + b.pitchRadius;

    assert.ok(
      Math.abs(dist - sumRadii) < 1e-9,
      `${pair.driver} <-> ${pair.driven}: center distance ${dist} !== R1 + R2 (${sumRadii})`,
    );
    assert.ok(
      Math.abs(a.module - b.module) < 1e-9,
      `${pair.driver} <-> ${pair.driven}: mismatched modules ${a.module} vs ${b.module}`,
    );
    assert.equal(
      a.direction * b.direction,
      -1,
      `${pair.driver} <-> ${pair.driven}: must have alternating rotation directions`,
    );
  }
});

test('going train, escapement, and motion works satisfy exact Caliber 3255 gear ratios', () => {
  // Center Wheel (80t) -> Third Pinion (10t) / Third Wheel (75t) -> Fourth Pinion (10t) = 60:1
  const centerToFourth =
    (GEARS.centerWheel.teeth / GEARS.thirdPinion.teeth) *
    (GEARS.thirdWheel.teeth / GEARS.fourthPinion.teeth);
  assert.equal(centerToFourth, 60);

  // Fourth Wheel (96t) -> Escape Pinion (8t) = 12:1 -> 12 RPM
  const fourthToEscape = GEARS.fourthWheel.teeth / GEARS.escapePinion.teeth;
  assert.equal(fourthToEscape, 12);
  assert.equal(Math.abs(GEARS.escapeWheel.revPerHour) / 60, 12);

  // 20-tooth escape wheel at 12 RPM = 4 teeth/sec = 0.5 teeth per 8 Hz beat
  const teethPerBeat =
    ((Math.abs(GEARS.escapeWheel.revPerHour) / 3600) * GEARS.escapeWheel.teeth) /
    BEATS_PER_SECOND;
  assert.equal(teethPerBeat, 0.5);

  // Motion Works 12:1 reduction: Cannon (12t) -> Minute (36t) / Minute Pinion (10t) -> Hour (40t)
  const cannonToHour =
    (GEARS.cannonPinion.teeth / GEARS.minuteWheel.teeth) *
    (GEARS.minutePinion.teeth / GEARS.hourWheel.teeth);
  assert.ok(Math.abs(cannonToHour - 1 / 12) < 1e-12);

  // Hour Wheel (40t) -> 24-Hour Calendar Wheel (80t) = 1/2 -> 1 rev / 24h
  const hourToCal24 = GEARS.hourWheel.teeth / GEARS.cal24Wheel.teeth;
  assert.equal(hourToCal24, 0.5);
});

test('all meshing gear teeth interlock tooth-to-valley with zero phase error across arbitrary timestamps', () => {
  const sampleDates = [
    new Date(2026, 11, 6, 0, 0, 0, 0),
    new Date(2026, 11, 6, 3, 14, 27, 42),
    new Date(2026, 11, 6, 10, 10, 31, 99),
    new Date(2026, 11, 6, 17, 48, 59, 625),
    new Date(2026, 11, 6, 23, 59, 59, 999),
  ];

  for (const date of sampleDates) {
    const state = computeMovementState(date);
    for (const pair of MESH_PAIRS) {
      const a = GEARS[pair.driver];
      const b = GEARS[pair.driven];
      const phiAB = Math.atan2(b.y - a.y, b.x - a.x);
      const err = computeMeshingPhaseError(
        state.angles[pair.driver],
        state.angles[pair.driven],
        phiAB,
        a.teeth,
        b.teeth,
      );
      assert.ok(
        err < 1e-9,
        `Phase error for ${pair.driver} <-> ${pair.driven} at ${date.toISOString()} was ${err}`,
      );
    }
  }
});

test('8 Hz beat quantization advances escape wheel by exactly 0.5 teeth per 125ms beat', () => {
  const t0 = new Date(2026, 5, 15, 10, 10, 0, 0);
  const t1 = new Date(2026, 5, 15, 10, 10, 0, BEAT_DURATION_MS);

  const s0 = computeMovementState(t0);
  const s1 = computeMovementState(t1);

  // Seconds hand moves 1/8th of a second = 2*PI / (60 * 8) rad
  const dSec = s1.hands.second - s0.hands.second;
  assert.ok(Math.abs(dSec - (Math.PI * 2) / 480) < 1e-12);

  // Escape wheel (20t, CCW) moves -0.5 teeth = -0.5 * (2*PI / 20) rad
  const dEsc = s1.angles.escapeWheel - s0.angles.escapeWheel;
  const expectedEsc = -0.5 * ((Math.PI * 2) / 20);
  assert.ok(Math.abs(dEsc - expectedEsc) < 1e-9);
});

test('mechanical snap curves are bounded [0, 1], monotonic, and lock after impulse', () => {
  assert.equal(mechanicalBeatSnap(0), 0);
  assert.equal(mechanicalBeatSnap(1), 1);
  assert.equal(mechanicalBeatSnap(0.5), 1); // locked during dwell phase
  assert.ok(mechanicalBeatSnap(0.1) > 0 && mechanicalBeatSnap(0.1) < 1);

  assert.equal(calendarSnapEasing(0), 0);
  assert.equal(calendarSnapEasing(1), 1);
  assert.ok(calendarSnapEasing(0.3) > 0.5 && calendarSnapEasing(0.3) < 1);
});

test('midnight rollover snaps both Date and Day rings cleanly and deflects jumper springs', () => {
  // Just before midnight: Dec 6, 2026 (Sunday, dayIndex=0)
  const before = computeMovementState(new Date(2026, 11, 6, 23, 59, 59, 950));
  assert.equal(before.calendar.dateNumber, 6);
  assert.equal(before.calendar.dayIndex, 0);
  assert.ok(before.calendar.preMidnightTension > 0.99);

  // Mid-snap right after midnight: Dec 7, 2026 (Monday, dayIndex=1)
  const midSnap = computeMovementState(
    new Date(2026, 11, 7, 0, 0, 0, Math.floor(MIDNIGHT_SNAP_MS * 0.35)),
  );
  assert.equal(midSnap.calendar.dateNumber, 7);
  assert.equal(midSnap.calendar.dayIndex, 1);
  assert.ok(midSnap.calendar.jumperDeflection > 0.2);

  // Settled after midnight snap
  const settled = computeMovementState(
    new Date(2026, 11, 7, 0, 0, 1, 0),
  );
  assert.equal(settled.calendar.jumperDeflection, 0);
  assert.ok(
    Math.abs(settled.calendar.dateRingAngle - -6 * ((Math.PI * 2) / 31)) < 1e-12,
  );
  assert.ok(
    Math.abs(settled.calendar.dayRingAngle - -1 * ((Math.PI * 2) / 7)) < 1e-12,
  );
});

test('circadian lighting curve transitions smoothly across Day, Evening, Night, and Dawn with radium lume below 70% ambient', () => {
  // Day (12:00): 100% ambient, unlit lume
  const noon = computeCircadianLighting(new Date(2026, 5, 15, 12, 0, 0), 'auto');
  assert.equal(noon.ambient, 1.0);
  assert.equal(noon.warmth, 0);
  assert.equal(noon.lumeIntensity, 0);

  // Evening midpoint (18:45): warm golden-hour specular highlights, dimmed ambient, lume starting to glow
  const eveningMid = computeCircadianLighting(new Date(2026, 5, 15, 18, 45, 0), 'auto');
  assert.ok(eveningMid.ambient < LUME_ACTIVATION_AMBIENT && eveningMid.ambient > NIGHT_AMBIENT_FLOOR);
  assert.ok(eveningMid.warmth > 0.7);
  assert.ok(eveningMid.lumeIntensity > 0 && eveningMid.lumeIntensity < 1);

  // Night (23:00 & 02:30): ~38% atmospheric moonlight floor (never pitch black), full radium lume
  const lateNight = computeCircadianLighting(new Date(2026, 5, 15, 23, 0, 0), 'auto');
  const earlyNight = computeCircadianLighting(new Date(2026, 5, 15, 2, 30, 0), 'auto');
  assert.equal(lateNight.ambient, NIGHT_AMBIENT_FLOOR);
  assert.equal(lateNight.lumeIntensity, 1);
  assert.equal(earlyNight.ambient, NIGHT_AMBIENT_FLOOR);
  assert.equal(earlyNight.lumeIntensity, 1);

  // Dawn (06:15): smoothly brightening back toward daylight
  const dawn = computeCircadianLighting(new Date(2026, 5, 15, 6, 15, 0), 'auto');
  assert.ok(dawn.ambient > NIGHT_AMBIENT_FLOOR && dawn.ambient < 1.0);
  assert.ok(dawn.warmth > 0.4);

  // Manual Day & Night overrides work regardless of system clock
  const forcedNight = computeCircadianLighting(new Date(2026, 5, 15, 12, 0, 0), 'night');
  assert.equal(forcedNight.ambient, NIGHT_AMBIENT_FLOOR);
  assert.equal(forcedNight.lumeIntensity, 1);

  const forcedDay = computeCircadianLighting(new Date(2026, 5, 15, 23, 0, 0), 'day');
  assert.equal(forcedDay.ambient, 1.0);
  assert.equal(forcedDay.lumeIntensity, 0);
});

