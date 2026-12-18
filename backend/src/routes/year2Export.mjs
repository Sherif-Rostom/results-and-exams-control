import { getReqLang, normalizeLang, tBackend } from "../utils/i18n.js";
import express from "express";
import { execFile } from "child_process";
import { promisify } from "util";
import fs from "fs";

const execFileAsync = promisify(execFile);
const router = express.Router();

const PY_SCRIPT = "E:\\UFE - projects\\results-and-exams-control\\build_y2_s3_s4_report.py";
const OUT_FILE = "E:\\UFE - projects\\results-and-exams-control\\Year2_S3_S4_Results.xlsx";
const DSN = process.env.CONTROL_PG_DSN || "postgresql://rec_admin:rec_pass@127.0.0.1:5433/result_and_exam_control_db";

router.get("/year2-s3-s4", async (req, res) => {
  const lang = getReqLang(req);
  try {
    if (!fs.existsSync(OUT_FILE) && fs.existsSync(PY_SCRIPT)) {
      await execFileAsync("python", [PY_SCRIPT], {
        env: { ...process.env, CONTROL_PG_DSN: DSN },
      });
    }

    if (!fs.existsSync(OUT_FILE)) {
      return res.status(404).json({ status: "error", message: "Year2_S3_S4_Results.xlsx not found" });
    }

    res.download(OUT_FILE, "Year2_S3_S4_Results.xlsx");
  } catch (err) {
    console.error("Year 2 export failed:", err);
    res.status(500).json({ status: "error", message: "Failed to generate Year 2 Excel report" });
  }
});

export default router;
