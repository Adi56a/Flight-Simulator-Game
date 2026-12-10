import test from 'node:test';
import assert from 'node:assert/strict';
import { getAircraftSpec } from '../config/aircraft';
import { FlightInput, FlightModel } from './flightModel';
import { getTerrainHeight, isOnRunway } from '../world/noise';

const NEUTRAL_INPUT: FlightInput = {
  pitch: 0,
  roll: 0,
  yaw: 0,
  throttleDelta: 0,
  boost: false,
  airbrake: false,
};

test('flight model accelerates under full throttle and boost', () => {
  const fm = new FlightModel(getAircraftSpec('jet'));
  fm.reset(0, 180, 0, 0, 60);
  const startSpeed = fm.velocity.length();

  for (let i = 0; i < 90; i++) {
    fm.step({ ...NEUTRAL_INPUT, throttleTarget: 1, boost: true });
  }

  assert.ok(fm.velocity.length() > startSpeed + 20, 'Jet should accelerate significantly with boost');
  assert.ok(fm.boostFuel < 100, 'Boost fuel should deplete while boosting');
});

test('flight model survives first 3 seconds without input at default assist', () => {
  const fm = new FlightModel(getAircraftSpec('prop'));
  fm.setFlightAssist(70);
  fm.reset(0, 105, 340, 0);

  for (let i = 0; i < 180; i++) {
    fm.step(NEUTRAL_INPUT);
  }

  assert.equal(fm.crashed, false, 'Aircraft must remain safely airborne without input');
  assert.ok(fm.position.z < 220, 'Aircraft should travel forward');
});

test('adaptive flight assist prevents stall at 100% and allows stall at 0%', () => {
  const spec = getAircraftSpec('stunt');
  const arcade = new FlightModel(spec);
  arcade.setFlightAssist(100);
  arcade.reset(0, 220, 0, 0, 26);

  const sim = new FlightModel(spec);
  sim.setFlightAssist(0);
  sim.reset(0, 220, 0, 0, 18);

  for (let i = 0; i < 60; i++) {
    arcade.step({ ...NEUTRAL_INPUT, pitch: 1, throttleTarget: 0.1 });
    sim.step({ ...NEUTRAL_INPUT, pitch: 1, throttleTarget: 0 });
  }

  assert.equal(arcade.stalling, false, '100% flight assist should provide stall protection');
  assert.equal(sim.stalling, true, '0% flight assist should stall at low speed and high AoA');
});

test('5-second rewind restores earlier position and clears crash state', () => {
  const fm = new FlightModel(getAircraftSpec('prop'));
  fm.reset(0, 160, 400, 0, 55);
  const startZ = fm.position.z;

  for (let i = 0; i < 180; i++) {
    fm.step(NEUTRAL_INPUT);
  }
  const advancedZ = fm.position.z;
  assert.ok(advancedZ < startZ - 100);

  fm.crashed = true;
  const ok = fm.rewind(3);
  assert.equal(ok, true);
  assert.equal(fm.crashed, false);
  assert.ok(fm.position.z > advancedZ + 80, 'Rewind should move aircraft back toward earlier position');
});

test('terrain heightfield flattens airport runway plateau deterministically', () => {
  const h1 = getTerrainHeight(0, 0);
  const h2 = getTerrainHeight(0, 0);
  assert.equal(h1, h2);
  assert.ok(Math.abs(h1 - 14) < 0.2, 'Airport center should be flattened at runway elevation');
  assert.equal(isOnRunway(0, 0), true);
  assert.equal(isOnRunway(400, 400), false);
});
