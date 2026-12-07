import { useEffect, useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import {
  ArrowUp,
  ArrowUpRight,
  BookOpen,
  Scale,
  ShieldQuestion,
  Copy,
  Flag,
  Check,
  ChevronDown,
  Plus,
} from "lucide-react";
import { api } from "@/services/api";
import { modes, sessionQuery, unitQuery } from "@/lib/onus";
import type { ChatMessage, FlagAnswerRequest, TutorMode } from "@/types/api";
import { Mark, Modal, External } from "./common";
export function Composer({
  question,
  setQuestion,
  mode,
  setMode,
  unit,
  setUnit,
  busy,
  onSubmit,
}: {
  question: string;
  setQuestion: (q: string) => void;
  mode: TutorMode;
  setMode: (m: TutorMode) => void;
  unit: string;
  setUnit: (u: string) => void;
  busy: boolean;
  onSubmit: () => void;
}) {
  return (
    <form
      className="composer"
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit();
      }}
    >
      <textarea
        aria-label="Your Kenyan law question"
        rows={2}
        placeholder="Ask about a Kenyan statute, case holding, or contract principle..."
        value={question}
        onChange={(e) => {
          setQuestion(e.target.value);
          e.target.style.height = "auto";
          e.target.style.height = `${Math.min(e.target.scrollHeight, 220)}px`;
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.shiftKey) {
            e.preventDefault();
            onSubmit();
          }
        }}
      />
      <div className="composer-toolbar">
        <div className="mode-pills" aria-label="Answer mode">
          {modes.map((m) => (
            <button
              type="button"
              key={m.id}
              aria-pressed={mode === m.id}
              className={mode === m.id ? "mode active" : "mode"}
              onClick={() => setMode(m.id)}
            >
              {m.label}
            </button>
          ))}
        </div>
        <div className="composer-right">
          <select aria-label="Query unit" value={unit} onChange={(e) => setUnit(e.target.value)}>
            <option value="contract">Law of Contract</option>
            <option value="constitutional">Constitutional Law</option>
          </select>
          <button
            className="send-button"
            aria-label="Send question"
            disabled={busy || !question.trim()}
          >
            <ArrowUp size={20} />
          </button>
        </div>
      </div>
    </form>
  );
}
const suggestions = [
  {
    icon: Scale,
    title: "Consideration & Past Consideration",
    description: "Compare Roscorla v Thomas and Kenyan Contract Act principles",
    q: "Compare Roscorla v Thomas and Kenyan Contract Act principles",
    unit: "contract",
  },
  {
    icon: BookOpen,
    title: "Article 50 Fair Hearing",
    description: "Understand fair hearing, fair trial, and administrative action",
    q: "Explain Article 50 fair hearing and how it differs from Article 47",
    unit: "constitutional",
  },
  {
    icon: Scale,
    title: "Privity vs Third-Party Rights",
    description: "Explore the rule and exceptions for your LLB exam",
    q: "Explain exceptions to privity of contract for an LLB exam essay",
    unit: "contract",
  },
  {
    icon: ShieldQuestion,
    title: "What if there’s no verified source?",
    description: "Try an imaginary case. See an honest “not found”.",
    q: "What did the Supreme Court rule in Republic v Imaginary Test Case 2099?",
    unit: "constitutional",
  },
];
export function TutorHome({ prefill }: { prefill: string }) {
  const { data: units } = useSuspenseQuery(unitQuery);
  const [unit, setUnit] = useState(/article 50/i.test(prefill) ? "constitutional" : "contract");
  const [filter, setFilter] = useState("all");
  const [mode, setMode] = useState<TutorMode>("explain_simply");
  const [question, setQuestion] = useState(prefill);
  const navigate = useNavigate();
  const client = useQueryClient();
  useEffect(() => setQuestion(prefill), [prefill]);
  const ask = useMutation({
    mutationFn: api.askTutor,
    onSuccess: async (res) => {
      await client.invalidateQueries({ queryKey: ["chats"] });
      await navigate({ to: "/app/chat/$id", params: { id: res.chatId } });
    },
  });
  function submit() {
    if (question.trim() && !ask.isPending)
      ask.mutate({ question: question.trim(), unitId: unit, mode });
  }
  return (
    <div className="tutor-home">
      <div className="unit-filter">
        <button className={filter === "all" ? "selected" : ""} onClick={() => setFilter("all")}>
          All Launch Units
        </button>
        {units.map((u) => (
          <button
            key={u.id}
            className={filter === u.id ? "selected" : ""}
            onClick={() => {
              setFilter(u.id);
              setUnit(u.id);
            }}
          >
            {u.name}
          </button>
        ))}
      </div>
      <div className="tutor-welcome">
        <div className="tutor-wordmark">
          <Mark size={34} />
          <span>onus</span>
        </div>
        <p className="tutor-tagline">
          Kenyan Law Study Tutor <span>·</span> Verified Corpus
        </p>
        <h1>What would you like to understand?</h1>
        <p className="muted">A case, a principle, a point of law. Let’s find its foundation.</p>
      </div>
      <div className="query-area">
        <Composer
          {...{ question, setQuestion, mode, setMode, unit, setUnit }}
          busy={ask.isPending}
          onSubmit={submit}
        />
        {ask.isPending && (
          <p className="query-status" role="status">
            Retrieving demo sources and preparing your answer…
          </p>
        )}
        {ask.isError && (
          <p role="alert" className="form-error">
            {ask.error.message}
          </p>
        )}
        <div className="suggestions-label">
          <span className="micro">A FEW PLACES TO START</span>
          <span className="micro">or ask your own question</span>
        </div>
        <div className="suggestion-grid">
          {suggestions
            .filter((s) => filter === "all" || s.unit === filter)
            .map((s) => (
              <button
                className="suggestion-card"
                key={s.title}
                onClick={() => {
                  setQuestion(s.q);
                  setUnit(s.unit);
                }}
              >
                <div>
                  <s.icon size={20} />
                  <ArrowUpRight size={15} />
                </div>
                <h2>{s.title}</h2>
                <p>{s.description}</p>
              </button>
            ))}
        </div>
        <div className="trust-caption">
          <ShieldQuestion size={15} />
          <p>Never a made-up citation. If we can’t verify it, we’ll say so.</p>
        </div>
      </div>
    </div>
  );
}
function Markdown({ text }: { text: string }) {
  return (
    <div className="answer-prose">
      {text
        .split("\n")
        .map((line, i) =>
          line.startsWith("## ") ? (
            <h3 key={i}>{line.slice(3)}</h3>
          ) : line.trim() ? (
            <p key={i}>{line}</p>
          ) : null,
        )}
    </div>
  );
}
function Answer({
  message,
  question,
  onMode,
}: {
  message: ChatMessage;
  question: string;
  onMode: (mode: TutorMode) => void;
}) {
  const [flag, setFlag] = useState(false);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [copyError, setCopyError] = useState("");
  const [flagged, setFlagged] = useState(message.flagged ?? false);
  const [reason, setReason] = useState<FlagAnswerRequest["reason"]>("wrong_citation");
  const [notes, setNotes] = useState("");
  const client = useQueryClient();
  const mutation = useMutation({
    mutationFn: api.flagAnswer,
    onSuccess: async () => {
      setFlag(false);
      setFlagged(true);
      await client.invalidateQueries({ queryKey: ["flags"] });
      await client.invalidateQueries({ queryKey: ["chats"] });
      await client.invalidateQueries({ queryKey: ["chat"] });
    },
  });
  async function copy() {
    try {
      await navigator.clipboard.writeText(
        `${message.contentMarkdown}\n\nSources:\n${message.sources?.map((s) => `[${s.index}] ${s.title} ${s.citation} — ${s.sourceUrl}`).join("\n") ?? ""}\n\nStudy aid for Kenyan law students — not legal advice.`,
      );
      setCopied(true);
    } catch {
      setCopyError("Clipboard access is unavailable. Select the answer text to copy it.");
    }
  }
  const refused = message.verification?.status === "not_found";
  return (
    <article className="answer">
      <div className="answer-brand">
        <Mark size={22} />
        <span>onus</span>
        <span className="micro">A SOURCE-GROUNDED EXPLANATION</span>
      </div>
      {refused ? (
        <div className="refusal">
          <ShieldQuestion size={28} />
          <h2>Not found in verified Kenyan sources</h2>
          <p>{message.contentMarkdown}</p>
          <p className="muted">
            Onus AI won’t fabricate a case name, statutory section, or holding. This demonstration
            corpus is intentionally small.
          </p>
          <ul>
            <li>Check the case name and spelling.</li>
            <li>Try a different launch unit.</li>
            <li>Try a supported topic, such as Article 50 or offer and acceptance.</li>
          </ul>
          <Link to="/app" search={{ q: "Explain Article 50 fair hearing" }} className="ghost">
            Explore a related verified topic
            <ArrowRightIcon />
          </Link>
        </div>
      ) : (
        <>
          <div className="verification-bar">
            <span className="verified-badge">
              <Check size={11} />
              {message.verification?.status === "partial" ? "PARTIAL" : "VERIFIED"}
            </span>
            <span>
              Verified against {message.verification?.verifiedCount ?? 0}{" "}
              {message.sources?.some((s) => s.court?.includes("England"))
                ? "legal"
                : "Kenyan legal"}{" "}
              source{message.verification?.verifiedCount === 1 ? "" : "s"} ·{" "}
              {message.verification?.unverifiedFilteredCount ?? 0} unverified citations filtered
            </span>
          </div>
          <p className="micro demo-verification-note">{message.verification?.note}</p>
          <Markdown text={message.contentMarkdown} />
          <div className="citation-chips">
            {message.sources?.map((s) => (
              <button
                key={s.id}
                className="citation-chip"
                onClick={() => {
                  setExpanded(s.id);
                  document
                    .getElementById(`source-${message.id}-${s.id}`)
                    ?.scrollIntoView({ behavior: "smooth", block: "center" });
                }}
              >
                [{s.citation}]
              </button>
            ))}
          </div>
          <div className="sources-title">
            <span>Sources behind this answer</span>
            <span className="mono">/{message.sources?.length ?? 0} sources</span>
          </div>
          <div className="source-cards">
            {message.sources?.map((s) => (
              <div
                id={`source-${message.id}-${s.id}`}
                key={s.id}
                className={`source-card ${expanded === s.id ? "highlighted" : ""}`}
              >
                <button
                  className="source-card-heading"
                  aria-expanded={expanded === s.id}
                  onClick={() => setExpanded(expanded === s.id ? null : s.id)}
                >
                  <span className="source-index mono">[{s.index}]</span>
                  <span>{s.title}</span>
                  <ChevronDown size={16} />
                </button>
                <p className="source-meta mono">
                  {s.citation} · {s.court ?? "Parliament of Kenya"} · {s.year}
                  <br />
                  {s.paragraphRef} · Last checked: {s.lastCheckedAt}
                </p>
                <p className="source-excerpt">
                  {expanded === s.id
                    ? s.excerpt
                    : s.excerpt.slice(0, 155) + (s.excerpt.length > 155 ? "…" : "")}
                </p>
                <External href={s.sourceUrl}>
                  Open official source{s.sourceUrl.includes("/search/") ? " (search)" : ""}
                </External>
              </div>
            ))}
          </div>
        </>
      )}
      <div className="answer-actions">
        {!refused && (
          <>
            <button
              className="ghost"
              onClick={() =>
                onMode(message.mode === "exam_answer" ? "explain_simply" : "exam_answer")
              }
            >
              {message.mode === "exam_answer" ? "Re-explain Simply" : "Switch to Exam Answer"}
            </button>
            <button className="ghost" onClick={copy}>
              <Copy size={14} />
              {copied ? "Copied with citations" : "Copy with Citations"}
            </button>
          </>
        )}
        <button className="ghost" onClick={() => setFlag(true)} disabled={flagged}>
          <Flag size={14} />
          {flagged ? "Answer flagged" : "Flag Incorrect Answer"}
        </button>
      </div>
      {copyError && (
        <p role="alert" className="micro">
          {copyError}
        </p>
      )}
      {flag && (
        <Modal title="Flag this answer" onClose={() => setFlag(false)}>
          <p className="muted">Help keep the corpus reliable. Tell us what needs a closer look.</p>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              mutation.mutate({ messageId: message.id, reason, notes });
            }}
          >
            <label>
              Reason
              <select
                value={reason}
                onChange={(e) => setReason(e.target.value as FlagAnswerRequest["reason"])}
              >
                <option value="wrong_citation">Wrong citation</option>
                <option value="incomplete_rule">Incomplete rule</option>
                <option value="misstated_holding">Misstated holding</option>
                <option value="other">Other</option>
              </select>
            </label>
            <label>
              Your notes
              <textarea
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Which part should we review?"
                rows={4}
              />
            </label>
            <p className="micro">Question: {question}</p>
            {mutation.isError && (
              <p role="alert" className="form-error">
                {mutation.error.message}
              </p>
            )}
            <button className="ink-button" disabled={mutation.isPending}>
              {mutation.isPending ? "Submitting…" : "Submit flag"}
            </button>
          </form>
        </Modal>
      )}
    </article>
  );
}
function ArrowRightIcon() {
  return <ArrowUpRight size={15} />;
}
export function Conversation({ id }: { id: string }) {
  const { data: session } = useSuspenseQuery(sessionQuery(id));
  const [question, setQuestion] = useState("");
  const [unit, setUnit] = useState(session.unitId);
  const [mode, setMode] = useState<TutorMode>(session.messages.at(-1)?.mode ?? "explain_simply");
  const client = useQueryClient();
  const mutation = useMutation({
    mutationFn: api.askTutor,
    onSuccess: async () => {
      setQuestion("");
      await client.invalidateQueries({ queryKey: ["chat", id] });
      await client.invalidateQueries({ queryKey: ["chats"] });
    },
  });
  function submit(q = question, m = mode) {
    if (q.trim() && !mutation.isPending)
      mutation.mutate({ chatId: id, question: q.trim(), unitId: unit, mode: m });
  }
  return (
    <div className="conversation">
      <header className="conversation-top">
        <span>{unit === "contract" ? "Law of Contract" : "Constitutional Law"}</span>
        <div className="conversation-modes">
          {modes.map((m) => (
            <button
              key={m.id}
              className={mode === m.id ? "mode active" : "mode"}
              aria-pressed={mode === m.id}
              onClick={() => setMode(m.id)}
            >
              {m.label}
            </button>
          ))}
        </div>
        <Link to="/app" search={{ q: "" }} className="ghost">
          <Plus size={15} />
          New Query
        </Link>
      </header>
      <div className="conversation-turns">
        {session.messages.map((msg, i) =>
          msg.role === "user" ? (
            <div className="question-block" key={msg.id}>
              <span className="eyebrow">YOUR QUESTION</span>
              <h1>{msg.contentMarkdown}</h1>
              <span className="micro">
                {msg.unitId === "contract" ? "Law of Contract" : "Constitutional Law"} ·{" "}
                {modes.find((m) => m.id === msg.mode)?.label}
              </span>
            </div>
          ) : (
            <Answer
              key={msg.id}
              message={msg}
              question={session.messages[i - 1]?.contentMarkdown ?? ""}
              onMode={(m) => {
                setMode(m);
                submit(session.messages[i - 1]?.contentMarkdown ?? "", m);
              }}
            />
          ),
        )}
        {mutation.isPending && (
          <p role="status" className="query-status">
            Checking demo sources and preparing your answer…
          </p>
        )}
        {mutation.isError && (
          <p className="form-error" role="alert">
            {mutation.error.message}
          </p>
        )}
      </div>
      <div className="followup-composer">
        <Composer
          {...{ question, setQuestion, mode, setMode, unit, setUnit }}
          busy={mutation.isPending}
          onSubmit={() => submit()}
        />
        <p className="micro">Ask a follow-up. Always read the original authority.</p>
      </div>
    </div>
  );
}
