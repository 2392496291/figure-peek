import { describe, expect, it } from "vitest";
import { textContentToLines } from "../src/figpeek/text";
import { detectEquationEnd } from "../src/figpeek/captions";

function fakeViewport() {
  return {
    convertToViewportPoint: (x: number, y: number) => [x, y],
  } as never;
}

function item(str: string, x: number, baseline: number, width: number, hasEOL = false) {
  return {
    str,
    transform: [1, 0, 0, 1, x, baseline],
    width,
    height: 10,
    hasEOL,
    fontName: "F1",
    dir: "ltr",
  } as never;
}

describe("textContentToLines", () => {
  it("attaches a widely separated equation number on the same baseline", () => {
    const lines = textContentToLines(
      [item("TS = CS + PS - DWL", 216.9, 359.5, 113.6), item("(3)", 363, 359.5, 15.2)] as never,
      fakeViewport(),
    );
    expect(lines).toHaveLength(1);
    expect(lines[0].text).toBe("TS = CS + PS - DWL (3)");
    expect(detectEquationEnd(lines[0])?.number).toBe("3");
  });

  it("keeps two text columns on the same baseline apart", () => {
    const lines = textContentToLines(
      [item("left column text", 56, 100, 190), item("right column text", 320, 100, 190)] as never,
      fakeViewport(),
    );
    expect(lines).toHaveLength(2);
    expect(lines.map((l) => l.text)).toEqual(["left column text", "right column text"]);
  });

  it("inserts a space for a normal word gap but not inside a word", () => {
    const lines = textContentToLines(
      [item("Figure", 56, 100, 30), item("3", 92, 100, 6), item("shows", 104, 100, 28)] as never,
      fakeViewport(),
    );
    expect(lines).toHaveLength(1);
    expect(lines[0].text).toBe("Figure 3 shows");
  });
});
