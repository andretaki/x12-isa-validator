import assert from "node:assert/strict";
import { validateX12 } from "../src/index.mjs";

const VALID_850 = `ISA*00*          *00*          *ZZ*BUYERCO        *ZZ*DISTRIBUTOR    *261209*1430*U*00401*000000101*0*P*:~
GS*PO*BUYERCO*DISTRIBUTOR*20261209*1430*101*X*004010~
ST*850*0001~
BEG*00*SA*PO-2026-88412**20261209~
CTT*1~
SE*4*0001~
GE*1*101~
IEA*1*000000101~`;

const BROKEN_856 = `ISA*00*SHORT*00*          *ZZ*DISTRIBUTOR*ZZ*BUYERCO        *261209*1605*U*00401*000000205*0*T*:~
GS*SH*DISTRIBUTOR*BUYERCO*20261209*1605*205*X*004010~
ST*856*0001~
BSN*00*ASN-7741*20261209*1605*0001~
SE*9*0001~
GE*1*999~
IEA*1*000000206~`;

const ok = validateX12(VALID_850);
assert.equal(ok.valid, true);
assert.equal(ok.transactions.length, 1);
assert.equal(ok.transactions[0].setId, "850");

const bad = validateX12(BROKEN_856);
assert.equal(bad.valid, false);
const codes = new Set(bad.findings.map((f) => f.code));
assert.ok(codes.has("ISA_FIXED_LENGTH"));
assert.ok(codes.has("ISA15_TEST_FLAG"));
assert.ok(codes.has("SE01_COUNT_MISMATCH"));
assert.ok(codes.has("GE02_CONTROL_MISMATCH"));
assert.ok(codes.has("IEA02_CONTROL_MISMATCH"));

console.log("All x12-isa-validator tests passed.");
