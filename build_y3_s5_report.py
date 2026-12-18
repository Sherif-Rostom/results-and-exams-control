import os
from pathlib import Path
import openpyxl
import psycopg

DSN = os.getenv("CONTROL_PG_DSN") or "postgresql://rec_admin:rec_pass@127.0.0.1:5433/result_and_exam_control_db"
TEMPLATE_PATH = Path(r"E:\UFE - projects\notes s5-s6.xlsx")
OUT_PATH = Path(r"E:\UFE - projects\results-and-exams-control\S5_populated.xlsx")

# ??? ????? ?????? ?? student_grades (Portal final_score) ?????? ????????? ?? ??? s5
COURSE_TO_COL = {
    "5.03": "S",
}

# ?????? ???? ???? ??? s5 (?? 5 ??? 15) ?? student_profile_id ?????? ??? ?????
ROW_TO_STUDENT_ID = {
    5: 28,   # Nada AMER -> Nada Amer Rafat Mabrouk
    6: 32,   # Aly AMR ABDELRAOUF ELSABAA -> Aly Amr AbdelRaof Sabaa
    7: 31,   # Adham ASHRAF EZZELDIN HAMMAM -> Adham Ashraf
    8: 34,   # Habiba ESSAMELDIN MOHAMED -> Habiba Essam Eldin Mohamed Abdelhamid
    9: 33,   # David FAKHRY MAHROUS YAKOB -> David Fakhry mahrous yakoub
    10: 27,  # Mohamed GALAL MOHAMED AREF -> Mohamed Galal Mohamed
    11: 36,  # Marwan GASSER MOHAMED FAHMY -> Marawan Gasser Mohamed Fahmy
    12: 29,  # Lena MAGDY MOHAMED MOUSTAFA -> Lena Magdy Mohamed
    13: 30,  # Mazin MOHAMED DIAB MOHAMED AHMED -> Mazin Mohamed Diab Mohammed
    14: 26,  # Molly RAYMOND ABDELMALAK LABIB -> Molly Raymond Abdelmalak
    15: 35,  # Mai TAREK RAMADAN MOHAMED -> Mai Tarek Ramadan Mohamed
}

def main():
    scores = {}
    with psycopg.connect(DSN) as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT sg.student_profile_id, c.code, sg.score
                FROM student_grades sg
                JOIN course_offerings co ON co.id = sg.course_offering_id
                JOIN courses c ON c.id = co.course_id
                WHERE c.code = ANY(%s)
                  AND sg.remarks = 'Portal final_score'
                  AND sg.score IS NOT NULL
                ORDER BY sg.id;
                """,
                (list(COURSE_TO_COL.keys()),),
            )
            for sid, code, sc in cur.fetchall():
                scores[(int(sid), str(code).strip())] = float(sc)

    wb = openpyxl.load_workbook(TEMPLATE_PATH, data_only=False)
    ws = wb["s5"]

    written = 0
    for row_idx, sid in ROW_TO_STUDENT_ID.items():
        for code, col_letter in COURSE_TO_COL.items():
            val = scores.get((sid, code))
            if val is not None:
                col_idx = openpyxl.utils.column_index_from_string(col_letter)
                ws.cell(row_idx, col_idx).value = val
                written += 1

    wb.save(OUT_PATH)
    print(f"UPDATED: {written} cell(s) -> {OUT_PATH}")

if __name__ == "__main__":
    main()
