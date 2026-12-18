// Browser implementation of hiveshift/engine.py. The renderer only sees snapshots.
import { Random } from './random.mjs'
import { floor, graph, pickups, starts, distance, astar, arbitrate, validate } from './planner.mjs'
const IDLE = 0,
  PICK = 1,
  CARRY = 2,
  PLUG = 3,
  CHARGING = 4
const reserve = 30
const range = (x, min, max) => Number.isInteger(x) && x >= min && x <= max
function enter(b, mode, goal = null) {
  b.mode = mode
  b.goal = goal
  b.trip = b.stall = 0
  b.path = []
}
function closest(list, score) {
  let best = 0
  for (let j = 1; j < list.length; j++) if (score(list[j]) < score(list[best])) best = j
  return best
}
function appendMinute(list, value) {
  list.push(value)
  if (list.length > 60) list.shift()
}
// Round the exact binary value to one decimal place, using ties to even.
function tenth(x) {
  const lower = Math.floor(x * 10)
  if ((x * 4) % 2 === 1) return (lower + (lower % 2)) / 10
  return Number(x.toFixed(1))
}
export class Simulation {
  constructor({ count = 100, seed = 42, policy = 'nearest', warmup = 0 } = {}) {
    if (
      !range(count, 1, 160) ||
      !range(seed, 0, 999999) ||
      !['nearest', 'fifo'].includes(policy) ||
      !range(warmup, 0, 120)
    )
      throw Error('Invalid simulation settings')
    this.seed = seed
    this.policy = policy
    this.rng = new Random(seed)
    this.tick = this.done = this.meters = this.waits = this.checks = 0
    this.cycles = this.diversions = this.maxStall = this.totalLead = this.counter = 0
    this.orders = []
    this.recent = []
    this.activity = []
    this.history = []
    this.visits = new Uint32Array(floor.width * floor.height)
    this.bots = this.rng.sample(starts, count).map((cell) => {
      const b = {
        cell,
        battery: 22 + 78 * this.rng.fraction(),
        last: -1,
        delivered: 0,
        direction: 0,
        job: null,
      }
      enter(b, IDLE)
      return b
    })
    this.free = new Set(floor.chargers)
    this.feed(count + 32)
    this.dispatch()
    this.feed(32)
    for (let t = 0; t < warmup; t++) this.step()
  }
  feed(n) {
    while (this.orders.length < n)
      this.orders.push({
        id: ++this.counter,
        pick: this.rng.choice(pickups),
        drop: this.rng.choice(floor.docks),
        issued: this.tick,
      })
  }
  dispatch() {
    const idle = []
    const waiting = this.bots.filter((b) => b.mode === IDLE)
    waiting.sort((a, b) => Math.min(reserve, a.battery) - Math.min(reserve, b.battery))
    for (const b of waiting) {
      if (b.battery >= reserve) {
        idle.push(b)
        continue
      }
      if (this.free.size) {
        const ports = [...this.free].sort((a, b) => a - b)
        const port = ports[closest(ports, (p) => distance(b.cell, p))]
        this.free.delete(port)
        enter(b, PLUG, port)
      }
    }
    if (!idle.length) return
    this.feed(Math.max(32, idle.length))
    for (const b of idle) {
      const nearest = this.policy === 'nearest' && this.tick - this.orders[0].issued < 50
      const j = nearest ? closest(this.orders, (o) => distance(b.cell, o.pick)) : 0
      b.job = this.orders.splice(j, 1)[0]
      enter(b, PICK, b.job.pick)
    }
  }
  arrivals() {
    let completed = 0
    this.bots.forEach((b, i) => {
      const event = (name) => this.activity.unshift([this.tick, i, name])
      if (b.mode === CHARGING) {
        b.battery = Math.min(100, b.battery + 3.4)
        if (b.battery >= 99.99) {
          this.free.add(b.cell)
          this.cycles++
          enter(b, IDLE)
          event('charged')
        }
      } else if (b.cell === b.goal) {
        if (b.mode === PICK) enter(b, CARRY, b.job.drop)
        else if (b.mode === CARRY) {
          this.totalLead += this.tick - b.job.issued
          b.delivered++
          b.job = null
          enter(b, IDLE)
          completed++
          event('delivered')
        } else if (b.mode === PLUG) {
          enter(b, CHARGING, b.cell)
          event('docked')
        }
      }
    })
    this.activity.length = Math.min(8, this.activity.length)
    this.done += completed
    appendMinute(this.recent, completed)
  }
  choices(b, i) {
    const adj = graph.get(b.cell)
    if (b.goal === null || b.goal === b.cell) return [b.cell, ...adj]
    if (!b.path.length) b.path = astar(b.cell, b.goal)
    const first = b.path[0],
      others = adj.filter((p) => p !== first)
    const tie = (x) => (x * 13 + i + Math.floor(this.tick / 3)) % 17
    others.sort(
      (a, c) =>
        (a === b.last) - (c === b.last) ||
        distance(a, b.goal) - distance(c, b.goal) ||
        tie(a) - tie(c),
    )
    return b.stall >= 2 ? [first, ...others, b.cell] : [first, b.cell, ...others]
  }
  step() {
    this.tick++
    this.arrivals()
    this.dispatch()
    this.feed(32)
    const bots = this.bots,
      ids = bots.map((_, i) => i)
    const before = bots.map((b) => b.cell)
    const locked = ids.filter((i) => {
      const b = bots[i]
      return b.mode === CHARGING || (b.mode === IDLE && b.battery < 13) || b.cell === b.goal
    })
    const choices = bots.map((b, i) => this.choices(b, i))
    const age = (b) => b.trip + 2 * b.stall
    const tie = (i) => (this.tick + i) % bots.length
    ids.sort(
      (i, j) =>
        (bots[j].mode === PLUG) - (bots[i].mode === PLUG) ||
        age(bots[j]) - age(bots[i]) ||
        tie(j) - tie(i),
    )
    const after = arbitrate(before, choices, ids, locked)
    validate(before, after)
    this.checks++
    bots.forEach((b, i) => {
      const next = after[i]
      this.visits[next]++
      if (b.mode === CHARGING) return
      if (b.goal !== null) b.trip++
      const moving = next !== b.cell
      if (moving) {
        const delta = next - b.cell
        b.direction = delta === 1 ? 1 : delta === -1 ? 3 : delta === floor.width ? 0 : 2
        if (next === b.path[0]) b.path.shift()
        else {
          this.diversions++
          b.path = []
        }
        b.last = b.cell
        b.cell = next
        b.stall = 0
        this.meters++
      } else if (b.goal !== null && b.cell !== b.goal) {
        this.waits++
        this.maxStall = Math.max(this.maxStall, ++b.stall)
      }
      b.battery -= moving ? 0.135 : b.goal !== null ? 0.018 : 0
      if (b.battery <= 0) throw Error('Energy exhausted. Start a new run.')
    })
    appendMinute(
      this.history,
      this.recent.reduce((sum, n) => sum + n, 0),
    )
  }
  snapshot(reset = false) {
    return {
      ...(reset ? { floor, visits: Array.from(this.visits) } : {}),
      t: this.tick,
      n: this.bots.length,
      seed: this.seed,
      policy: this.policy,
      done: this.done,
      moved: this.meters,
      waits: this.waits,
      diversions: this.diversions,
      cycles: this.cycles,
      checks: this.checks,
      maxStall: this.maxStall,
      lead: tenth(this.totalLead / Math.max(1, this.done)),
      queue: this.orders.length,
      history: this.history.slice(),
      activity: this.activity.slice(),
      bots: this.bots.map((b) => [
        b.cell,
        b.mode,
        tenth(b.battery),
        b.goal,
        b.delivered,
        b.stall,
        b.direction,
        b.job?.id ?? 0,
        b.path.slice(0, 14),
      ]),
    }
  }
}
