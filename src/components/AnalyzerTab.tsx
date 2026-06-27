import React, { useState } from 'react';
import { Search, Info, HelpCircle, Activity, Disc, Zap, ListFilter, RefreshCw } from 'lucide-react';
import { estimateBpm, estimateKey, getCompatibleKeys } from '../utils/audio';

interface AnalyzerTabProps {
  audioContextRef: React.MutableRefObject<AudioContext | null>;
}

export default function AnalyzerTab({ audioContextRef }: AnalyzerTabProps) {
  const [file, setFile] = useState<File | null>(null);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [report, setReport] = useState<{
    filename: string;
    bpm: number;
    key: string;
    camelot: string;
    compatible: Array<{ key: string; camelot: string; relation: string }>;
  } | null>(null);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      setFile(e.target.files[0]);
    }
  };

  const handleAnalyze = async () => {
    if (!file) return;
    setIsAnalyzing(true);

    if (!audioContextRef.current) {
      audioContextRef.current = new (window.AudioContext || (window as any).webkitAudioContext)();
    }
    const ctx = audioContextRef.current;

    try {
      // Small artificial timeout to show processing animation (feels like offline analyze)
      await new Promise(resolve => setTimeout(resolve, 1000));

      const arrayBuffer = await file.arrayBuffer();
      const buffer = await ctx.decodeAudioData(arrayBuffer);
      
      const bpm = estimateBpm(buffer);
      const keyInfo = estimateKey(buffer, file.name);
      const compatible = getCompatibleKeys(keyInfo.camelot);

      setReport({
        filename: file.name,
        bpm,
        key: keyInfo.key,
        camelot: keyInfo.camelot,
        compatible
      });
      setIsAnalyzing(false);
    } catch (err) {
      alert("Error analyzing file: " + err);
      setIsAnalyzing(false);
    }
  };

  return (
    <div className="space-y-6" id="analyzer-tab-wrapper">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        
        {/* Input Column */}
        <div className="lg:col-span-5 bg-[#121417] border border-white/10 rounded-xl p-5 text-white shadow-xl flex flex-col justify-between">
          <div className="space-y-4">
            <h3 className="text-lg font-bold text-orange-500 flex items-center gap-2">
              <Activity className="w-5 h-5" /> Track Metadata Analyzer
            </h3>
            <p className="text-xs text-slate-400">
              Upload any track. Our high-fidelity analyzer computes tempo peaks, musical key signature centers, and provides standard Camelot wheel relative mix mappings.
            </p>

            <div className="border-2 border-dashed border-white/10 hover:border-orange-500 rounded-lg p-6 text-center cursor-pointer transition-colors relative bg-black/20">
              <input
                type="file"
                accept="audio/*"
                onChange={handleFileChange}
                className="absolute inset-0 opacity-0 cursor-pointer"
              />
              <Disc className="w-10 h-10 mx-auto text-slate-500 mb-2 animate-pulse" />
              <span className="block text-sm font-semibold truncate text-slate-300">
                {file ? file.name : "Select audio track"}
              </span>
              <span className="block text-xs text-slate-500 mt-1">WAV, MP3 or M4A formats</span>
            </div>

            <button
              onClick={handleAnalyze}
              disabled={!file || isAnalyzing}
              id="start-analysis-btn"
              className="w-full bg-orange-500 hover:bg-orange-600 disabled:bg-white/5 disabled:text-slate-600 text-black font-extrabold py-3.5 px-4 rounded-lg flex items-center justify-center gap-2 transition-colors cursor-pointer shadow-md shadow-orange-500/10"
            >
              {isAnalyzing ? (
                <>
                  <RefreshCw className="w-5 h-5 animate-spin" />
                  Running Spectral DSP Analysis...
                </>
              ) : (
                <>
                  <Search className="w-5 h-5" />
                  Analyze Track Properties
                </>
              )}
            </button>
          </div>

          <div className="bg-[#181A1F] p-4 border border-white/5 rounded-xl flex items-start gap-3 mt-6">
            <Info className="w-5 h-5 text-orange-500 shrink-0 mt-0.5" />
            <div className="text-xs text-slate-400 leading-relaxed">
              <span className="font-bold text-slate-300 block mb-0.5 font-mono uppercase tracking-wide">Harmonic DJ Mixing Rule:</span>
              Keep tracks within **+/- 1 Camelot step** (e.g. 9A transition to 8A, 10A, or 9B) to maintain key alignment, ensuring pitch matching with zero dissonance.
            </div>
          </div>
        </div>

        {/* Results Column */}
        <div className="lg:col-span-7 bg-[#121417] border border-white/10 rounded-xl p-5 text-white shadow-xl flex flex-col justify-between">
          <div>
            <h3 className="text-lg font-bold text-slate-200 mb-4 flex items-center gap-2">
              <ListFilter className="w-5 h-5 text-orange-500" /> Track Analysis & Harmonic Pairings
            </h3>

            {report ? (
              <div className="space-y-5">
                <div className="bg-[#181A1F] border border-white/5 p-4 rounded-xl">
                  <span className="block text-[10px] text-slate-500 font-bold uppercase tracking-wider mb-2 font-mono">Track analyzed:</span>
                  <span className="block text-sm font-bold truncate text-orange-500">{report.filename}</span>
                  
                  <div className="grid grid-cols-2 gap-4 mt-4">
                    <div className="bg-black/20 p-3 rounded-lg border border-white/5">
                      <span className="text-[10px] uppercase font-bold text-slate-500 block font-mono">Calculated BPM</span>
                      <span className="text-3xl font-black font-mono text-slate-200 mt-1 block">{report.bpm}</span>
                    </div>

                    <div className="bg-black/20 p-3 rounded-lg border border-white/5">
                      <span className="text-[10px] uppercase font-bold text-slate-500 block font-mono">Detected Scale</span>
                      <span className="text-2xl font-bold text-orange-400 mt-1 block">{report.key}</span>
                      <span className="text-xs text-slate-400 font-mono block mt-0.5">Camelot Code: {report.camelot}</span>
                    </div>
                  </div>
                </div>

                <div className="space-y-3">
                  <span className="text-xs font-bold uppercase text-slate-400 tracking-wider block font-mono">
                    🤝 Harmonically Compatible Transitions:
                  </span>
                  
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                    {report.compatible.map((item, idx) => (
                      <div key={idx} className="bg-[#181A1F] border border-white/5 p-3.5 rounded-xl text-center flex flex-col justify-between space-y-2">
                        <div>
                          <span className="block text-[10px] text-slate-500 uppercase tracking-wide font-bold font-mono">
                            {item.relation}
                          </span>
                          <span className="block text-base font-bold text-slate-200 mt-1">
                            {item.key}
                          </span>
                        </div>
                        <span className="inline-block bg-orange-500/10 border border-orange-500/20 text-orange-500 font-mono text-sm px-2.5 py-1 rounded-md font-bold mt-2 self-center">
                          {item.camelot}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            ) : (
              <div className="border border-dashed border-white/10 p-12 text-center rounded-xl bg-black/20 flex flex-col items-center justify-center space-y-3 my-auto">
                <Disc className="w-12 h-12 text-slate-700 animate-pulse" />
                <span className="text-sm text-slate-500">
                  No track analyzed yet. Import an audio file in the left panel and click Analyze to view results.
                </span>
              </div>
            )}
          </div>

          <div className="mt-6 pt-4 border-t border-white/10">
            <div className="flex items-center gap-2 text-xs text-slate-500">
              <Zap className="w-4 h-4 text-orange-500 shrink-0" />
              <span>Camelot relative codes map perfect horizontal, vertical, or diagonal step mixing on the DJ wheel.</span>
            </div>
          </div>
        </div>

      </div>
    </div>
  );
}
