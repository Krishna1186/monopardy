export const GRID = 6;
export const TILE = 120;
export const PLANE = GRID * TILE;
export const TILE_H = 12; // raised height of a tile
export const SLAB = 34; // thickness of the board slab

export const ISO = { rx: 58, rz: 45 };

/** Ring index -> grid cell. 0 is the Start corner (bottom right), then clockwise. */
export function cellOf(i: number): { c: number; r: number; side: number } {
  const n = GRID - 1;
  if (i < n) return { c: n - i, r: n, side: 0 };
  if (i < 2 * n) return { c: 0, r: n - (i - n), side: 1 };
  if (i < 3 * n) return { c: i - 2 * n, r: 0, side: 2 };
  return { c: n, r: i - 3 * n, side: 3 };
}

/** Tile centre in plane coordinates, relative to the plane centre. */
export function centerOf(i: number) {
  const { c, r } = cellOf(i);
  return { x: (c + 0.5) * TILE - PLANE / 2, y: (r + 0.5) * TILE - PLANE / 2 };
}

/** Rotation (deg) that makes a tile's label read upright, outer edge at the bottom. */
export const LABEL_ROT = [0, 90, 180, -90];

/** Camera rotateZ that brings a tile's label upright in top view. */
export const FOCUS_RZ = [0, -90, 180, 90];

/** Fixed per-seat offsets so up to four tokens share a tile. */
export const SEAT_OFFSET: [number, number][] = [
  [-22, -20],
  [22, 20],
  [22, -20],
  [-22, 20],
];
