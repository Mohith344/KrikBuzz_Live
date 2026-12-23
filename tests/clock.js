import assert from 'node:assert/strict'

export function clockBounds(samples) {
  assert.ok(samples.length)
  const low = Math.max(...samples.map(({received,server})=>server-received-1))
  const high = Math.min(...samples.map(({sent,server})=>server-sent+1))
  assert.ok(Number.isFinite(low) && Number.isFinite(high) && low<=high,'Inconsistent clock samples')
  return {low,high}
}

export function latencyBounds(arrival,timestamp,clock) {
  return {low:arrival+clock.low-timestamp,high:arrival+clock.high-timestamp}
}
