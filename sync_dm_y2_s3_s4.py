import os, subprocess, psycopg
DSN = os.getenv("CONTROL_PG_DSN") or "postgresql://rec_admin:rec_pass@127.0.0.1:5433/result_and_exam_control_db"
MAP_S3 = {'3.04': [1, 3], '3.06': [1, 4], '3.11': [2, 3, 4], '3.16': [5], '3.DWeb-D1.13': [2, 4]}
with psycopg.connect(DSN) as conn:
    with conn.cursor() as cur:
        cur.execute("SELECT DISTINCT student_code FROM y2_competency_results WHERE academic_year=2 AND source_file != 'dm_portal_final_results'")
        valid = sorted(r[0] for r in cur.fetchall())
        cur.execute("DELETE FROM y2_competency_results WHERE academic_year=2 AND NOT (student_code = ANY(%s))", (valid,))
        sql_sel = "SELECT sp.legacy_student_id::text, COALESCE(sp.last_name, sp.full_name_en, ''), COALESCE(sp.first_name, ''), d.course_code, d.final_score FROM dm_portal_final_results d JOIN student_profiles sp ON sp.legacy_student_id = d.student_id WHERE d.final_score IS NOT NULL AND d.course_code = ANY(%s) AND sp.legacy_student_id::text = ANY(%s)"
        cur.execute(sql_sel, (list(MAP_S3.keys()), valid))
        rows = cur.fetchall()
        b = {}
        for c, n, p_name, _, _ in rows:
            st = b.setdefault(c, {'nom': n, 'pre': p_name, 'k': {1: [], 2: [], 3: [], 4: [], 5: []}})
            if n: st['nom'] = n
            if p_name: st['pre'] = p_name
        for c, _, _, cc, s in rows:
            for i in MAP_S3.get(cc, []):
                b[c]['k'][i].append(float(s))
        sql_ins = "INSERT INTO y2_competency_results (academic_year, semester, student_code, nom, prenom, comprendre, concevoir, exprimer, developper, entreprendre, source_file) VALUES (2, 'S3', %s, %s, %s, %s, %s, %s, %s, %s, 'dm_portal_final_results') ON CONFLICT (academic_year, semester, student_code) DO UPDATE SET nom=EXCLUDED.nom, prenom=EXCLUDED.prenom, comprendre=EXCLUDED.comprendre, concevoir=EXCLUDED.concevoir, exprimer=EXCLUDED.exprimer, developper=EXCLUDED.developper, entreprendre=EXCLUDED.entreprendre, source_file=EXCLUDED.source_file, updated_at=NOW()"
        for c, v in b.items():
            avgs = [round(sum(v['k'][i]) / len(v['k'][i]), 3) if v['k'][i] else None for i in range(1, 6)]
            cur.execute(sql_ins, (c, v['nom'], v['pre'], *avgs))
    conn.commit()
subprocess.run(['python', r"E:\UFE - projects\results-and-exams-control\build_y2_s3_s4_report.py"], check=True)
print('SYNC_AND_BUILD_COMPLETE_FOR:', len(valid), 'SYNCED_STUDENTS:', len(b))