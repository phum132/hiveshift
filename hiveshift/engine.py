"""Discrete-event warehouse model; the renderer never decides a move."""

from collections import deque
from dataclasses import dataclass, field
from random import Random

import numpy as np

from .floor import warehouse
from .planner import arbitrate, astar, validate

IDLE, PICK, CARRY, PLUG, CHARGING = range(5)
POLICIES = ("nearest", "fifo")
RESERVE = 30.0
WINDOW = 60


@dataclass(frozen=True, slots=True)
class Order:
    id: int
    pick: int
    drop: int
    issued: int


@dataclass(slots=True)
class Bot:
    cell: int
    battery: float
    mode: int = IDLE
    goal: int | None = None
    job: Order | None = None
    path: deque[int] = field(default_factory=deque)
    stall: int = 0
    trip: int = 0
    delivered: int = 0
    last: int = -1
    direction: int = 0

    def enter(self, mode: int, goal: int | None = None):
        self.mode, self.goal = mode, goal
        self.trip = self.stall = 0
        self.path.clear()


class Simulation:
    """One tick is one simulated second. One horizontal or vertical step is one metre."""

    def __init__(self, count: int = 100, seed: int = 42, policy: str = "nearest"):
        if not 1 <= count <= 160 or policy not in POLICIES:
            raise ValueError("Unsupported fleet or policy")
        self.floor = warehouse()
        self.seed = seed
        self.policy = policy
        self.tick = self.done = self.meters = self.waits = self.checks = 0
        self.cycles = self.diversions = self.max_stall = self.total_lead = 0
        self.order_counter = 0
        self.orders = []
        self.recent = deque(maxlen=WINDOW)
        self.activity = deque(maxlen=8)
        self.visits = np.zeros(self.floor.height * self.floor.width, dtype=np.int32)
        self.hist = deque(maxlen=60)
        self.rng = Random(seed)
        places = [p for p in self.floor.graph if p not in self.floor.chargers + self.floor.docks]
        self.bots = [Bot(pos, self.rng.uniform(22, 100)) for pos in self.rng.sample(places, count)]
        self.free = set(self.floor.chargers)
        self._feed(count + 32)
        self._dispatch()
        self._feed(32)

    def _feed(self, n):
        """Draw the same sequence of orders for either policy."""
        while len(self.orders) < n:
            self.order_counter += 1
            self.orders.append(
                Order(
                    self.order_counter,
                    self.rng.choice(self.floor.pickups),
                    self.rng.choice(self.floor.docks),
                    self.tick,
                )
            )

    def _dispatch(self):
        idle = []
        # Critical requests first, while preserving ID order for job dispatch.
        for i, b in sorted(enumerate(self.bots), key=lambda pair: min(RESERVE, pair[1].battery)):
            if b.mode != IDLE:
                continue
            if b.battery < RESERVE:
                if self.free:
                    port = min(self.free, key=lambda x: (self.floor.distance(b.cell, x), x))
                    self.free.remove(port)
                    b.enter(PLUG, port)
                continue
            idle.append(i)
        if not idle:
            return
        self._feed(max(32, len(idle)))
        cells = np.asarray([o.pick for o in self.orders])
        w = self.floor.width
        for i in idle:
            b = self.bots[i]
            if self.policy == "nearest" and self.tick - self.orders[0].issued < 50:
                scores = np.abs(cells % w - b.cell % w) + np.abs(cells // w - b.cell // w)
                j = int(np.argmin(scores))
            else:
                j = 0
            b.job = self.orders.pop(j)
            cells = np.delete(cells, j)
            b.enter(PICK, b.job.pick)

    def _arrivals(self):
        completed = 0
        for i, b in enumerate(self.bots):
            if b.mode == CHARGING:
                b.battery = min(100.0, b.battery + 3.4)
                if b.battery >= 99.99:
                    self.free.add(b.cell)
                    self.cycles += 1
                    b.enter(IDLE)
                    self.activity.appendleft((self.tick, i, "charged"))
            elif b.cell == b.goal:
                if b.mode == PICK:
                    b.enter(CARRY, b.job.drop)
                elif b.mode == CARRY:
                    self.total_lead += self.tick - b.job.issued
                    b.delivered += 1
                    b.job = None
                    b.enter(IDLE)
                    completed += 1
                    self.activity.appendleft((self.tick, i, "delivered"))
                elif b.mode == PLUG:
                    b.enter(CHARGING, b.cell)
                    self.activity.appendleft((self.tick, i, "docked"))
        self.done += completed
        self.recent.append(completed)

    def _choices(self, i, b):
        adj = self.floor.graph[b.cell]
        if b.goal is None or b.goal == b.cell:
            return [b.cell, *adj]
        if not b.path:
            b.path = deque(astar(self.floor, b.cell, b.goal))
        first = b.path[0]
        others = [x for x in adj if x != first]
        others.sort(
            key=lambda x: (
                x == b.last,
                self.floor.distance(x, b.goal),
                (x * 13 + i + self.tick // 3) % 17,
            )
        )
        # A waiting robot yields only when its cell was claimed, or after two lost rounds.
        if b.stall >= 2:
            return [first, *others, b.cell]
        return [first, b.cell, *others]

    def step(self):
        self.tick += 1
        self._arrivals()
        self._dispatch()
        self._feed(32)
        bots = self.bots
        before = [b.cell for b in bots]
        locked = {
            i
            for i, b in enumerate(bots)
            if b.mode == CHARGING or (b.mode == IDLE and b.battery < 13) or b.cell == b.goal
        }
        choices = [self._choices(i, b) for i, b in enumerate(bots)]
        priority = sorted(
            range(len(bots)),
            key=lambda i: (
                bots[i].mode == PLUG,
                bots[i].trip + 2 * bots[i].stall,
                (self.tick + i) % len(bots),
            ),
            reverse=True,
        )
        after = arbitrate(before, choices, priority, locked)
        validate(self.floor, before, after)
        self.checks += 1
        for b, nxt in zip(bots, after, strict=True):
            if b.mode == CHARGING:
                continue
            if b.goal is not None:
                b.trip += 1
            moving = nxt != b.cell
            if moving:
                delta = nxt - b.cell
                b.direction = {1: 1, -1: 3, self.floor.width: 0, -self.floor.width: 2}[delta]
                if b.path and nxt == b.path[0]:
                    b.path.popleft()
                else:
                    self.diversions += 1
                    b.path.clear()
                b.last, b.cell = b.cell, nxt
                b.stall = 0
                self.meters += 1
            elif b.goal is not None and b.cell != b.goal:
                self.waits += 1
                b.stall += 1
                self.max_stall = max(self.max_stall, b.stall)
            # Soft energy model: low robots queue for a bay; idle robots sleep.
            b.battery = max(
                0.0, b.battery - (0.135 if moving else (0.018 if b.goal is not None else 0.0))
            )
            if b.battery <= 0:
                raise RuntimeError("Energy exhausted: stop instead of moving an unpowered robot")
        self.visits[after] += 1
        self.hist.append(sum(self.recent))

    def advance(self, seconds):
        for _ in range(seconds):
            self.step()
        return self

    def snapshot(self):
        return dict(
            t=self.tick,
            n=len(self.bots),
            seed=self.seed,
            policy=self.policy,
            done=self.done,
            moved=self.meters,
            waits=self.waits,
            diversions=self.diversions,
            cycles=self.cycles,
            checks=self.checks,
            maxStall=self.max_stall,
            lead=round(self.total_lead / max(1, self.done), 1),
            queue=len(self.orders),
            history=list(self.hist),
            activity=list(self.activity),
            bots=[
                [
                    b.cell,
                    b.mode,
                    round(b.battery, 1),
                    b.goal,
                    b.delivered,
                    b.stall,
                    b.direction,
                    b.job.id if b.job else 0,
                    list(b.path)[:14],
                ]
                for b in self.bots
            ],
        )
