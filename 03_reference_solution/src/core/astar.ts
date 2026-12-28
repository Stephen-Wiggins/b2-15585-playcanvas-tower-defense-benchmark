export type GridCell = [number, number];

const DIRS: GridCell[] = [
  [1, 0],
  [0, 1],
  [0, -1],
  [-1, 0],
];

function key(x: number, z: number): string {
  return `${x},${z}`;
}

export function findShortestPath(
  cols: number,
  rows: number,
  blocked: Set<string>,
  start: GridCell,
  goal: GridCell,
): GridCell[] | null {
  const startKey = key(start[0], start[1]);
  const goalKey = key(goal[0], goal[1]);
  if (blocked.has(startKey) || blocked.has(goalKey)) return null;

  const open: Array<{ x: number; z: number; g: number; f: number }> = [
    {
      x: start[0],
      z: start[1],
      g: 0,
      f: Math.abs(goal[0] - start[0]) + Math.abs(goal[1] - start[1]),
    },
  ];
  const cameFrom = new Map<string, GridCell>();
  const gScore = new Map<string, number>([[startKey, 0]]);
  const closed = new Set<string>();

  while (open.length > 0) {
    let bestIdx = 0;
    for (let i = 1; i < open.length; i++) {
      if (open[i].f < open[bestIdx].f) bestIdx = i;
    }
    const cur = open.splice(bestIdx, 1)[0];
    const ck = key(cur.x, cur.z);
    if (ck === goalKey) {
      const path: GridCell[] = [[cur.x, cur.z]];
      let trace = ck;
      while (cameFrom.has(trace)) {
        const prev = cameFrom.get(trace)!;
        path.push(prev);
        trace = key(prev[0], prev[1]);
      }
      path.reverse();
      return path;
    }
    closed.add(ck);

    for (const [dx, dz] of DIRS) {
      const nx = cur.x + dx;
      const nz = cur.z + dz;
      if (nx < 0 || nx >= cols || nz < 0 || nz >= rows) continue;
      const nk = key(nx, nz);
      if (closed.has(nk) || blocked.has(nk)) continue;

      const tentativeG = cur.g + 1;
      const prevG = gScore.get(nk);
      if (prevG === undefined || tentativeG < prevG) {
        cameFrom.set(nk, [cur.x, cur.z]);
        gScore.set(nk, tentativeG);
        const h = Math.abs(goal[0] - nx) + Math.abs(goal[1] - nz);
        const existing = open.find((n) => n.x === nx && n.z === nz);
        if (existing) {
          existing.g = tentativeG;
          existing.f = tentativeG + h;
        } else {
          open.push({ x: nx, z: nz, g: tentativeG, f: tentativeG + h });
        }
      }
    }
  }
  return null;
}

export function checkPlacementPathSafety(
  cols: number,
  rows: number,
  currentBlocked: Set<string>,
  candidate: GridCell,
  spawn: GridCell,
  exit: GridCell,
  enemyCells: GridCell[],
): GridCell[] | null {
  const testBlocked = new Set(currentBlocked);
  testBlocked.add(key(candidate[0], candidate[1]));

  const mainPath = findShortestPath(cols, rows, testBlocked, spawn, exit);
  if (!mainPath) return null;

  for (const cell of enemyCells) {
    const cx = Math.max(0, Math.min(cols - 1, Math.round(cell[0])));
    const cz = Math.max(0, Math.min(rows - 1, Math.round(cell[1])));
    if (!findShortestPath(cols, rows, testBlocked, [cx, cz], exit)) {
      return null;
    }
  }
  return mainPath;
}
