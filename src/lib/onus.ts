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
export function pageHead(
  title: string,
  description = "Source-grounded Kenyan law study for LLB and Kenya School of Law students.",
) {
  return {
    meta: [
      { title: `${title} — Onus AI` },
      { name: "description", content: description },
      { property: "og:title", content: `${title} — Onus AI` },
      { property: "og:description", content: description },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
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
