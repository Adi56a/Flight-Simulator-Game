import test from 'node:test';
import assert from 'node:assert/strict';
import { computeLevelFromXp } from '../config/progression';
import {
  ModeController,
  evaluateMedal,
  generateCourseRings,
} from './ModeController';

test('daily challenge generates identical rings for the same UTC date', () => {
  const d1 = new Date('2026-12-10T08:00:00Z');
  const d2 = new Date('2026-12-10T22:30:00Z');
  const d3 = new Date('2026-12-11T08:00:00Z');

  const r1 = generateCourseRings('daily-challenge', d1);
  const r2 = generateCourseRings('daily-challenge', d2);
  const r3 = generateCourseRings('daily-challenge', d3);

  assert.equal(r1.length, 12);
  assert.deepEqual(r1, r2, 'Same date must yield identical daily course');
  assert.notDeepEqual(r1, r3, 'Different dates should yield different daily courses');
});

test('ring rush increments score and completes run when all rings passed', () => {
  const mc = new ModeController();
  mc.start('ring-rush');
  assert.equal(mc.rings.length, 12);

  for (let i = 0; i < mc.rings.length; i++) {
    const ring = mc.rings[i];
    const stepRes = mc.update(0.5, ring.x, ring.y, ring.z, 70, 60, false, null);
    assert.equal(stepRes.ringPassed, true);
    if (i < mc.rings.length - 1) {
      assert.equal(stepRes.completedNow, false);
    } else {
      assert.equal(stepRes.completedNow, true);
    }
  }

  assert.equal(mc.finished, true);
  assert.ok(mc.result?.completed);
  assert.ok((mc.result?.score ?? 0) > 3000);
  assert.notEqual(mc.result?.medal, 'none');
});

test('precision landing mission completes on smooth touchdown', () => {
  const mc = new ModeController();
  mc.start('mission-landing');
  mc.update(1.5, 0, 16, 0, 10, 2, true, 92);

  assert.equal(mc.finished, true);
  assert.equal(mc.result?.completed, true);
  assert.equal(evaluateMedal('mission-landing', mc.result?.score ?? 0), 'platinum');
});

test('XP progression levels up smoothly from level 1 to 50', () => {
  const lvl1 = computeLevelFromXp(0);
  assert.equal(lvl1.level, 1);

  const mid = computeLevelFromXp(1800);
  assert.ok(mid.level >= 4);
  assert.ok(mid.progress >= 0 && mid.progress <= 1);

  const cap = computeLevelFromXp(9999999);
  assert.equal(cap.level, 50);
  assert.equal(cap.progress, 1);
});
