import math, os, re, shutil
from pathlib import Path
import openpyxl, psycopg
from openpyxl.utils import column_index_from_string

DSN = os.getenv("CONTROL_PG_DSN") or "postgresql://rec_admin:rec_pass@127.0.0.1:5433/result_and_exam_control_db"
SRC_XLSX = Path(r"E:\UFE - projects\notes s3-s4.xlsx")
OUT_XLSX = Path(r"E:\UFE - projects\results-and-exams-control\Year2_S3_S4_Results.xlsx")
S3_SESSION_ID = 17

S3_COMP_COLS = ["DS", "DT", "DU", "DV", "DW"]
S4_COMP_COLS = ["BW", "BX", "BY", "BZ", "CA"]
COMP_NAMES = ["Comprendre", "Concevoir", "Exprimer", "Développer", "Entreprendre"]

def norm_name(val):
    if not val:
        return ""
    return re.sub(r"\s+", " ", re.sub(r"[^a-z0-9\s]", " ", str(val).lower())).strip()

def norm_course_key(val):
    if not val:
        return ""
    s = str(val).strip().upper()
    s = re.sub(r"\s+", "", s)
    s = re.sub(r"^R(?=\d)", "", s)
    s = s.replace(".", "")
    return s

def roundup_3(val):
    return math.ceil(float(val) * 1000.0) / 1000.0

def load_s3_coeffs_from_sheet(ws):
    comp_col_map = {}
    for c in range(4, 9):
        hdr = str(ws.cell(3, c).value or "").strip().lower()
        for idx, cname in enumerate(COMP_NAMES):
            if cname.lower()[:5] in hdr:
                comp_col_map[c] = idx
    if len(comp_col_map) < 5:
        comp_col_map = {4: 0, 5: 1, 6: 2, 7: 3, 8: 4}

    by_key = {}
    for r in range(4, ws.max_row + 1):
        raw_code = ws.cell(r, 2).value
        if not raw_code:
            continue
        weights = [0.0] * 5
        has_w = False
        for c, idx in comp_col_map.items():
            v = ws.cell(r, c).value
            if isinstance(v, (int, float)) and float(v) > 0:
                weights[idx] = float(v)
                has_w = True
        if not has_w:
            continue
        for p in re.split(r"[/|,;]+", str(raw_code)):
            k = norm_course_key(p)
            if k:
                by_key[k] = weights
    return by_key

def build_workbook():
    if not SRC_XLSX.exists():
        raise FileNotFoundError(f"Source file not found: {SRC_XLSX}")

    shutil.copy2(SRC_XLSX, OUT_XLSX)
    wb = openpyxl.load_workbook(OUT_XLSX)
    ws_s3 = wb["s3"]
    ws_s4 = wb["s4"]
    coeffs_by_key = load_s3_coeffs_from_sheet(wb["coeffs s3"])

    course_cols = []
    for c in range(5, ws_s3.max_column + 1):
        code_val = ws_s3.cell(2, c).value
        comp_val = str(ws_s3.cell(3, c).value or "").strip().lower()
        if code_val:
            comp_idx = None
            for idx, cname in enumerate(COMP_NAMES):
                if cname.lower()[:5] in comp_val:
                    comp_idx = idx
                    break
            course_cols.append((c, norm_course_key(code_val), comp_idx))

    conn = psycopg.connect(DSN)
    profiles_by_legacy = {}
    profiles_by_code = {}
    profiles_by_name = {}
    grades_by_profile_course = {}
    db_coeffs_by_key = {}

    with conn.cursor() as cur:
        cur.execute("""
            SELECT id, student_code, full_name_en, last_name, first_name, legacy_student_id
            FROM student_profiles
        """)
        for pid, scode, fname_en, lname, fname, leg_id in cur.fetchall():
            if leg_id is not None:
                profiles_by_legacy[str(leg_id).strip()] = pid
            if scode:
                profiles_by_code[str(scode).strip().upper()] = pid
            full_combo = norm_name(f"{lname or ''} {fname or ''}")
            full_en = norm_name(fname_en)
            if full_combo:
                profiles_by_name[full_combo] = pid
            if full_en:
                profiles_by_name[full_en] = pid

        cur.execute("""
            SELECT vw.student_profile_id, c.code, vw.score_out_of_20
            FROM vw_student_course_grades_20 vw
            JOIN course_offerings co ON co.id = vw.course_offering_id
            JOIN courses c ON c.id = co.course_id
            WHERE co.academic_session_id = %s AND vw.score_out_of_20 IS NOT NULL
        """, (S3_SESSION_ID,))
        for pid, ccode, score in cur.fetchall():
            ck = norm_course_key(ccode)
            if ck:
                grades_by_profile_course[(pid, ck)] = float(score)

        cur.execute("""
            SELECT c.code, comp.sort_order, occ.coefficient
            FROM offering_competency_coefficients occ
            JOIN course_offerings co ON co.id = occ.course_offering_id
            JOIN courses c ON c.id = co.course_id
            JOIN competencies comp ON comp.id = occ.competency_id
            WHERE co.academic_session_id = %s AND occ.coefficient IS NOT NULL
        """, (S3_SESSION_ID,))
        for ccode, sort_order, coeff in cur.fetchall():
            ck = norm_course_key(ccode)
            idx = int(sort_order) - 1
            if ck and 0 <= idx < 5:
                db_coeffs_by_key.setdefault(ck, [0.0]*5)[idx] = float(coeff)

    s3_target_idxs = [column_index_from_string(col) for col in S3_COMP_COLS]
    updated_students = 0
    matched_students = 0

    for r in range(5, ws_s3.max_row + 1):
        raw_sid = ws_s3.cell(r, 1).value
        if raw_sid is None or str(raw_sid).strip() in ("", "0"):
            continue
        sid_str = str(raw_sid).strip()
        nom = str(ws_s3.cell(r, 2).value or "").strip()
        prenom = str(ws_s3.cell(r, 3).value or "").strip()

        pid = (
            profiles_by_legacy.get(sid_str)
            or profiles_by_code.get(sid_str.upper())
            or profiles_by_name.get(norm_name(f"{nom} {prenom}"))
            or profiles_by_name.get(norm_name(f"{prenom} {nom}"))
        )
        if pid is not None:
            matched_students += 1

        comp_num = [0.0] * 5
        comp_den = [0.0] * 5

        if pid is not None:
            for col_idx, ckey, comp_idx in course_cols:
                score = grades_by_profile_course.get((pid, ckey))
                if score is None:
                    continue
                w_list = coeffs_by_key.get(ckey) or db_coeffs_by_key.get(ckey)
                if w_list:
                    for k in range(5):
                        w = w_list[k]
                        if w > 0:
                            comp_num[k] += score * w
                            comp_den[k] += w
                elif comp_idx is not None:
                    comp_num[comp_idx] += score
                    comp_den[comp_idx] += 1.0

        row_vals = [roundup_3(comp_num[k] / comp_den[k]) if comp_den[k] > 0 else 0.0 for k in range(5)]
        for k in range(5):
            ws_s3.cell(r, s3_target_idxs[k]).value = row_vals[k]

        with conn.cursor() as cur:
            cur.execute("""
                INSERT INTO y2_competency_results
                    (academic_year, semester, student_code, nom, prenom,
                     comprendre, concevoir, exprimer, developper, entreprendre, source_file)
                VALUES (2, 'S3', %s, %s, %s, %s, %s, %s, %s, %s, %s)
                ON CONFLICT (academic_year, semester, student_code) DO UPDATE SET
                    nom = EXCLUDED.nom,
                    prenom = EXCLUDED.prenom,
                    comprendre = EXCLUDED.comprendre,
                    concevoir = EXCLUDED.concevoir,
                    exprimer = EXCLUDED.exprimer,
                    developper = EXCLUDED.developper,
                    entreprendre = EXCLUDED.entreprendre,
                    source_file = EXCLUDED.source_file,
                    updated_at = NOW()
            """, (
                sid_str, nom, prenom,
                row_vals[0], row_vals[1], row_vals[2], row_vals[3], row_vals[4],
                OUT_XLSX.name
            ))
        updated_students += 1

    for r in range(6, ws_s4.max_row + 1):
        sid = ws_s4.cell(r, 1).value
        if sid is None or str(sid).strip() in ("", "0"):
            continue
        for col_letter in S4_COMP_COLS:
            c_idx = column_index_from_string(col_letter)
            cur_v = ws_s4.cell(r, c_idx).value
            if isinstance(cur_v, (int, float)) and float(cur_v) != 0:
                ws_s4.cell(r, c_idx).value = None

    conn.commit()
    conn.close()
    wb.save(OUT_XLSX)
    print(f"SAVED: {OUT_XLSX} | S3 processed: {updated_students} | matched in DB: {matched_students} | S4 cols: {S4_COMP_COLS}")

if __name__ == "__main__":
    build_workbook()
