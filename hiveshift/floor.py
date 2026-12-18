"""Static occupancy graph. A cell is an integer z * width + x."""

from dataclasses import dataclass
from functools import lru_cache


@dataclass(frozen=True, slots=True)
class Floor:
    width: int
    height: int
    blocked: frozenset[int]
    shelves: tuple[tuple[int, int, int, int], ...]
    pickups: tuple[int, ...]
    docks: tuple[int, ...]
    chargers: tuple[int, ...]
    graph: dict[int, tuple[int, ...]]

    def distance(self, a: int, b: int) -> int:
        return abs(a % self.width - b % self.width) + abs(a // self.width - b // self.width)

    def public(self):
        return dict(
            width=self.width,
            height=self.height,
            shelves=self.shelves,
            docks=self.docks,
            chargers=self.chargers,
        )


@lru_cache(maxsize=1)
def warehouse() -> Floor:
    width, height = 46, 30
    shelves = tuple((x, z, 7, 2) for z in (4, 10, 17, 23) for x in (4, 14, 25, 35))
    blocked = frozenset(
        (z + dz) * width + x + dx for x, z, w, h in shelves for dx in range(w) for dz in range(h)
    )
    pickups = tuple(
        (z + side) * width + x + dx for x, z, w, h in shelves for side in (-1, h) for dx in range(w)
    )
    chargers = tuple(width * z + x for z in range(3, 28, 3) for x in (0, width - 1))
    docks = tuple(z * width + x for x in range(4, width - 3, 4) for z in (0, height - 1))
    graph = {}
    for cell in range(width * height):
        if cell in blocked:
            continue
        x, z = cell % width, cell // width
        graph[cell] = tuple(
            b * width + a
            for a, b in ((x + 1, z), (x - 1, z), (x, z + 1), (x, z - 1))
            if 0 <= a < width and 0 <= b < height and b * width + a not in blocked
        )
    return Floor(width, height, blocked, shelves, pickups, docks, chargers, graph)
