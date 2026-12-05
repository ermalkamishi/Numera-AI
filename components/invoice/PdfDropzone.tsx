"use client";

import { useRef, useState } from "react";
import { UploadCloud } from "lucide-react";

export function PdfDropzone({ onFile }: { onFile: (file: File) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function take(file?: File) {
    if (!file) return;
    if (file.type !== "application/pdf" && !file.name.toLowerCase().endsWith(".pdf")) {
      setError("Please choose a PDF file.");
      return;
    }
    setError(null);
    onFile(file);
  }

  return (
    <div>
      <button
        type="button"
        onClick={() => input.current?.click()}
        onDragOver={(e) => {
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setOver(false);
          take(e.dataTransfer.files[0]);
        }}
        className={`flex w-full flex-col items-center gap-3 rounded-xl border-2 border-dashed px-6 py-14 text-center transition-colors ${
          over ? "border-brand-500 bg-brand-50" : "border-gray-300 hover:border-brand-200 hover:bg-gray-50"
        }`}
      >
        <span className="grid size-12 place-items-center rounded-xl bg-brand-50 text-brand-600">
          <UploadCloud className="size-6" />
        </span>
        <span className="font-medium text-gray-900">Drop an invoice, order or offer PDF here</span>
        <span className="text-sm text-gray-500">or click to choose a file · max 15 MB</span>
      </button>
      <input
        ref={input}
        type="file"
        accept="application/pdf,.pdf"
        className="hidden"
        onChange={(e) => {
          take(e.target.files?.[0]);
          e.target.value = "";
        }}
      />
      {error && <p className="mt-2 text-sm text-red-600">{error}</p>}
    </div>
  );
}
