# x12-isa-validator

**Zero-dependency ANSI X12 EDI pre-flight envelope linter & CLI (850 PO, 810 Invoice, 856 ASN, 855, 846, 997).**

> **Browser version (zero upload, 100% client-side):** **[phasekind.com/tools/x12-edi-validator](https://www.phasekind.com/tools/x12-edi-validator)**

---

## Why pre-flight X12 linting saves $250–$500 per chargeback

One missing space in `ISA06`/`ISA08` (breaking the fixed 106-character ISA header), an off-by-one `SE01` segment count, a mismatched `GE02`/`IEA02` control number, or accidentally leaving `ISA15=T` (Test) on a production ASN triggers automated trading-partner rejections and retail/distributor EDI chargebacks.

`x12-isa-validator` checks every envelope rule deterministically in milliseconds before your SFTP/AS2/SPS Commerce uploader touches a trading-partner mailbox.

## Checks Performed

- Fixed **106-character ISA header length** (including segment terminator) + 16-element count
- **ISA13** 9-digit width check & **IEA02** interchange control parity
- **ISA15** Test (`T`) vs Production (`P`) flag warning
- **GS/GE** functional group nesting, **GE01** transaction-set count, **GE02/GS06** control parity
- **ST/SE** transaction-set pairing, **SE01** inclusive segment count, **SE02/ST02** control parity
- Auto-detection of element separator (`*`) and segment terminator (`~`, `|`, etc.)

## Usage

### CLI
```bash
node bin/x12-lint.mjs path/to/outbound-856.edi
# or pipe from stdin (returns exit code 0 on PASS, 1 on FAIL)
cat outbound-810.edi | node bin/x12-lint.mjs
```

### JavaScript / Node (ESM)
```js
import { validateX12 } from "./src/index.mjs";

const result = validateX12(ediPayload);
if (!result.valid) {
  console.error(result.findings.filter((f) => f.severity === "error"));
  process.exit(1);
}
```

---

## Built in production for U.S. industrial distributors

Maintained by **[PHASEKIND](https://www.phasekind.com)** in Austin, TX.

- **Free Browser X12 Validator (zero upload):** [phasekind.com/tools/x12-edi-validator](https://www.phasekind.com/tools/x12-edi-validator)
- **SPS Commerce X12 EDI Engineering Guide:** [phasekind.com/notes/sps-commerce-x12-edi-distributor-guide](https://www.phasekind.com/notes/sps-commerce-x12-edi-distributor-guide)
- **Turnkey SPS Commerce X12 Pipeline Install:** [phasekind.com/systems/sps-commerce-x12-edi](https://www.phasekind.com/systems/sps-commerce-x12-edi)

MIT License.
