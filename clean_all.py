from pathlib import Path

p = Path("frontend/app.js")
lines = p.read_text(encoding="utf-8").splitlines(keepends=True)

replacements = {
31: '   <strong>مقفول:</strong> <span class="badge">${yd.is_control_locked ? "نعم (Locked)" : "لا"}</span></p>\n',
48: '            ? `<button onclick="lockComponent(${compId})">قفل المكون</button>`\n',
49: '            : "<span>—</span>"}\n',
54: ': `<tr><td colspan="5">لا توجد درجات معروضة.</td></tr>`;\n',
72: ': `<tr><td colspan="3">لا توجد كفاءات معروضة.</td></tr>`;\n',
78: 'setStatus("جاري تحميل الملخص...");\n',
81: 'setStatus("تم تحميل الملخص بنجاح.");\n',
91: 'setStatus("جاري حفظ قرار RCUE...");\n',
97: '  setStatus(data.message || "القرار مقفول (Locked) ولا يمكن تعديله.", true);\n',
99: '  setStatus(data.message || "تم حفظ قرار RCUE بنجاح.");\n',
113: 'setStatus("جاري تحديث قرار Jury...");\n',
119: '  setStatus(data.message || "القرار مقفول (Locked) ولا يمكن تعديله.", true);\n',
121: '  setStatus(data.message || "تم تحديث قرار Jury بنجاح.");\n',
132: 'setStatus(`جاري قفل المكون ${componentId}...`);\n',
137: 'setStatus(`تم قفل المكون ${componentId}.`);\n',
159: '  : `<tr><td colspan="5">لا توجد سجلات.</td></tr>`;\n',
198: '    if (statusEl) statusEl.textContent = "تم التحميل بنجاح.";\n',
201: '    if (statusEl) statusEl.textContent = err?.message || "خطأ أثناء التصدير.";\n',
}

for line_no, new_content in replacements.items():
if 1 <= line_no <= len(lines):
    lines[line_no - 1] = new_content

p.write_text("".join(lines), encoding="utf-8", newline="\n")
print("ALL_LINES_CLEANED")
