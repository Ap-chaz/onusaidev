import { useCallback, useEffect, useRef, useState } from "react";
import { Mic, MicOff } from "lucide-react";
import { usePrefs } from "@/components/prefs";

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  0: { transcript: string };
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: ArrayLike<SpeechRecognitionResultLike>;
}

interface SpeechRecognitionErrorEventLike {
  error: string;
}

interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

const FATAL_ERRORS = new Set(["not-allowed", "service-not-allowed", "audio-capture"]);

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

/** Merge speech recognition segments, collapsing Android Chrome's cumulative/overlapping prefixes. */
export function mergeSpeechSegments(segments: string[]): string {
  let acc = "";
  for (const raw of segments) {
    const s = raw.trim();
    if (!s) continue;
    if (!acc) {
      acc = s;
      continue;
    }
    const accLow = acc.toLowerCase();
    const sLow = s.toLowerCase();
    if (sLow.startsWith(accLow)) {
      acc = s;
      continue;
    }
    if (accLow.startsWith(sLow) || accLow.endsWith(sLow)) {
      continue;
    }
    const accWords = acc.split(/\s+/);
    const sWords = s.split(/\s+/);
    const maxOverlap = Math.min(accWords.length, sWords.length);
    let overlap = 0;
    for (let k = maxOverlap; k >= 1; k -= 1) {
      const tail = accWords.slice(-k).join(" ").toLowerCase();
      const head = sWords.slice(0, k).join(" ").toLowerCase();
      if (tail === head) {
        overlap = k;
        break;
      }
    }
    acc = overlap > 0 ? [...accWords, ...sWords.slice(overlap)].join(" ") : `${acc} ${s}`;
  }
  return acc;
}

/** Append spoken text cleanly to an existing field value. */
export function appendTranscript(current: string, spoken: string): string {
  const clean = spoken.trim();
  if (!clean) return current;
  if (!current.trim()) return clean;
  const sep = /[\s\n]$/.test(current) ? "" : " ";
  return `${current}${sep}${clean}`;
}

export function VoiceMicButton({
  value,
  onChange,
  onTranscript,
  disabled = false,
  className = "",
  label = "Dictate with voice",
  iconSize = 16,
}: {
  value?: string;
  onChange?: (next: string) => void;
  onTranscript?: (text: string) => void;
  disabled?: boolean;
  className?: string;
  label?: string;
  iconSize?: number;
}) {
  const { lang } = usePrefs();
  const [supported, setSupported] = useState(false);
  const [listening, setListening] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");

  const btnRef = useRef<HTMLButtonElement | null>(null);
  const recRef = useRef<SpeechRecognitionLike | null>(null);
  const restartTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const wantListeningRef = useRef(false);
  const baseTextRef = useRef("");
  const lastFinalRef = useRef("");
  const emittedFinalCountRef = useRef(0);

  const valueRef = useRef(value);
  valueRef.current = value;
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  const onTranscriptRef = useRef(onTranscript);
  onTranscriptRef.current = onTranscript;
  const langRef = useRef(lang);
  langRef.current = lang;

  const stop = useCallback(() => {
    wantListeningRef.current = false;
    if (restartTimerRef.current) {
      clearTimeout(restartTimerRef.current);
      restartTimerRef.current = null;
    }
    try {
      recRef.current?.stop();
    } catch {
      // ignore
    }
    recRef.current = null;
    setListening(false);
  }, []);

  const startSession = useCallback(() => {
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor || !wantListeningRef.current) return;
    try {
      const rec = new Ctor();
      rec.lang = langRef.current === "sw" ? "sw-KE" : "en-KE";
      rec.continuous = true;
      rec.interimResults = true;
      lastFinalRef.current = "";
      emittedFinalCountRef.current = 0;

      rec.onresult = (event) => {
        const finals: string[] = [];
        const interims: string[] = [];
        for (let i = 0; i < event.results.length; i += 1) {
          const res = event.results[i];
          const text = res?.[0]?.transcript?.trim() ?? "";
          if (!res || !text) continue;
          if (res.isFinal) {
            finals.push(text);
          } else {
            interims.push(text);
          }
        }
        const finalJoined = mergeSpeechSegments(finals);
        const interimJoined = mergeSpeechSegments(interims);
        lastFinalRef.current = finalJoined;

        if (onChangeRef.current && valueRef.current !== undefined) {
          const combined = mergeSpeechSegments([finalJoined, interimJoined]);
          onChangeRef.current(appendTranscript(baseTextRef.current, combined));
        } else if (onTranscriptRef.current && finals.length > emittedFinalCountRef.current) {
          const delta = mergeSpeechSegments(finals.slice(emittedFinalCountRef.current));
          emittedFinalCountRef.current = finals.length;
          if (delta) onTranscriptRef.current(delta);
        }
      };

      rec.onerror = (event) => {
        if (FATAL_ERRORS.has(event.error)) {
          setErrorMsg(
            event.error === "audio-capture"
              ? "No microphone detected."
              : "Microphone permission denied.",
          );
          stop();
          return;
        }
        if (event.error !== "no-speech" && event.error !== "aborted") {
          setErrorMsg("Voice input unavailable.");
          stop();
        }
        // For "no-speech" / "aborted", let onend handle seamless restart if still listening.
      };

      rec.onend = () => {
        recRef.current = null;
        if (!wantListeningRef.current) {
          setListening(false);
          return;
        }
        // Commit finalized text from the ended session before restarting on silence/pause.
        if (onChangeRef.current && valueRef.current !== undefined && lastFinalRef.current) {
          baseTextRef.current = appendTranscript(baseTextRef.current, lastFinalRef.current);
          lastFinalRef.current = "";
        }
        restartTimerRef.current = setTimeout(() => {
          restartTimerRef.current = null;
          if (wantListeningRef.current) startSession();
        }, 120);
      };

      recRef.current = rec;
      rec.start();
      setListening(true);
    } catch {
      setErrorMsg("Could not start microphone.");
      stop();
    }
  }, [stop]);

  useEffect(() => {
    setSupported(Boolean(getSpeechRecognitionCtor()));
    return () => {
      wantListeningRef.current = false;
      if (restartTimerRef.current) {
        clearTimeout(restartTimerRef.current);
        restartTimerRef.current = null;
      }
      try {
        recRef.current?.abort();
      } catch {
        // ignore
      }
      recRef.current = null;
    };
  }, []);

  // Stop dictation automatically if the field/form becomes disabled (e.g. while sending).
  useEffect(() => {
    if (disabled && listening) stop();
  }, [disabled, listening, stop]);

  // Stop dictation automatically when the enclosing form is submitted.
  useEffect(() => {
    if (!listening) return;
    const form = btnRef.current?.closest("form");
    if (!form) return;
    const handleSubmit = () => stop();
    form.addEventListener("submit", handleSubmit);
    return () => form.removeEventListener("submit", handleSubmit);
  }, [listening, stop]);

  if (!supported) return null;

  function toggle() {
    if (disabled) return;
    setErrorMsg("");
    if (wantListeningRef.current || listening) {
      stop();
      return;
    }
    baseTextRef.current = valueRef.current ?? "";
    wantListeningRef.current = true;
    startSession();
  }

  return (
    <button
      ref={btnRef}
      type="button"
      className={`voice-mic-btn${listening ? " listening" : ""}${className ? ` ${className}` : ""}`}
      disabled={disabled}
      aria-pressed={listening}
      aria-label={listening ? "Stop voice dictation" : label}
      title={errorMsg || (listening ? "Listening… click to stop" : "Voice to text")}
      onClick={toggle}
    >
      {listening ? <MicOff size={iconSize} /> : <Mic size={iconSize} />}
    </button>
  );
}
