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
const yd = data.year_decision || {};
if (yd.id) $("decisionId").value = yd.id;

$("studentSummary").innerHTML = `
<p><strong>الطالب:</strong> ${data.student?.full_name || data.student?.name || "Student #" + $("studentId").value} |
   <strong>القرار النظامي:</strong> <span class="badge">${yd.system_year_decision || "-"}</span> |
   <strong>قرار Jury:</strong> <span class="badge">${yd.jury_decision || "-"}</span> |
   <strong>مقفول:</strong> <span class="badge">${yd.is_control_locked ? "نعم (Locked)" : "لا"}</span></p>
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
setStatus("جاري تحميل الملخص...");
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
setStatus(`تم قفل المكون ${componentId}.`);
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
  : `<tr><td colspan="5">لا توجد سجلات.</td></tr>`;
} catch (err) {
setStatus(err.message, true);
}
}

$("btnLoadSummary").addEventListener("click", loadSummary);
$("btnSaveRcue").addEventListener("click", saveRcue);
$("btnUpdateJury").addEventListener("click", updateJury);
$("btnLoadAudit").addEventListener("click", loadAuditLogs);

loadSummary();
loadAuditLogs();