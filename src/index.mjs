/**
 * Zero-dependency ANSI X12 EDI pre-flight envelope validator.
 * Checks fixed 106-char ISA header padding, element/segment delimiters,
 * ISA13/IEA02 parity, ISA15 test/production flag, GS/GE group counts & control numbers,
 * and ST/SE transaction set IDs, segment counts, and control numbers.
 */

const SET_NAMES = {
  "850": "Purchase Order",
  "855": "Purchase Order Acknowledgment",
  "856": "Ship Notice / Manifest (ASN)",
  "810": "Invoice",
  "820": "Payment Order / Remittance Advice",
  "846": "Inventory Inquiry / Advice",
  "997": "Functional Acknowledgment",
  "999": "Implementation Acknowledgment",
};

export function validateX12(input) {
  const findings = [];
  const transactions = [];
  const trimmed = String(input || "").replace(/^\uFEFF/, "").trim();

  if (!trimmed) {
    return {
      valid: false,
      elementSeparator: "*",
      segmentTerminator: "~",
      interchangeControl: null,
      usageIndicator: "Unknown",
      segmentCount: 0,
      transactions,
      findings: [{ severity: "error", code: "EMPTY", segment: "FILE", line: 1, message: "Empty input — expected an ANSI X12 payload starting with ISA." }],
    };
  }

  if (!trimmed.startsWith("ISA")) {
    return {
      valid: false,
      elementSeparator: "*",
      segmentTerminator: "~",
      interchangeControl: null,
      usageIndicator: "Unknown",
      segmentCount: 0,
      transactions,
      findings: [{ severity: "error", code: "ISA_MISSING", segment: trimmed.slice(0, 12), line: 1, message: "Payload does not start with an ISA interchange header segment." }],
    };
  }

  const elementSep = trimmed[3] || "*";
  const firstLine = (trimmed.split(/\r?\n/)[0] ?? trimmed).trimEnd();
  let segTerm = "~";
  const lineEnd = firstLine.slice(-1);
  if (lineEnd && /[~|\u001c\u001d]/.test(lineEnd)) {
    segTerm = lineEnd;
  } else if (trimmed.length >= 106 && trimmed[105] && !/[A-Za-z0-9\r\n]/.test(trimmed[105])) {
    segTerm = trimmed[105];
  }

  const rawSegments = trimmed
    .split(segTerm)
    .map((s) => s.replace(/^[\r\n]+|[\r\n]+$/g, ""))
    .filter(Boolean);

  const isaRaw = rawSegments[0] ?? "";
  const isaParts = isaRaw.split(elementSep);
  const isaLenWithTerm = isaRaw.length + 1;

  if (isaParts.length !== 17) {
    findings.push({
      severity: "error",
      code: "ISA_ELEMENT_COUNT",
      segment: "ISA",
      line: 1,
      message: `ISA header must contain 16 data elements (17 fields including 'ISA'), found ${isaParts.length - 1}.`,
    });
  }
  if (isaLenWithTerm !== 106) {
    findings.push({
      severity: "error",
      code: "ISA_FIXED_LENGTH",
      segment: "ISA",
      line: 1,
      message: `ISA header must be exactly 106 characters including terminator '${segTerm}' (found ${isaLenWithTerm}). Check padding on ISA02/04/06/08.`,
    });
  } else {
    findings.push({
      severity: "ok",
      code: "ISA_FIXED_LENGTH_OK",
      segment: "ISA",
      line: 1,
      message: `ISA header is exactly 106 characters (element '${elementSep}', terminator '${segTerm}').`,
    });
  }

  const isaControl = (isaParts[13] ?? "").trim() || null;
  if (isaParts[13] !== undefined && isaParts[13].length !== 9) {
    findings.push({
      severity: "warning",
      code: "ISA13_WIDTH",
      segment: "ISA",
      line: 1,
      message: `ISA13 interchange control number should be 9 digits zero-padded (found '${isaParts[13]}').`,
    });
  }

  const usageCode = (isaParts[15] ?? "").trim();
  const usageIndicator =
    usageCode === "P" ? "P (Production)" : usageCode === "T" ? "T (Test)" : usageCode === "I" ? "I (Information)" : "Unknown";
  if (usageCode === "T") {
    findings.push({
      severity: "warning",
      code: "ISA15_TEST_FLAG",
      segment: "ISA",
      line: 1,
      message: "ISA15 is 'T' (Test). Switch to 'P' before sending to a production trading-partner mailbox.",
    });
  } else if (usageCode !== "P" && usageCode !== "I") {
    findings.push({
      severity: "error",
      code: "ISA15_INVALID",
      segment: "ISA",
      line: 1,
      message: `ISA15 usage indicator must be 'P' or 'T'; found '${usageCode || "(empty)"}'.`,
    });
  }

  let openGsControl = null;
  let gsSetsCount = 0;
  let totalGsCount = 0;
  let openSt = null;
  let sawIea = false;

  for (let i = 0; i < rawSegments.length; i++) {
    const seg = rawSegments[i];
    const line = i + 1;
    const parts = seg.split(elementSep);
    const id = parts[0] ?? "";

    if (id === "GS") {
      if (openGsControl !== null) {
        findings.push({ severity: "error", code: "GS_NESTED", segment: "GS", line, message: "GS opened before previous GS group was closed with GE." });
      }
      openGsControl = (parts[6] ?? "").trim();
      gsSetsCount = 0;
      totalGsCount++;
      if (!openGsControl) {
        findings.push({ severity: "error", code: "GS06_MISSING", segment: "GS", line, message: "GS06 group control number is empty." });
      }
    } else if (id === "ST") {
      if (openGsControl === null) {
        findings.push({ severity: "error", code: "ST_OUTSIDE_GS", segment: "ST", line, message: "ST appeared outside a GS/GE functional group." });
      }
      if (openSt) {
        findings.push({ severity: "error", code: "ST_UNCLOSED", segment: "ST", line, message: `ST*${openSt.setId} was not closed with SE before a new ST began.` });
      }
      openSt = { setId: (parts[1] ?? "").trim(), control: (parts[2] ?? "").trim(), startIdx: i };
      gsSetsCount++;
    } else if (id === "SE") {
      const declaredSegs = Number.parseInt((parts[1] ?? "").trim(), 10);
      const seControl = (parts[2] ?? "").trim();
      if (!openSt) {
        findings.push({ severity: "error", code: "SE_WITHOUT_ST", segment: "SE", line, message: "SE trailer appeared without an open ST header." });
      } else {
        const actualSegs = i - openSt.startIdx + 1;
        transactions.push({
          setId: openSt.setId,
          setName: SET_NAMES[openSt.setId] ?? `Transaction Set ${openSt.setId}`,
          controlNumber: openSt.control,
          actualSegments: actualSegs,
          declaredSegments: Number.isFinite(declaredSegs) ? declaredSegs : null,
        });
        if (!Number.isFinite(declaredSegs) || declaredSegs !== actualSegs) {
          findings.push({
            severity: "error",
            code: "SE01_COUNT_MISMATCH",
            segment: "SE",
            line,
            message: `SE01 declares ${parts[1] || "(empty)"} segments for ST*${openSt.setId}, but actual count including ST and SE is ${actualSegs}.`,
          });
        }
        if (seControl !== openSt.control) {
          findings.push({
            severity: "error",
            code: "SE02_CONTROL_MISMATCH",
            segment: "SE",
            line,
            message: `SE02 control number '${seControl}' does not match ST02 '${openSt.control}'.`,
          });
        }
        openSt = null;
      }
    } else if (id === "GE") {
      const declaredSets = Number.parseInt((parts[1] ?? "").trim(), 10);
      const geControl = (parts[2] ?? "").trim();
      if (openGsControl === null) {
        findings.push({ severity: "error", code: "GE_WITHOUT_GS", segment: "GE", line, message: "GE group trailer appeared without an open GS header." });
      } else {
        if (!Number.isFinite(declaredSets) || declaredSets !== gsSetsCount) {
          findings.push({
            severity: "error",
            code: "GE01_COUNT_MISMATCH",
            segment: "GE",
            line,
            message: `GE01 declares ${parts[1] || "(empty)"} transaction sets, actual is ${gsSetsCount}.`,
          });
        }
        if (geControl !== openGsControl) {
          findings.push({
            severity: "error",
            code: "GE02_CONTROL_MISMATCH",
            segment: "GE",
            line,
            message: `GE02 '${geControl}' does not match GS06 '${openGsControl}'.`,
          });
        }
        openGsControl = null;
      }
    } else if (id === "IEA") {
      sawIea = true;
      const declaredGroups = Number.parseInt((parts[1] ?? "").trim(), 10);
      const ieaControl = (parts[2] ?? "").trim();
      if (!Number.isFinite(declaredGroups) || declaredGroups !== totalGsCount) {
        findings.push({
          severity: "error",
          code: "IEA01_COUNT_MISMATCH",
          segment: "IEA",
          line,
          message: `IEA01 declares ${parts[1] || "(empty)"} functional groups, found ${totalGsCount}.`,
        });
      }
      if (isaControl && ieaControl !== isaControl) {
        findings.push({
          severity: "error",
          code: "IEA02_CONTROL_MISMATCH",
          segment: "IEA",
          line,
          message: `IEA02 '${ieaControl}' does not match ISA13 '${isaControl}'.`,
        });
      }
    }
  }

  if (openSt) findings.push({ severity: "error", code: "SE_MISSING", segment: "ST", line: rawSegments.length, message: `Open ST*${openSt.setId} is missing SE.` });
  if (openGsControl !== null) findings.push({ severity: "error", code: "GE_MISSING", segment: "GS", line: rawSegments.length, message: "Open GS is missing GE." });
  if (!sawIea) findings.push({ severity: "error", code: "IEA_MISSING", segment: "IEA", line: rawSegments.length, message: "Missing IEA interchange trailer." });

  return {
    valid: !findings.some((f) => f.severity === "error"),
    elementSeparator: elementSep,
    segmentTerminator: segTerm,
    interchangeControl: isaControl,
    usageIndicator,
    segmentCount: rawSegments.length,
    transactions,
    findings,
  };
}
