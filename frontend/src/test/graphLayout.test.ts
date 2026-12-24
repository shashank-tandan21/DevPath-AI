import { describe, expect, it } from "vitest";
import { layoutGraph, NODE_WIDTH } from "@/lib/graphLayout";

const node = (id: number, x: number, y: number) => ({ id, label: `n${id}`, type: "Process", position: { x, y } });

describe("layoutGraph", () => {
  it("spaces out crowded boxes and keeps their order", () => {
    const [top, left, right] = layoutGraph([node(1, 300, 50), node(3, 310, 90), node(2, 300, 90)]);
    expect([top.id, left.id, right.id]).toEqual(["1", "2", "3"]);
    expect(top.position).toEqual({ x: 0, y: 0 });
    expect(left.position.y).toBe(right.position.y);
    expect(right.position.x - left.position.x).toBeGreaterThan(NODE_WIDTH);
  });

  it("stacks boxes that have no position", () => {
    const ys = layoutGraph([{ id: 1, label: "a", type: "Start" }, { id: 2, label: "b", type: "End" }]).map(n => n.position.y);
    expect(ys[1]).toBeGreaterThan(ys[0]);
  });
});
