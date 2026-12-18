"""Static shortest paths and synchronous collision arbitration."""

from collections.abc import Sequence
from heapq import heappop, heappush

from .floor import Floor


def astar(floor: Floor, start: int, goal: int) -> list[int]:
    """Shortest 4-neighbor path, excluding start. Prefer lower h on ties."""
    if start not in floor.graph or goal not in floor.graph:
        raise ValueError("Both endpoints must be traversable")
    heap = [(floor.distance(start, goal), 0, start)]
    cost = {start: 0}
    parent = {}
    while heap:
        _, negative_g, node = heappop(heap)
        if cost[node] != -negative_g:
            continue
        if node == goal:
            result = []
            while node != start:
                result.append(node)
                node = parent[node]
            return result[::-1]
        g = 1 - negative_g
        for nxt in floor.graph[node]:
            if g < cost.get(nxt, 10**9):
                parent[nxt] = node
                cost[nxt] = g
                heappush(heap, (g + floor.distance(nxt, goal), -g, nxt))
    raise ValueError("Goal is unreachable")


class UnsafeMove(RuntimeError):
    """The transition must not be committed."""


def validate(floor: Floor, before: Sequence[int], after: Sequence[int]) -> None:
    if len(before) != len(after) or len(set(before)) != len(before):
        raise UnsafeMove("Invalid input occupancy")
    if len(set(after)) != len(after):
        raise UnsafeMove("Vertex collision")
    moves = dict(zip(before, after, strict=True))
    for old, new in moves.items():
        if old not in floor.graph or (old != new and new not in floor.graph[old]):
            raise UnsafeMove("Non-adjacent move or shelf entry")
        if old != new and moves.get(new) == old:
            raise UnsafeMove("Head-on edge swap")


def arbitrate(
    positions: Sequence[int],
    choices: Sequence[Sequence[int]],
    priority: list[int],
    locked: set[int],
) -> list[int]:
    """One-step priority inheritance with backtracking.

    An agent may reserve an occupied cell if its current occupant can yield.
    On failure the child keeps its own cell, overriding its parent's tentative
    claim. Cyclic rotations of at least three robots remain legal.
    """
    owner = {p: i for i, p in enumerate(positions)}
    target = [-1] * len(positions)
    reserved = {}
    for i in locked:
        target[i] = positions[i]
        reserved[positions[i]] = i

    def plan(i: int) -> bool:
        here = positions[i]
        for cell in choices[i]:
            if cell in reserved:
                continue
            other = owner.get(cell)
            if other is not None and target[other] == here:
                continue
            reserved[cell] = i
            target[i] = cell
            if other is not None and target[other] < 0 and not plan(other):
                # A failed child overwrote the reservation at 'cell'.
                target[i] = -1
                continue
            return True
        reserved[here] = i
        target[i] = here
        return False

    for i in priority:
        if target[i] < 0:
            plan(i)
    return target
