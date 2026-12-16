import { Check, Code2, Copy, Download, X } from 'lucide-react';
import { useState } from 'react';
import { UNITY_SCRIPT_FILES } from '../unity/unityScripts.ts';

interface UnityExportModalProps {
  onClose: () => void;
}

export function UnityExportModal({ onClose }: UnityExportModalProps) {
  const [selectedIdx, setSelectedIdx] = useState(0);
  const [copied, setCopied] = useState(false);

  const activeFile = UNITY_SCRIPT_FILES[selectedIdx];

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(activeFile.code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      // Clipboard fallback ignored
    }
  };

  const handleDownloadSingle = () => {
    const blob = new Blob([activeFile.code], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = activeFile.filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleDownloadAllBundle = () => {
    const combined = UNITY_SCRIPT_FILES.map(
      (f) =>
        `// ============================================================================\n` +
        `// FILE: ${f.folder}/${f.filename}\n` +
        `// ${f.summary}\n` +
        `// ============================================================================\n\n` +
        f.code
    ).join('\n\n\n');

    const blob = new Blob([combined], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'RoyalLudo3D_Unity_NGO_Scripts.txt';
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
      <div className="w-full max-w-5xl h-[82vh] bg-[#181B20] border border-white/12 rounded-xl flex flex-col overflow-hidden shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-white/10">
          <div className="flex items-center gap-3 min-w-0">
            <Code2 className="w-5 h-5 text-amber-400 shrink-0" />
            <div className="min-w-0">
              <h2 className="font-display text-base font-semibold text-stone-100 truncate">
                Unity (C#) Android & Netcode for GameObjects Source
              </h2>
              <p className="text-xs text-stone-400 truncate">
                Host-authoritative NGO · UDP LAN Discovery · Persistent Token Colour Rejoin
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleDownloadAllBundle}
              className="px-3 py-1.5 text-xs font-medium bg-amber-500 text-stone-950 rounded-lg hover:bg-amber-400 transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Download All Scripts
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close Unity source viewer"
              className="p-2 text-stone-400 hover:text-stone-100 rounded-lg hover:bg-white/5 transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 min-h-0 grid grid-cols-1 md:grid-cols-[260px_1fr]">
          {/* Sidebar File List */}
          <div className="border-b md:border-b-0 md:border-r border-white/10 bg-[#14171B] overflow-y-auto modal-scroll p-2.5 space-y-1">
            {UNITY_SCRIPT_FILES.map((file, idx) => {
              const active = idx === selectedIdx;
              return (
                <button
                  key={file.filename}
                  type="button"
                  onClick={() => setSelectedIdx(idx)}
                  className={`w-full text-left px-3 py-2.5 rounded-lg transition-colors cursor-pointer ${
                    active
                      ? 'bg-white/10 text-stone-100'
                      : 'text-stone-400 hover:text-stone-200 hover:bg-white/5'
                  }`}
                >
                  <div className="text-xs font-mono-num font-medium truncate">
                    {file.filename}
                  </div>
                  <div className="text-[11px] text-stone-500 truncate mt-0.5">
                    {file.folder}
                  </div>
                </button>
              );
            })}
          </div>

          {/* Code Viewer */}
          <div className="flex flex-col min-h-0 bg-[#111317]">
            <div className="flex items-center justify-between gap-4 px-4 py-2.5 border-b border-white/10 bg-[#16191E]">
              <div className="min-w-0">
                <div className="text-xs font-mono-num text-stone-200 truncate">
                  {activeFile.folder}/{activeFile.filename}
                </div>
                <div className="text-xs text-stone-400 truncate">
                  {activeFile.summary}
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={handleCopy}
                  className="px-3 py-1.5 text-xs font-medium text-stone-200 bg-white/8 hover:bg-white/14 rounded-md transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {copied ? (
                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  {copied ? 'Copied' : 'Copy'}
                </button>
                <button
                  type="button"
                  onClick={handleDownloadSingle}
                  className="px-3 py-1.5 text-xs font-medium text-stone-200 bg-white/8 hover:bg-white/14 rounded-md transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  Save File
                </button>
              </div>
            </div>
            <pre className="flex-1 overflow-auto modal-scroll p-4 text-xs leading-relaxed font-mono-num text-stone-200 select-text">
              <code>{activeFile.code}</code>
            </pre>
          </div>
        </div>
      </div>
    </div>
  );
}
