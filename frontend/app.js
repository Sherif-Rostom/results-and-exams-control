const API_BASE = "http://localhost:4000/api/grades";

const $ = (id) => document.getElementById(id);

function setStatus(text, isError = false) {
const el = $("statusMsg");
el.textContent = text;
el.style.color = isError ? "#b91c1c" : "#15803d";
}

async function apiRequest(path, options = {}) {
const res = await fetch(`${API_BASE}${path}`, {
headers: { "Content-Type": "application/json" },
...options,
});
const data = await res.json().catch(() => ({}));
if (!res.ok) {
throw new Error(data.message || `HTTP ${res.status}`);
}
return data;
}

function renderSummary(data) {
  if ($("studentName")) { $("studentName").value = (data.student && (data.student.full_name || data.student.full_name_en || data.student.full_name_ar || data.student.name)) || data.full_name || data.full_name_en || data.full_name_ar || data.student_name || ("Student #" + $("studentId").value); }
const yd = data.year_decision || {};
if (yd.id) $("decisionId").value = yd.id;

$("studentSummary").innerHTML = `
      <p><strong>${window.UFE_I18N ? window.UFE_I18N.t("studentLabel") : "الطالب:"}</strong> ${data.student?.full_name || data.student?.full_name_en || data.student?.full_name_ar || data.full_name || data.full_name_en || data.full_name_ar || data.student_name || ("Student #" + $("studentId").value)} |
   <strong>${window.UFE_I18N ? window.UFE_I18N.t("systemDecisionLabel") : "القرار النظامي:"}</strong> <span class="badge">${yd.system_year_decision || "-"}</span> |
   <strong>${window.UFE_I18N ? window.UFE_I18N.t("juryDecisionLabel") : "قرار Jury:"}</strong> <span class="badge">${yd.jury_decision || "-"}</span> |
   <strong>${window.UFE_I18N ? window.UFE_I18N.t("lockedLabel") : "مقفول:"}</strong> <span class="badge"></span></p>
`;

const grades = data.grades || [];
$("gradesBody").innerHTML = grades.length
? grades.map((g) => {
    const compId = g.component_id ?? g.grade_component_id ?? g.id;
    const locked = Boolean(g.component_locked ?? g.is_control_locked ?? g.grade_locked);
    const label = g.component_title || g.course_title || g.component_code || g.course_code || "-";
    return `
      <tr>
        <td>${compId ?? "-"}</td>
        <td>${label}</td>
        <td>${g.score ?? "-"} / ${g.max_score ?? "-"}</td>
        <td>${locked ? "Locked" : "Open"}</td>
        <td>
          ${compId && !locked
            ? `<button onclick="lockComponent(${compId})">قفل المكون</button>`
            : "<span>—</span>"}
        </td>
      </tr>
    `;
  }).join("")
: `<tr><td colspan="5">لا توجد درجات معروضة.</td></tr>`;

const comps = data.competencies || [];
$("compBody").innerHTML = comps.length
? comps.map((c) => {
    const code = c.competency_id ?? c.rcue_code ?? c.s1_code ?? c.s2_code ?? "-";
    const info = c.rcue_average !== undefined && c.rcue_average !== null
      ? `Avg: ${c.rcue_average} (S1: ${c.s1_score ?? "-"}, S2: ${c.s2_score ?? "-"})`
      : `S1: ${c.s1_score ?? "-"} | S2: ${c.s2_score ?? "-"}`;
    const status = c.competency_decision || (c.is_control_locked ? "Locked" : "-");
    return `
      <tr>
        <td>${code}</td>
        <td>${info}</td>
        <td>${status}</td>
      </tr>
    `;
  }).join("")
: `<tr><td colspan="3">لا توجد كفاءات معروضة.</td></tr>`;
}

async function loadSummary() {
const studentId = $("studentId").value;
try {
setStatus((window.UFE_I18N ? window.UFE_I18N.t("loadingSummary") : "جاري تحميل الملخص..."));
const data = await apiRequest(`/student/${studentId}/summary`);
renderSummary(data);
setStatus("تم تحميل الملخص بنجاح.");
} catch (err) {
setStatus(err.message, true);
}
}

async function saveRcue() {
const studentId = $("studentId").value;
const year = $("year").value;
try {
setStatus("جاري حفظ قرار RCUE...");
const data = await apiRequest(`/student/${studentId}/rcue/save`, {
  method: "POST",
  body: JSON.stringify({ year, actor_user_id: 1 }),
});
if (data.locked || data.decision?.locked) {
  setStatus(data.message || "القرار مقفول (Locked) ولا يمكن تعديله.", true);
} else {
  setStatus(data.message || "تم حفظ قرار RCUE بنجاح.");
}
await loadSummary();
await loadAuditLogs();
} catch (err) {
setStatus(err.message, true);
}
}

async function updateJury() {
const decisionId = $("decisionId").value;
const jury_decision = $("juryDecision").value;
const jury_notes = $("juryNotes").value;
try {
setStatus("جاري تحديث قرار Jury...");
const data = await apiRequest(`/year-decisions/${decisionId}/jury`, {
  method: "PATCH",
  body: JSON.stringify({ jury_decision, jury_notes, actor_user_id: 1 }),
});
if (data.decision?.locked || data.locked) {
  setStatus(data.message || "القرار مقفول (Locked) ولا يمكن تعديله.", true);
} else {
  setStatus(data.message || "تم تحديث قرار Jury بنجاح.");
}
await loadSummary();
await loadAuditLogs();
} catch (err) {
setStatus(err.message, true);
}
}

window.lockComponent = async function (componentId) {
try {
setStatus(`جاري قفل المكون ${componentId}...`);
await apiRequest(`/components/${componentId}/lock`, {
  method: "PATCH",
  body: JSON.stringify({ actor_user_id: 1 }),
});
setStatus(`تم قفل المكون ${componentId} بنجاح.`);
await loadSummary();
await loadAuditLogs();
} catch (err) {
setStatus(err.message, true);
}
};

async function loadAuditLogs() {
try {
const data = await apiRequest(`/audit-logs?limit=10`);
const logs = data.logs || [];
$("auditBody").innerHTML = logs.length
  ? logs.map((l) => `
      <tr>
        <td>${l.id}</td>
        <td>${l.action_type}</td>
        <td>${l.entity_table}</td>
        <td>${l.entity_id}</td>
        <td>${l.created_at}</td>
      </tr>
    `).join("")
  : `<tr><td colspan="5">لا توجد سجلات تدقيق.</td></tr>`;
} catch (err) {
setStatus(err.message, true);
}
}

if ($("btnLoadSummary")) $("btnLoadSummary").addEventListener("click", loadSummary);
if ($("btnSaveRcue")) $("btnSaveRcue").addEventListener("click", saveRcue);
if ($("btnUpdateJury")) $("btnUpdateJury").addEventListener("click", updateJury);
if ($("btnLoadAudit")) $("btnLoadAudit").addEventListener("click", loadAuditLogs);

if ($("btnLoadSummary")) loadSummary();
if ($("btnLoadAudit")) loadAuditLogs();
document.addEventListener("click", async (event) => {
  const btn = event.target.closest("#exportWorkbookBtn");
  if (!btn) return;
  const statusEl = document.getElementById("exportWorkbookStatus");
  const originalText = btn.textContent;
  try {
    btn.disabled = true;
    btn.textContent = "جاري التصدير...";
    if (statusEl) statusEl.textContent = "";

    const courseAliasMapKey = "Y1_S1_COURSE_ALIAS_MAP";
    const res = await fetch(`http://localhost:4000/api/control/export-xlsx?course_alias_map=${encodeURIComponent(courseAliasMapKey)}`);
    if (!res.ok) {
      throw new Error("فشل التصدير (" + res.status + ")");
    }

    const blob = await res.blob();
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "control_grades_report.xlsx";
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => window.URL.revokeObjectURL(url), 1500);

    if (statusEl) statusEl.textContent = "تم التحميل بنجاح.";
  } catch (err) {
    console.error("Export error:", err);
    if (statusEl) statusEl.textContent = err?.message || "خطأ أثناء التصدير.";
  } finally {
    btn.disabled = false;
    btn.textContent = originalText;
  }
});


let studentIdTimer = null;
const el = document.getElementById("studentId");
if (el) {
  el.addEventListener("change", () => { clearTimeout(studentIdTimer); if (el.value && typeof loadSummary === "function") loadSummary(); });
  el.addEventListener("input", () => { clearTimeout(studentIdTimer); studentIdTimer = setTimeout(() => { if (el.value && typeof loadSummary === "function") loadSummary(); }, 250); });
}

function exportYear2S3S4() {
  const btn = document.getElementById("btnExportYear2S3S4");
  const prev = btn ? btn.textContent : "";
  const urlApi = "http://localhost:4000/api/export/year2-s3-s4";
  if (btn) { btn.disabled = true; btn.textContent = "جاري التصدير..."; }
  const a = document.createElement("a");
  a.href = urlApi;
  a.download = "Year2_S3_S4_Results.xlsx";
  a.target = "_blank";
  a.rel = "noopener";
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => { if (btn) { btn.disabled = false; btn.textContent = prev; } }, 1200);
}


function exportYear3S5() {
const btn = document.getElementById("btnExportYear3S5") || document.getElementById("hodExportYear3Btn");
const prev = btn ? btn.textContent : "";
const urlApi = "http://localhost:4000/api/export/year3-s5";
if (btn) { btn.disabled = true; btn.textContent = "???? ???????..."; }
const a = document.createElement("a");
a.href = urlApi;
a.download = "Year3_S5_Results.xlsx";
a.target = "_blank";
a.rel = "noopener";
document.body.appendChild(a);
a.click();
a.remove();
setTimeout(() => { if (btn) { btn.disabled = false; btn.textContent = prev; } }, 1200);
}

document.addEventListener("click", (ev) => {
const targetBtn = ev.target && ev.target.closest && ev.target.closest("#hodExportYear3Btn");
if (targetBtn) {
ev.preventDefault();
exportYear3S5();
}
});
