// Run with node --test tests/browser.mjs from the repository root.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { Simulation } from '../web/engine.mjs'
import { validate } from '../web/planner.mjs'

test('all 180 snapshots match the Python reference including routes and battery', () => {
  const reference = JSON.parse(gunzipSync(readFileSync('web/replay.bin')))
  const sim = new Simulation({ warmup: 90 })
  for (const [i, frame] of reference.entries()) {
    assert.deepEqual(sim.snapshot(i === 0), frame)
    sim.step()
  }
})
for (const file of ['docs/fleet-50.json', 'web/benchmark.json', 'docs/fleet-160.json']) {
  const data = JSON.parse(readFileSync(file))
  for (const [policy, rows] of Object.entries(data.runs)) {
    test(data.robots + ' robots · ' + policy + ' · five Python runs', () => {
      for (const row of rows) {
        const sim = new Simulation({ count: data.robots, seed: row.seed, policy })
        for (let i = 0; i < data.seconds; i++) sim.step()
        for (const k of ['done', 'meters', 'waits', 'cycles', 'checks'])
          assert.equal(sim[k], row[k], k + ' for seed ' + row.seed)
        assert.equal(sim.maxStall, row.max_stall)
        assert.ok(Math.abs(sim.totalLead / sim.done - row.lead) <= 0.005001)
      }
    })
  }
}
test('single robot, settings limits and unsafe transitions', () => {
  const sim = new Simulation({ count: 1, seed: 0 })
  for (let i = 0; i < 500; i++) sim.step()
  assert.ok(sim.done > 0)
  for (const count of [0, 161, 2.5]) assert.throws(() => new Simulation({ count }))
  assert.throws(() => new Simulation({ seed: 1000000 }))
  assert.throws(() => new Simulation({ policy: 'unknown' }))
  assert.throws(() => validate([0, 1], [1, 0]), /swap/)
  assert.throws(() => validate([0, 1], [1, 1]), /collision/)
  assert.throws(() => validate([0], [2]), /Invalid move/)
})
