# Design notes

## Keeping motion deterministic

On GitHub Pages and in the single-file build, the UI sends commands to a dedicated Web Worker. The worker owns a JavaScript simulation and returns structured snapshots. The Python server uses JSON over WebSocket for the same commands. Both initialize from a seed, with identical cell ordering and random draws for the supported range. The link encodes the initial settings only. Closing the tab discards its simulation.

The browser requests the next tick only after receiving the preceding snapshot. The engine has no wall-clock inputs. A local pseudorandom generator controls placement, initial charge and a sequence of pickup/drop pairs. Changing playback speed or camera angle leaves the trajectory unchanged.

The 46 × 30 lattice has 16 two-sided shelving blocks, 224 possible pickup cells, 20 dispatch docks and 18 charging bays. Robot IDs are their indices in the fleet. A cell number is `z * 46 + x`. A robot may wait or move one step in a cardinal direction.

## A tick from start to finish

1. Process arrivals at the beginning of the tick. A robot at a pickup receives the delivery target. A robot at a dispatch station completes its order. Charging robots gain energy.
2. Give robots below 30% the first opportunity to reserve a bay, with the lowest battery first. A reservation is exclusive and remains held until full charge. A robot waiting without a bay sleeps. Below 13% it also stops yielding until assigned.
3. Dispatch remaining idle robots in stable ID order. FIFO chooses the oldest item. The alternative uses NumPy to compare Manhattan distances, with a FIFO fallback when the oldest request reaches 50 ticks. Refresh the waiting backlog to 32 jobs.
4. Cache a shortest path on the static graph. A* uses unit edge cost, a Manhattan lower bound, and a depth tie-break. Taking a detour invalidates the cached suffix. A requested step that loses two consecutive rounds gives priority to alternative neighbors over waiting.
5. Process charging trips first, then prioritize trip age plus twice the current stall length. A rotating index breaks ties. An agent tentatively reserves its desired cell and asks the current occupant to yield recursively. If that fails, the occupant keeps its cell and the requesting agent tries the next candidate. This is a one-tick PIBT-style heuristic.
6. Independently verify the entire transition for distinct cells, legal adjacency, blocked cells and pairwise swaps. Only then commit motion, deduct energy and increment the occupancy counters.

Each move consumes 0.135 percentage points. A stopped robot with an active goal consumes 0.018 points. A charging tick restores 3.4 points. Energy is a simulation parameter. If charge reaches zero the run raises an error. Physical calibration and battery degradation are outside the model.

## A failure discovered under load

In an early 160-robot FIFO run with seed 73, a low-battery robot was repeatedly displaced while other robots won charger reservations by ID. It exhausted its charge at tick 276. The revised dispatcher prioritizes remaining charge, holds critical waiting robots in place and uses a revised energy budget. A two-robot regression test verifies that the lower battery wins the last available bay. Independent long runs exercise the combined changes.

## Complexity and limits

For V free cells and E edges, the Python A* search costs up to O((V + E) log V) time using a heap. On this bounded-degree grid, the browser scans its small frontier in O(V²) worst-case time per uncached search. Both break ties by depth and cell ID. Arbitration sorts R robots in O(R log R) time. Each robot owns at most one committed destination in a tick. The dispatcher scores a backlog of B jobs for each idle robot, up to O(RB) for a dispatch pass. The console uses instanced geometry for static shelving and the moving fleet.

A shared destination can attract a queue. Priorities reduce repeated blocking but cannot certify eventual delivery. The distance heuristic ignores racks during assignment. A useful follow-up experiment would compare it with precomputed walking distances, holding the order stream fixed and reporting upper-tail lead time and unfinished orders.

## WebSocket protocol

Connect to `/ws`. The client may send `{"op":"reset","count":100,"seed":42,"policy":"nearest","warmup":90}` or `{"op":"next"}`. Bounds are 1–160 robots, seeds 0–999999 and 0–120 warm-up ticks. Each successful command returns a full fleet snapshot. A reset also includes the floor and cumulative visit counts. The socket has no account or persistence layer. Reloading starts a new session.

Each bot row contains cell, mode, battery, destination, delivery count, consecutive waits, heading, job ID and a preview of its cached route. Cached previews can be empty after a detour. The next tick replans as necessary.
