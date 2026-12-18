import { useQuery } from "@tanstack/react-query";
import { Award, Gavel, Globe2, MessageSquare, Scale, Shield, Trophy } from "lucide-react";
import { api } from "@/services/api";
import { Loading } from "@/components/common";
import { ConnectProfilePanel } from "./connect-profile";
import { ConnectRoomsPanel } from "./connect-rooms";
import { ConnectLeaderboardsPanel } from "./connect-leaderboards";
import { ConnectChallengePanel } from "./connect-challenge";
import { ConnectPeerReviewPanel } from "./connect-peer-review";
import { ConnectMatchmakingPanel } from "./connect-matchmaking";

export const CONNECT_TABS = [
  "rooms",
  "leaderboards",
  "challenge",
  "peer",
  "matchmaking",
  "profile",
] as const;

export type ConnectTab = (typeof CONNECT_TABS)[number];

export function ConnectWorkspace({
  tab,
  onTabChange,
}: {
  tab: ConnectTab;
  onTabChange: (t: ConnectTab) => void;
}) {
  const profileQuery = useQuery({
    queryKey: ["connect", "profile"],
    queryFn: api.getConnectProfile,
  });

  if (profileQuery.isLoading) {
    return <Loading label="Loading Onus Connect..." />;
  }
  if (profileQuery.error || !profileQuery.data) {
    return (
      <div className="empty-state">
        <Shield size={28} />
        <h1>Could not load Onus Connect</h1>
        <p className="muted">
          {profileQuery.error instanceof Error
            ? profileQuery.error.message
            : "Please refresh and try again."}
        </p>
      </div>
    );
  }

  const profile = profileQuery.data;

  return (
    <div className="page-content connect-page">
      <div className="connect-hero">
        <div>
          <span className="eyebrow">VERIFIED KENYAN LAW COMMUNITY</span>
          <h1>Onus Connect</h1>
          <p className="muted">
            Connect across Kenyan law faculties around real cases, IRAC drills, and moots — no DMs.
          </p>
        </div>
        <div className="connect-hero-badge">
          <Globe2 size={16} />
          <span>@{profile.handle}</span>
          <strong>{profile.rank}</strong>
        </div>
      </div>

      <div
        className="segmented tabs connect-tabs"
        role="tablist"
        aria-label="Onus Connect sections"
      >
        <button
          type="button"
          role="tab"
          aria-selected={tab === "rooms"}
          className={tab === "rooms" ? "selected" : ""}
          onClick={() => onTabChange("rooms")}
        >
          <MessageSquare size={15} /> Rooms
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "leaderboards"}
          className={tab === "leaderboards" ? "selected" : ""}
          onClick={() => onTabChange("leaderboards")}
        >
          <Trophy size={15} /> Leaderboards
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "challenge"}
          className={tab === "challenge" ? "selected" : ""}
          onClick={() => onTabChange("challenge")}
        >
          <Award size={15} /> Case of the Week
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "peer"}
          className={tab === "peer" ? "selected" : ""}
          onClick={() => onTabChange("peer")}
        >
          <Scale size={15} /> Peer IRAC
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "matchmaking"}
          className={tab === "matchmaking" ? "selected" : ""}
          onClick={() => onTabChange("matchmaking")}
        >
          <Gavel size={15} /> Live Moot Match
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "profile"}
          className={tab === "profile" ? "selected" : ""}
          onClick={() => onTabChange("profile")}
        >
          <Shield size={15} /> Profile
        </button>
      </div>

      {tab === "rooms" && <ConnectRoomsPanel profile={profile} />}
      {tab === "leaderboards" && <ConnectLeaderboardsPanel />}
      {tab === "challenge" && <ConnectChallengePanel profile={profile} />}
      {tab === "peer" && <ConnectPeerReviewPanel profile={profile} />}
      {tab === "matchmaking" && <ConnectMatchmakingPanel profile={profile} />}
      {tab === "profile" && <ConnectProfilePanel profile={profile} />}
    </div>
  );
}
