import { useQuery } from "@tanstack/react-query";
import { api } from "@/services/api";

export const GROUP_POLL_MS = 12_000;

/** Poll only while the window is focused and the tab is visible. */
export function isGroupPollActive(): boolean {
  if (typeof document === "undefined") return false;
  if (document.visibilityState !== "visible") return false;
  if (typeof document.hasFocus === "function" && !document.hasFocus()) return false;
  return true;
}

export const groupsQueryOptions = {
  queryKey: ["groups"],
  queryFn: api.getGroups,
  refetchInterval: () => (isGroupPollActive() ? GROUP_POLL_MS : false),
  refetchIntervalInBackground: false,
};

export function useGroups() {
  return useQuery(groupsQueryOptions);
}
