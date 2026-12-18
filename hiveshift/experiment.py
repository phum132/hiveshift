"""Run reproducible paired comparisons. No prerecorded performance claims."""

import argparse
import gzip
import json
from pathlib import Path
from statistics import mean

from .engine import POLICIES, Simulation

WEB = Path(__file__).resolve().parent.parent / "web"


def measure(count, seconds, policy, seed):
    s = Simulation(count, seed, policy).advance(seconds)
    return dict(
        seed=seed,
        done=s.done,
        meters=s.meters,
        waits=s.waits,
        cycles=s.cycles,
        checks=s.checks,
        max_stall=s.max_stall,
        lead=round(s.total_lead / max(1, s.done), 2),
    )


def benchmark(count, seconds, seeds):
    runs = {p: [measure(count, seconds, p, i) for i in seeds] for p in POLICIES}
    avg = {
        p: {k: round(mean(r[k] for r in rows), 2) for k in rows[0] if k != "seed"}
        for p, rows in runs.items()
    }
    return dict(robots=count, seconds=seconds, seeds=seeds, runs=runs, avg=avg)


def record(path, duration=180):
    s = Simulation().advance(90)
    frames = []
    for _ in range(duration):
        row = s.snapshot()
        if not frames:
            row.update(floor=s.floor.public(), visits=s.visits.tolist())
        frames.append(row)
        s.step()
    path.write_bytes(gzip.compress(json.dumps(frames, separators=(",", ":")).encode(), mtime=0))


if __name__ == "__main__":
    a = argparse.ArgumentParser()
    a.add_argument("--robots", type=int, default=100)
    a.add_argument("--seconds", type=int, default=600)
    a.add_argument("--seeds", type=int, nargs="+", default=[7, 19, 42, 81, 113])
    a.add_argument(
        "--publish", action="store_true", help="Refresh checked-in benchmark and offline replay"
    )
    args = a.parse_args()
    if args.seconds < 1:
        a.error("seconds must be positive")
    result = benchmark(args.robots, args.seconds, args.seeds)
    print(json.dumps(result, indent=2))
    if args.publish:
        WEB.mkdir(exist_ok=True)
        (WEB / "benchmark.json").write_text(json.dumps(result, indent=2) + "\n", encoding="utf8")
        record(WEB / "replay.bin")
