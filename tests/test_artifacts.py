import gzip
import json
from pathlib import Path

from hiveshift.engine import IDLE, PLUG, Simulation
from hiveshift.floor import warehouse
from hiveshift.planner import validate

WEB = Path(__file__).resolve().parents[1] / "web"


def test_limited_charger_prefers_lower_battery():
    s = Simulation(2)
    s.free = {s.floor.chargers[0]}
    for b, energy in zip(s.bots, (19.0, 8.0), strict=True):
        b.enter(IDLE)
        b.job = None
        b.battery = energy
    s._dispatch()
    assert s.bots[0].mode == IDLE
    assert s.bots[1].mode == PLUG


def test_portfolio_replay_has_compatible_frames():
    frames = json.loads(gzip.decompress((WEB / "replay.bin").read_bytes()))
    assert len(frames) == 180
    expected = Simulation().advance(90)
    for x in frames:
        assert len(x["bots"]) == 100
        assert all(len(b) == 9 and isinstance(b[8], list) for b in x["bots"])
        assert x["bots"] == expected.snapshot()["bots"]
        before = [b[0] for b in x["bots"]]
        expected.step()
        validate(warehouse(), before, [b.cell for b in expected.bots])


def test_benchmark_aggregates_match_rows():
    result = json.loads((WEB / "benchmark.json").read_text())
    for policy, records in result["runs"].items():
        assert [row["seed"] for row in records] == result["seeds"]
        assert all(row["checks"] == result["seconds"] for row in records)
        for key, value in result["avg"][policy].items():
            assert abs(value - sum(r[key] for r in records) / len(records)) < 0.006
