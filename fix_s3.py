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
    s = str(val).lower()
    s = s.replace("aboel", "aboen").replace("abo el", "aboen").replace("aboenasr", "aboen nasr")
    s = s.replace("abdel", "abdal").replace("abd el", "abdal").replace("abdalmonem", "abdal monem")
    s = re.sub(r"\bel\s+", "el", s)
    s = re.sub(r"[^a-z0-9\s]", " ", s)
    return " ".join(sorted(t for t in s.split() if len(t) > 1))

def norm_course_key(val):
    if not val:
        return ""
    s = re.sub(r"\s+", "", str(val).strip().upper())
    s = re.sub(r"^R(?=\d)", "", s)
    return s.replace(".", "")

def roundup_3(val):
    return math.ceil(float(val) * 1000.0) / 1000.0

def load_s3_coeffs(ws):
    by_key = {}
    for r in range(4, ws.max_row + 1):
        raw_code = ws.cell(r, 2).value
        if not raw_code:
            continue
        weights = [float(ws.cell(r, c).value) if isinstance(ws.cell(r, c).value, (int, float)) and float(ws.cell(r, c).value) > 0 else 0.0 for c in range(4, 9)]
        if not any(weights):
            continue
        for p in re.split(r"[/|,;]+", str(raw_code)):
            k = norm_course_key(p)
            if k:
                by_key[k] = weights
    return by_key

def main():
    base_file = OUT_XLSX if OUT_XLSX.exists() else SRC_XLSX
    if base_file != OUT_XLSX:
        shutil.copy2(SRC_XLSX, OUT_XLSX)
    wb = openpyxl.load_workbook(OUT_XLSX)
    ws_s3 = wb["s3"]
    ws_s4 = wb["s4"]
    coeffs_by_key = load_s3_coeffs(wb["coeffs s3"])

    course_cols = []
    for c in range(5, ws_s3.max_column + 1):
        code_val = ws_s3.cell(2, c).value
        if code_val:
            comp_val = str(ws_s3.cell(3, c).value or "").strip().lower()
            comp_idx = next((i for i, cn in enumerate(COMP_NAMES) if cn.lower()[:5] in comp_val), None)
            course_cols.append((c, norm_course_key(code_val), comp_idx))

    with psycopg.connect(DSN) as conn:
        with conn.cursor() as cur:
            cur.execute("SELECT id, student_code, full_name_en, last_name, first_name, legacy_student_id FROM student_profiles")
            profiles = []
            by_code, by_leg = {}, {}
            for pid, scode, fname_en, lname, fname, leg_id in cur.fetchall():
                toks = set(norm_name(f"{fname_en or ''} {lname or ''} {fname or ''}").split())
                profiles.append((pid, toks))
                if scode:
                    by_code[str(scode).strip().upper()] = pid
                if leg_id is not None:
                    by_leg[str(leg_id).strip()] = pid

            cur.execute("""
                SELECT vw.student_profile_id, c.code, vw.score_out_of_20
                FROM vw_student_course_grades_20 vw
                JOIN course_offerings co ON co.id = vw.course_offering_id
                JOIN courses c ON c.id = co.course_id
                WHERE co.academic_session_id = %s AND vw.score_out_of_20 IS NOT NULL
            """, (S3_SESSION_ID,))
            grades = {(pid, norm_course_key(ccode)): float(sc) for pid, ccode, sc in cur.fetchall() if norm_course_key(ccode)}

            cur.execute("""
                SELECT c.code, comp.sort_order, occ.coefficient
                FROM offering_competency_coefficients occ
                JOIN course_offerings co ON co.id = occ.course_offering_id
                JOIN courses c ON c.id = co.course_id
                JOIN competencies comp ON comp.id = occ.competency_id
                WHERE co.academic_session_id = %s AND occ.coefficient IS NOT NULL
            """, (S3_SESSION_ID,))
            db_coeffs = {}
            for ccode, sort_order, coeff in cur.fetchall():
                ck = norm_course_key(ccode)
                idx = int(sort_order) - 1
                if ck and 0 <= idx < 5:
                    db_coeffs.setdefault(ck, [0.0]*5)[idx] = float(coeff)

            target_idxs = [column_index_from_string(col) for col in S3_COMP_COLS]
            matched = 0
            for r in range(5, ws_s3.max_row + 1):
                raw_sid = ws_s3.cell(r, 1).value
                if raw_sid is None or str(raw_sid).strip() in ("", "0"):
                    continue
                sid_str = str(raw_sid).strip()
                nom = str(ws_s3.cell(r, 2).value or "").strip()
                prenom = str(ws_s3.cell(r, 3).value or "").strip()
                q_tokens = set(norm_name(f"{nom} {prenom}").split())
                pid = by_code.get(sid_str.upper()) or by_leg.get(sid_str)
                if pid is None and q_tokens:
                    best = max(profiles, key=lambda item: len(q_tokens & item[1]), default=(None, set()))
                    if len(q_tokens & best[1]) >= 2:
                        pid = best[0]
                if pid is not None:
                    matched += 1
                num, den = [0.0]*5, [0.0]*5
                if pid is not None:
                    for _, ckey, comp_idx in course_cols:
                        sc = grades.get((pid, ckey))
                        if sc is None:
                            continue
                        w_list = coeffs_by_key.get(ckey) or db_coeffs.get(ckey)
                        if w_list:
                            for k in range(5):
                                if w_list[k] > 0:
                                    num[k] += sc * w_list[k]
                                    den[k] += w_list[k]
                        elif comp_idx is not None:
                            num[comp_idx] += sc
                            den[comp_idx] += 1.0
                vals = [roundup_3(num[k] / den[k]) if den[k] > 0 else 0.0 for k in range(5)]
                for k in range(5):
                    ws_s3.cell(r, target_idxs[k]).value = vals[k]
                cur.execute("""
                    INSERT INTO y2_competency_results
                        (academic_year, semester, student_code, nom, prenom,
                         comprendre, concevoir, exprimer, developper, entreprendre, source_file)
                    VALUES (2, 'S3', %s, %s, %s, %s, %s, %s, %s, %s, %s)
                    ON CONFLICT (academic_year, semester, student_code) DO UPDATE SET
                        nom = EXCLUDED.nom, prenom = EXCLUDED.prenom,
                        comprendre = EXCLUDED.comprendre, concevoir = EXCLUDED.concevoir,
                        exprimer = EXCLUDED.exprimer, developper = EXCLUDED.developper,
                        entreprendre = EXCLUDED.entreprendre, source_file = EXCLUDED.source_file,
                        updated_at = NOW()
                """, (sid_str, nom, prenom, vals[0], vals[1], vals[2], vals[3], vals[4], OUT_XLSX.name))

            for r in range(6, ws_s4.max_row + 1):
                if ws_s4.cell(r, 1).value not in (None, "", 0):
                    for col_letter in S4_COMP_COLS:
                        c_idx = column_index_from_string(col_letter)
                        if isinstance(ws_s4.cell(r, c_idx).value, (int, float)) and float(ws_s4.cell(r, c_idx).value) != 0:
                            ws_s4.cell(r, c_idx).value = None
        conn.commit()
    wb.save(OUT_XLSX)
    print(f"DONE | matched={matched} | saved={OUT_XLSX}")

if __name__ == "__main__":
    main()
