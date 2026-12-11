import { Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { CloudDownload, Lock, Trash2 } from "lucide-react";
import { api } from "@/services/api";
import { useAuth } from "@/components/auth";
import { briefQuery, savedQuery, unitQuery } from "@/lib/onus";

export function ReadingLists({ unit, openBrief }: { unit: string; openBrief: (id: string) => void }) {
  const { user } = useAuth();
  const canDownloadOffline =
    user?.role === "admin" ||
    user?.role === "lecturer" ||
    (Boolean(user?.subscriptionTier) && user?.subscriptionTier !== "free");
  const { data: units } = useSuspenseQuery(unitQuery);
  const { data: briefs } = useSuspenseQuery(briefQuery);
  const saved = useQuery(savedQuery);
  const client = useQueryClient();
  const refresh = () => client.invalidateQueries({ queryKey: ["saved"] });
  const download = useMutation({ mutationFn: api.downloadOfflinePack, onSuccess: refresh });
  const drop = useMutation({ mutationFn: api.removeOfflinePack, onSuccess: refresh });
  const briefIds = new Set(briefs.map((b) => b.id));
  return (
    <div className="reading-lists">
      {units
        .filter((u) => unit === "all" || u.id === unit)
        .map((u) => {
          const pack = saved.data?.packs.find((p) => p.unitId === u.id);
          return (
            <section className="reading-unit" key={u.id}>
              <header>
                <div>
                  <span className="micro">{u.level === "KSL" ? "KENYA SCHOOL OF LAW · ATP" : "LLB SYLLABUS"}</span>
                  <h2>{u.name}</h2>
                  <p className="muted">{u.description}</p>
                </div>
                <div className="pack-box">
                  {pack ? (
                    <>
                      <span className="micro">
                        Cached offline · {pack.sizeKb} KB · {pack.briefCount} briefs
                      </span>
                      <button className="ghost" disabled={drop.isPending} onClick={() => drop.mutate(u.id)}>
                        <Trash2 size={14} /> Remove pack
                      </button>
                    </>
                  ) : canDownloadOffline ? (
                    <button className="ghost" disabled={download.isPending} onClick={() => download.mutate(u.id)}>
                      <CloudDownload size={15} />
                      {download.isPending && download.variables === u.id ? "Saving…" : "Download Offline Pack"}
                    </button>
                  ) : (
                    <Link className="ghost" to="/app/pricing">
                      <Lock size={14} /> Student / Exam Pass
                    </Link>
                  )}
                </div>
              </header>
              <ol className="topic-list">
                {u.topics.map((t) => (
                  <li key={t.id}>
                    <div>
                      <h3>{t.title}</h3>
                      <p className="muted">{t.summary}</p>
                    </div>
                    <div className="reading-chips">
                      {t.readings.map((r) =>
                        briefIds.has(r.id) ? (
                          <button key={r.id} className="chip-button" onClick={() => openBrief(r.id)}>
                            {r.label}
                          </button>
                        ) : (
                          <Link key={r.id} className="chip-button" to="/app" search={{ q: `Explain ${r.label}` }}>
                            {r.label}
                          </Link>
                        ),
                      )}
                    </div>
                  </li>
                ))}
              </ol>
            </section>
          );
        })}
      {(download.isError || drop.isError) && (
        <p role="alert" className="form-error">
          {(download.error ?? drop.error)?.message}
        </p>
      )}
    </div>
  );
}
