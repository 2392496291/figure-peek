import type { TextLine } from "./text";
import { foldWidth } from "./text";
import { canonicalNumber } from "./citations";
import type { RefKind } from "./types";

export interface CaptionHeadline {
  kind: RefKind;
  number: string;
  /** Original headline text, e.g. "图 3" or "Figure 3". */
  raw: string;
  numberText: string;
  /** Range of the headline inside line.text. */
  start: number;
  end: number;
  score: number;
  rest: string;
}

const HEADLINE_RE =
  /^(\s*)(?:(Figure|Fig\.?)|(Table|Tab\.?)|(Equation|Eqns?\.?|Eq\.?)|(图|表|公式|方程|式))\s*[（(]?\s*([A-Za-z]?[.-]?\d+(?:\s*[.\-–—]\s*\d+)*(?:[a-z])?)\s*[）)]?(.*)$/i;

const BODY_CN =
  /^(?:所示|显示|表明|说明|给出|展示|列出|是|为|中|对比|比较|可以|可|把|将|的|与|和|在|从|由|即|则|表示|反映|描述|介绍|左侧|右侧|上方|下方|左边|右边|中间|左图|右图|见|如下)/;
const BODY_EN =
  /^(?:shows?|illustrates?|depicts?|presents?|compares?|summari[sz]es?|demonstrates?|is|are|was|were|lists?|gives?|displays?|reports?|contains?|has|have|and|or|vs\.?|versus|describes?|highlights?|explains?|indicates?|refers?)\b/i;

/**
 * Detect a caption headline at the start of a line, e.g.
 *   "Figure 3: Revenue by quarter"   "图 3 系统框图"   "Table 1. Summary"
 * A score distinguishes real captions from body sentences like "图 3 显示了…".
 */
export function detectCaptionHeadline(line: TextLine): CaptionHeadline | null {
  const text = foldWidth(line.text);
  const m = HEADLINE_RE.exec(text);
  if (!m) return null;
  const figureWord = m[2];
  const tableWord = m[3];
  const equationWord = m[4];
  const chineseWord = m[5];
  let kind: RefKind;
  if (figureWord) kind = "figure";
  else if (tableWord) kind = "table";
  else if (equationWord) kind = "equation";
  else if (chineseWord === "图") kind = "figure";
  else if (chineseWord === "表") kind = "table";
  else kind = "equation";

  const numberRaw = m[6] ?? "";
  const number = canonicalNumber(numberRaw);
  if (!number) return null;

  const start = m[1].length;
  const end = text.length - (m[7]?.length ?? 0);
  const rest = (m[7] ?? "").trimStart();
  const raw = line.text.slice(start, end).trim();

  let score = 2;
  if (/^[.:：、]/.test(rest)) score += 3;
  if (rest.length === 0 || rest.length <= 60) score += 1;
  if (BODY_CN.test(rest) || BODY_EN.test(rest)) score -= 3;
  // A caption rarely talks about itself with "所示 / 如图 / 见图"; body references do.
  if (/所示|如图|见图|参见|下图|上图/.test(line.text)) score -= 3;
  if (line.text.trim().length > 160) score -= 2;
  // "Figure 3 shows" style body sentences usually don't end their label with punctuation.
  if (rest.length === 0 && /^\s*$/.test(line.text)) score -= 1;

  return {
    kind,
    number,
    raw,
    numberText: numberRaw,
    start,
    end,
    score,
    rest,
  };
}

export interface EquationEnd {
  number: string;
  start: number;
  end: number;
}

const EQ_END_RE = /[（(]\s*([A-Za-z]?[.-]?\d+(?:\s*[.\-–—]\s*\d+)*)\s*[）)]\s*$/;

/** Detect an equation number at the end of a line, e.g. "y = ax + b    (3.8)". */
export function detectEquationEnd(line: TextLine): EquationEnd | null {
  const text = foldWidth(line.text);
  // A numbered display equation almost always contains "="; this avoids treating
  // a body sentence ending in "Eq. (3)" as a target equation.
  if (!text.includes("=")) return null;
  const m = EQ_END_RE.exec(text);
  if (!m) return null;
  const number = canonicalNumber(m[1] ?? "");
  if (!number) return null;
  return { number, start: m.index, end: text.length };
}
