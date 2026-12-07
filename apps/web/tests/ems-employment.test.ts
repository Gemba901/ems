import test from 'node:test';
import assert from 'node:assert/strict';
import {
  acknowledgementSummary, calendarDay, daysRemainingLabel, JD_STATUS_LABELS, JD_STATUS_TONES, renewalLabel, renewalTone, todayInput,
} from '../components/ems/employment/renewal-status';
import { lifecycleModule, moduleAvailability } from '../components/ems/lifecycle-modules';

test('renewal status reads as the team guide words it, with a tone for each', () => {
  assert.equal(renewalLabel('EXPIRING_SOON'), 'Expiring soon');
  assert.equal(renewalTone('ACTIVE'), 'success');
  assert.equal(renewalTone('EXPIRING_SOON'), 'warning');
  assert.equal(renewalTone('EXPIRED'), 'danger');
  assert.equal(renewalTone('NO_END_DATE'), 'neutral');
  // No contract recorded: say so rather than claim "No end date".
  assert.equal(renewalLabel(null), 'Not recorded');
  assert.equal(renewalTone(null), 'neutral');
});

test('days remaining counts down to the end date and back up after it', () => {
  assert.equal(daysRemainingLabel(null), '');
  assert.equal(daysRemainingLabel(45), '45 days left');
  assert.equal(daysRemainingLabel(1), '1 day left');
  assert.equal(daysRemainingLabel(0), 'Ends today');
  assert.equal(daysRemainingLabel(-1), 'Ended yesterday');
  assert.equal(daysRemainingLabel(-12), 'Ended 12 days ago');
});

test('calendar days show without shifting across time zones', () => {
  assert.equal(calendarDay('2026-12-07'), '7 Dec 2026');
  assert.equal(calendarDay('2027-01-31T00:00:00.000Z'), '31 Jan 2027');
  assert.equal(calendarDay(null), '—');
  assert.equal(todayInput(new Date(2026, 0, 5, 23, 30)), '2026-01-05');
});

test('every JD state has a label and tone; positions summarise acknowledgement', () => {
  assert.deepEqual(Object.keys(JD_STATUS_LABELS).sort(), Object.keys(JD_STATUS_TONES).sort());
  assert.equal(JD_STATUS_TONES.ACKNOWLEDGED, 'success');
  assert.equal(acknowledgementSummary(5, 1, 2, true), '2 of 5 acknowledged');
  assert.equal(acknowledgementSummary(3, 0, 0, false), 'No JD yet');
});

test('Employment & job opens for everyone at its own page', () => {
  const m4 = lifecycleModule('employment-organisation-job')!;
  assert.equal(moduleAvailability(m4, () => false, false).href, '/ems/lifecycle/employment-organisation-job');
});
