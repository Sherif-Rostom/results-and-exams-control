import os
import re
from pathlib import Path
import psycopg2
import openpyxl

BASE_DIR = Path(__file__).resolve().parent
TEMPLATE_PATH = BASE_DIR / "notes_s1_s2_FR_EN.xlsx"
OUTPUT_PATH = BASE_DIR / "notes_s1_s2_populated.xlsx"

# Year 1 - Semester 1 (Y1 / S1) course & SAE alias mapping
Y1_S1_COURSE_ALIAS_MAP = {
    "WEB-101": [("s1", "R111"), ("s1", "R112")],
    "DB-201": [("s2", "R214"), ("s2", "R213")],
    "DM-WEB-201": [("s1", "R111"), ("s2", "R213")],
    "1.11": [("s1", "R111")],
    "1.12": [("s1", "R112")],
    "1.13": [("s1", "R113")],
    "1.14": [("s1", "R114")],
    "1.15": [("s1", "R115")],
    "102": [("s1", "SAE 102")],
    "104": [("s1", "SAE 104")],
    "105": [("s1", "SAE 105")],
    "106": [("s1", "SAE 106")],
    "2.09": [("s2", "R209")],
    "2.12": [("s2", "R212")],
    "2.14": [("s2", "R214")],
    "2.16": [("s2", "R216")],
}

COMPETENCY_ORDER = [
    "understand",
    "design",
    "express",
    "develop",
    "manage / undertake",
]


def norm_token(text: str) -> str:
    if not text:
        return ""
    s = re.sub(r"[^a-z0-9\s]", " ", str(text).lower())
    s = re.sub(r"\b(el|al)\s+", r"\1", s)
    s = s.replace("e", "i").replace("o", "u").replace("y", "i")
    return re.sub(r"\s+", " ", s).strip()


def norm_comp(text: str) -> str:
    s = re.sub(r"\s+", " ", str(text or "").strip().lower())
    s = s.replace("manage/undertake", "manage / undertake")
    return s


def load_env(env_path: Path):
    if not env_path.exists():
        return
    for line in env_path.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        k, v = line.split("=", 1)
        os.environ.setdefault(k.strip(), v.strip())


def fetch_grades():
    load_env(BASE_DIR / ".env")
    conn = psycopg2.connect(
        host=os.environ.get("DB_HOST", "127.0.0.1"),
        port=int(os.environ.get("DB_PORT", "5433")),
        dbname=os.environ.get("DB_NAME", "result_and_exam_control_db"),
        user=os.environ.get("DB_USER", "rec_admin"),
        password=os.environ.get("DB_PASSWORD", ""),
    )
    try:
        with conn.cursor() as cur:
            cur.execute("""
                SELECT
                    sp.student_code,
                    u.full_name,
                    c.code,
                    c.title,
                    v.score_out_of_20
                FROM vw_student_course_grades_20 v
                JOIN student_profiles sp ON v.student_profile_id = sp.id
                LEFT JOIN users u ON sp.user_id = u.id
                JOIN course_offerings co ON v.course_offering_id = co.id
                JOIN courses c ON co.course_id = c.id
                ORDER BY sp.student_code ASC, c.id ASC
            """)
            return cur.fetchall()
    finally:
        conn.close()


def canonical_code(raw_code: str) -> str:
    c = str(raw_code or "").strip().upper().replace(" ", "")
    m = re.match(r"^([12])\.(\d{2})$", c)
    if m:
        return f"R{m.group(1)}{m.group(2)}"
    return c


def code_candidates(db_code: str):
    c = str(db_code or "").strip().upper()
    canon = canonical_code(c)
    out = {c, canon}
    m_r = re.match(r"^R([12])(\d{2})$", canon)
    if m_r:
        out.add(f"{m_r.group(1)}.{m_r.group(2)}")
        out.add(f"R {m_r.group(1)}.{m_r.group(2)}")
    m_sae = re.match(r"^SAE\s*([12]\d{2})$", c)
    if m_sae:
        num = m_sae.group(1)
        for prefix in ["SAE ", "SAE", "SAÉ ", "SAÉ"]:
            out.add(f"{prefix}{num}")
    return out


def build_sheet_student_index(ws):
    entries = []
    for r in range(5, ws.max_row + 1):
        last_n = ws.cell(r, 2).value
        first_n = ws.cell(r, 3).value
        if not last_n and not first_n:
            continue
        f_tok = norm_token(first_n)
        l_toks = norm_token(last_n).split()
        all_toks = set(f_tok.split() + l_toks)
        entries.append((r, f_tok, l_toks, all_toks))
    return entries



MANUAL_NAME_ALIASES = {
    "yussef khaled mahran": ["abdellatif yusuf", "yusuf abdellatif"],
    "yar brgo siragan mgrditsh dirnrsisian": ["dernersessian yar", "yar dernersessian"],
    "lana ahmed mohamed elsayed": ["rawash lana", "lana rawash"],
}

def find_student_row(entries, db_full_name: str):
    if db_full_name:
        _alias_key = " ".join(str(db_full_name).lower().split())
        for _cand in MANUAL_NAME_ALIASES.get(_alias_key, []):
            _r = find_student_row(entries, _cand)
            if _r is not None:
                return _r
    parts = norm_token(db_full_name).split()
    if not parts:
        return None
    db_first = parts[0]
    db_rest = parts[1:]
    db_set = set(parts)

    best_row = None
    best_score = 0
    for r, f_tok, l_toks, all_toks in entries:
        f_first = f_tok.split()[0] if f_tok else ""
        if f_first and db_first == f_first:
            overlap = sum(1 for t in db_rest if t in l_toks)
            score = 10 + overlap
            if score > best_score and (overlap >= 1 or not db_rest):
                best_score = score
                best_row = r
        else:
            overlap = len(db_set & all_toks)
            if overlap >= 3 and overlap > best_score:
                best_score = overlap
                best_row = r
    return best_row


def build_coeff_cols_by_code(ws):
    """
    يبني خريطة: {كود_مقرر_موحد: [(col_idx, comp_name, coeff_val), ...]}
    بحيث يشمل فقط الأعمدة التي تحتوي على معامل رقمي في الصف 4 داخل كتلة المقرر.
    """
    code_to_coeff_cols = {}
    max_c = min(ws.max_column, 125)
    c = 5
    while c <= max_c:
        found_code = None
        for k in range(c, min(c + 5, max_c + 1)):
            v2 = ws.cell(2, k).value
            if isinstance(v2, str) and not v2.startswith("="):
                cand = v2.strip().upper().replace(" ", "")
                if re.match(r"^R[12]\d{2}$", cand) or re.match(r"^SAE[12]\d{2}$", cand):
                    found_code = cand
                    break

        if found_code:
            active_cols = []
            for k in range(c, min(c + 5, max_c + 1)):
                coeff = ws.cell(4, k).value
                if isinstance(coeff, (int, float)) and coeff > 0:
                    comp = norm_comp(ws.cell(3, k).value)
                    active_cols.append((k, comp, float(coeff)))
            if active_cols:
                code_to_coeff_cols.setdefault(found_code, []).extend(active_cols)

        c += 5

    return code_to_coeff_cols


def resolve_coeff_cols(sheet_name, code_to_coeff_cols, db_code):
    c_upper = str(db_code or "").strip().upper()
    matched_cols = []

    for target_sheet, alias_code in Y1_S1_COURSE_ALIAS_MAP.get(c_upper, []):
        if target_sheet == sheet_name:
            matched_cols.extend(code_to_coeff_cols.get(canonical_code(alias_code), []))

    if not matched_cols:
        for cand in code_candidates(db_code):
            norm_c = canonical_code(cand)
            if norm_c in code_to_coeff_cols:
                matched_cols.extend(code_to_coeff_cols[norm_c])

    # إزالة التكرار مع الحفاظ على الترتيب
    seen = set()
    unique_cols = []
    for item in matched_cols:
        if item[0] not in seen:
            seen.add(item[0])
            unique_cols.append(item)
    return unique_cols


def populate_sheet(ws, sheet_name, grades_by_student):
    student_entries = build_sheet_student_index(ws)
    code_to_coeff_cols = build_coeff_cols_by_code(ws)

    matched_students = 0
    written_cells = 0
    unmatched_courses = set()

    for full_name, items in grades_by_student.items():
        r_idx = find_student_row(student_entries, full_name)
        if not r_idx:
            continue
        matched_students += 1

        for db_code, _title, score in items:
            if score is None:
                continue
            coeff_cols = resolve_coeff_cols(sheet_name, code_to_coeff_cols, db_code)
            if not coeff_cols:
                unmatched_courses.add(db_code)
                continue

            for c_idx, _comp, _coeff in coeff_cols:
                # نكتب الدرجة النهائية (من 20) حصرياً في الأعمدة التي لها معامل في الصف 4
                ws.cell(r_idx, c_idx).value = float(score)
                written_cells += 1

    return matched_students, written_cells, sorted(unmatched_courses)


def main():
    rows = fetch_grades()
    grades_by_student = {}
    for _student_code, full_name, code, title, score in rows:
        if full_name:
            grades_by_student.setdefault(full_name, []).append((code, title, score))

    wb = openpyxl.load_workbook(TEMPLATE_PATH)
    for sheet_name in ["s1"]:  # s2 disabled until S2 starts
        if sheet_name in wb.sheetnames:
            m_stud, w_cells, miss_c = populate_sheet(wb[sheet_name], sheet_name, grades_by_student)
            print(f"Sheet {sheet_name}: matched students={m_stud}, coeff cells written={w_cells}, unmatched={miss_c}")

    wb.save(OUTPUT_PATH)
    print("Saved populated workbook to:", OUTPUT_PATH)


if __name__ == "__main__":
    main()

