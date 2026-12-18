import { Simulation } from './engine.mjs'

let sim
self.onmessage = ({ data }) => {
  try {
    const reset = data.op === 'reset'
    if (reset) sim = new Simulation(data)
    else if (data.op === 'next' && sim) sim.step()
    else throw Error('Start a new simulation first.')
    self.postMessage(sim.snapshot(reset))
  } catch (e) {
    sim = null
    self.postMessage({ error: e.message })
  }
}
