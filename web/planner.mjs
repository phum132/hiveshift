// Mirror hiveshift/floor.py. Integers are row-major cell indices.
const width = 46,
  height = 30
const shelves = [],
  docks = [],
  chargers = [],
  blocked = new Set()
export const pickups = [],
  starts = []
for (const z of [4, 10, 17, 23])
  for (const x of [4, 14, 25, 35]) {
    shelves.push([x, z, 7, 2])
    for (const row of [z, z + 1]) for (let dx = 0; dx < 7; dx++) blocked.add(row * width + x + dx)
    for (const row of [z - 1, z + 2])
      for (let dx = 0; dx < 7; dx++) pickups.push(row * width + x + dx)
  }
for (let z = 3; z < 28; z += 3) chargers.push(z * width, (z + 1) * width - 1)
for (let x = 4; x < width - 3; x += 4) docks.push(x, (height - 1) * width + x)
export const floor = { width, height, shelves, docks, chargers }
export const distance = (a, b) =>
  Math.abs((a % width) - (b % width)) + Math.abs(Math.floor(a / width) - Math.floor(b / width))
export const graph = new Map()
for (let p = 0; p < width * height; p++) {
  if (blocked.has(p)) continue
  if (!chargers.includes(p) && !docks.includes(p)) starts.push(p)
  graph.set(
    p,
    [p + 1, p - 1, p + width, p - width].filter(
      (q) => q >= 0 && q < width * height && distance(p, q) === 1 && !blocked.has(q),
    ),
  )
}

// A small frontier. Break ties by largest g, then smallest cell ID.
function earlier(a, b) {
  return a.f - b.f || b.g - a.g || a.cell - b.cell
}
export function astar(start, goal) {
  const open = [{ cell: start, g: 0, f: distance(start, goal) }]
  const costs = new Map([[start, 0]]),
    parent = new Map()
  while (open.length) {
    let best = 0
    for (let i = 1; i < open.length; i++) if (earlier(open[i], open[best]) < 0) best = i
    const { cell, g } = open[best]
    open[best] = open[open.length - 1]
    open.pop()
    if (costs.get(cell) !== g) continue
    if (cell === goal) {
      const path = []
      for (let p = goal; p !== start; p = parent.get(p)) path.push(p)
      return path.reverse()
    }
    for (const next of graph.get(cell)) {
      if (g + 1 >= (costs.get(next) ?? Infinity)) continue
      parent.set(next, cell)
      costs.set(next, g + 1)
      open.push({ cell: next, g: g + 1, f: g + 1 + distance(next, goal) })
    }
  }
  throw Error('No route available')
}

export function arbitrate(before, choices, priority, locked) {
  const owner = new Map(before.map((p, i) => [p, i]))
  const target = before.map(() => -1),
    reserved = new Set()
  for (const i of locked) {
    target[i] = before[i]
    reserved.add(before[i])
  }
  function plan(i) {
    const here = before[i]
    for (const cell of choices[i]) {
      if (reserved.has(cell)) continue
      const other = owner.get(cell)
      if (other !== undefined && target[other] === here) continue
      reserved.add(cell)
      target[i] = cell
      if (other !== undefined && target[other] < 0 && !plan(other)) {
        // A failed child keeps its current cell, including the reservation.
        target[i] = -1
        continue
      }
      return true
    }
    reserved.add(here)
    target[i] = here
    return false
  }
  for (const i of priority) if (target[i] < 0) plan(i)
  return target
}

export function validate(before, after) {
  const moves = new Map(before.map((p, i) => [p, after[i]]))
  if (before.length !== after.length || moves.size !== before.length)
    throw Error('Invalid occupancy')
  if (new Set(after).size !== after.length) throw Error('Vertex collision')
  for (const [p, q] of moves) {
    if (!graph.has(p) || (p !== q && !graph.get(p).includes(q))) throw Error('Invalid move')
    if (p !== q && moves.get(q) === p) throw Error('Head-on edge swap')
  }
}
