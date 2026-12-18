import dmPortalResultsRoutes from "./routes/dmPortalResults.mjs";
import year2ExportRoutes from "./routes/year2Export.mjs";
import year3ExportRoutes from "./routes/year3Export.mjs";
﻿import portalExportRoutes from "./routes/portalExport.js";
import controlRoutes from "./routes/control.routes.mjs";
import transcriptRoutes from "./routes/transcript.mjs";
import "dotenv/config";
import express from "express";
import { createRequire } from "module";

const require = createRequire(import.meta.url);
const { pool } = require("./config/db");
const competenciesRouter = require("./routes/competencies");
const gradesRouter = require("./routes/grades");

const app = express();
app.use((req, res, next) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET,POST,PATCH,PUT,DELETE,OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
  if (req.method === "OPTIONS") return res.status(204).end();
  next();
});

app.use(express.json());
app.use("/api/portal", portalExportRoutes);
app.use("/api/control", controlRoutes);
app.use("/api/transcript", transcriptRoutes);
app.use("/api/dm-portal", dmPortalResultsRoutes);
app.use("/api/export", year2ExportRoutes);
app.use("/api/export", year3ExportRoutes);

app.get("/health", async (req, res) => {
  try {
    const dbCheck = await pool.query("SELECT NOW() AS server_time, current_database() AS db_name");
    const compCount = await pool.query("SELECT COUNT(*)::int AS total FROM competencies");
    res.json({
      status: "ok",
      database: dbCheck.rows[0].db_name,
      server_time: dbCheck.rows[0].server_time,
      competencies_count: compCount.rows[0].total,
    });
  } catch (err) {
    console.error("Healthcheck failed:", err.message);
    res.status(500).json({ status: "error", message: "Database connection failed" });
  }
});

app.use("/api/competencies", competenciesRouter);
app.use("/api/grades", gradesRouter);

const setupRouter = require("./routes/setup");
app.use("/api/setup", setupRouter);

const PORT = Number(process.env.PORT || 4000);
app.listen(PORT, () => {
  console.log(`REC Backend listening on http://localhost:${PORT}`);
});

