import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Lock, ShieldAlert, UserCheck } from "lucide-react";
import { api } from "@/services/api";
import type { ConnectProfile, StudyLevel } from "@/types/api";
import { VoiceMicButton } from "@/components/ui/voice-input";

const STUDY_LEVELS: StudyLevel[] = ["LLB_1", "LLB_2", "LLB_3", "LLB_4", "KSL_ATP"];
const REGIONS = ["Nairobi", "Rift Valley", "Central", "Nyanza", "Coast", "Western"];

export function ConnectProfilePanel({ profile }: { profile: ConnectProfile }) {
  const client = useQueryClient();
  const [handle, setHandle] = useState(profile.handle);
  const [studyLevel, setStudyLevel] = useState<StudyLevel>(profile.studyLevel);
  const [region, setRegion] = useState(profile.region ?? "Nairobi");
  const [bio, setBio] = useState(profile.bio);
  const [showRealName, setShowRealName] = useState(profile.showRealName);
  const [recruiterOptIn, setRecruiterOptIn] = useState(profile.recruiterOptIn);
  const [isUnder18, setIsUnder18] = useState(profile.isUnder18);
  const [profilePublic, setProfilePublic] = useState(profile.profilePublic);
  const [notice, setNotice] = useState("");
  const [err, setErr] = useState("");

  useEffect(() => {
    setHandle(profile.handle);
    setStudyLevel(profile.studyLevel);
    setRegion(profile.region ?? "Nairobi");
    setBio(profile.bio);
    setShowRealName(profile.showRealName);
    setRecruiterOptIn(profile.recruiterOptIn);
    setIsUnder18(profile.isUnder18);
    setProfilePublic(profile.profilePublic);
  }, [profile]);

  const blocksQuery = useQuery({
    queryKey: ["connect", "blocks"],
    queryFn: api.listConnectBlocks,
  });

  const saveMut = useMutation({
    mutationFn: api.updateConnectProfile,
    onSuccess: async () => {
      setErr("");
      setNotice("Connect profile saved.");
      await client.invalidateQueries({ queryKey: ["connect", "profile"] });
      await client.invalidateQueries({ queryKey: ["connect", "leaderboards"] });
    },
    onError: (e) => {
      setNotice("");
      setErr(e instanceof Error ? e.message : "Could not save profile.");
    },
  });

  const verifyMut = useMutation({
    mutationFn: api.verifyConnectCampus,
    onSuccess: async () => {
      setErr("");
      setNotice("Verified Student badge activated via your .ac.ke email.");
      await client.invalidateQueries({ queryKey: ["connect", "profile"] });
      await client.invalidateQueries({ queryKey: ["connect", "leaderboards"] });
    },
    onError: (e) => {
      setNotice("");
      setErr(e instanceof Error ? e.message : "Campus verification failed.");
    },
  });

  const unblockMut = useMutation({
    mutationFn: api.unblockConnectUser,
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: ["connect", "blocks"] });
      await client.invalidateQueries({ queryKey: ["connect", "posts"] });
    },
  });

  function submit(e: React.FormEvent) {
    e.preventDefault();
    saveMut.mutate({
      handle: handle.trim().toLowerCase(),
      studyLevel,
      region,
      bio: bio.trim(),
      showRealName: isUnder18 ? false : showRealName,
      recruiterOptIn: isUnder18 ? false : recruiterOptIn,
      isUnder18,
      profilePublic: isUnder18 ? false : profilePublic,
    });
  }

  return (
    <div className="connect-stack">
      <section className="card">
        <div className="connect-row-between">
          <div>
            <h2>Verified Student Badge (Optional)</h2>
            <p className="muted">
              Everyone with a verified email (Gmail, Yahoo, or .ac.ke) can post, react, and join
              cross-campus moots. Students with an .ac.ke email earn the Verified Student badge
              automatically.
            </p>
          </div>
          {profile.verified ? (
            <span className="status-badge verified">
              <CheckCircle2 size={14} /> Verified ✓ · {profile.institutionName ?? "Kenyan Law School"}
            </span>
          ) : (
            <span className="neutral-badge">
              <Lock size={14} /> Badge optional — full access enabled
            </span>
          )}
        </div>
        {!profile.verified && (
          <div className="connect-actions">
            <button
              type="button"
              className="ghost"
              disabled={verifyMut.isPending}
              onClick={() => verifyMut.mutate()}
            >
              <UserCheck size={16} />
              {verifyMut.isPending ? "Checking..." : "Auto-verify with .ac.ke email"}
            </button>
          </div>
        )}
      </section>

      <form className="card connect-form" onSubmit={submit}>
        <h2>Your Connect Profile</h2>
        {notice && <p className="status-note">{notice}</p>}
        {err && <p className="error-text">{err}</p>}

        <div className="connect-grid-2">
          <label className="field">
            <span>Public handle (lowercase letters, numbers, underscores)</span>
            <input
              value={handle}
              onChange={(e) =>
                setHandle(e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, "").slice(0, 30))
              }
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              minLength={3}
              maxLength={30}
              required
            />
          </label>
          <label className="field">
            <span>Study level</span>
            <select
              value={studyLevel}
              onChange={(e) => setStudyLevel(e.target.value as StudyLevel)}
            >
              {STUDY_LEVELS.map((l) => (
                <option key={l} value={l}>
                  {l.replace("_", " ")}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>Region</span>
            <select value={region} onChange={(e) => setRegion(e.target.value)}>
              {REGIONS.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
          </label>
          <div className="field">
            <span>Reputation rank</span>
            <div className="connect-rank-box">
              <strong>{profile.rank}</strong> · {profile.totalPoints} pts
            </div>
          </div>
        </div>

        <label className="field">
          <span>Bio (links and phone/email details are stripped automatically)</span>
          <div className="voice-field">
            <textarea
              rows={3}
              maxLength={300}
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              placeholder="Units you focus on, moot interests, or study goals..."
            />
            <VoiceMicButton
              value={bio}
              onChange={setBio}
              onTranscript={(t) => setBio((b) => (b ? `${b} ${t}` : t))}
            />
          </div>
        </label>

        <div className="connect-privacy-box">
          <h3>
            <ShieldAlert size={16} /> Privacy & Safety (Kenya Data Protection Act 2019)
          </h3>
          <label className="check-row">
            <input
              type="checkbox"
              checked={isUnder18}
              onChange={(e) => {
                const next = e.target.checked;
                setIsUnder18(next);
                if (next) {
                  setRecruiterOptIn(false);
                  setProfilePublic(false);
                  setShowRealName(false);
                }
              }}
            />
            <span>I am under 18 (hides public profile and disables recruiter visibility)</span>
          </label>
          <label className="check-row">
            <input
              type="checkbox"
              disabled={isUnder18}
              checked={!isUnder18 && profilePublic}
              onChange={(e) => setProfilePublic(e.target.checked)}
            />
            <span>Allow verified students to view my public handle profile</span>
          </label>
          <label className="check-row">
            <input
              type="checkbox"
              disabled={isUnder18}
              checked={!isUnder18 && showRealName}
              onChange={(e) => setShowRealName(e.target.checked)}
            />
            <span>Show my real name ({profile.realName ?? "hidden"}) alongside my handle</span>
          </label>
          <label className="check-row">
            <input
              type="checkbox"
              disabled={isUnder18}
              checked={!isUnder18 && recruiterOptIn}
              onChange={(e) => setRecruiterOptIn(e.target.checked)}
            />
            <span>Opt in to future pupillage / internship recruiter visibility</span>
          </label>
        </div>

        <div className="connect-actions">
          <button type="submit" className="primary" disabled={saveMut.isPending}>
            {saveMut.isPending ? "Saving..." : "Save profile"}
          </button>
        </div>
        {notice && <p className="status-note">{notice}</p>}
        {err && <p className="error-text">{err}</p>}
      </form>

      {profile.unitReputation.length > 0 && (
        <section className="card">
          <h3>Unit Reputation</h3>
          <div className="connect-rep-list">
            {profile.unitReputation.map((r) => (
              <div key={r.unitId} className="connect-rep-chip">
                <span>{r.unitId}</span>
                <strong>
                  {r.rank} · {r.points} pts
                </strong>
              </div>
            ))}
          </div>
        </section>
      )}

      <section className="card">
        <h3>Blocked Users</h3>
        {!blocksQuery.data?.length ? (
          <p className="muted">You have not blocked anyone.</p>
        ) : (
          <ul className="connect-block-list">
            {blocksQuery.data.map((b) => (
              <li key={b.userId} className="connect-row-between">
                <span>@{b.handle}</span>
                <button
                  type="button"
                  className="ghost"
                  onClick={() => unblockMut.mutate(b.userId)}
                  disabled={unblockMut.isPending}
                >
                  Unblock
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
