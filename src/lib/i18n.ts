import type { Language } from "@/types/api";
// Navigation, key headings and common labels in English and Kiswahili.
const dict = {
  "nav.tutor": { en: "Tutor Chat", sw: "Mwalimu (Mazungumzo)" },
  "nav.briefs": { en: "Case Briefs & Graph", sw: "Muhtasari wa Kesi na Mtandao" },
  "nav.practice": { en: "Practice & IRAC", sw: "Mazoezi na IRAC" },
  "nav.revision": { en: "Revision & Progress", sw: "Marudio na Maendeleo" },
  "nav.moot": { en: "Moot Court", sw: "Mahakama ya Mazoezi" },
  "nav.groups": { en: "Study Groups", sw: "Vikundi vya Kusoma" },
  "nav.saved": { en: "Saved Library", sw: "Maktaba Iliyohifadhiwa" },
  "nav.lecturer": { en: "Lecturer Portal", sw: "Lango la Mhadhiri" },
  "nav.admin": { en: "Admin & Eval", sw: "Msimamizi na Tathmini" },
  "nav.new": { en: "New Study Query", sw: "Swali Jipya la Kusoma" },
  "nav.sessions": { en: "Recent Sessions", sw: "Vipindi vya Hivi Karibuni" },
  "nav.today": { en: "Today", sw: "Leo" },
  "nav.earlier": { en: "Earlier", sw: "Awali" },
  "side.lowdata": { en: "Low-Data Mode", sw: "Hali ya Data Chache" },
  "side.settings": { en: "Settings & billing", sw: "Mipangilio na malipo" },
  "side.caption": { en: "Study aid — not legal advice", sw: "Msaada wa kusoma — si ushauri wa kisheria" },
  "side.signout": { en: "Sign out", sw: "Toka" },
  "tutor.heading": { en: "What would you like to understand?", sw: "Ungependa kuelewa nini?" },
  "tutor.sub": { en: "A case, a principle, a point of law. Let’s find its foundation.", sw: "Kesi, kanuni, au hoja ya kisheria. Tutafute msingi wake." },
  "tutor.placeholder": { en: "Ask about a Kenyan statute, case holding, or legal principle...", sw: "Uliza kuhusu sheria ya Kenya, uamuzi wa kesi, au kanuni ya kisheria..." },
  "tutor.allunits": { en: "All Units", sw: "Masomo Yote" },
  "mode.explain_simply": { en: "Explain Simply", sw: "Eleza Kwa Urahisi" },
  "mode.exam_answer": { en: "Exam Answer", sw: "Jibu la Mtihani" },
  "mode.case_brief": { en: "Case Brief", sw: "Muhtasari wa Kesi" },
  "mode.socratic": { en: "Socratic Mode", sw: "Hali ya Kisokratiki" },
  "mode.moot": { en: "Moot / Opposing Counsel", sw: "Moot / Wakili Mpinzani" },
  "briefs.heading": { en: "Reading Lists, Briefs & Citation Graph", sw: "Orodha za Kusoma, Muhtasari na Mtandao wa Manukuu" },
  "practice.heading": { en: "Practice Lab", sw: "Maabara ya Mazoezi" },
  "revision.heading": { en: "Revision & Progress", sw: "Marudio na Maendeleo" },
  "groups.heading": { en: "Study Groups", sw: "Vikundi vya Kusoma" },
  "saved.heading": { en: "Saved Library", sw: "Maktaba Iliyohifadhiwa" },
  "lecturer.heading": { en: "Lecturer Portal", sw: "Lango la Mhadhiri" },
  "settings.heading": { en: "Settings & Billing", sw: "Mipangilio na Malipo" },
  "admin.heading": { en: "Admin & Eval", sw: "Msimamizi na Tathmini" },
  "disclaimer": { en: "Study aid for Kenyan law students — not legal advice.", sw: "Msaada wa kusoma kwa wanafunzi wa sheria wa Kenya — si ushauri wa kisheria." },
  "demo": { en: "Demo Corpus Active", sw: "Mkusanyiko wa Majaribio Unatumika" },
} as const;
export type I18nKey = keyof typeof dict;
export function translate(lang: Language, key: I18nKey): string {
  const e = dict[key] as { en: string; sw: string };
  return e[lang] ?? e.en;
}
