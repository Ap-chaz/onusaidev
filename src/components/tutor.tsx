import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { getEffectiveCreditTotals } from "@/lib/credits";
import { Link, useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import {
  ArrowUp,
  ArrowUpRight,
  BookOpen,
  Scale,
  ShieldQuestion,
  Copy,
  FileText,
  Flag,
  Lock,
  Check,
  ChevronDown,
  Paperclip,
  Plus,
  Square,
  X,
} from "lucide-react";
import { api, USE_MOCK_API } from "@/services/api";
import { modes, sessionQuery, unitQuery } from "@/lib/onus";
import type { ChatMessage, FlagAnswerRequest, SourceCitation, TutorMode } from "@/types/api";
import { useAuth } from "./auth";
import { Mark, Modal } from "./common";
import { usePrefs } from "./prefs";
import { ReviewedBadge, SourceCard } from "./tutor/source-card";
import { appendTranscript, VoiceMicButton } from "./ui/voice-input";

const UNIT_OPTIONS = [
  { id: "all", name: "Auto-detect Unit" },
  { id: "torts", name: "Law of Torts" },
  { id: "contract", name: "Law of Contract" },
  { id: "social-foundations", name: "Social Foundations of Law" },
  { id: "constitutional", name: "Constitutional Law" },
  { id: "legal-systems", name: "Legal Systems and Methods" },
];
const UNIT_ORDER = new Map(UNIT_OPTIONS.map((u, idx) => [u.id, idx]));
const unitLabel = (id?: string) => UNIT_OPTIONS.find((u) => u.id === id)?.name ?? "Law";
const MAX_ATTACHMENT_BYTES = 5 * 1024 * 1024;

export function Composer({
  question,
  setQuestion,
  mode,
  setMode,
  unit,
  setUnit,
  file = null,
  setFile,
  busy,
  onSubmit,
  onCancel,
}: {
  question: string;
  setQuestion: (q: string) => void;
  mode: TutorMode;
  setMode: (m: TutorMode) => void;
  unit: string;
  setUnit: (u: string) => void;
  file?: File | null;
  setFile?: (f: File | null) => void;
  busy: boolean;
  onSubmit: () => void;
  onCancel?: () => void;
}) {
  const { t } = usePrefs();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [fileError, setFileError] = useState("");
  const isThreeCredits = Boolean(file) || (mode === "exam_answer" && question.trim().length >= 140);
  return (
    <form
      className="composer"
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit();
      }}
    >
      <textarea
        aria-label="Your legal question"
        rows={2}
        placeholder={t("tutor.placeholder")}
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
      {file && (
        <div className="composer-attachment">
          <Paperclip size={13} aria-hidden="true" />
          <span className="composer-attachment-name">{file.name}</span>
          <span className="micro">
            {file.size >= 1024 * 1024
              ? `${(file.size / (1024 * 1024)).toFixed(1)} MB`
              : `${Math.max(1, Math.round(file.size / 1024))} KB`}
          </span>
          {setFile && !busy && (
            <button
              type="button"
              className="composer-attachment-remove"
              aria-label="Remove attachment"
              onClick={() => {
                setFile(null);
                setFileError("");
              }}
            >
              <X size={13} />
            </button>
          )}
        </div>
      )}
      {fileError && <p className="field-error" style={{ margin: "4px 0 0" }}>{fileError}</p>}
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
              {t(`mode.${m.id}`)}
            </button>
          ))}
        </div>
        {mode === "moot" && (
          <Link to="/app/moot" className="micro">
            Open the full Moot Court →
          </Link>
        )}
        <div className="composer-right">
          <select aria-label="Query unit" value={unit} onChange={(e) => setUnit(e.target.value)}>
            {UNIT_OPTIONS.map((u) => (
              <option key={u.id} value={u.id}>
                {u.name}
              </option>
            ))}
          </select>
          {setFile && (
            <>
              <input
                ref={fileInputRef}
                type="file"
                accept=".pdf,image/png,image/jpeg,image/webp"
                hidden
                onChange={(e) => {
                  const picked = e.target.files?.[0] ?? null;
                  e.target.value = "";
                  if (!picked) return;
                  if (picked.size > MAX_ATTACHMENT_BYTES) {
                    setFileError("File exceeds the 5 MB limit.");
                    return;
                  }
                  setFileError("");
                  setFile(picked);
                }}
              />
              <button
                type="button"
                className="attach-button"
                aria-label="Attach PDF or image"
                title="Attach PDF or photo (max 5 MB, 3 credits)"
                disabled={busy}
                onClick={() => fileInputRef.current?.click()}
              >
                <Paperclip size={18} />
              </button>
            </>
          )}
          <VoiceMicButton
            disabled={busy}
            iconSize={20}
            label="Dictate your question"
            value={question}
            onChange={setQuestion}
            onTranscript={(spoken) => setQuestion(appendTranscript(question, spoken))}
          />
          <span className="credit-cost-badge" title="Cached answers cost 0 credits">
            {isThreeCredits ? "3 credits" : "1 credit"}
          </span>
          {busy && onCancel ? (
            <button
              type="button"
              className="send-button stop"
              aria-label="Stop generating"
              title="Cancel request"
              onClick={onCancel}
            >
              <Square size={15} fill="currentColor" />
            </button>
          ) : (
            <button
              className="send-button"
              aria-label="Send question"
              title={isThreeCredits ? "Send (3 credits)" : "Send (1 credit)"}
              disabled={busy || !question.trim()}
            >
              <ArrowUp size={20} />
            </button>
          )}
        </div>
      </div>
    </form>
  );
}
const suggestions = [
  {
    icon: Scale,
    title: "Consideration & Past Consideration",
    description: "Compare Roscorla v Thomas and Currie v Misa",
    q: "Compare Roscorla v Thomas and Currie v Misa on consideration",
    unit: "contract",
  },
  {
    icon: BookOpen,
    title: "Article 50 Fair Hearing",
    description: "Fair hearing, fair trial, and administrative action",
    q: "Explain Article 50 fair hearing and how it differs from Article 47",
    unit: "constitutional",
  },
  {
    icon: Scale,
    title: "Natural Law vs Legal Positivism",
    description: "Compare Aquinas, Austin, and Hart under Article 10 CoK 2010",
    q: "Explain Natural Law versus Legal Positivism and how Article 10 of the Constitution of Kenya reflects them",
    unit: "social-foundations",
  },
  {
    icon: BookOpen,
    title: "Sources of Kenyan Law & Judicature Act",
    description: "Hierarchy of norms under s.3 Judicature Act and Article 2",
    q: "Explain the hierarchy of sources of Kenyan law under Article 2 of the Constitution and section 3 of the Judicature Act",
    unit: "legal-systems",
  },
  {
    icon: Scale,
    title: "Duty of Care",
    description: "Donoghue v Stevenson to Caparo v Dickman",
    q: "Explain the duty of care in negligence from Donoghue to Caparo",
    unit: "torts",
  },
  {
    icon: ShieldQuestion,
    title: "What if there’s no verified source?",
    description: "Try an imaginary case. See an honest “Not Found”.",
    q: "What did the Supreme Court rule in Republic v Imaginary Test Case 2099?",
    unit: "constitutional",
  },
];
export function TutorHome({
  prefill,
  initialUnit,
  initialMode,
  autoAsk = false,
}: {
  prefill: string;
  initialUnit?: string | undefined;
  initialMode?: TutorMode | undefined;
  autoAsk?: boolean | undefined;
}) {
  const { user } = useAuth();
  const { data: units } = useSuspenseQuery(unitQuery);
  const { t, lang } = usePrefs();
  const resolvedInitialUnit = initialUnit && UNIT_ORDER.has(initialUnit) ? initialUnit : undefined;
  const [unit, setUnit] = useState(
    resolvedInitialUnit ?? (/article 50/i.test(prefill) ? "constitutional" : "all"),
  );
  const [filter, setFilter] = useState(resolvedInitialUnit ?? "all");
  const [mode, setMode] = useState<TutorMode>(initialMode ?? "explain_simply");
  const [question, setQuestion] = useState(prefill);
  const [file, setFile] = useState<File | null>(null);
  const [cancelled, setCancelled] = useState(false);
  const abortRef = useRef<AbortController | null>(null);
  const didAutoAskRef = useRef(false);
  const navigate = useNavigate();
  const client = useQueryClient();
  const sub = useQuery({
    queryKey: ["billing-subscription"],
    queryFn: api.getSubscription,
    enabled: Boolean(user && !USE_MOCK_API),
  });
  useEffect(() => setQuestion(prefill), [prefill]);
  useEffect(() => {
    if (resolvedInitialUnit) {
      setUnit(resolvedInitialUnit);
      setFilter(resolvedInitialUnit);
    }
  }, [resolvedInitialUnit]);
  useEffect(() => {
    if (initialMode) setMode(initialMode);
  }, [initialMode]);
  const live = useLiveAnswer();
  const ask = useMutation({
    mutationFn: (req: Parameters<typeof api.askTutor>[0]) => {
      live.reset();
      setCancelled(false);
      const ac = new AbortController();
      abortRef.current = ac;
      return api.askTutorStream(req, { ...live.handlers, signal: ac.signal });
    },
    onSuccess: async (res) => {
      abortRef.current = null;
      setFile(null);
      await Promise.all([
        client.invalidateQueries({ queryKey: ["chats"] }),
        client.invalidateQueries({ queryKey: ["billing-subscription"] }),
        client.invalidateQueries({ queryKey: ["me"] }),
      ]);
      await navigate({ to: "/app/chat/$id", params: { id: res.chatId } });
    },
    onError: async (err) => {
      abortRef.current = null;
      if (err instanceof Error && err.name === "AbortError") {
        setCancelled(true);
        await Promise.all([
          client.invalidateQueries({ queryKey: ["billing-subscription"] }),
          client.invalidateQueries({ queryKey: ["me"] }),
        ]);
      }
    },
  });
  function submit() {
    if (question.trim() && !ask.isPending)
      ask.mutate({ question: question.trim(), unitId: unit, mode, language: lang, file });
  }
  function cancelAsk() {
    abortRef.current?.abort();
  }
  useEffect(() => {
    if (autoAsk && prefill.trim() && !didAutoAskRef.current && !ask.isPending) {
      didAutoAskRef.current = true;
      ask.mutate({
        question: prefill.trim(),
        unitId: resolvedInitialUnit ?? "all",
        mode: initialMode ?? "exam_answer",
        language: lang,
      });
    }
  }, [autoAsk, prefill, resolvedInitialUnit, initialMode, lang, ask]);
  const llb1Units = units
    .filter((u) => UNIT_ORDER.has(u.id))
    .sort((a, b) => (UNIT_ORDER.get(a.id) ?? 99) - (UNIT_ORDER.get(b.id) ?? 99));
  const visibleUnits = llb1Units.length ? llb1Units : units;
  return (
    <div className="tutor-home">
      <div className="unit-filter">
        <button className={filter === "all" ? "selected" : ""} onClick={() => setFilter("all")}>
          {t("tutor.allunits")}
        </button>
        {visibleUnits.map((u) => (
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
          Legal Study Tutor <span>·</span> Verified Corpus
        </p>
        <h1>{t("tutor.heading")}</h1>
        <p className="muted">{t("tutor.sub")}</p>
      </div>
      <div className="query-area">
        <Composer
          {...{ question, setQuestion, mode, setMode, unit, setUnit, file, setFile }}
          busy={ask.isPending}
          onSubmit={submit}
          onCancel={cancelAsk}
        />
        {cancelled && !ask.isPending && (
          <p className="micro" style={{ marginTop: 6 }}>
            Request cancelled — any unused credits were refunded.
          </p>
        )}
        {sub.data && sub.data.dailyLimit !== null && (() => {
          const { remaining, limit } = getEffectiveCreditTotals(
            sub.data.remainingToday,
            sub.data.dailyLimit,
            sub.data.bonusCredits,
          );
          return (
            <div className="tutor-quota-bar">
              <span className="micro">
                {remaining} of {limit} questions left today
              </span>
              <Link to="/app/pricing" className="micro">
                {sub.data.tier === "free" ? "Upgrade plan" : "View plan"}
              </Link>
            </div>
          );
        })()}
        {ask.isPending && (
          <LiveAnswer
            text={live.text}
            stage={live.stage}
            detail={live.detail}
            fallback="Retrieving verified sources and preparing your answer…"
          />
        )}
        {ask.isError && !cancelled && (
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
function renderFormattedText(text: string, keyPrefix: string): ReactNode[] {
  const tokenRe = /(\*\*[^*]+\*\*|`[^`]+`|\*[^*\n]+\*|(?<!\w)_[^_\n]+_(?!\w))/g;
  const out: ReactNode[] = [];
  let last = 0;
  let idx = 0;
  for (const m of text.matchAll(tokenRe)) {
    const start = m.index ?? 0;
    if (start > last) out.push(text.slice(last, start));
    const tok = m[0];
    if (tok.startsWith("**") && tok.endsWith("**")) {
      out.push(<strong key={`${keyPrefix}-b-${idx++}`}>{tok.slice(2, -2)}</strong>);
    } else if (tok.startsWith("`") && tok.endsWith("`")) {
      out.push(<code key={`${keyPrefix}-c-${idx++}`}>{tok.slice(1, -1)}</code>);
    } else {
      out.push(<em key={`${keyPrefix}-i-${idx++}`}>{tok.slice(1, -1)}</em>);
    }
    last = start + tok.length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

const LINE_BREAK_RE = /<br\s*\/?>/gi;

function inline(
  text: string,
  sources: SourceCitation[],
  onChip: (id: string) => void,
  key: string,
): ReactNode[] {
  // Models put <br> inside table cells (Markdown has no other way to break a line there).
  // Render it as a real line break instead of showing the tag as text.
  if (/<br\s*\/?>/i.test(text)) {
    return text.split(LINE_BREAK_RE).flatMap((segment, i): ReactNode[] => {
      const nodes = inlineSegment(segment, sources, onChip, `${key}-br${i}`);
      return i === 0 ? nodes : [<br key={`${key}-br-${i}`} />, ...nodes];
    });
  }
  return inlineSegment(text, sources, onChip, key);
}

/**
 * Citation chips are inserted where a case name was, which can split an italic span like
 * `*{{case}}*` and leave literal asterisks. Chips are already styled, so drop the emphasis
 * markers around any single-asterisk span that contains one (bold `**` is left alone).
 */
export function stripEmphasisAroundChips(text: string): string {
  return text.replace(/(?<!\*)\*(?!\*)([^*\n]*\{\{[a-z0-9-]+\}\}[^*\n]*)(?<!\*)\*(?!\*)/g, "$1");
}

function inlineSegment(
  text: string,
  sources: SourceCitation[],
  onChip: (id: string) => void,
  key: string,
): ReactNode[] {
  return stripEmphasisAroundChips(text)
    .split(/(\{\{[a-z0-9-]+\}\})/g)
    .flatMap((part, i): ReactNode[] => {
      if (!part) return [];
      const m = /^\{\{([a-z0-9-]+)\}\}$/.exec(part);
      if (!m) return renderFormattedText(part, `${key}-${i}`);
      const src = sources.find((x) => x.id === m[1]);
      return src
        ? [
            <button
              key={`${key}-${i}`}
              className="citation-chip inline"
              onClick={() => onChip(src.id)}
            >
              [{src.shortLabel ?? src.citation}]
            </button>,
          ]
        : [];
    });
}
function parseTableRow(line: string): string[] {
  const trimmed = line.trim().replace(/^\|/, "").replace(/\|$/, "");
  return trimmed.split(/(?<!\\)\|/).map((cell) => cell.trim().replace(/\\\|/g, "|"));
}

function isTableSeparator(line: string): boolean {
  const trimmed = line.trim();
  if (!trimmed.includes("|")) return false;
  const cells = parseTableRow(trimmed);
  return cells.length > 0 && cells.every((c) => /^:?-{3,}:?$/.test(c));
}

function parseTableAlignments(line: string): ("left" | "center" | "right")[] {
  return parseTableRow(line).map((c) => {
    if (c.startsWith(":") && c.endsWith(":")) return "center";
    if (c.endsWith(":")) return "right";
    return "left";
  });
}

/** Live preview state for a streamed answer; the saved answer replaces it when the stream ends. */
function useLiveAnswer() {
  const [text, setText] = useState("");
  const [stage, setStage] = useState("");
  const [detail, setDetail] = useState("");
  const reset = useCallback(() => {
    setText("");
    setStage("");
    setDetail("");
  }, []);
  const handlers = useMemo(
    () => ({
      onDelta: (d: string) => setText((prev) => prev + d),
      onStatus: (s: string, d?: string) => {
        setStage(s);
        setDetail(d ?? "");
        if (s === "writing") setText("");
      },
    }),
    [],
  );
  return { text, stage, detail, reset, handlers };
}

const STAGE_LABELS: Record<string, string> = {
  analysing: "Reading your question and spotting the legal issues…",
  reading_attachment: "Reading your uploaded file…",
  researching: "Finding the authorities for each issue…",
  searching: "Searching the verified corpus…",
  drafting: "Drafting your answer…",
  writing: "Writing your answer…",
  revising: "Improving the draft after checking it…",
  checking: "Checking each statement against its source…",
};

/** Seconds since mount, so a long problem answer visibly keeps moving. */
function useElapsedSeconds(): number {
  const [secs, setSecs] = useState(0);
  useEffect(() => {
    const t = window.setInterval(() => setSecs((n) => n + 1), 1000);
    return () => window.clearInterval(t);
  }, []);
  return secs;
}

function LiveAnswer({
  text,
  stage,
  detail = "",
  fallback,
}: {
  text: string;
  stage: string;
  detail?: string;
  fallback: string;
}) {
  const secs = useElapsedSeconds();
  const label = STAGE_LABELS[stage] ?? fallback;
  const timer = secs >= 3 ? ` (${secs}s)` : "";
  if (!text) {
    return (
      <p className="query-status" role="status">
        {label}
        {detail ? ` ${detail}.` : ""}
        {timer}
      </p>
    );
  }
  return (
    <div className="live-answer" aria-busy="true">
      <p className="query-status" role="status">
        {STAGE_LABELS[stage] ?? STAGE_LABELS["writing"]} Preview only — the verified answer replaces
        this.{timer}
      </p>
      <Markdown text={text} />
    </div>
  );
}

export function Markdown({
  text,
  sources = [],
  onChip = () => {},
}: {
  text: string;
  sources?: SourceCitation[];
  onChip?: (id: string) => void;
}) {
  const lines = text.split("\n");
  const blocks: ReactNode[] = [];
  let i = 0;

  while (i < lines.length) {
    const raw = lines[i] ?? "";
    const trimmed = raw.trim();

    if (!trimmed) {
      i += 1;
      continue;
    }

    if (/^(?:---|\*\*\*|___)$/.test(trimmed)) {
      blocks.push(<hr key={`hr-${i}`} />);
      i += 1;
      continue;
    }

    // Markdown table: header row + separator row (| --- | --- |) + body rows
    if (trimmed.includes("|")) {
      let sepIdx = i + 1;
      while (sepIdx < lines.length && !(lines[sepIdx] ?? "").trim()) {
        sepIdx += 1;
      }
      if (sepIdx < lines.length && isTableSeparator(lines[sepIdx] ?? "")) {
        const start = i;
        const headers = parseTableRow(trimmed);
        const alignments = parseTableAlignments(lines[sepIdx] ?? "");
        const rows: string[][] = [];
        i = sepIdx + 1;
        while (i < lines.length) {
          const rowTrimmed = (lines[i] ?? "").trim();
          if (!rowTrimmed) {
            const nextTrimmed = (lines[i + 1] ?? "").trim();
            if (nextTrimmed.startsWith("|")) {
              i += 1;
              continue;
            }
            break;
          }
          if (!rowTrimmed.includes("|")) break;
          rows.push(parseTableRow(rowTrimmed));
          i += 1;
        }
        blocks.push(
          <div key={`tbl-${start}`} className="answer-table-wrap">
            <table className="answer-table">
              <thead>
                <tr>
                  {headers.map((cell, ci) => (
                    <th key={ci} style={{ textAlign: alignments[ci] ?? "left" }}>
                      {inline(cell, sources, onChip, `th-${start}-${ci}`)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((row, ri) => (
                  <tr key={ri}>
                    {headers.map((_, ci) => (
                      <td key={ci} style={{ textAlign: alignments[ci] ?? "left" }}>
                        {inline(row[ci] ?? "", sources, onChip, `td-${start}-${ri}-${ci}`)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>,
        );
        continue;
      }
    }

    const headingMatch = /^(#{1,4})\s+(.+)$/.exec(trimmed);
    if (headingMatch) {
      const level = (headingMatch[1] ?? "").length;
      const content = inline(headingMatch[2] ?? "", sources, onChip, `h-${i}`);
      if (level === 1) blocks.push(<h2 key={`h-${i}`}>{content}</h2>);
      else if (level === 2) blocks.push(<h3 key={`h-${i}`}>{content}</h3>);
      else blocks.push(<h4 key={`h-${i}`}>{content}</h4>);
      i += 1;
      continue;
    }

    if (trimmed.startsWith("> ")) {
      const quoteLines: string[] = [];
      const start = i;
      while (i < lines.length && (lines[i] ?? "").trim().startsWith("> ")) {
        quoteLines.push((lines[i] ?? "").trim().slice(2));
        i += 1;
      }
      blocks.push(
        <blockquote key={`bq-${start}`}>
          {quoteLines.map((ql, qi) => (
            <p key={qi}>{inline(ql, sources, onChip, `bq-${start}-${qi}`)}</p>
          ))}
        </blockquote>,
      );
      continue;
    }

    const isBulletLine = (line: string) => {
      if (/^(?:[-*]\s+|•\s*)/.test(line)) return true;
      if (/^\*(?![*\s])/.test(line)) {
        const rest = line.slice(1).replace(/\*\*[^*]+\*\*/g, "");
        return !rest.includes("*");
      }
      return false;
    };
    const stripBullet = (line: string) => line.replace(/^(?:[-*]\s+|•\s*|\*(?![*\s]))/, "");

    if (isBulletLine(trimmed)) {
      const items: string[] = [];
      const start = i;
      while (i < lines.length && isBulletLine((lines[i] ?? "").trim())) {
        items.push(stripBullet((lines[i] ?? "").trim()));
        i += 1;
      }
      blocks.push(
        <ul key={`ul-${start}`}>
          {items.map((item, li) => (
            <li key={li}>{inline(item, sources, onChip, `ul-${start}-${li}`)}</li>
          ))}
        </ul>,
      );
      continue;
    }

    if (/^\d+\.\s+/.test(trimmed)) {
      const items: string[] = [];
      const start = i;
      while (i < lines.length && /^\d+\.\s+/.test((lines[i] ?? "").trim())) {
        items.push((lines[i] ?? "").trim().replace(/^\d+\.\s+/, ""));
        i += 1;
      }
      blocks.push(
        <ol key={`ol-${start}`}>
          {items.map((item, li) => (
            <li key={li}>{inline(item, sources, onChip, `ol-${start}-${li}`)}</li>
          ))}
        </ol>,
      );
      continue;
    }

    blocks.push(<p key={`p-${i}`}>{inline(raw, sources, onChip, `p-${i}`)}</p>);
    i += 1;
  }

  return <div className="answer-prose">{blocks}</div>;
}
function stripTokens(text: string, sources: SourceCitation[]) {
  return text
    .replace(/\{\{([a-z0-9-]+)\}\}/g, (_m, id: string) => {
      const s = sources.find((x) => x.id === id);
      return s ? `[${s.shortLabel ?? s.citation}]` : "";
    })
    .replace(LINE_BREAK_RE, "\n");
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
  const { user } = useAuth();
  const [notes, setNotes] = useState("");
  const [noteUpgradeHint, setNoteUpgradeHint] = useState(false);
  const client = useQueryClient();
  const canTurnIntoNotes =
    ["admin", "lecturer"].includes(String(user?.role ?? "").toLowerCase()) ||
    [
      "exam_pass",
      "semester_pass",
      "annual_pro",
      // Older plan names
      "exam_crunch",
      "semester_scholar",
      "institutional",
      "premium",
    ].includes(String(user?.planTier ?? user?.subscriptionTier ?? "").toLowerCase());
  const saveNote = useMutation({
    mutationFn: () =>
      api.noteFromAnswer(
        message.id,
        question.slice(0, 140),
        `## ${question.slice(0, 140)}\n\n${message.contentMarkdown}`,
      ),
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: ["saved"] });
    },
  });
  const cards = useMutation({
    mutationFn: () => api.flashcardsFromAnswer(message.id),
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: ["flashcards"] });
      await client.invalidateQueries({ queryKey: ["progress"] });
    },
  });
  function openSource(id: string) {
    setExpanded(id);
    document
      .getElementById(`source-${message.id}-${id}`)
      ?.scrollIntoView({ behavior: "smooth", block: "center" });
  }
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
    if (!canTurnIntoNotes) {
      setNoteUpgradeHint(true);
      return;
    }
    try {
      await navigator.clipboard.writeText(
        `${stripTokens(message.contentMarkdown, message.sources ?? [])}\n\nSources:\n${message.sources?.map((s) => `[${s.index}] ${s.title} ${s.citation} — ${s.sourceUrl}`).join("\n") ?? ""}\n\nLegal study aid — not legal advice.`,
      );
      setCopied(true);
    } catch {
      setCopyError("Clipboard access is unavailable. Select the answer text to copy it.");
    }
  }
  const verificationStage = message.verification?.verificationStage ?? message.verification?.status;
  const refused = verificationStage === "not_found";

  useEffect(() => {
    if (canTurnIntoNotes || refused) return;
    const isEditableTarget = (target: EventTarget | null) => {
      const el = target as HTMLElement | null;
      return Boolean(el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.isContentEditable));
    };
    const onDocumentCopy = (event: ClipboardEvent) => {
      if (isEditableTarget(event.target) || isEditableTarget(document.activeElement)) return;
      event.preventDefault();
      event.clipboardData?.setData("text/plain", "");
      setNoteUpgradeHint(true);
    };
    const onDocumentKeyDown = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== "c") return;
      if (isEditableTarget(event.target) || isEditableTarget(document.activeElement)) return;
      event.preventDefault();
      setNoteUpgradeHint(true);
    };
    document.addEventListener("copy", onDocumentCopy, true);
    document.addEventListener("keydown", onDocumentKeyDown, true);
    return () => {
      document.removeEventListener("copy", onDocumentCopy, true);
      document.removeEventListener("keydown", onDocumentKeyDown, true);
    };
  }, [canTurnIntoNotes, refused]);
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
          <h2>Not found in verified sources</h2>
          <p>{message.contentMarkdown.replace(/(^|\s)_([^_]+)_(?=\s|$)/g, "$1$2")}</p>
          <p className="muted">
            Onus AI won’t fabricate a case name, statutory section, or holding. We only cite
            verified statutes and decisions from the Onus AI legal corpus.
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
              {message.verification?.hasPendingReviewSources ||
              message.sources?.some((s) => s.reviewStatus === "pending_review")
                ? "Beta source"
                : message.verification?.citationsVerified === false
                  ? "Citations unverified"
                  : "Citations verified"}
            </span>
            <span className="verified-badge">
              Reasoning check:{" "}
              {message.verification?.reasoningCheck === "passed"
                ? "passed"
                : message.verification?.reasoningCheck === "partial"
                  ? "partial"
                  : message.verification?.reasoningCheck === "not_run"
                    ? "not run"
                    : verificationStage === "partial"
                      ? "partial"
                      : "not run"}
            </span>
            {message.verification?.reviewStatus === "reviewed" &&
            message.verification?.reviewedBy ? (
              <ReviewedBadge by={message.verification.reviewedBy} />
            ) : message.verification?.reviewStatus === "beta" ? (
              <span className="treatment" title="Beta: verify with your lecturer">
                Beta · verify with your lecturer
              </span>
            ) : (
              <span className="treatment">Unreviewed</span>
            )}
            <span>
              {message.verification?.verifiedCount ?? 0} verified legal{" "}
              source{message.verification?.verifiedCount === 1 ? "" : "s"} ·{" "}
              {message.verification?.unverifiedFilteredCount ?? 0} unverified citations filtered
            </span>
          </div>
          <p className="micro demo-verification-note">{message.verification?.note}</p>
          {(message.verification?.unsupportedClaims ?? 0) > 0 && (
            <p className="micro demo-verification-note" role="note">
              {message.verification?.unsupportedClaims} statement
              {message.verification?.unsupportedClaims === 1 ? "" : "s"} could not be matched to the
              cited source and {message.verification?.unsupportedClaims === 1 ? "is" : "are"} marked
              (unverified). Check the original authority.
            </p>
          )}
          <div
            className={!canTurnIntoNotes ? "answer-copy-locked" : undefined}
            onCopy={
              !canTurnIntoNotes
                ? (event) => {
                    event.preventDefault();
                    setNoteUpgradeHint(true);
                  }
                : undefined
            }
          >
            <Markdown
              text={message.contentMarkdown}
              sources={message.sources ?? []}
              onChip={openSource}
            />
            {message.courseNotes && message.courseNotes.length > 0 && (
              <aside className="course-notes" aria-label="Course notes">
                <h3 className="micro">
                  {message.courseNotes.every((n) => n.isStudentNote)
                    ? "FROM APPROVED STUDENT NOTES"
                    : message.courseNotes.some((n) => n.isStudentNote)
                      ? "FROM COURSE & STUDENT NOTES"
                      : "FROM YOUR LECTURER’S NOTES"}
                </h3>
                <p className="muted">
                  Study material, not verified law. Do not cite it as authority; use the statutes and
                  case law above for that.
                </p>
                {message.courseNotes.map((n) => (
                  <blockquote
                    key={n.id}
                    className={n.isStudentNote ? "course-note-student" : undefined}
                  >
                    {n.isStudentNote && (
                      <span className="student-notes-badge">Student notes</span>
                    )}
                    <p>{n.text}</p>
                    <footer>
                      {n.title}
                      {n.lectureDate ? ` · ${n.lectureDate}` : ""}
                      {n.page ? ` · p. ${n.page}` : ""}
                    </footer>
                  </blockquote>
                ))}
              </aside>
            )}
          </div>
          <div className="citation-chips">
            {message.sources?.map((x) => (
              <button key={x.id} className="citation-chip" onClick={() => openSource(x.id)}>
                [{x.shortLabel ?? x.citation}]
              </button>
            ))}
          </div>
          <div className="sources-title">
            <span>Sources behind this answer</span>
            <span className="mono">/{message.sources?.length ?? 0} sources</span>
          </div>
          <div className="source-cards">
            {message.sources?.map((x) => (
              <SourceCard
                key={x.id}
                source={x}
                id={`source-${message.id}-${x.id}`}
                highlighted={expanded === x.id}
                defaultOpen={expanded === x.id}
              />
            ))}
          </div>
        </>
      )}
      <div className="answer-actions">
        {!refused && (
          <>
            <button
              className="ghost"
              onClick={() => onMode("explain_simply")}
              disabled={message.mode === "explain_simply"}
            >
              Simplify
            </button>
            <button
              className="ghost"
              onClick={() => onMode("exam_answer")}
              disabled={message.mode === "exam_answer"}
            >
              Exam Answer
            </button>
            <button
              className="ghost"
              disabled={cards.isPending || cards.isSuccess}
              onClick={() => cards.mutate()}
            >
              {cards.isSuccess
                ? `Flashcards added (${cards.data.created})`
                : "Create Flashcards from Answer"}
            </button>
            <button
              className="ghost"
              onClick={copy}
              title={
                canTurnIntoNotes
                  ? "Copy answer with citations"
                  : "Paid plan feature (Exam Pass, Semester Pass or Annual Pro)"
              }
            >
              {canTurnIntoNotes ? <Copy size={14} /> : <Lock size={14} />}
              {copied ? "Copied with citations" : "Copy with Citations"}
            </button>
            <button
              className="ghost"
              disabled={saveNote.isPending || saveNote.isSuccess}
              onClick={() => {
                if (!canTurnIntoNotes) {
                  setNoteUpgradeHint(true);
                  return;
                }
                saveNote.mutate();
              }}
              title={
                canTurnIntoNotes
                  ? "Save this argument as structured study notes"
                  : "Paid plan feature (Exam Pass, Semester Pass or Annual Pro)"
              }
            >
              {canTurnIntoNotes ? <FileText size={14} /> : <Lock size={14} />}
              {saveNote.isSuccess
                ? "Saved to Notes"
                : saveNote.isPending
                  ? "Saving notes…"
                  : "Turn into Notes"}
            </button>
          </>
        )}
        <button className="ghost" onClick={() => setFlag(true)} disabled={flagged}>
          <Flag size={14} />
          {flagged ? "Answer flagged" : "Flag Incorrect Answer"}
        </button>
      </div>
      {saveNote.isSuccess && (
        <p className="micro">
          Saved to your study notes. <Link to="/app/saved">View in Saved Library →</Link>
        </p>
      )}
      {saveNote.isError && (
        <p role="alert" className="micro">
          {saveNote.error.message}
        </p>
      )}
      {noteUpgradeHint && !canTurnIntoNotes && (
        <p role="note" className="micro">
          Copying answers and turning them into study notes are available on all paid plans (Exam
          Pass, Semester Pass &amp; Annual Pro). <Link to="/app/pricing">Upgrade plan →</Link>
        </p>
      )}
      {cards.isError && (
        <p role="alert" className="micro">
          {cards.error.message}
        </p>
      )}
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
              <div className="voice-field">
                <textarea
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Which part should we review?"
                  rows={4}
                />
                <VoiceMicButton
                  label="Dictate flag notes"
                  value={notes}
                  onChange={setNotes}
                  onTranscript={(spoken) => setNotes((prev) => appendTranscript(prev, spoken))}
                />
              </div>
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
  const { t, lang } = usePrefs();
  const [unit, setUnit] = useState(session.unitId);
  const [mode, setMode] = useState<TutorMode>(session.messages.at(-1)?.mode ?? "explain_simply");
  const [file, setFile] = useState<File | null>(null);
  const [cancelled, setCancelled] = useState(false);
  const abortRef = useRef<AbortController | null>(null);
  const client = useQueryClient();
  const live = useLiveAnswer();
  const mutation = useMutation({
    mutationFn: (req: Parameters<typeof api.askTutor>[0]) => {
      live.reset();
      setCancelled(false);
      const ac = new AbortController();
      abortRef.current = ac;
      return api.askTutorStream(req, { ...live.handlers, signal: ac.signal });
    },
    onSuccess: async (data) => {
      abortRef.current = null;
      setQuestion("");
      setFile(null);
      const detected = data?.assistantMessage?.unitId;
      if (detected && detected !== "all") setUnit(detected);
      await client.invalidateQueries({ queryKey: ["chat", id] });
      await client.invalidateQueries({ queryKey: ["chats"] });
      await client.invalidateQueries({ queryKey: ["billing-subscription"] });
      await client.invalidateQueries({ queryKey: ["me"] });
    },
    onError: async (err) => {
      abortRef.current = null;
      if (err instanceof Error && err.name === "AbortError") {
        setCancelled(true);
        await client.invalidateQueries({ queryKey: ["billing-subscription"] });
        await client.invalidateQueries({ queryKey: ["me"] });
      }
    },
  });
  function submit(q = question, m = mode) {
    if (q.trim() && !mutation.isPending)
      mutation.mutate({ chatId: id, question: q.trim(), unitId: unit, mode: m, language: lang, file });
  }
  function cancelFollowup() {
    abortRef.current?.abort();
  }
  return (
    <div className="conversation">
      <header className="conversation-top">
        <span>{unitLabel(unit)}</span>
        <div className="conversation-modes">
          {modes.map((m) => (
            <button
              key={m.id}
              className={mode === m.id ? "mode active" : "mode"}
              aria-pressed={mode === m.id}
              onClick={() => setMode(m.id)}
            >
              {t(`mode.${m.id}`)}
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
                {unitLabel(msg.unitId)} · {modes.find((m) => m.id === msg.mode)?.label}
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
          <LiveAnswer
            text={live.text}
            stage={live.stage}
            detail={live.detail}
            fallback="Checking verified sources and preparing your answer…"
          />
        )}
        {mutation.isError && !cancelled && (
          <p className="form-error" role="alert">
            {mutation.error.message}
          </p>
        )}
        {cancelled && !mutation.isPending && (
          <p className="micro" style={{ marginTop: 6 }}>
            Request cancelled — any unused credits were refunded.
          </p>
        )}
      </div>
      <div className="followup-composer">
        <Composer
          {...{ question, setQuestion, mode, setMode, unit, setUnit, file, setFile }}
          busy={mutation.isPending}
          onSubmit={() => submit()}
          onCancel={cancelFollowup}
        />
        <p className="micro">Ask a follow-up. Always read the original authority.</p>
      </div>
    </div>
  );
}
