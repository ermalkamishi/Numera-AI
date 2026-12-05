"use client";

import { useEffect, useRef, useState } from "react";
import { Mic, Square } from "lucide-react";

// Minimal typing for the Web Speech API (not in TS DOM lib everywhere).
type SpeechRec = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  start(): void;
  stop(): void;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null;
};

function createRecognition(lang: string): SpeechRec | null {
  const w = window as unknown as { SpeechRecognition?: new () => SpeechRec; webkitSpeechRecognition?: new () => SpeechRec };
  const Ctor = w.SpeechRecognition ?? w.webkitSpeechRecognition;
  if (!Ctor) return null;
  const r = new Ctor();
  r.lang = lang;
  r.continuous = true;
  r.interimResults = true;
  return r;
}

export function VoiceRecorder({ onDone }: { onDone: (audio: Blob, transcript: string) => void }) {
  const [recording, setRecording] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [transcript, setTranscript] = useState("");
  const [lang, setLang] = useState("en-US");
  const [error, setError] = useState<string | null>(null);
  const recorder = useRef<MediaRecorder | null>(null);
  const recognition = useRef<SpeechRec | null>(null);
  const transcriptRef = useRef("");

  useEffect(() => {
    if (!recording) return;
    const id = setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => clearInterval(id);
  }, [recording]);

  async function start() {
    setError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const chunks: Blob[] = [];
      const rec = new MediaRecorder(stream);
      rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
      rec.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        onDone(new Blob(chunks, { type: rec.mimeType || "audio/webm" }), transcriptRef.current.trim());
      };
      rec.start();
      recorder.current = rec;

      const sr = createRecognition(lang);
      if (sr) {
        sr.onresult = (e) => {
          const text = Array.from(e.results)
            .map((r) => r[0].transcript)
            .join(" ");
          transcriptRef.current = text;
          setTranscript(text);
        };
        sr.start();
        recognition.current = sr;
      }
      setTranscript("");
      transcriptRef.current = "";
      setSeconds(0);
      setRecording(true);
    } catch {
      setError("Microphone access was blocked. Allow it in the browser and try again.");
    }
  }

  function stop() {
    recognition.current?.stop();
    recorder.current?.stop();
    setRecording(false);
  }

  const mm = String(Math.floor(seconds / 60)).padStart(2, "0");
  const ss = String(seconds % 60).padStart(2, "0");

  return (
    <div className="flex flex-col items-center gap-5 py-8 text-center">
      <button
        type="button"
        onClick={recording ? stop : start}
        className={`relative grid size-20 place-items-center rounded-full text-white transition-colors ${
          recording ? "bg-red-500 hover:bg-red-600" : "bg-brand-600 hover:bg-brand-700"
        }`}
        aria-label={recording ? "Stop recording" : "Start recording"}
      >
        {recording && <span className="absolute inset-0 animate-ping rounded-full bg-red-400 opacity-40" />}
        {recording ? <Square className="relative size-7" /> : <Mic className="size-8" />}
      </button>

      <div>
        <p className="font-medium text-gray-900">{recording ? `Recording… ${mm}:${ss}` : "Click and speak your invoice"}</p>
        <p className="mt-1 text-sm text-gray-500">
          Say the customer, items, quantities and prices, e.g. “Invoice Partner &amp; Co, ten kilos of mango and five kilos of kiwi…”
        </p>
      </div>

      {!recording && (
        <label className="flex items-center gap-2 text-sm text-gray-600">
          Language
          <select className="input w-auto py-1.5" value={lang} onChange={(e) => setLang(e.target.value)}>
            <option value="en-US">English</option>
            <option value="mk-MK">Македонски</option>
            <option value="sq-AL">Shqip</option>
          </select>
        </label>
      )}

      {transcript && (
        <p className="max-w-2xl rounded-lg bg-gray-50 px-4 py-3 text-left text-sm italic text-gray-700">“{transcript}”</p>
      )}
      {error && <p className="text-sm text-red-600">{error}</p>}
    </div>
  );
}
