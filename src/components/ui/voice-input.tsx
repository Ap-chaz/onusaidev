import { useEffect, useRef, useState } from "react";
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

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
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
  onTranscript,
  disabled = false,
  className = "",
  label = "Dictate with voice",
  iconSize = 16,
}: {
  onTranscript: (text: string) => void;
  disabled?: boolean;
  className?: string;
  label?: string;
  iconSize?: number;
}) {
  const { lang } = usePrefs();
  const [supported, setSupported] = useState(false);
  const [listening, setListening] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const recRef = useRef<SpeechRecognitionLike | null>(null);
  const onTranscriptRef = useRef(onTranscript);
  onTranscriptRef.current = onTranscript;

  useEffect(() => {
    setSupported(Boolean(getSpeechRecognitionCtor()));
    return () => {
      try {
        recRef.current?.abort();
      } catch {
        // ignore
      }
      recRef.current = null;
    };
  }, []);

  if (!supported) return null;

  function stop() {
    try {
      recRef.current?.stop();
    } catch {
      // ignore
    }
    recRef.current = null;
    setListening(false);
  }

  function toggle() {
    if (disabled) return;
    setErrorMsg("");
    if (listening) {
      stop();
      return;
    }
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) return;
    try {
      const rec = new Ctor();
      rec.lang = lang === "sw" ? "sw-KE" : "en-KE";
      rec.continuous = true;
      rec.interimResults = false;
      rec.onresult = (event) => {
        const parts: string[] = [];
        for (let i = event.resultIndex; i < event.results.length; i += 1) {
          const res = event.results[i];
          if (res?.isFinal && res[0]?.transcript) {
            parts.push(res[0].transcript.trim());
          }
        }
        const joined = parts.filter(Boolean).join(" ");
        if (joined) onTranscriptRef.current(joined);
      };
      rec.onerror = (event) => {
        if (event.error === "not-allowed" || event.error === "service-not-allowed") {
          setErrorMsg("Microphone permission denied.");
        } else if (event.error !== "no-speech" && event.error !== "aborted") {
          setErrorMsg("Voice input unavailable.");
        }
        setListening(false);
        recRef.current = null;
      };
      rec.onend = () => {
        setListening(false);
        recRef.current = null;
      };
      recRef.current = rec;
      rec.start();
      setListening(true);
    } catch {
      setErrorMsg("Could not start microphone.");
      setListening(false);
      recRef.current = null;
    }
  }

  return (
    <button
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
