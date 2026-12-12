import os
import re
from datetime import datetime, timezone
import psycopg

SQL_DUMP_PATH = os.getenv(
    "PORTAL_SQL_DUMP",
    r"E:\UFE - projects\results-and-exams-control\digital_marketing_portal_full_20261211_040900.sql",
)
PG_DSN = os.getenv(
    "CONTROL_PG_DSN",
    "dbname=result_and_exam_control_db user=rec_admin password=rec_pass host=localhost port=5433",
)
BATCH_CODE = os.getenv(
    "ETL_BATCH_CODE",
    f"PORTAL_SYNC_{datetime.now(timezone.utc).strftime('%Y%m%d_%H%M%S')}",
)

def parse_mysql_inserts(sql_text: str, table_name: str) -> list[dict]:
    pattern = re.compile(rf"INSERT INTO `{re.escape(table_name)}` \(([^)]+)\) VALUES\s*(.*?);", re.DOTALL)
    rows: list[dict] = []
    for match in pattern.finditer(sql_text):
        cols = [c.strip().strip("`") for c in match.group(1).split(",")]
        vals_str = match.group(2).strip()
        i, n = 0, len(vals_str)
        while i < n:
            if vals_str[i] == "(":
                i += 1
                tuple_vals = []
                while i < n:
                    while i < n and vals_str[i] in " \t\r\n":
                        i += 1
                    if i < n and vals_str[i] == "'":
                        i += 1
                        buf = []
                        while i < n:
                            ch = vals_str[i]
                            if ch == "\\" and i + 1 < n:
                                nxt = vals_str[i + 1]
                                escape_map = {"n": "\n", "r": "\r", "t": "\t", "\\": "\\", "'": "'", '"': '"', "0": "\x00"}
                                buf.append(escape_map.get(nxt, nxt))
                                i += 2
                            elif ch == "'" and i + 1 < n and vals_str[i + 1] == "'":
                                buf.append("'")
                                i += 2
                            elif ch == "'":
                                i += 1
                                break
                            else:
                                buf.append(ch)
                                i += 1
                        tuple_vals.append("".join(buf))
                    else:
                        start = i
                        while i < n and vals_str[i] not in ",)":
                            i += 1
                        tok = vals_str[start:i].strip()
                        tuple_vals.append(None if tok.upper() == "NULL" else tok)
                    while i < n and vals_str[i] in " \t\r\n":
                        i += 1
                    if i < n and vals_str[i] == ",":
                        i += 1
                        continue
                    if i < n and vals_str[i] == ")":
                        i += 1
                        break
                rows.append(dict(zip(cols, tuple_vals)))
            else:
                i += 1
    return rows

def split_full_name(full_name: str | None) -> tuple[str | None, str | None]:
    if not full_name:
        return None, None
    parts = [p for p in full_name.strip().split() if p]
    if not parts:
        return None, None
    if len(parts) == 1:
        return parts[0], parts[0]
    return parts[-1], " ".join(parts[:-1])

def to_int(val) -> int | None:
    if val is None or val == "":
        return None
    try:
        return int(val)
    except ValueError:
        return None

def to_float(val) -> float | None:
    if val is None or val == "":
        return None
    try:
        return float(val)
    except ValueError:
        return None

def main() -> None:
    with open(SQL_DUMP_PATH, "r", encoding="utf-8", errors="replace") as f:
        sql_text = f.read()

    academic_years = {r["academic_year_id"]: r for r in parse_mysql_inserts(sql_text, "academic_years")}
    terms = parse_mysql_inserts(sql_text, "terms")
    doctors = parse_mysql_inserts(sql_text, "doctors")
    students = parse_mysql_inserts(sql_text, "students")
    courses = parse_mysql_inserts(sql_text, "courses")
    schedules = parse_mysql_inserts(sql_text, "doctor_schedules")
    eval_configs = parse_mysql_inserts(sql_text, "evaluation_configs")
    eval_config_items = parse_mysql_inserts(sql_text, "evaluation_config_items")
    eval_grades = parse_mysql_inserts(sql_text, "evaluation_grades")
    eval_grade_items = parse_mysql_inserts(sql_text, "evaluation_grade_items")
    att_records = parse_mysql_inserts(sql_text, "attendance_records")

    skipped_count = 0
    inserted_count = 0

    with psycopg.connect(PG_DSN) as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                INSERT INTO import_batches (batch_code, source_system, target_table, status, notes)
                VALUES (%s, 'digital_marketing_portal_sql', 'academic_and_control_tables', 'running', %s)
                RETURNING id
                """,
                (BATCH_CODE, f"Imported from {os.path.basename(SQL_DUMP_PATH)}"),
            )
            batch_id = cur.fetchone()[0]

            term_to_session: dict[int, int] = {}
            for t in terms:
                t_id = to_int(t["term_id"])
                ay = academic_years.get(t.get("academic_year_id"), {})
                ay_label = ay.get("label") or "2026-2027"
                sem = to_int(t.get("semester")) or 1
                code = f"{ay_label}-S{sem}-T{t_id}"
                title = f"{ay_label} - {t.get('label') or f'Semester {sem}'}"
                is_active = t.get("status") == "active"

                cur.execute("SELECT id FROM academic_sessions WHERE code = %s", (code,))
                existing = cur.fetchone()
                if existing:
                    session_id = existing[0]
                else:
                    cur.execute(
                        """
                        INSERT INTO academic_sessions (code, title, is_active, legacy_academic_year_id, import_batch_id)
                        VALUES (%s, %s, %s, %s, %s)
                        RETURNING id
                        """,
                        (code, title, is_active, to_int(t.get("academic_year_id")), batch_id),
                    )
                    session_id = cur.fetchone()[0]
                    inserted_count += 1
                if t_id is not None:
                    term_to_session[t_id] = session_id

            default_session_id = next(iter(term_to_session.values()), None)

            doctor_to_user: dict[int, int] = {}
            for d in doctors:
                d_id = to_int(d["doctor_id"])
                email = (d.get("email") or "").strip() or None
                username = f"doc_{d_id}"
                full_name = (d.get("full_name") or username).strip()
                phone = (d.get("phone_number") or "").strip() or None

                cur.execute(
                    "SELECT id FROM users WHERE username = %s OR (%s::text IS NOT NULL AND email = %s)",
                    (username, email, email),
                )
                
                existing_u = cur.fetchone()
                if existing_u:
                    user_id = existing_u[0]
                else:
                    cur.execute(
                        """
                        INSERT INTO users (username, email, full_name, phone, status, legacy_user_id, legacy_source_table, import_batch_id)
                        VALUES (%s, %s, %s, %s, 'active', %s, 'doctors', %s)
                        RETURNING id
                        """,
                        (username, email, full_name, phone, d_id, batch_id),
                    )
                    user_id = cur.fetchone()[0]
                    inserted_count += 1

                if d_id is not None:
                    doctor_to_user[d_id] = user_id

                cur.execute("SELECT id FROM staff_profiles WHERE legacy_doctor_id = %s", (d_id,))
                if not cur.fetchone():
                    cur.execute(
                        """
                        INSERT INTO staff_profiles (user_id, staff_code, department, staff_type, legacy_doctor_id, import_batch_id)
                        VALUES (%s, %s, 'Digital Marketing', 'faculty', %s, %s)
                        """,
                        (user_id, f"DOC-{d_id:03d}", d_id, batch_id),
                    )
                    inserted_count += 1

            student_legacy_to_profile: dict[int, int] = {}
            for s in students:
                s_id = to_int(s["student_id"])
                code = (s.get("student_code") or f"STU_{s_id}").strip()
                email = (s.get("email") or "").strip() or None
                full_name = (s.get("full_name") or code).strip()
                last_name, first_name = split_full_name(full_name)
                year_lvl = s.get("year_level")
                academic_level = f"Year {year_lvl}" if year_lvl else None
                username = f"stu_{code.lower()}"

                cur.execute("SELECT id FROM users WHERE username = %s OR (%s IS NOT NULL AND email = %s)", (username, email, email))
                existing_u = cur.fetchone()
                if existing_u:
                    user_id = existing_u[0]
                else:
                    cur.execute(
                        """
                        INSERT INTO users (username, email, full_name, status, legacy_user_id, legacy_source_table, import_batch_id)
                        VALUES (%s, %s, %s, 'active', %s, 'students', %s)
                        RETURNING id
                        """,
                        (username, email, full_name, s_id, batch_id),
                    )
                    user_id = cur.fetchone()[0]
                    inserted_count += 1

                cur.execute("SELECT id FROM student_profiles WHERE legacy_student_id = %s OR student_code = %s", (s_id, code))
                existing_sp = cur.fetchone()
                if existing_sp:
                    profile_id = existing_sp[0]
                else:
                    cur.execute(
                        """
                        INSERT INTO student_profiles (
                            user_id, student_code, full_name_en, last_name, first_name,
                            academic_level, status, legacy_student_id, import_batch_id
                        )
                        VALUES (%s, %s, %s, %s, %s, %s, 'active', %s, %s)
                        RETURNING id
                        """,
                        (user_id, code, full_name, last_name, first_name, academic_level, s_id, batch_id),
                    )
                    profile_id = cur.fetchone()[0]
                    inserted_count += 1

                if s_id is not None:
                    student_legacy_to_profile[s_id] = profile_id

            course_legacy_to_id: dict[int, int] = {}
            for c in courses:
                c_id = to_int(c["course_id"])
                subj_code = (c.get("subject_code") or f"CRS-{c_id}").strip()
                title = (c.get("course_name") or subj_code).strip()
                coeff = to_float(c.get("coefficient")) or 1.0

                cur.execute("SELECT id FROM courses WHERE legacy_course_id = %s", (c_id,))
                existing_c = cur.fetchone()
                if existing_c:
                    new_course_id = existing_c[0]
                else:
                    cur.execute(
                        """
                        INSERT INTO courses (code, title, credit_hours, is_active, legacy_course_id, import_batch_id)
                        VALUES (%s, %s, %s, TRUE, %s, %s)
                        RETURNING id
                        """,
                        (subj_code, title, coeff, c_id, batch_id),
                    )
                    new_course_id = cur.fetchone()[0]
                    inserted_count += 1

                if c_id is not None:
                    course_legacy_to_id[c_id] = new_course_id

            offering_by_key: dict[tuple[int | None, int | None, int | None], int] = {}
            schedule_to_offering: dict[int, int] = {}

            for sch in schedules:
                sch_id = to_int(sch["schedule_id"])
                c_id = to_int(sch.get("course_id"))
                d_id = to_int(sch.get("doctor_id"))
                t_id = to_int(sch.get("term_id"))
                sess_id = term_to_session.get(t_id, default_session_id)
                new_course_id = course_legacy_to_id.get(c_id)
                inst_user_id = doctor_to_user.get(d_id)
                key = (sess_id, new_course_id, d_id)

                if key in offering_by_key:
                    off_id = offering_by_key[key]
                else:
                    cur.execute(
                        """
                        INSERT INTO course_offerings (
                            academic_session_id, course_id, instructor_user_id,
                            section_label, legacy_schedule_id, legacy_doctor_id, import_batch_id
                        )
                        VALUES (%s, %s, %s, %s, %s, %s, %s)
                        RETURNING id
                        """,
                        (sess_id, new_course_id, inst_user_id, sch.get("group_code") or "Default", sch_id, d_id, batch_id),
                    )
                    off_id = cur.fetchone()[0]
                    offering_by_key[key] = off_id
                    inserted_count += 1

                if sch_id is not None:
                    schedule_to_offering[sch_id] = off_id

            config_map = {to_int(cfg["config_id"]): cfg for cfg in eval_configs}
            item_legacy_to_comp: dict[int, int] = {}

            for item in eval_config_items:
                item_id = to_int(item["item_id"])
                cfg_id = to_int(item.get("config_id"))
                cfg = config_map.get(cfg_id)
                if not cfg:
                    skipped_count += 1
                    continue

                t_id = to_int(cfg.get("term_id"))
                c_id = to_int(cfg.get("course_id"))
                d_id = to_int(cfg.get("doctor_id"))
                sess_id = term_to_session.get(t_id, default_session_id)
                new_course_id = course_legacy_to_id.get(c_id)
                inst_user_id = doctor_to_user.get(d_id)
                key = (sess_id, new_course_id, d_id)

                if key not in offering_by_key:
                    cur.execute(
                        """
                        INSERT INTO course_offerings (
                            academic_session_id, course_id, instructor_user_id,
                            section_label, legacy_doctor_id, import_batch_id
                        )
                        VALUES (%s, %s, %s, 'EvalConfig', %s, %s)
                        RETURNING id
                        """,
                        (sess_id, new_course_id, inst_user_id, d_id, batch_id),
                    )
                    offering_by_key[key] = cur.fetchone()[0]
                    inserted_count += 1

                off_id = offering_by_key[key]
                weight = to_float(item.get("weight")) or 0.0
                cat_key = (item.get("category_key") or "COMP")[:50]
                label = (item.get("item_label") or cat_key)[:120]
                sort_ord = to_int(item.get("sort_order")) or 0
                comp_ref = f"eval_item:{item_id}"

                cur.execute("SELECT id FROM grade_components WHERE legacy_component_ref = %s", (comp_ref,))
                existing_comp = cur.fetchone()
                if existing_comp:
                    comp_id = existing_comp[0]
                else:
                    cur.execute(
                        """
                        INSERT INTO grade_components (
                            course_offering_id, code, title, max_score, weight_percentage,
                            sort_order, legacy_component_ref, import_batch_id
                        )
                        VALUES (%s, %s, %s, %s, %s, %s, %s, %s)
                        RETURNING id
                        """,
                        (off_id, cat_key, label, weight, weight, sort_ord, comp_ref, batch_id),
                    )
                    comp_id = cur.fetchone()[0]
                    inserted_count += 1

                if item_id is not None:
                    item_legacy_to_comp[item_id] = comp_id

            grade_header_map: dict[int, dict] = {}
            for g in eval_grades:
                g_id = to_int(g["grade_id"])
                s_id = to_int(g.get("student_id"))
                if s_id not in student_legacy_to_profile:
                    skipped_count += 1
                    continue

                t_id = to_int(g.get("term_id"))
                c_id = to_int(g.get("course_id"))
                d_id = to_int(g.get("doctor_id"))
                sess_id = term_to_session.get(t_id, default_session_id)
                new_course_id = course_legacy_to_id.get(c_id)
                inst_user_id = doctor_to_user.get(d_id)
                key = (sess_id, new_course_id, d_id)

                if key not in offering_by_key:
                    cur.execute(
                        """
                        INSERT INTO course_offerings (
                            academic_session_id, course_id, instructor_user_id,
                            section_label, legacy_doctor_id, import_batch_id
                        )
                        VALUES (%s, %s, %s, 'Grades', %s, %s)
                        RETURNING id
                        """,
                        (sess_id, new_course_id, inst_user_id, d_id, batch_id),
                    )
                    offering_by_key[key] = cur.fetchone()[0]
                    inserted_count += 1

                off_id = offering_by_key[key]
                prof_id = student_legacy_to_profile[s_id]
                grade_header_map[g_id] = {
                    "session_id": sess_id,
                    "offering_id": off_id,
                    "student_profile_id": prof_id,
                    "entered_by_user_id": inst_user_id,
                }

                final_score = to_float(g.get("final_score"))
                if final_score is not None:
                    ref = f"eval_grade_final:{g_id}"
                    cur.execute("SELECT id FROM student_grades WHERE legacy_grade_ref = %s", (ref,))
                    if not cur.fetchone():
                        cur.execute(
                            """
                            INSERT INTO student_grades (
                                academic_session_id, course_offering_id, student_profile_id,
                                score, grade_status, entered_by_user_id, remarks,
                                legacy_grade_ref, import_batch_id
                            )
                            VALUES (%s, %s, %s, %s, 'submitted', %s, 'Portal final_score', %s, %s)
                            """,
                            (sess_id, off_id, prof_id, final_score, inst_user_id, ref, batch_id),
                        )
                        inserted_count += 1

            for gi in eval_grade_items:
                gi_id = to_int(gi["grade_item_id"])
                g_id = to_int(gi.get("grade_id"))
                item_id = to_int(gi.get("item_id"))
                hdr = grade_header_map.get(g_id)
                comp_id = item_legacy_to_comp.get(item_id)
                if not hdr or not comp_id:
                    skipped_count += 1
                    continue

                ref = f"eval_grade_item:{gi_id}"
                cur.execute("SELECT id FROM student_grades WHERE legacy_grade_ref = %s", (ref,))
                if not cur.fetchone():
                    cur.execute(
                        """
                        INSERT INTO student_grades (
                            academic_session_id, course_offering_id, grade_component_id,
                            student_profile_id, score, grade_status, entered_by_user_id,
                            legacy_grade_ref, import_batch_id
                        )
                        VALUES (%s, %s, %s, %s, %s, 'submitted', %s, %s, %s)
                        """,
                        (
                            hdr["session_id"],
                            hdr["offering_id"],
                            comp_id,
                            hdr["student_profile_id"],
                            to_float(gi.get("score")),
                            hdr["entered_by_user_id"],
                            ref,
                            batch_id,
                        ),
                    )
                    inserted_count += 1

            for att in att_records:
                att_id = to_int(att["attendance_id"])
                s_id = to_int(att.get("student_id"))
                sch_id = to_int(att.get("schedule_id"))
                t_id = to_int(att.get("term_id"))
                prof_id = student_legacy_to_profile.get(s_id)
                off_id = schedule_to_offering.get(sch_id)
                sess_id = term_to_session.get(t_id, default_session_id)

                if not prof_id:
                    skipped_count += 1
                    continue

                status_norm = "present" if (att.get("status") or "").upper() == "PRESENT" else "absent"
                created_at_str = (att.get("created_at") or "")[:10] or None

                cur.execute("SELECT id FROM attendance_records WHERE legacy_attendance_id = %s", (att_id,))
                if not cur.fetchone():
                    cur.execute(
                        """
                        INSERT INTO attendance_records (
                            academic_session_id, course_offering_id, student_profile_id,
                            session_date, attendance_status, legacy_attendance_id,
                            legacy_schedule_id, import_batch_id
                        )
                        VALUES (%s, %s, %s, %s::date, %s, %s, %s, %s)
                        """,
                        (sess_id, off_id, prof_id, created_at_str, status_norm, att_id, sch_id, batch_id),
                    )
                    inserted_count += 1

            cur.execute(
                """
                UPDATE import_batches
                SET records_total = %s,
                    records_inserted = %s,
                    records_skipped = %s,
                    status = 'completed',
                    updated_at = NOW()
                WHERE id = %s
                """,
                (inserted_count + skipped_count, inserted_count, skipped_count, batch_id),
            )

    print(f"Done. Batch={BATCH_CODE}, inserted={inserted_count}, skipped={skipped_count}")

if __name__ == "__main__":
    main()
