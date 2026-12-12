import fs from "node:fs";
import { execFileSync } from "node:child_process";
import path from "node:path";
﻿import XLSX from "xlsx";

function normalizeCodeKey(code = "") {
  return String(code)
    .toLowerCase()
    .replace(/^(r|sae)\s*/i, "")
    .replace(/\./g, "")
    .replace(/\s+/g, "")
    .trim();
}

function cleanTokens(str = "") {
  return String(str)
    .toLowerCase()
    .replace(/[-_/'’`.,()]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .split(" ")
    .filter(Boolean);
}

function phoneticFirst(token = "") {
  return token
    .replace(/ph/g, "f")
    .replace(/yus+ef|yusuf/g, "youssef")
    .replace(/hla/g, "hala")
    .replace(/zaina/g, "zeina");
}

function hasScore(val) {
  return val !== null && val !== undefined && String(val).trim() !== "" && !Number.isNaN(Number(val));
}

function getStudentsForYear(mappedPayload, targetYear) {
  const byYear = mappedPayload?.studentsByYear;
  if (byYear) {
    if (Array.isArray(byYear[targetYear]) && byYear[targetYear].length > 0) {
      return byYear[targetYear];
    }
    if (Array.isArray(byYear[String(targetYear)]) && byYear[String(targetYear)].length > 0) {
      return byYear[String(targetYear)];
    }
  }
  if (Array.isArray(mappedPayload?.students)) {
    return mappedPayload.students.filter((s) => Number(s.year_level) === Number(targetYear));
  }
  return [];
}

function buildStudentLookup(students = []) {
  const exactMap = new Map();
  const list = students.map((st) => {
    const firstTokens = cleanTokens(st.first_name);
    const lastTokens = cleanTokens(st.last_name);
    const allTokens = cleanTokens(st.full_name || `${st.first_name} ${st.last_name}`);

    const keys = [
      `${firstTokens.join(" ")}|${lastTokens.join(" ")}`,
      `${lastTokens.join(" ")}|${firstTokens.join(" ")}`,
      allTokens.join(" "),
    ];
    for (const k of keys) {
      if (k && !exactMap.has(k)) exactMap.set(k, st);
    }

    return {
      st,
      firstNorm: phoneticFirst(firstTokens[0] || ""),
      allSet: new Set(allTokens),
    };
  });

  return function findStudent(sheetLastName = "", sheetFirstName = "") {
    const sLastTokens = cleanTokens(sheetLastName);
    const sFirstTokens = cleanTokens(sheetFirstName);
    const sCombined = cleanTokens(`${sheetFirstName} ${sheetLastName}`).join(" ");

    const candidates = [
      `${sLastTokens.join(" ")}|${sFirstTokens.join(" ")}`,
      `${sFirstTokens.join(" ")}|${sLastTokens.join(" ")}`,
      sCombined,
    ];

    for (const key of candidates) {
      if (exactMap.has(key)) return exactMap.get(key);
    }

    const targetFirstNorm = phoneticFirst(sFirstTokens[0] || "");
    const targetLastSet = new Set(sLastTokens);

    let bestMatch = null;
    let bestScore = -1;

    for (const item of list) {
      if (!targetFirstNorm || item.firstNorm !== targetFirstNorm) continue;

      let overlap = 0;
      for (const tok of targetLastSet) {
        if (item.allSet.has(tok)) overlap++;
      }

      if (overlap > bestScore) {
        bestScore = overlap;
        bestMatch = item.st;
      }
    }

    return bestMatch;
  };
}

function mapCourseBlocks(ws) {
  const range = XLSX.utils.decode_range(ws["!ref"] || "A1");
  const headerStarts = [];

  for (let c = 0; c <= range.e.c; c++) {
    const codeCell = ws[XLSX.utils.encode_cell({ r: 1, c })];
    const rawCode = codeCell?.v ? String(codeCell.v).trim() : "";
    if (/^(r|sae)\s*\d+/i.test(rawCode)) {
      headerStarts.push({ startCol: c, rawCode, normKey: normalizeCodeKey(rawCode) });
    }
  }

  const blocks = [];
  for (let idx = 0; idx < headerStarts.length; idx++) {
    const curr = headerStarts[idx];
    const nextStart = idx + 1 < headerStarts.length ? headerStarts[idx + 1].startCol : range.e.c + 1;

    const coeffCols = [];
    for (let c = curr.startCol; c < nextStart; c++) {
      const compCell = ws[XLSX.utils.encode_cell({ r: 2, c })];
      const coeffCell = ws[XLSX.utils.encode_cell({ r: 3, c })];
      const compName = compCell?.v ? String(compCell.v).trim() : "";
      const rawCoeff = coeffCell?.v;
      const coeffNum =
        rawCoeff !== null && rawCoeff !== undefined && String(rawCoeff).trim() !== ""
          ? Number(rawCoeff)
          : NaN;

      if (!Number.isNaN(coeffNum) && coeffNum > 0 && compName) {
        coeffCols.push({ colIndex: c, competency: compName, coefficient: coeffNum });
      }
    }

    blocks.push({
      rawCode: curr.rawCode,
      normKey: curr.normKey,
      cols: coeffCols.length > 0 ? coeffCols : [{ colIndex: curr.startCol, competency: "Course", coefficient: 1 }],
    });
  }

  return blocks;
}

function writeSheetForYear(ws, students, blocks) {
  const blocksByNormKey = new Map();
  for (const blk of blocks) {
    const arr = blocksByNormKey.get(blk.normKey) || [];
    arr.push(blk);
    blocksByNormKey.set(blk.normKey, arr);
  }

  const findStudent = buildStudentLookup(students);
  const range = XLSX.utils.decode_range(ws["!ref"] || "A1");

  let matchedStudents = 0;
  let writtenCells = 0;
  const unmatchedSheetStudents = [];
  const sampleWrites = [];

  for (let r = 4; r <= range.e.r; r++) {
    const lastCell = ws[XLSX.utils.encode_cell({ r, c: 1 })];
    const firstCell = ws[XLSX.utils.encode_cell({ r, c: 2 })];

    const lastName = lastCell?.v ? String(lastCell.v).trim() : "";
    const firstName = firstCell?.v ? String(firstCell.v).trim() : "";
    if (!lastName && !firstName) continue;

    const st = findStudent(lastName, firstName);
    if (!st) {
      unmatchedSheetStudents.push(`${lastName} ${firstName}`.trim());
      continue;
    }
    matchedStudents++;

    const gradesByNorm = new Map();
    for (const [code, rec] of Object.entries(st.gradesByCode || {})) {
      const nKey = normalizeCodeKey(code);
      const existing = gradesByNorm.get(nKey);
      if (!existing || (!hasScore(existing.final_score) && hasScore(rec?.final_score))) {
        gradesByNorm.set(nKey, rec);
      }
    }

    for (const [normKey, matchingBlocks] of blocksByNormKey.entries()) {
      const rec = gradesByNorm.get(normKey);
      if (!rec || !hasScore(rec.final_score)) {
        continue;
      }

      const numScore = Number(rec.final_score);

      for (const blk of matchingBlocks) {
        for (const colInfo of blk.cols) {
          const addr = XLSX.utils.encode_cell({ r, c: colInfo.colIndex });
          ws[addr] = {
            t: "n",
            v: numScore,
          };
          writtenCells++;
          if (sampleWrites.length < 10) {
            sampleWrites.push({
              cell: addr,
              student: st.full_name,
              code: blk.rawCode,
              val: numScore,
            });
          }
        }
      }
    }
  }

  return {
    matchedStudents,
    totalStudentsInYear: students.length,
    writtenCells,
    unmatchedSheetStudents,
    sampleWrites,
  };
}

export function exportAllYearsAndSheets({
  templatePath,
  outputPath,
  mappedPayload,
  years = [1, 2, 3],
  sheets = ["s1", "s2"],
}) {
  const wb = XLSX.readFile(templatePath, { cellFormula: true });
  const summary = [];

  for (const sheetName of sheets) {
    const ws = wb.Sheets[sheetName];
    if (!ws) continue;

    const blocks = mapCourseBlocks(ws);
    for (const yr of years) {
      const students = getStudentsForYear(mappedPayload, yr);
      const res = writeSheetForYear(ws, students, blocks);
      summary.push({
        sheetName,
        targetYear: yr,
        mappedCourseBlocks: blocks.length,
        ...res,
      });
    }
  }

  XLSX.writeFile(wb, outputPath);
if (templatePath) {
const styleScript = path.resolve(process.cwd(), "apply_template_styles.py");
if (fs.existsSync(styleScript)) {
  try {
    execFileSync("python", [styleScript, templatePath, outputPath], { stdio: "pipe" });
  } catch (styleErr) {
    console.warn("Template style copy warning:", styleErr?.message || styleErr);
  }
}
}
  return { outputPath, summary };
}





