# HiveShift

**How much does the dispatch rule matter when the robots use the same path planner?** HiveShift lets you run a warehouse with up to 160 autonomous mobile robots, inspect individual decisions, and replay paired experiments.

[**Launch the live 3D simulator**](https://phum132.github.io/hiveshift/) · [18-second walkthrough](docs/walkthrough.mp4) · [Case study](docs/case-study.pdf) · [Raw benchmark](web/benchmark.json) · [Design notes](docs/architecture.md) · [คู่มือภาษาไทย](docs/quickstart-th.md)

Choose **New run** to simulate 1–160 robots in your browser. Set the dispatch rule and random seed, then share the updated URL to reproduce the starting conditions. Each tab runs its own simulation in a Web Worker. No installation or login is needed.

Try [nearest pickup](https://phum132.github.io/hiveshift/?robots=100&policy=nearest&seed=42) and [FIFO](https://phum132.github.io/hiveshift/?robots=100&policy=fifo&seed=42) with the same 100 robots. Compare deliveries at the same simulated time. **Benchmark** shows your current run above a fixed reference table.

![HiveShift dashboard with one hundred robots navigating a 3D warehouse](docs/overview.png)

In five paired runs with 100 robots, nearest-pickup dispatch completed **32.0% more orders** than FIFO. Robots also spent **12.1% more ticks waiting**. The distance traveled barely changed. This is a result for one simulated floor under continuous demand.

## Run the Python engine locally

Use Python 3.11–3.13 and a browser with WebGL 2. The browser assets are bundled. No Node.js setup is needed to run the simulator.

**Windows** · Extract the repository, then double-click `Run-HiveShift.cmd`. The first launch creates a local virtual environment and installs dependencies. Close the server with Ctrl+C.

**macOS or Linux** · From the repository root, run

```bash
python3 -m venv .venv
source .venv/bin/activate
python -m pip install -e ".[dev]"
python -m hiveshift
```

For a fixed address or headless use, run `python -m hiveshift --port 8000 --no-browser` and open [localhost:8000](http://127.0.0.1:8000/). The server binds to loopback and gives every WebSocket a separate simulation.

### A 60-second tour

1. Select an orange robot or click a delivery event. Hit **Track robot** and watch its battery, order and target change.
2. Toggle **Routes**. A sampled subset shows up to six planned cells, while the selected robot shows up to fourteen in white. A priority conflict can change the next move.
3. Choose the overhead view and turn on **Heatmap**. The colors show how often cells have been occupied since tick zero. A hot spot can be a busy lane or a stationary charging robot.
4. Open **New run** next to **Fleet overview**, switch to FIFO and keep seed 42. Compare two runs at the same tick. The initial live view has 90 warm-up ticks. Reset and shared configurations start at tick zero.
5. Open **Benchmark** to inspect the recorded comparison or download its JSON. Playback speed affects wall time only.

Drag to orbit, right-drag to pan and scroll to zoom. Press **Space** to pause and **.** to step a single tick.

![Occupancy heatmap from a live run](docs/traffic.png)

## Experiment

Both policies use the same floor, initial fleet, seeded stream of pickup/drop pairs, energy model and motion planner. Each starts from tick zero with no warm-up. A permanent backlog replenishes as work is assigned, so faster runs consume a longer prefix of the order stream. Nearest pickup uses Manhattan distance and switches to the oldest job once its age reaches 50 ticks.

| Mean per 600-second run | Nearest pickup | FIFO |
|:--|--:|--:|
| Completed orders | **1,070.0** | 810.8 |
| Mean order lead time | **65.28 s** | 85.62 s |
| Travel | 54.17 km | 54.55 km |
| Waiting robot-ticks | 3,581.6 | **3,195.8** |
| Full recharges | 96.4 | 95.4 |

Seeds were 7, 19, 42, 81 and 113. Each run checked 600 transitions. All ten runs finished without a vertex or edge-swap violation. Lead time includes queueing and is measured only for delivered orders. Wait ticks count a robot that still has a destination and fails to move. Charging and unassigned time are excluded.

```bash
python -m hiveshift.experiment
python -m hiveshift.experiment --robots 160 --seconds 1500 --seeds 73 42 10
python -m pytest
python -m ruff check hiveshift tests
```

Use `python -m hiveshift.experiment --publish` with the default parameters to regenerate the local benchmark JSON and replay. This command only writes files to `web/`.

### How much does a larger fleet help?

On this floor, **100 robots using nearest pickup completed 1,070 orders**, about 92% of the 1,167 orders completed by 160 robots using FIFO. That makes the dispatch rule worth testing before expanding the fleet.

| Fleet and raw data | Orders with FIFO | Orders with nearest pickup | Orders per robot with nearest pickup | Time spent waiting with nearest pickup |
|:--|--:|--:|--:|--:|
| [50 robots](docs/fleet-50.json) | 434.4 | 535.4 | 10.71 | 3.1% |
| [100 robots](web/benchmark.json) | 810.8 | 1,070.0 | 10.70 | 6.0% |
| [160 robots](docs/fleet-160.json) | 1,167.4 | 1,529.2 | 9.56 | 9.2% |

These are means over five 600-second runs per configuration, using the seeds above. Waiting time is the share of all robot-ticks spent unable to move toward a destination. With nearest pickup, increasing the fleet from 100 to 160 raised throughput by 42.9% while waiting grew from 6.0% to 9.2%. The starting fleet and initial queue size vary with fleet size. This comparison does not isolate the cause of the slowdown or predict equipment costs.

Reproduce the two additional fleet sizes with the same defaults.

```bash
python -m hiveshift.experiment --robots 50
python -m hiveshift.experiment --robots 160
```

## Architecture

```mermaid
flowchart LR
    Orders[Seeded backlog] --> Dispatch[NumPy assignment]
    Dispatch --> Paths[A* route cache]
    Paths --> Resolve[Priority inheritance and backtracking]
    Resolve --> Check{Validate step}
    Check -->|Safe| Commit[Commit positions and energy]
    Check -->|Conflict| Halt[Stop run]
    Commit --> Dispatch
    Commit --> API[FastAPI WebSocket]
    Commit --> Capture[Python reference data]
    API --> UI[Three.js console]
    Worker[In-browser simulation] --> UI
    Capture --> Tests[Parity tests]
    Worker --> Tests
```

| Component | Source |
|---|---|
| Traversable grid, shelf faces and stations | [floor.py](hiveshift/floor.py) |
| Shortest paths, reservations and safety checks | [planner.py](hiveshift/planner.py) |
| Assignment, energy, runtime metrics | [engine.py](hiveshift/engine.py) |
| Per-session socket and bounded commands | [server.py](hiveshift/server.py) |
| Seeded runs and portable snapshots | [experiment.py](hiveshift/experiment.py) |
| Instanced meshes and camera controls | [scene.js](web/scene.js) |
| Dashboard and playback | [app.js](web/app.js) |
| Browser simulation and motion planning | [worker.mjs](web/worker.mjs), [engine.mjs](web/engine.mjs), [planner.mjs](web/planner.mjs) |

### Portfolio demo and CI

GitHub Pages and the standalone file run the JavaScript engine in a Web Worker. The local FastAPI app runs the Python engine over WebSocket. Both use the same dashboard and snapshot format. The test suite compares 180 Python snapshots in `web/replay.bin` and 30 benchmark runs with the browser engine. The snapshots are test data only. Build the standalone page using Node.js 22 and npm from the repository root.

```bash
npm ci --prefix tools
node --test tests/browser.mjs
node tools/build.mjs
```

Open `dist/HiveShift.html` directly in a modern browser with WebGL 2. The [CI workflow](.github/workflows/ci.yml) tests three Python versions and packages this HTML as an artifact. The [Pages workflow](.github/workflows/pages.yml) is manual. Select GitHub Actions as the Pages source, then run **Publish live simulator** after pushing the repository.

### Scope

This is a discrete-time simulation. One cell is one metre and one tick is one simulated second. Collision checks cover cell occupancy and direct edge swaps. The model omits acceleration, localization error, payload overhang and stopping distance. An animation can interpolate between safe endpoints without modeling continuous body clearance. Dense traffic can still starve a robot. No general deadlock-free or real-world performance guarantee is assumed.

Bundled libraries and fonts are covered by their [respective notices](THIRD_PARTY_NOTICES.txt).
