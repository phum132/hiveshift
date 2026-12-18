import { icons } from './vendor.js'
import { createWorld } from './scene.js'
const $ = (id) => document.getElementById(id)
const svg = (icon) => '<i data-lucide="' + icon + '"></i>'
const num = (x) => x.toLocaleString('en-US')
const bot = (i) => 'AMR-' + String(i + 1).padStart(3, '0')
const modes = ['Queued', 'To pickup', 'Carrying', 'To charger', 'Charging']
const stamp = (t) =>
  [Math.floor(t / 3600), Math.floor(t / 60) % 60, t % 60]
    .map((v) => String(v).padStart(2, '0'))
    .join(':')
const button = (name, run) => ($(name).onclick = run)
let send,
  queuedReset,
  state,
  playing = true,
  speed = 2,
  pending = false,
  selected = -1,
  following = false
let progress = 1,
  last = performance.now(),
  world
function error(msg) {
  $('message').textContent = msg
}
function hover(i, e) {
  const el = $('hover')
  el.textContent = i < 0 ? '' : bot(i) + ' · ' + modes[state.bots[i][1]]
  if (i >= 0) {
    el.style.left = e.offsetX + 'px'
    el.style.top = e.offsetY + 'px'
  }
  $('world').style.cursor = i < 0 ? 'grab' : 'pointer'
}
function inspect() {
  if (selected < 0 || !state) return
  const [cell, m, batt, goal, total, delay, , job] = state.bots[selected]
  $('botname').textContent = bot(selected)
  $('job').textContent = job ? 'Order #' + job : 'No payload'
  $('status').textContent = modes[m]
  $('battery').textContent = batt.toFixed(1) + '%'
  $('level').style.width = batt + '%'
  $('level').style.background = batt < 30 ? '#ffb254' : ''
  $('location').textContent = (cell % 46) + ', ' + Math.floor(cell / 46)
  $('dest').textContent = goal === null ? '—' : (goal % 46) + ', ' + Math.floor(goal / 46)
  $('count').textContent = total
  $('follow').textContent = following ? 'Stop tracking' : 'Track robot'
}
function select(i) {
  selected = i
  following = false
  world.select(i)
  $('inspector').hidden = i < 0
  if (i < 0) return
  $('inspector').innerHTML =
    '<div class="row"><strong id="botname"></strong><button id="hide" title="Close">' +
    svg('x') +
    '</button></div>' +
    ['status', 'job', 'location', 'dest', 'count', 'battery']
      .map(
        (id, j) =>
          '<div class="stat">' +
          ['State', 'Task', 'Cell', 'Target', 'Delivered', 'Battery'][j] +
          '<b id="' +
          id +
          '"></b></div>',
      )
      .join('') +
    '<div class="charge"><div id="level"></div></div><button class="follow" id="follow"></button>'
  button('hide', () => select(-1))
  button('follow', () => {
    following = world.follow()
    inspect()
  })
  icons()
  inspect()
}
function display(s) {
  const groups = [0, 0, 0, 0]
  for (let b of s.bots) groups[[3, 0, 1, 2, 2][b[1]]]++
  $('robots').textContent = s.n
  $('delivered').textContent = num(s.done)
  $('clock').textContent = stamp(s.t)
  $('policy').textContent = s.policy === 'nearest' ? 'Nearest pickup' : 'FIFO'
  $('dist').textContent = (s.moved / 1000).toFixed(2) + ' km'
  $('cycles').textContent = s.cycles
  $('safe').textContent = num(s.checks) + ' ticks checked · 0 collisions'
  let hist = s.history.length ? s.history : [0]
  $('rate').textContent = hist.at(-1)
  let lo = Math.max(0, Math.min(...hist) - 3),
    hi = Math.max(...hist) + 3
  let pts = hist.map((v, i) => [
    2 + ((60 - hist.length + i) * 294) / 59,
    64 - (56 * (v - lo)) / (hi - lo),
  ])
  let path = pts.map(([x, y], i) => (i ? 'L' : 'M') + x.toFixed(2) + ' ' + y.toFixed(2)).join('')
  $('trace').setAttribute('d', path)
  $('area').setAttribute('d', path + 'L296 72L' + pts[0][0] + ' 72Z')
  $('latest').setAttribute('cy', pts.at(-1)[1])
  const colors = ['#4bc3ff', '#ffb258', '#59edc1', '#8592a7']
  $('strip').innerHTML = groups
    .map((n, i) => '<i style="width:' + (n / s.n) * 100 + '%;background:' + colors[i] + '"></i>')
    .join('')
  $('states').innerHTML = groups
    .map(
      (n, i) =>
        '<div class="stat"><span><i style="background:' +
        colors[i] +
        '"></i>' +
        ['To pickup', 'Carrying', 'Charge cycle', 'Queued'][i] +
        '</span><b>' +
        n +
        '</b></div>',
    )
    .join('')
  $('events').innerHTML = s.activity
    .slice(0, 3)
    .map(
      ([t, i, event]) =>
        '<button data-id="' +
        i +
        '">' +
        svg(event === 'delivered' ? 'package-check' : 'battery-charging') +
        '<b>' +
        bot(i) +
        '</b> ' +
        event +
        '<small>' +
        stamp(t).slice(3) +
        '</small></button>',
    )
    .join('')
  $('events')
    .querySelectorAll('button')
    .forEach((b) => (b.onclick = () => select(+b.dataset.id)))
  icons()
  inspect()
}
function receive(s) {
  pending = false
  if (queuedReset) {
    const args = queuedReset
    queuedReset = null
    request(...args)
    return
  }
  if (s.error) {
    play(false)
    error(s.error)
    return
  }
  if (s.floor) {
    $('settings').disabled = false
    hover(-1)
    if (following) world.resetView($('topview').classList.contains('active'))
    selected = -1
    following = false
    $('inspector').hidden = true
  }
  state = s
  progress = playing ? 0 : 1
  world.frame(s, !!s.floor)
  display(s)
  error('')
}
function request(reset = false, n = 100, policy = 'nearest', seed = 42, warmup = 0) {
  if (!send) return
  if (pending) {
    if (reset) queuedReset = [true, n, policy, seed, warmup]
    return
  }
  pending = true
  send(reset ? { op: 'reset', count: n, policy, seed, warmup } : { op: 'next' })
}

function startEngine(transport, name) {
  send = transport
  $('connection').innerHTML = '<b></b>' + name
  const params = new URLSearchParams(location.search)
  const read = (key, min, max, defaultValue) => {
    const value = params.get(key)
    return value && /^\d+$/.test(value) && +value >= min && +value <= max ? +value : defaultValue
  }
  const count = read('robots', 1, 160, 100)
  const seed = read('seed', 0, 999999, 42)
  const policy = params.get('policy') === 'fifo' ? 'fifo' : 'nearest'
  const configured = ['robots', 'seed', 'policy'].some((k) => params.has(k))
  request(true, count, policy, seed, configured ? 0 : 90)
}
function disconnect() {
  send = null
  queuedReset = null
  pending = false
  play(false)
  $('settings').disabled = true
  $('connection').textContent = 'Disconnected'
  error('Session ended. Reload to reconnect.')
}
function browserEngine() {
  const url = URL.createObjectURL(new Blob([window.HIVE_WORKER], { type: 'text/javascript' }))
  const worker = new Worker(url)
  URL.revokeObjectURL(url)
  worker.onmessage = (e) => receive(e.data)
  worker.onerror = disconnect
  startEngine((command) => worker.postMessage(command), 'Live simulation')
}
function pythonEngine() {
  const socket = new WebSocket(
    (location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/ws',
  )
  socket.onopen = () =>
    startEngine((command) => socket.send(JSON.stringify(command)), 'Engine online')
  socket.onmessage = (e) => receive(JSON.parse(e.data))
  socket.onclose = disconnect
}
function animate(t) {
  const dt = Math.min(0.15, (t - last) / 1000)
  last = t
  if (state) {
    if (playing && !$('dialog').open) {
      progress += dt * speed
      if (progress >= 1 && !pending) request()
    }
    world.render(Math.min(1, progress))
  }
  requestAnimationFrame(animate)
}
function play(v) {
  playing = v
  $('play').innerHTML = svg(v ? 'pause' : 'play')
  if (!v) progress = 1
  icons()
}
button('play', () => play(!playing))
button('step', () => {
  play(false)
  request()
})
button('reset', () => {
  if (state && !pending) request(true, state.n, state.policy, state.seed)
})
document.querySelectorAll('[data-speed]').forEach(
  (b) =>
    (b.onclick = () => {
      speed = +b.dataset.speed
      document
        .querySelectorAll('[data-speed]')
        .forEach((el) => el.classList.toggle('active', b === el))
    }),
)
button('paths', () => $('paths').classList.toggle('active', world.paths()))
button('heat', () => {
  let h = world.heat()
  $('heat').classList.toggle('active', h)
  $('heatkey').hidden = !h
  $('legend').hidden = h
})
function view(top) {
  world.resetView(top)
  following = false
  inspect()
  $('iso').classList.toggle('active', !top)
  $('topview').classList.toggle('active', top)
}
button('iso', () => view(false))
button('fit', () => view(false))
button('topview', () => view(true))
button('plus', () => world.zoom(1.22))
button('minus', () => world.zoom(0.82))
button('enlarge', () =>
  document.fullscreenElement
    ? document.exitFullscreen()
    : document.documentElement.requestFullscreen(),
)
button('close', () => $('dialog').close())
function modal(title, body) {
  $('title').textContent = title
  $('body').innerHTML = body
  $('dialog').showModal()
}
button('guide', () =>
  modal(
    'Floor controls',
    '<p>Drag to orbit, right-drag to pan and scroll to zoom. Pick a robot to inspect its task, battery and destination. Use Track robot to follow its movement.</p><p>Space pauses playback. Press the period key for one tick. Each tick represents one simulated second.</p><p>Routes preview the next planned cells for a sample of the fleet. A selected robot gets a white route. The heatmap hides shelves to show cumulative cell occupancy since tick zero.</p><p>Blue robots collect totes. Orange robots carry them to purple dispatch docks. Mint robots reserve and use a charger. Gray robots wait for a free bay.</p><p>Throughput counts deliveries within the last 60 simulated seconds. The chart shows that rolling count over time. The default view starts after 90 simulated seconds. Use New run to change the fleet, dispatch policy or seed and start from zero. Reset repeats your settings.</p>',
  ),
)
button('settings', () => {
  if (!state || !send) return
  modal(
    'New simulation',
    '<form id="config"><label class="fleet">Robots · 1 to 160<input id="size" type="number" inputmode="numeric" min="1" max="160" required value="' +
      state.n +
      '"></label>' +
      '<input id="fleetRange" aria-label="Fleet size" type="range" min="1" max="160" value="' +
      state.n +
      '">' +
      '<div class="presets">' +
      [10, 50, 100, 160]
        .map((n) => '<button type="button" data-count="' + n + '">' + n + '</button>')
        .join('') +
      '</div>' +
      '<label>Dispatch<select id="strategy"><option value="nearest">Nearest pickup</option><option value="fifo">First in, first out</option></select></label>' +
      '<label>Random seed<input required type="number" inputmode="numeric" id="seed" min="0" max="999999" value="' +
      state.seed +
      '"></label>' +
      '<small>Keep the same seed and fleet size to compare dispatch rules. Starting a run resets the clock and all counters.</small>' +
      '<button class="cta">Start new run</button></form>',
  )
  const size = $('size'),
    slider = $('fleetRange')
  const presets = document.querySelectorAll('[data-count]')
  function sync(value) {
    if (value !== undefined) size.value = value
    if (size.validity.valid) slider.value = size.value
    presets.forEach((b) => {
      const active = +b.dataset.count === +size.value
      b.classList.toggle('active', active)
      b.setAttribute('aria-pressed', String(active))
    })
  }
  sync()
  size.oninput = () => sync()
  slider.oninput = () => sync(slider.value)
  presets.forEach((b) => (b.onclick = () => sync(b.dataset.count)))
  $('strategy').value = state.policy
  $('config').onsubmit = (e) => {
    e.preventDefault()
    const n = +size.value,
      policy = $('strategy').value,
      seed = +$('seed').value
    $('dialog').close()
    play(true)
    request(true, n, policy, seed)
    if (location.protocol !== 'file:') {
      const url = new URL(location.href)
      url.search = new URLSearchParams({ robots: n, policy, seed })
      history.replaceState(null, '', url)
    }
  }
})
button('bench', async () => {
  const data = window.HIVE_RESULT ?? (await (await fetch('benchmark.json')).json())
  const { nearest: a, fifo: b } = data.avg
  const rows = [
    ['Orders delivered', 'done'],
    ['Travel (m)', 'meters'],
    ['Wait ticks', 'waits'],
    ['Mean lead time (s)', 'lead'],
    ['Charge cycles', 'cycles'],
  ]
  modal(
    'Dispatch benchmark',
    (state
      ? '<p><strong>Current run</strong> · ' +
        state.n +
        ' robots · ' +
        (state.policy === 'fifo' ? 'FIFO' : 'Nearest pickup') +
        ' · seed ' +
        state.seed +
        '<br>' +
        num(state.done) +
        ' delivered in ' +
        num(state.t) +
        ' s · ' +
        num(state.waits) +
        ' wait ticks</p>'
      : '') +
      '<p>Reference runs · ' +
      data.robots +
      ' robots · ' +
      data.seconds +
      ' seconds per seed<br>Seeds ' +
      data.seeds.join(', ') +
      '</p><table><thead><tr><th>Mean per run</th><th>Nearest</th><th>FIFO</th></tr></thead><tbody>' +
      rows
        .map(
          ([name, k]) =>
            '<tr><td>' + name + '</td><td>' + num(a[k]) + '</td><td>' + num(b[k]) + '</td></tr>',
        )
        .join('') +
      '</tbody></table><p>Nearest pickup delivered <strong>' +
      ((a.done / b.done - 1) * 100).toFixed(1) +
      '% more orders</strong> with ' +
      ((a.waits / b.waits - 1) * 100).toFixed(1) +
      '% more wait ticks. Both policies use the same path planner and a continuously replenished backlog.</p><p>The table uses five fixed seeds. Your current run is shown separately above.</p><a id="raw" download="hiveshift-benchmark.json">Download raw results</a>',
  )
  $('raw').href =
    'data:application/json;charset=utf-8,' + encodeURIComponent(JSON.stringify(data, null, 2))
})
document.addEventListener('keydown', (e) => {
  if ($('dialog').open || e.target.matches('input,select')) return
  if (e.code === 'Space') {
    e.preventDefault()
    play(!playing)
  }
  if (e.key === '.') $('step').click()
  if (e.key === 'Escape') select(-1)
})
icons()
try {
  world = createWorld($('world'), select, hover)
  requestAnimationFrame(animate)
  if (window.HIVE_WORKER) browserEngine()
  else pythonEngine()
} catch (e) {
  error(
    world
      ? 'Simulation unavailable. Enable web workers and refresh.'
      : '3D requires WebGL 2. Enable hardware acceleration and refresh.',
  )
  console.error(e)
}
