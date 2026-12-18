import { useQuery } from "@tanstack/react-query";
import { api } from "@/services/api";
import { isGroupPollActive } from "@/components/groups/use-group-polling";

export const MATCHMAKING_POLL_MS = 5_000;

export function useMatchmakingStatus(enabled: boolean) {
  return useQuery({
    queryKey: ["connect", "matchmaking"],
    queryFn: api.getConnectMatchmakingStatus,
    enabled,
    refetchInterval: (query) => {
      if (!enabled) return false;
      if (query.state.data?.state !== "waiting") return false;
      return isGroupPollActive() ? MATCHMAKING_POLL_MS : false;
    },
    refetchIntervalInBackground: false,
  });
}
