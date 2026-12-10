#!/usr/bin/env node
import { readFileSync } from "node:fs";
import { validateX12 } from "../src/index.mjs";

const file = process.argv[2];
const raw = file && file !== "-" ? readFileSync(file, "utf8") : readFileSync(0, "utf8");
const res = validateX12(raw);

console.log(`${res.valid ? "PASS" : "FAIL"} | segments=${res.segmentCount} | ISA13=${res.interchangeControl ?? "-"} | ISA15=${res.usageIndicator}`);
for (const f of res.findings) {
  console.log(`  [${f.severity.toUpperCase()}] L${f.line} ${f.segment} ${f.code}: ${f.message}`);
}
process.exit(res.valid ? 0 : 1);
