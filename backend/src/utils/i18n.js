export const SUPPORTED_LANGS = ["ar", "en", "fr"];

export function normalizeLang(lang) {
  const v = String(lang || "").trim().toLowerCase();
  return SUPPORTED_LANGS.includes(v) ? v : "ar";
}

export function getReqLang(req) {
  const qLang = req?.query?.lang;
  const hLang = req?.headers?.["x-lang"];
  return normalizeLang(qLang || hLang || "ar");
}

const LABELS = {
  ar: {
    transcriptTitle: "\u0643\u0634\u0641 \u0627\u0644\u062f\u0631\u062c\u0627\u062a \u0627\u0644\u0623\u0643\u0627\u062f\u064a\u0645\u064a",
    studentCode: "\u0643\u0648\u062f \u0627\u0644\u0637\u0627\u0644\u0628",
    studentName: "\u0627\u0633\u0645 \u0627\u0644\u0637\u0627\u0644\u0628",
    courseCode: "\u0643\u0648\u062f \u0627\u0644\u0645\u0642\u0631\u0631",
    courseTitle: "\u0627\u0633\u0645 \u0627\u0644\u0645\u0642\u0631\u0631",
    grade: "\u0627\u0644\u062f\u0631\u062c\u0629",
    status: "\u0627\u0644\u062d\u0627\u0644\u0629",
    exportedAt: "\u062a\u0627\u0631\u064a\u062e \u0627\u0644\u062a\u0635\u062f\u064a\u0631"
  },
  en: {
    transcriptTitle: "Academic Transcript",
    studentCode: "Student Code",
    studentName: "Student Name",
    courseCode: "Course Code",
    courseTitle: "Course Title",
    grade: "Grade",
    status: "Status",
    exportedAt: "Exported At"
  },
  fr: {
    transcriptTitle: "Relev\u00e9 de notes acad\u00e9mique",
    studentCode: "Code \u00e9tudiant",
    studentName: "Nom de l'\u00e9tudiant",
    courseCode: "Code du cours",
    courseTitle: "Intitul\u00e9 du cours",
    grade: "Note",
    status: "Statut",
    exportedAt: "Date d'exportation"
  }
};

export function tBackend(lang, key) {
  const l = normalizeLang(lang);
  return (LABELS[l] && LABELS[l][key]) || LABELS.ar[key] || key;
}
