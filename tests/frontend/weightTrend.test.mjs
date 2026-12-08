import assert from 'node:assert/strict'
import test from 'node:test'
import { calculateWeightTrend } from '../../src/modules/progress/utils/weightTrend.ts'

test('compares all readings in the latest and previous seven-day windows', () => {
  const trend = calculateWeightTrend(
    [
      { date: '2026-12-08', weight: 60 },
      { date: '2026-12-08', weight: 62 },
      { date: '2026-12-02', weight: 70 },
      { date: '2026-12-01', weight: 64 },
      { date: '2026-11-25', weight: 66 },
      { date: '2026-11-24', weight: 100 },
    ],
    new Date(2026, 11, 8, 12),
  )

  assert.equal(trend.currentAverage, 64)
  assert.equal(trend.currentDays, 2)
  assert.equal(trend.previousAverage, 65)
  assert.equal(trend.previousDays, 2)
  assert.equal(trend.weeklyChange, -1)
})

test('does not report a weekly change until both windows have readings', () => {
  const trend = calculateWeightTrend(
    [{ date: '2026-12-08', weight: 75 }],
    new Date(2026, 11, 8, 12),
  )

  assert.equal(trend.currentAverage, 75)
  assert.equal(trend.previousAverage, null)
  assert.equal(trend.weeklyChange, null)
})
