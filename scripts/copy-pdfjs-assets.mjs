#!/usr/bin/env node
/**
 * Copy pdf.js runtime assets (CMaps + standard fonts) into public/pdfjs so
 * Chinese / CJK PDFs can be decoded in the browser. Run before dev/build.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const source = path.join(root, "node_modules", "pdfjs-dist");
const dest = path.join(root, "public", "pdfjs");
let copied = 0;

for (const dir of ["cmaps", "standard_fonts"]) {
  const from = path.join(source, dir);
  const to = path.join(dest, dir);
  if (!fs.existsSync(from)) {
    console.warn(`[pdfjs-assets] missing ${from}`);
    continue;
  }
  fs.mkdirSync(to, { recursive: true });
  for (const name of fs.readdirSync(from)) {
    const srcFile = path.join(from, name);
    if (!fs.statSync(srcFile).isFile()) continue;
    fs.copyFileSync(srcFile, path.join(to, name));
    copied += 1;
  }
}

console.log(`[pdfjs-assets] copied ${copied} files -> public/pdfjs`);
