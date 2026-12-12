import os, re, openpyxl, psycopg
from decimal import Decimal, ROUND_HALF_UP

XLSX_PATH = r"E:\UFE - projects\results-and-exams-control\Year2_S3_S4_Results.xlsx"
DSN = os.getenv("CONTROL_PG_DSN") or "postgresql://rec_admin:rec_pass@127.0.0.1:5433/result_and_exam_control_db"
COMPS = ["Comprendre", "Concevoir", "Exprimer", "Developper", "Entreprendre"]

def norm_key(s):
    if not s:
        return ""
    t = str(s).lower()
    for a, b in [("é","e"),("è","e"),("ê","e"),("à","a"),("ç","c"),("ô","o"),("î","i"),("û","u")]:
        t = t.replace(a, b)
    return "".join(ch for ch in t if ch.isalnum())

def norm_name(val):
    if not val:
        return ""
    s = str(val).lower()
    for a, b in [
        ("aboel", "aboen"), ("abo el", "aboen"), ("aboenasr", "aboen nasr"),
        ("abdel", "abdal"), ("abd el", "abdal"), ("abdalmonem", "abdal monem")
    ]:
        s = s.replace(a, b)
    s = s.replace(" el ", " el")
    cleaned = "".join(ch if (ch.isalnum() or ch.isspace()) else " " for ch in s)
    return " ".join(sorted(t for t in cleaned.split() if len(t) > 1))

with psycopg.connect(DSN) as conn:
    cur = conn.cursor()
    cur.execute("SELECT id, full_name_en FROM student_profiles")
    profiles = [(pid, norm_name(nm)) for pid, nm in cur.fetchall()]
    cur.execute("""
        SELECT vw.student_profile_id, c.code, c.title, vw.score_out_of_20
        FROM vw_student_course_grades_20 vw
        JOIN course_offerings co ON co.id = vw.course_offering_id
        JOIN courses c ON c.id = co.course_id
        WHERE co.academic_session_id = 17
    """)
    grades_by_pid = {}
    for pid, code, tfr, sc in cur.fetchall():
        if sc is None:
            continue
        grades_by_pid.setdefault(pid, []).append((norm_key(code), norm_key(tfr), norm_key(tfr), float(sc)))

wb = openpyxl.load_workbook(XLSX_PATH)
ws = wb["s3"]

blocks = []
cur_title = ""
for c in range(5, 110):
    t = ws.cell(1, c).value
    if t:
        cur_title = str(t).strip()
    code_val = ws.cell(2, c).value
    comp_val = ws.cell(3, c).value
    coeff_val = ws.cell(4, c).value
    if code_val or comp_val:
        blocks.append((c, cur_title, str(code_val or "").strip(), str(comp_val or "").strip(), coeff_val))

updated_students = 0
for r in range(5, ws.max_row + 1):
    sid = ws.cell(r, 1).value
    nom = ws.cell(r, 2).value
    prenom = ws.cell(r, 3).value
    if not sid or (not nom and not prenom):
        continue
    q_tokens = set(norm_name(f"{nom or ''} {prenom or ''}").split())
    best = None
    for pid, p_norm in profiles:
        ov = len(q_tokens & set(p_norm.split()))
        if ov >= 2 and (best is None or ov > best[0]):
            best = (ov, pid)
    if not best:
        continue
    s_grades = grades_by_pid.get(best[1], [])
    comp_w = [Decimal("0") for _ in range(5)]
    comp_c = [Decimal("0") for _ in range(5)]
    for c, b_title, b_code, b_comp, coeff_val in blocks:
        nk_code = norm_key(b_code)
        nk_title = norm_key(b_title)
        matched_score = None
        for gk_code, gk_tfr, gk_ten, sc in s_grades:
            if (nk_code and (nk_code in gk_code or gk_code in nk_code)) or (nk_title and (nk_title[:12] in gk_tfr or gk_tfr[:12] in nk_title)):
                matched_score = sc
                break
        cf = None
        if coeff_val is not None:
            try:
                cf_tmp = Decimal(str(coeff_val).strip().replace(",", "."))
                if cf_tmp > 0:
                    cf = cf_tmp
            except Exception:
                cf = None

        if cf is not None and matched_score is not None:
            ws.cell(r, c).value = round(matched_score, 3)
        else:
            ws.cell(r, c).value = None

        c_idx = None
        nk_comp = norm_key(b_comp)
        for idx, cname in enumerate(COMPS):
            if norm_key(cname)[:6] in nk_comp:
                c_idx = idx
                break
        if c_idx is not None and cf is not None and matched_score is not None:
            comp_w[c_idx] += Decimal(str(matched_score)) * cf
            comp_c[c_idx] += cf
    for idx in range(5):
        if comp_c[idx] > 0:
            val = (comp_w[idx] / comp_c[idx]).quantize(Decimal("0.001"), rounding=ROUND_HALF_UP)
            ws.cell(r, 123 + idx).value = float(val)
    updated_students += 1

wb.save(XLSX_PATH)
print(f"FILLED_S3_COURSES | students={updated_students}")
