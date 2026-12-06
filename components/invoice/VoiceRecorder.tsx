"use client";

import { useEffect, useRef, useState } from "react";
import { Mic, Square } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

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

export function VoiceRecorder({
  onDone,
  title = "Click and speak your invoice",
  hint = "Say the customer, items, quantities and prices, e.g. “Invoice Partner & Co, ten kilos of mango and five kilos of kiwi…”",
}: {
  onDone: (audio: Blob, transcript: string) => void;
  title?: string;
  hint?: string;
}) {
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
      <Button
        type="button"
        onClick={recording ? stop : start}
        className={cn(
          "relative size-20 rounded-full [&_svg:not([class*='size-'])]:size-8",
          recording ? "bg-red-500 hover:bg-red-600" : "",
        )}
        aria-label={recording ? "Stop recording" : "Start recording"}
      >
        {recording && <span className="absolute inset-0 animate-ping rounded-full bg-red-400 opacity-40" />}
        {recording ? <Square className="relative size-7" /> : <Mic />}
      </Button>

      <div>
        <p className="font-medium text-foreground">{recording ? `Recording… ${mm}:${ss}` : title}</p>
        <p className="mt-1 text-sm text-muted-foreground">{hint}</p>
      </div>

      {!recording && (
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          Language
          <Select value={lang} onValueChange={setLang}>
            <SelectTrigger className="w-36">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="en-US">English</SelectItem>
              <SelectItem value="mk-MK">Македонски</SelectItem>
              <SelectItem value="sq-AL">Shqip</SelectItem>
            </SelectContent>
          </Select>
        </div>
      )}

      {transcript && (
        <blockquote className="max-w-2xl rounded-lg border-l-2 border-primary bg-muted px-4 py-3 text-left text-sm italic text-foreground">“{transcript}”</blockquote>
      )}
      {error && <p className="text-sm text-destructive">{error}</p>}
    </div>
  );
}
