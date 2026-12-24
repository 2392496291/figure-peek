import { describe, expect, it } from "vitest";
import type { TextLine } from "../src/figpeek/text";
import { canonicalNumber, citationsForPage, detectCitationsInLine } from "../src/figpeek/citations";
import {
  detectCaptionHeadline,
  detectEquationEnd,
} from "../src/figpeek/captions";

/** Build a synthetic monospaced text line for pure-logic tests. */
function line(text: string, opts: { charWidth?: number; height?: number } = {}): TextLine {
  const cw = opts.charWidth ?? 6;
  const h = opts.height ?? 12;
  const chars = text.split("").map((ch, i) => ({ ch, x: 20 + i * cw, y: 50, w: cw, h }));
  return {
    text,
    chars,
    rect: { x: 20, y: 50, w: text.length * cw, h },
  };
}

describe("canonicalNumber", () => {
  it("normalises full-width digits, separators and case", () => {
    expect(canonicalNumber("３．４")).toBe("3.4");
    expect(canonicalNumber("3－4")).toBe("3.4");
    expect(canonicalNumber("S3B")).toBe("s3b");
    expect(canonicalNumber(" A-2 ")).toBe("a.2");
  });
});

describe("detectCitationsInLine", () => {
  it("finds Chinese figure references with and without spaces", () => {
    const a = detectCitationsInLine(line("如图 3 所示，需求曲线移动。"));
    expect(a).toHaveLength(1);
    expect(a[0]).toMatchObject({ kind: "figure", raw: "图 3", number: "3", label: "figure:3" });
    expect(a[0].start).toBe(1);

    const b = detectCitationsInLine(line("如图3所示"));
    expect(b).toHaveLength(1);
    expect(b[0]).toMatchObject({ kind: "figure", raw: "图3", label: "figure:3" });
  });

  it("finds English figure / table / equation references", () => {
    const refs = detectCitationsInLine(
      line("As shown in Figure 2.1, Table 1 reports the results from Eq. (3.8)."),
    );
    expect(refs.map((r) => [r.kind, r.number])).toEqual([
      ["figure", "2.1"],
      ["table", "1"],
      ["equation", "3.8"],
    ]);
    expect(refs[1].raw).toBe("Table 1");
    expect(refs[2].raw).toBe("Eq. (3.8)");
  });

  it("finds supplementary and sub-figure numbering", () => {
    const refs = detectCitationsInLine(line("See Fig. S3b and Figure A-2 for details."));
    expect(refs.map((r) => r.label)).toEqual(["figure:s3b", "figure:a.2"]);
  });

  it("folds full-width Chinese numbering", () => {
    const refs = detectCitationsInLine(line("如图３．４（a）与表３－１所示"));
    expect(refs.map((r) => r.label)).toEqual(["figure:3.4", "table:3.1"]);
  });

  it("does not match words that merely contain fig / eq / Chinese table-like chars", () => {
    expect(detectCitationsInLine(line("The configuration 3 uses a frequency 3 filter."))).toHaveLength(0);
    expect(detectCitationsInLine(line("代表 3 种模式 3 的方案"))).toHaveLength(0);
    expect(detectCitationsInLine(line("如图所示，没有编号。"))).toHaveLength(0);
  });

  it("finds multiple references on one line in order", () => {
    const refs = detectCitationsInLine(line("Figure 1 and Figure 2 compare with Table 1."));
    expect(refs.map((r) => r.label)).toEqual(["figure:1", "figure:2", "table:1"]);
    // sorted by start position
    expect(refs[0].start).toBeLessThan(refs[1].start);
    expect(refs[1].start).toBeLessThan(refs[2].start);
  });
});

describe("citationsForPage", () => {
  it("maps a match to a rectangle covering exactly that character range", () => {
    const l = line("As shown in Figure 2.1, ...");
    const [ref] = citationsForPage([l], 0);
    expect(ref.label).toBe("figure:2.1");
    expect(ref.rect.x).toBe(20 + 12 * 6);
    expect(ref.rect.w).toBe("Figure 2.1".length * 6);
    expect(ref.rect.y).toBe(50);
  });

  it("skips the caption headline when a skip range is provided", () => {
    const caption = line("Figure 3. Revenue by quarter");
    const body = line("Figure 3 shows revenue.");
    const headline = detectCaptionHeadline(caption)!;
    const refs = citationsForPage([caption, body], 0, (li) => (li === 0 ? headline.end : 0));
    expect(refs).toHaveLength(1);
    expect(refs[0].page).toBe(0);
    // only the body reference remains
    expect(refs[0].rect.x).toBe(20);
  });
});

describe("detectCaptionHeadline", () => {
  it("recognises English and Chinese captions", () => {
    const en = detectCaptionHeadline(line("Figure 3: Revenue by quarter"))!;
    expect(en).toMatchObject({ kind: "figure", number: "3", raw: "Figure 3" });
    expect(en.score).toBeGreaterThanOrEqual(5);

    const enTable = detectCaptionHeadline(line("Table 1. Summary of elasticities"))!;
    expect(enTable).toMatchObject({ kind: "table", number: "1" });
    expect(enTable.score).toBeGreaterThanOrEqual(5);

    const zh = detectCaptionHeadline(line("图3 系统框图"))!;
    expect(zh).toMatchObject({ kind: "figure", number: "3", raw: "图3" });
    expect(zh.score).toBeGreaterThanOrEqual(2);

    const zhTable = detectCaptionHeadline(line("表 2：各类政策工具的比较"))!;
    expect(zhTable).toMatchObject({ kind: "table", number: "2" });
    expect(zhTable.score).toBeGreaterThanOrEqual(5);
  });

  it("scores body sentences starting with a label below the caption threshold", () => {
    const zhBody = detectCaptionHeadline(line("图 3 显示了供给曲线的移动方向，并给出了三个比较静态结果。"))!;
    expect(zhBody.score).toBeLessThan(2);
    const enBody = detectCaptionHeadline(line("Figure 3 shows the shift of the supply curve."))!;
    expect(enBody.score).toBeLessThan(2);
  });

  it("handles full-width digits and separated labels", () => {
    const zh = detectCaptionHeadline(line("图３．４（a-c）不同情形下的比较"))!;
    expect(zh).toMatchObject({ kind: "figure", number: "3.4" });
  });
});

describe("detectEquationEnd", () => {
  it("finds a numbered display equation", () => {
    const eq = detectEquationEnd(line("TS = CS + PS - DWL          (3)"))!;
    expect(eq.number).toBe("3");
    expect(eq.end).toBe("TS = CS + PS - DWL          (3)".length);
  });

  it("ignores body sentence references ending with a number in parentheses", () => {
    expect(detectEquationEnd(line("The decomposition follows as shown in Eq. (3)"))).toBeNull();
    expect(detectEquationEnd(line("See the discussion in Section 2 (3)"))).toBeNull();
  });
});
