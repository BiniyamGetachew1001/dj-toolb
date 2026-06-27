import { useState, useRef } from 'react';
import { Play, Activity, Sliders, Scissors, Music, Download, Settings, FileText, Code } from 'lucide-react';
import SeparatorTab from './components/SeparatorTab';
import EffectsTab from './components/EffectsTab';
import MixerTab from './components/MixerTab';
import AnalyzerTab from './components/AnalyzerTab';
import ExportTab from './components/ExportTab';

type TabId = 'separator' | 'effects' | 'mixer' | 'analyzer' | 'export';

export default function App() {
  const [activeTab, setActiveTab] = useState<TabId>('separator');
  const audioContextRef = useRef<AudioContext | null>(null);

  // Shared state for separated stems
  const [vocalsBuffer, setVocalsBuffer] = useState<AudioBuffer | null>(null);
  const [drumsBuffer, setDrumsBuffer] = useState<AudioBuffer | null>(null);
  const [bassBuffer, setBassBuffer] = useState<AudioBuffer | null>(null);
  const [melodyBuffer, setMelodyBuffer] = useState<AudioBuffer | null>(null);

  return (
    <div className="min-h-screen bg-[#0C0D0F] font-sans antialiased text-slate-100 flex flex-col justify-between" id="app-root-container">
      
      {/* HEADER SECTION */}
      <header className="bg-[#121417] border-b border-white/10 py-4 px-6 shadow-md" id="master-header">
        <div className="max-w-7xl mx-auto flex flex-col md:flex-row items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="bg-orange-500 text-black p-2.5 rounded-lg font-black shadow-lg shadow-orange-500/20">
              <Sliders className="w-5 h-5 animate-pulse" />
            </div>
            <div>
              <h1 className="text-xl font-bold text-orange-500 tracking-tight uppercase flex items-center gap-2">
                <span>VORTEX DJ STUDIO & REMIXER</span>
                <span className="hidden md:inline px-1.5 py-0.5 bg-orange-500/10 border border-orange-500/20 rounded text-[10px] font-mono uppercase tracking-widest text-orange-400">v2.4.0 LOCAL ENGINE</span>
              </h1>
              <p className="text-xs text-slate-400 font-medium">
                Professional Local Demucs Separator, Auto-Mixer, & Effects Workstation
              </p>
            </div>
          </div>

          {/* Quick instructions to run locally */}
          <div className="bg-[#181A1F] border border-white/5 px-4 py-2.5 rounded-xl text-xs flex items-center gap-2.5 max-w-md">
            <Code className="w-5 h-5 text-orange-500 shrink-0" />
            <div className="text-slate-400">
              <span className="font-bold text-slate-200">How to run locally:</span> Export this project as a ZIP or to GitHub, then run <code className="bg-black/40 px-1.5 py-0.5 rounded text-orange-400 font-mono text-[10px]">python Dj/app.py</code> in your console!
            </div>
          </div>
        </div>
      </header>

      {/* NAVIGATION TABS BAR */}
      <nav className="bg-[#121417]/90 border-b border-white/10 py-3 px-6 shadow-sm sticky top-0 z-50 backdrop-blur-md" id="master-nav-tabs">
        <div className="max-w-7xl mx-auto flex flex-wrap gap-2">
          
          <button
            onClick={() => setActiveTab('separator')}
            id="nav-tab-separator"
            className={`flex items-center gap-2 py-2.5 px-4 rounded-lg text-xs font-bold uppercase border transition-all cursor-pointer ${
              activeTab === 'separator'
                ? 'bg-orange-500 text-black border-orange-500 shadow-md shadow-orange-500/25'
                : 'text-slate-400 hover:text-slate-200 hover:bg-white/5 border-transparent'
            }`}
          >
            <Scissors className="w-4 h-4" /> 1. Separator & Swapper
          </button>

          <button
            onClick={() => setActiveTab('effects')}
            id="nav-tab-effects"
            className={`flex items-center gap-2 py-2.5 px-4 rounded-lg text-xs font-bold uppercase border transition-all cursor-pointer ${
              activeTab === 'effects'
                ? 'bg-orange-500 text-black border-orange-500 shadow-md shadow-orange-500/25'
                : 'text-slate-400 hover:text-slate-200 hover:bg-white/5 border-transparent'
            }`}
          >
            <Sliders className="w-4 h-4" /> 2. FX & Loop Slicer
          </button>

          <button
            onClick={() => setActiveTab('mixer')}
            id="nav-tab-mixer"
            className={`flex items-center gap-2 py-2.5 px-4 rounded-lg text-xs font-bold uppercase border transition-all cursor-pointer ${
              activeTab === 'mixer'
                ? 'bg-orange-500 text-black border-orange-500 shadow-md shadow-orange-500/25'
                : 'text-slate-400 hover:text-slate-200 hover:bg-white/5 border-transparent'
            }`}
          >
            <Music className="w-4 h-4" /> 3. Deck Mixer & Sync
          </button>

          <button
            onClick={() => setActiveTab('analyzer')}
            id="nav-tab-analyzer"
            className={`flex items-center gap-2 py-2.5 px-4 rounded-lg text-xs font-bold uppercase border transition-all cursor-pointer ${
              activeTab === 'analyzer'
                ? 'bg-orange-500 text-black border-orange-500 shadow-md shadow-orange-500/25'
                : 'text-slate-400 hover:text-slate-200 hover:bg-white/5 border-transparent'
            }`}
          >
            <Activity className="w-4 h-4" /> 4. Audio Analyzer
          </button>

          <button
            onClick={() => setActiveTab('export')}
            id="nav-tab-export"
            className={`flex items-center gap-2 py-2.5 px-4 rounded-lg text-xs font-bold uppercase border transition-all cursor-pointer ${
              activeTab === 'export'
                ? 'bg-orange-500 text-black border-orange-500 shadow-md shadow-orange-500/25'
                : 'text-slate-400 hover:text-slate-200 hover:bg-white/5 border-transparent'
            }`}
          >
            <Download className="w-4 h-4" /> 5. Export Master
          </button>

        </div>
      </nav>

      {/* WORKSPACE AREA */}
      <main className="flex-grow max-w-7xl w-full mx-auto p-6" id="master-main-workspace">
        
        {activeTab === 'separator' && (
          <SeparatorTab
            audioContextRef={audioContextRef}
            vocalsBuffer={vocalsBuffer}
            setVocalsBuffer={setVocalsBuffer}
            drumsBuffer={drumsBuffer}
            setDrumsBuffer={setDrumsBuffer}
            bassBuffer={bassBuffer}
            setBassBuffer={setBassBuffer}
            melodyBuffer={melodyBuffer}
            setMelodyBuffer={setMelodyBuffer}
          />
        )}

        {activeTab === 'effects' && (
          <EffectsTab
            audioContextRef={audioContextRef}
            vocalsBuffer={vocalsBuffer}
            drumsBuffer={drumsBuffer}
            bassBuffer={bassBuffer}
            melodyBuffer={melodyBuffer}
          />
        )}

        {activeTab === 'mixer' && (
          <MixerTab audioContextRef={audioContextRef} />
        )}

        {activeTab === 'analyzer' && (
          <AnalyzerTab audioContextRef={audioContextRef} />
        )}

        {activeTab === 'export' && (
          <ExportTab
            vocalsBuffer={vocalsBuffer}
            drumsBuffer={drumsBuffer}
            bassBuffer={bassBuffer}
            melodyBuffer={melodyBuffer}
          />
        )}

      </main>

      {/* FOOTER SECTION */}
      <footer className="bg-[#121417] border-t border-white/10 py-5 px-6 text-center text-slate-500 text-xs" id="master-footer">
        <div className="max-w-7xl mx-auto flex flex-col md:flex-row items-center justify-between gap-3">
          <p>
            © 2026 Pro Vortex DJ Workstation. High-Fidelity Audio DSP Engine running via Web Audio API.
          </p>
          <div className="flex gap-4">
            <span className="text-slate-400 font-mono text-[10px] uppercase tracking-wider">Gradio UI Companion ready</span>
            <span className="text-orange-500 font-mono">•</span>
            <span className="text-slate-400 font-mono text-[10px] uppercase tracking-wider">Demucs separation code persistent</span>
          </div>
        </div>
      </footer>

    </div>
  );
}
