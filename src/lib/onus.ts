import { queryOptions } from "@tanstack/react-query";
import { api } from "@/services/api";
export const unitQuery = queryOptions({
  queryKey: ["units"],
  queryFn: api.getUnits,
  staleTime: 5 * 60_000,
});
export const briefQuery = queryOptions({
  queryKey: ["briefs"],
  queryFn: api.getBriefs,
  staleTime: Infinity,
});
export const chatQuery = queryOptions({ queryKey: ["chats"], queryFn: api.getChats });
export const sessionQuery = (id: string) =>
  queryOptions({ queryKey: ["chat", id], queryFn: () => api.getChat(id) });
const SITE_ORIGIN = "https://onusai.dpdns.org";
const DEFAULT_OG_IMAGE = `${SITE_ORIGIN}/og-image.jpg`;

export function pageHead(
  title: string,
  description = "Source-grounded Kenyan law study for LLB and Kenya School of Law students.",
  path = "",
) {
  const fullTitle = `${title} — Onus AI`;
  const url = `${SITE_ORIGIN}${path}`;
  return {
    meta: [
      { title: fullTitle },
      { name: "description", content: description },
      { property: "og:site_name", content: "Onus AI" },
      { property: "og:title", content: fullTitle },
      { property: "og:description", content: description },
      { property: "og:type", content: "website" },
      { property: "og:url", content: url },
      { property: "og:image", content: DEFAULT_OG_IMAGE },
      { property: "og:image:alt", content: "Onus AI — Kenyan Law, Verified." },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "twitter:title", content: fullTitle },
      { name: "twitter:description", content: description },
      { name: "twitter:image", content: DEFAULT_OG_IMAGE },
    ],
  };
}
export const modes = [
  { id: "explain_simply", label: "Explain Simply" },
  { id: "exam_answer", label: "Exam Answer" },
  { id: "case_brief", label: "Case Brief" },
  { id: "socratic", label: "Socratic Mode" },
  { id: "moot", label: "Moot / Opposing Counsel" },
] as const;
export const savedQuery = queryOptions({
  queryKey: ["saved"],
  queryFn: api.getSavedLibrary,
});
