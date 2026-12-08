import { useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { api } from "@/services/api";
import { translate, type I18nKey } from "@/lib/i18n";
import type { Language } from "@/types/api";
import { useAuth } from "./auth";

const KEY = "onus.lang";
function stored(): Language {
  try {
    return typeof window !== "undefined" && window.localStorage.getItem(KEY) === "sw" ? "sw" : "en";
  } catch {
    return "en";
  }
}
/** Language (EN/SW) and Low-Data preferences, backed by the profile when signed in. */
export function usePrefs() {
  const { user, setUser } = useAuth();
  const client = useQueryClient();
  const lang: Language = user?.language ?? stored();
  async function setLang(next: Language) {
    try {
      window.localStorage.setItem(KEY, next);
    } catch {
      /* preference stays in memory */
    }
    if (user) setUser(await api.updateProfile({ language: next }));
    else await client.invalidateQueries({ queryKey: ["me"] });
  }
  async function setLowData(on: boolean) {
    if (user) setUser(await api.updateProfile({ lowDataMode: on }));
  }
  return {
    lang,
    lowData: user?.lowDataMode ?? false,
    setLang,
    setLowData,
    t: (key: I18nKey) => translate(lang, key),
  };
}
/** Applies the Low-Data flag to <html> so CSS can drop imagery and motion. */
export function LowDataSync() {
  const { lowData } = usePrefs();
  useEffect(() => {
    document.documentElement.toggleAttribute("data-low-data", lowData);
  }, [lowData]);
  return null;
}
