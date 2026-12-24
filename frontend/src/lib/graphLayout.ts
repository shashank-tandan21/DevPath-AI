export interface GraphNode {
  id: string | number;
  label: string;
  type: string;
  position?: { x: number; y: number };
}

export const NODE_WIDTH = 230;
const COLUMN = NODE_WIDTH + 60;
const ROW = 150;

/**
 * Lays the graph out in even rows. The AI's own positions are too tight for readable boxes, so
 * they only decide which row each box is in and its order within that row.
 */
export const layoutGraph = <T extends GraphNode>(nodes: T[]) => {
  const placed = nodes.map((n, i) => ({ ...n, id: String(n.id), position: n.position ?? { x: 0, y: i * 100 } }));
  const levels = [...new Set(placed.map(n => n.position.y))].sort((a, b) => a - b);
  return levels.flatMap((y, row) => {
    const inRow = placed.filter(n => n.position.y === y).sort((a, b) => a.position.x - b.position.x);
    return inRow.map((n, i) => ({ ...n, position: { x: (i - (inRow.length - 1) / 2) * COLUMN, y: row * ROW } }));
  });
};
