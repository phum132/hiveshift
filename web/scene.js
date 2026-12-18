import * as T from './vendor.js'

const colors = ['#b3bfcb', '#45caff', '#ffab48', '#64ffd3', '#64ffd3']
const vector = new T.Vector3()
const d = new T.Object3D()
const solid = new T.MeshStandardMaterial({ roughness: 0.78, metalness: 0.08 })
const flat = new T.MeshBasicMaterial()
const cube = new T.BoxGeometry(1, 1, 1)
const paint = new T.Color()
const put = (batch, i, x, y, z, w, h, l, color, angle = 0) => {
  d.position.set(x, y, z)
  d.scale.set(w, h, l)
  d.rotation.y = angle
  d.updateMatrix()
  batch.setMatrixAt(i, d.matrix)
  batch.setColorAt(i, paint.set(color))
}
function instances(parent, count, mat = solid, geo = cube) {
  const b = new T.InstancedMesh(geo, mat, count)
  b.frustumCulled = false
  parent.add(b)
  return b
}
function update(b) {
  b.instanceMatrix.needsUpdate = true
  if (b.instanceColor) b.instanceColor.needsUpdate = true
}
function drawTexture(w, h, producer) {
  const cv = document.createElement('canvas')
  cv.width = w
  cv.height = h
  producer(cv.getContext('2d'))
  const map = new T.CanvasTexture(cv)
  map.colorSpace = T.SRGBColorSpace
  map.anisotropy = 8
  return map
}
function markings(floor) {
  const { width: W, height: H } = floor
  const S = 64
  return drawTexture(W * S, H * S, (c) => {
    c.scale(S, S)
    c.fillStyle = '#394958'
    c.fillRect(0, 0, W, H)
    c.strokeStyle = '#4a5a68'
    c.lineWidth = 0.018
    for (let x = 0; x <= W; x++) c.strokeRect(x, 0, 1, H)
    for (let z = 0; z <= H; z++) c.strokeRect(0, z, W, 1)
    c.fillStyle = '#2b3846'
    for (let z of [8, 15, 22]) c.fillRect(0, z - 1.5, W, 3)
    for (let x of [2, 12.5, 23, 33.5, 44]) c.fillRect(x - 1, 0, 2, H)
    // Road edging, crosswalks, center lines and direction arrows.
    for (let z of [8, 15, 22]) {
      c.fillStyle = '#adbbc994'
      c.setLineDash([0.45, 0.34])
      c.lineWidth = 0.045
      c.strokeStyle = '#98adbd99'
      c.beginPath()
      c.moveTo(1, z)
      c.lineTo(W - 1, z)
      c.stroke()
      c.setLineDash([])
      for (let x = 5; x < W - 3; x += 5) {
        for (let dir of [-1, 1]) {
          c.save()
          c.translate(x, z - dir * 0.65)
          c.scale(dir, 1)
          c.beginPath()
          c.moveTo(-0.16, -0.2)
          c.lineTo(0.2, 0)
          c.lineTo(-0.16, 0.2)
          c.lineWidth = 0.085
          c.stroke()
          c.restore()
        }
      }
    }
    for (let [x, z, w, h] of floor.shelves) {
      c.save()
      c.fillStyle = '#151f2c'
      c.shadowColor = '#040b13cc'
      c.shadowBlur = 25
      c.shadowOffsetY = 13
      c.shadowOffsetX = 13
      c.fillRect(x - 0.04, z - 0.03, w + 0.08, h + 0.06)
      c.restore()
      c.lineWidth = 0.044
      c.strokeStyle = '#fdc366'
      c.strokeRect(x - 0.17, z - 0.17, w + 0.34, h + 0.34)
      for (let j = 0; j < w; j++) {
        c.fillStyle = '#f8bb5577'
        c.fillRect(x + j + 0.16, z - 0.35, 0.68, 0.062)
        c.fillRect(x + j + 0.16, z + h + 0.3, 0.68, 0.062)
      }
    }
    for (let cell of [...floor.chargers, ...floor.docks]) {
      const dock = floor.docks.includes(cell)
      let x = cell % W,
        z = Math.floor(cell / W),
        color = dock ? '#ba94ff' : '#4cedbd'
      c.fillStyle = dock ? '#554577' : '#12665b'
      c.fillRect(x - 0.08, z - 0.06, 1.16, 1.12)
      c.strokeStyle = color
      c.lineWidth = 0.065
      c.strokeRect(x - 0.07, z - 0.05, 1.14, 1.1)
      c.fillStyle = '#f2fbff'
      c.font = 'bold .52px sans-serif'
      c.textAlign = 'center'
      c.fillText(dock ? '▣' : 'ϟ', x + 0.5, z + 0.68)
    }
    c.fillStyle = '#ffd489'
    for (let i = 0; i < 10; i++)
      for (let x of [0.4, W - 2.2])
        for (let z of [0.34, H - 0.8]) {
          c.save()
          c.translate(x + i * 0.18, z)
          c.rotate(0.35)
          c.fillRect(0, 0, 0.085, 0.36)
          c.restore()
        }
  })
}

export function createWorld(root, select, hover) {
  const scene = new T.Scene(),
    cam = new T.OrthographicCamera(-30, 30, 20, -20, 0.1, 350)
  const renderer = new T.WebGLRenderer({
    antialias: true,
    alpha: true,
    preserveDrawingBuffer: true,
  })
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
  root.appendChild(renderer.domElement)
  const ctl = new T.OrbitControls(cam, renderer.domElement)
  ctl.enableDamping = true
  ctl.dampingFactor = 0.15
  ctl.minZoom = 0.65
  ctl.maxZoom = 6
  ctl.maxPolarAngle = Math.PI * 0.475
  ctl.zoomToCursor = true
  const cursor = new T.Vector2()
  const light = new T.DirectionalLight(0xfff2dc, 2)
  light.position.set(-14, 30, 17)
  scene.add(light, new T.HemisphereLight(0xe1f1ff, 0x657997, 1.92))
  const side = new T.DirectionalLight(0x8ccaff, 1.15)
  side.position.set(15, 16, -30)
  scene.add(side)
  const board = new T.Group()
  scene.add(board)
  let f,
    W,
    H,
    heatLayer,
    rackMesh,
    selected = -1,
    follow = false,
    heat = false,
    paths = true,
    top = false
  let state,
    prev,
    visits,
    poses = [],
    floors = false
  const X = (c) => (c % W) - (W - 1) / 2,
    Z = (c) => Math.floor(c / W) - (H - 1) / 2
  const point = new T.Group()
  const ring = new T.Mesh(
    new T.RingGeometry(0.57, 0.67, 48),
    new T.MeshBasicMaterial({ color: 0xffffff, side: T.DoubleSide }),
  )
  ring.rotation.x = -Math.PI / 2
  point.add(ring)
  scene.add(point)
  point.visible = false
  const rounded = new T.RoundedBoxGeometry(1, 1, 1, 1, 0.15)
  const under = drawTexture(64, 64, (c) => {
    const g = c.createRadialGradient(32, 32, 4, 32, 32, 32)
    g.addColorStop(0, 'rgba(0,0,0,1)')
    g.addColorStop(0.56, 'rgba(0,0,0,.74)')
    g.addColorStop(1, 'rgba(0,0,0,0)')
    c.fillStyle = g
    c.fillRect(0, 0, 64, 64)
  })
  const shade = new T.MeshBasicMaterial({ transparent: true, map: under, depthWrite: false })
  const heatMat = new T.MeshBasicMaterial({ transparent: true, opacity: 0.71, depthWrite: false })
  const plane = new T.PlaneGeometry(1, 1)
  plane.rotateX(-Math.PI / 2)
  function construct(layout) {
    f = layout
    W = f.width
    H = f.height
    const body = [],
      shelves = [],
      lit = []
    body.push(
      [0, -0.56, 0, W + 0.84, 0.62, H + 0.84, '#172536'],
      [0, -0.2, 0, W + 0.48, 0.32, H + 0.48, '#6e8595'],
    )
    for (let sign of [-1, 1]) {
      body.push([0, -0.07, sign * (H / 2 + 0.15), W + 0.5, 0.18, 0.18, '#94acbd'])
      for (let i = -20; i <= 20; i += 5)
        lit.push([i, -0.42, sign * (H / 2 + 0.432), 3.4, 0.06, 0.04, '#43c7cf'])
      body.push([sign * (W / 2 + 0.16), -0.07, 0, 0.18, 0.17, H + 0.4, '#94acbd'])
    }
    const floor = new T.Mesh(
      new T.PlaneGeometry(W, H),
      new T.MeshBasicMaterial({ map: markings(f) }),
    )
    floor.rotation.x = -Math.PI / 2
    board.add(floor)
    let seed = 43
    const rnd = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
    const tones = [
      '#c38c58',
      '#e9bd88',
      '#cda77a',
      '#b78450',
      '#dea05e',
      '#c29b75',
      '#e5c399',
      '#91a8bd',
      '#7290a1',
      '#e0914f',
    ]
    for (let [x, z, w] of layout.shelves) {
      const a = x - W / 2,
        b = z - H / 2 + 1
      for (let sign of [-1, 1]) {
        for (let dx of [0.06, 2.34, 4.66, 6.94]) {
          shelves.push([a + dx, 1.25, b + sign * 0.908, 0.115, 2.5, 0.115, '#6b889d'])
          shelves.push([a + dx, 0.19, b + sign * 0.908, 0.18, 0.36, 0.18, '#f6af41'])
        }
        for (let level = 0; level < 3; level++) {
          const y = 0.15 + level * 0.82
          shelves.push([a + 3.5, y, b + sign * 0.445, 6.96, 0.085, 0.89, '#344657'])
          shelves.push([a + 3.5, y + 0.015, b + sign * 0.91, 6.94, 0.084, 0.082, '#de8040'])
          for (let j = 0; j < 9; j++) {
            if (rnd() < 0.13) continue
            let h = 0.38 + 0.28 * rnd(),
              x0 = a + 0.45 + j * 0.76,
              z0 = b + sign * 0.46
            const blue = rnd() < 0.18
            shelves.push([
              x0,
              y + 0.043 + h / 2,
              z0,
              0.665,
              h,
              0.74,
              blue ? '#4a7696' : tones[Math.floor(rnd() * tones.length)],
            ])
            if (level === 2)
              shelves.push([x0, y + 0.05 + h, z0, 0.115, 0.02, 0.72, blue ? '#76a6bb' : '#f2c894'])
            if (rnd() < 0.6)
              shelves.push([
                x0 - 0.09,
                y + h * 0.65,
                z0 + sign * 0.373,
                0.23,
                0.12,
                0.016,
                '#f4ecdb',
              ])
          }
        }
      }
    }
    for (let cell of layout.docks) {
      let s = Math.sign(Z(cell)),
        x = X(cell),
        z = s * (H / 2 + 0.38)
      body.push([x, 0.25, z, 1.45, 0.52, 0.65, '#574c7a'], [x, 0.53, z, 1.39, 0.09, 0.6, '#9376c7'])
      for (let a = -0.5; a < 0.55; a += 0.2)
        body.push([x + a, 0.6, z, 0.106, 0.085, 0.55, '#d3c5ee'])
      lit.push([x, 0.37, z + s * 0.34, 1.25, 0.11, 0.06, '#d8aaff'])
    }
    for (let cell of layout.chargers) {
      let x = Math.sign(X(cell)) * (W / 2 + 0.27),
        z = Z(cell)
      body.push([x, 0.4, z, 0.54, 0.84, 1.06, '#255e62'], [x, 0.84, z, 0.53, 0.1, 1, '#94e1ce'])
      lit.push(
        [x, 0.9, z, 0.34, 0.05, 0.72, '#43ffd0'],
        [x + Math.sign(x) * 0.28, 0.53, z, 0.04, 0.11, 0.8, '#59ffce'],
      )
    }
    for (let [objects, material] of [
      [body, solid],
      [shelves, solid],
      [lit, flat],
    ]) {
      const batch = instances(board, objects.length, material)
      objects.forEach((v, i) => put(batch, i, ...v))
      if (objects === shelves) rackMesh = batch
    }
    heatLayer = instances(board, W * H, heatMat, plane)
    heatLayer.visible = false
    const grid = new T.GridHelper(180, 180, 0x374451, 0x44566f)
    grid.material.transparent = true
    grid.material.opacity = 0.15
    grid.position.y = -1
    scene.add(grid)
    floors = true
    resetView(false)
  }
  function resize() {
    let w = root.clientWidth,
      h = root.clientHeight
    if (!w || !h) return
    let width = Math.max(
      top ? 50 : 55,
      ((top ? 33 : 36) * w) / Math.max(1, h - Math.min(167, h * 0.26)),
    )
    cam.left = -width / 2
    cam.right = width / 2
    cam.top = (width * h) / w / 2
    cam.bottom = -cam.top
    cam.updateProjectionMatrix()
    renderer.setSize(w, h, false)
  }
  function resetView(overhead = false) {
    top = overhead
    follow = false
    ctl.target.set(0, 0, 0)
    cam.zoom = 1
    cam.position.copy(top ? new T.Vector3(0, 82, 0.01) : new T.Vector3(30, 60, 74))
    resize()
    ctl.update()
  }
  new ResizeObserver(resize).observe(root)
  const pool = Array.from({ length: 8 }, (_, i) =>
    instances(
      scene,
      160,
      i === 0 ? shade : i === 3 || i === 4 ? flat : solid,
      i === 0 ? plane : i === 1 || i === 2 ? rounded : cube,
    ),
  )
  const routes = instances(
    scene,
    160 * 14,
    new T.MeshBasicMaterial({ transparent: true, opacity: 0.65, depthWrite: false }),
  )
  function road() {
    if (!state) return
    let j = 0
    state.bots.forEach((robot, i) => {
      const [pos0, m] = robot,
        path = robot[8]
      let pos = pos0
      if (i !== selected && (!paths || heat || i % 4 !== 0 || m === 0)) return
      for (let cell of path.slice(0, i === selected ? 14 : 6)) {
        let width = i === selected ? 0.164 : 0.088
        put(
          routes,
          j++,
          (X(cell) + X(pos)) / 2,
          0.038,
          (Z(cell) + Z(pos)) / 2,
          cell === pos ? 0 : Math.abs(X(cell) - X(pos)) + width,
          0.016,
          Math.abs(Z(cell) - Z(pos)) + width,
          i === selected ? '#ffffff' : colors[m],
        )
        pos = cell
      }
    })
    routes.count = j
    update(routes)
  }
  function field() {
    heatLayer.visible = heat
    rackMesh.visible = !heat
    if (!heat) return
    let peak = Math.max(1, ...visits),
      j = 0
    visits.forEach((n, cell) => {
      if (!n) return
      let r = Math.sqrt(n / peak)
      put(
        heatLayer,
        j++,
        X(cell),
        0.014,
        Z(cell),
        0.97,
        1,
        0.97,
        paint.setHSL(0.64 - 0.64 * r, 0.9, 0.36 + 0.24 * r),
      )
    })
    heatLayer.count = j
    update(heatLayer)
  }
  function frame(s, reset = false) {
    if (!floors) construct(s.floor)
    if (reset || !state) {
      prev = s
      poses = []
      visits = s.visits.slice()
      selected = -1
      follow = false
    } else {
      prev = state
      for (let b of s.bots) visits[b[0]]++
    }
    state = s
    road()
    field()
  }
  function render(t) {
    if (!state) return
    let j = 0
    const p = t * t * (3 - 2 * t)
    state.bots.forEach(([cell, m, , , , , heading], i) => {
      let old = prev.bots[i][0],
        x = X(old) + (X(cell) - X(old)) * p,
        z = Z(old) + (Z(cell) - Z(old)) * p
      let color = colors[m],
        rot = (heading * Math.PI) / 2
      poses[i] = [x, z]
      put(pool[0], i, x + 0.065, 0.052, z + 0.08, 1.43, 1, 1.4, '#ffffff')
      put(pool[1], i, x, 0.19, z, 0.87, 0.32, 0.87, '#101a26', rot)
      put(pool[2], i, x, 0.395, z, 0.865, 0.32, 0.86, color, rot)
      put(pool[3], i, x, 0.565, z, 0.64, 0.034, 0.61, m === 2 ? '#5c3417' : '#193148', rot)
      put(
        pool[4],
        i,
        x + Math.sin(rot) * 0.44,
        0.32,
        z + Math.cos(rot) * 0.44,
        0.51,
        0.1,
        0.035,
        '#fdffff',
        rot,
      )
      put(pool[5], i, x, 0.593, z, 0.31, 0.04, 0.23, m === 2 ? '#ffb434' : '#d7faff', rot)
      if (m === 2) {
        put(pool[6], j, x, 0.785, z, 0.61, 0.44, 0.57, '#e79332', rot)
        put(pool[7], j++, x, 1.012, z, 0.124, 0.015, 0.57, '#ffe1a0', rot)
      }
    })
    pool.forEach((batch, k) => {
      batch.count = k > 5 ? j : state.n
      update(batch)
    })
    point.visible = selected >= 0
    if (point.visible) {
      let [x, z] = poses[selected]
      point.position.set(x, 0.09, z)
      if (follow) {
        const delta = vector.set(x, 0, z).sub(ctl.target)
        cam.position.add(delta)
        ctl.target.add(delta)
      }
    }
    ctl.update()
    renderer.render(scene, cam)
  }
  function pick(event) {
    if (!state) return -1
    const box = root.getBoundingClientRect()
    cursor.set(
      ((event.clientX - box.left) / box.width) * 2 - 1,
      1 - ((event.clientY - box.top) / box.height) * 2,
    )
    let best = -1,
      r = 22
    poses.forEach(([x, z], i) => {
      vector.set(x, 0.53, z).project(cam)
      let dist = Math.hypot(
        ((cursor.x - vector.x) * box.width) / 2,
        ((cursor.y - vector.y) * box.height) / 2,
      )
      if (dist < r) {
        best = i
        r = dist
      }
    })
    return best
  }
  let down
  root.addEventListener('pointerdown', (e) => (down = [e.clientX, e.clientY]))
  root.addEventListener('pointerup', (e) => {
    if (down && Math.hypot(e.clientX - down[0], e.clientY - down[1]) < 4) select(pick(e))
    down = null
  })
  root.addEventListener('pointermove', (e) => {
    if (e.buttons === 0) hover(pick(e), e)
  })
  root.addEventListener('pointerleave', () => hover(-1))
  return {
    frame,
    render,
    resetView,
    zoom(v) {
      cam.zoom = T.MathUtils.clamp(cam.zoom * v, 0.65, 6)
      cam.updateProjectionMatrix()
    },
    select(i) {
      selected = i
      follow = false
      road()
    },
    follow() {
      follow = !follow
      if (follow) {
        cam.zoom = Math.max(cam.zoom, 2.6)
        cam.updateProjectionMatrix()
      }
      return follow
    },
    heat() {
      heat = !heat
      field()
      road()
      return heat
    },
    paths() {
      paths = !paths
      road()
      return paths
    },
  }
}
