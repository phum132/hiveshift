from collections import deque

import pytest

from hiveshift.engine import CARRY, CHARGING, IDLE, PICK, PLUG, Simulation
from hiveshift.floor import warehouse
from hiveshift.planner import UnsafeMove, arbitrate, astar, validate


def test_astar_matches_independent_bfs():
    f = warehouse()
    for start in (0, *f.chargers[::5]):
        q = deque([start])
        dist = {start: 0}
        while q:
            u = q.popleft()
            for n in f.graph[u]:
                if n not in dist:
                    dist[n] = dist[u] + 1
                    q.append(n)
        assert len(dist) == len(f.graph)
        for target in [start, *f.pickups[::17], *f.docks]:
            path = astar(f, start, target)
            assert len(path) == dist[target]
            assert ([start] + path)[-1] == target
            assert all(v in f.graph[u] for u, v in zip([start] + path, path, strict=False))
    with pytest.raises(ValueError):
        astar(f, 0, next(iter(f.blocked)))


@pytest.mark.parametrize(
    ("start", "end"),
    [([0, 1], [1, 0]), ([0, 2], [1, 1]), ([0], [2]), ([45], [46]), ([0, 0], [0, 1]), ([0], [])],
)
def test_invalid_transitions_are_rejected(start, end):
    with pytest.raises(UnsafeMove):
        validate(warehouse(), start, end)


def test_yield_and_backtrack():
    opts = [[1, 0], [2, 1], [3, 2]]
    assert arbitrate([0, 1, 2], opts, [0, 1, 2], set()) == [1, 2, 3]
    assert arbitrate([0, 1, 2], opts, [0, 1, 2], {2}) == [0, 1, 2]
    assert arbitrate([0, 1], [[1, 0], [0, 1]], [0, 1], set()) == [0, 1]


def test_safe_rotation():
    before = [0, 1, 47, 46]
    after = arbitrate(before, [[1], [47], [46], [0]], list(range(4)), set())
    assert after == [1, 47, 46, 0]
    validate(warehouse(), before, after)


@pytest.mark.parametrize("policy", ["fifo", "nearest"])
@pytest.mark.parametrize("count", [1, 100, 160])
def test_safety_invariants(policy, count):
    sim = Simulation(count, 73, policy)
    for _ in range(360):
        start = [b.cell for b in sim.bots]
        sim.step()
        end = [b.cell for b in sim.bots]
        assert len(set(end)) == count
        assert set(end).isdisjoint(sim.floor.blocked)
        edges = {(x, y) for x, y in zip(start, end, strict=True) if x != y}
        assert all((y, x) not in edges for x, y in edges)
        reservations = [b.goal for b in sim.bots if b.mode in (CHARGING, PLUG)]
        assert len(set(reservations)) == len(reservations)
        assert set(reservations).isdisjoint(sim.free)
        assert set(reservations) | sim.free == set(sim.floor.chargers)
        assert all(0 < b.battery <= 100 for b in sim.bots)
        assert all((b.job is not None) == (b.mode in (PICK, CARRY)) for b in sim.bots)
    assert sim.done > 0 and sim.checks == 360
    assert sim.done == sum(b.delivered for b in sim.bots)
    assert sim.visits.sum() == count * sim.tick
    assert (
        sim.done + len(sim.orders) + sum(b.job is not None for b in sim.bots) == sim.order_counter
    )


def test_battery_cycle():
    sim = Simulation(1, 42)
    b = sim.bots[0]
    b.enter(IDLE)
    b.job = None
    b.battery = 10
    modes = set()
    for _ in range(145):
        sim.step()
        modes.add(b.mode)
    assert {PLUG, CHARGING, PICK, CARRY} <= modes
    assert sim.cycles == 1 and sim.done > 0


def test_repeatable():
    assert Simulation(50, 7).advance(75).snapshot() == Simulation(50, 7).advance(75).snapshot()
    with pytest.raises(ValueError):
        Simulation(200)
    with pytest.raises(ValueError):
        Simulation(policy="bogus")
