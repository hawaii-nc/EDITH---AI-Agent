"""Path planning on a grid map (A*): shortest way around obstacles, with a safety distance, never cutting corners.

Use: path = plan(grid, (row, col), (row, col), clearance=1)   (grid[row][col] true = blocked; list of cells, or None if there is no way)
Use: points = straighten(grid, path, clearance=1)   (only the corners that matter, to drive between)
Words: path planning, path planner, a*, astar, a star, shortest path, obstacle, navigation, autonomous, waypoint, costmap, grid map, maze
"""
import heapq
import math

STEPS = [(-1, 0), (1, 0), (0, -1), (0, 1), (-1, -1), (-1, 1), (1, -1), (1, 1)]


def grow(grid, clearance):
    """The same map with every obstacle made bigger by `clearance` cells."""
    rows, cols, near = len(grid), len(grid[0]), int(math.ceil(clearance))
    out = [[bool(c) for c in row] for row in grid]
    for r in range(rows):
        for c in range(cols):
            if grid[r][c]:
                for i in range(max(0, r - near), min(rows, r + near + 1)):
                    for j in range(max(0, c - near), min(cols, c + near + 1)):
                        if math.hypot(i - r, j - c) <= clearance:
                            out[i][j] = True
    return out


def plan(grid, start, goal, clearance=0):
    start, goal = tuple(start), tuple(goal)
    rows, cols = len(grid), len(grid[0])
    for r, c in (start, goal):
        if not (0 <= r < rows and 0 <= c < cols):
            raise ValueError(f"({r}, {c}) is outside the map")
    blocked = grow(grid, clearance)
    if blocked[start[0]][start[1]] or blocked[goal[0]][goal[1]]:
        return None

    def guess(cell):  # never more than the real distance, so the first way found is the shortest
        a, b = abs(cell[0] - goal[0]), abs(cell[1] - goal[1])
        return max(a, b) + (math.sqrt(2) - 1) * min(a, b)

    cost, came, done = {start: 0.0}, {}, set()
    queue = [(guess(start), start)]
    while queue:
        _, here = heapq.heappop(queue)
        if here == goal:
            path = [here]
            while here in came:
                here = came[here]
                path.append(here)
            return path[::-1]
        if here in done:
            continue
        done.add(here)
        r, c = here
        for dr, dc in STEPS:
            i, j = r + dr, c + dc
            if not (0 <= i < rows and 0 <= j < cols) or blocked[i][j]:
                continue
            if dr and dc and (blocked[r][j] or blocked[i][c]):
                continue  # would clip a corner
            new = cost[here] + math.hypot(dr, dc)
            if new < cost.get((i, j), math.inf) - 1e-12:
                cost[(i, j)], came[(i, j)] = new, here
                heapq.heappush(queue, (new + guess((i, j)), (i, j)))
    return None


def clear_line(blocked, a, b):
    """True if the straight line between two cell centres touches no blocked cell."""
    (r, c), (r1, c1) = a, b
    dr, dc = abs(r1 - r), abs(c1 - c)
    sr, sc = (1 if r1 > r else -1), (1 if c1 > c else -1)
    left_r, left_c = 0, 0
    while True:
        if blocked[r][c]:
            return False
        if (r, c) == (r1, c1):
            return True
        side = (2 * left_r + 1) * dc - (2 * left_c + 1) * dr  # which edge of the cell the line leaves through
        if side == 0:
            if blocked[r + sr][c] or blocked[r][c + sc]:
                return False
            r, c, left_r, left_c = r + sr, c + sc, left_r + 1, left_c + 1
        elif side < 0:
            r, left_r = r + sr, left_r + 1
        else:
            c, left_c = c + sc, left_c + 1


def straighten(grid, path, clearance=0):
    if not path:
        return path
    blocked, out, i = grow(grid, clearance), [path[0]], 0
    while i < len(path) - 1:
        j = len(path) - 1
        while j > i + 1 and not clear_line(blocked, path[i], path[j]):
            j -= 1
        out.append(path[j])
        i = j
    return out
