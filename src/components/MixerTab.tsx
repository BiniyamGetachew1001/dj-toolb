import React, { useState, useRef, useEffect } from 'react';
import { Play, Pause, RefreshCw, Upload, Music, AlertCircle, Shuffle, Volume2 } from 'lucide-react';
import { TrackData } from '../types';
import { estimateBpm, estimateKey } from '../utils/audio';

interface MixerTabProps {
  audioContextRef: React.MutableRefObject<AudioContext | null>;
}

export default function MixerTab({ audioContextRef }: MixerTabProps) {
  const [deckA, setDeckA] = useState<TrackData>({
    id: 'A', name: 'Deck A (Empty)', file: null, buffer: null, bpm: 120, originalBpm: 120, key: '-', camelot: '-', playing: false, volume: 1.0, pitchShift: 0
  });

  const [deckB, setDeckB] = useState<TrackData>({
    id: 'B', name: 'Deck B (Empty)', file: null, buffer: null, bpm: 128, originalBpm: 128, key: '-', camelot: '-', playing: false, volume: 1.0, pitchShift: 0
  });

  const [crossfade, setCrossfade] = useState(0.5); // 0 (Deck A) to 1 (Deck B)
  const [isPlayingBoth, setIsPlayingBoth] = useState(false);
  const [targetBpm, setTargetBpm] = useState<number | ''>('');

  const sourceARef = useRef<AudioBufferSourceNode | null>(null);
  const sourceBRef = useRef<AudioBufferSourceNode | null>(null);
  const gainARef = useRef<GainNode | null>(null);
  const gainBRef = useRef<GainNode | null>(null);

  const [isLoadingA, setIsLoadingA] = useState(false);
  const [isLoadingB, setIsLoadingB] = useState(false);

  useEffect(() => {
    return () => {
      stopBoth();
    };
  }, []);

  const handleFileUpload = async (deckId: 'A' | 'B', file: File) => {
    if (deckId === 'A') setIsLoadingA(true);
    else setIsLoadingB(true);

    if (!audioContextRef.current) {
      audioContextRef.current = new (window.AudioContext || (window as any).webkitAudioContext)();
    }
    const ctx = audioContextRef.current;

    try {
      const arrayBuffer = await file.arrayBuffer();
      const buffer = await ctx.decodeAudioData(arrayBuffer);
      const bpm = estimateBpm(buffer);
      const keyInfo = estimateKey(buffer, file.name);

      const track: TrackData = {
        id: deckId,
        name: file.name,
        file,
        buffer,
        bpm,
        originalBpm: bpm,
        key: keyInfo.key,
        camelot: keyInfo.camelot,
        playing: false,
        volume: 1.0,
        pitchShift: 0
      };

      if (deckId === 'A') {
        setDeckA(track);
        setIsLoadingA(false);
      } else {
        setDeckB(track);
        setIsLoadingB(false);
      }
    } catch (err) {
      alert("Error loading track: " + err);
      if (deckId === 'A') setIsLoadingA(false);
      else setIsLoadingB(false);
    }
  };

  const syncDeckBToA = () => {
    if (!deckA.buffer || !deckB.buffer) {
      alert("Please load tracks onto both Deck A and Deck B to sync.");
      return;
    }
    // Set target BPM to match Deck A
    setDeckB(prev => ({
      ...prev,
      bpm: deckA.bpm
    }));
    setTargetBpm(deckA.bpm);
    
    // If playing, update playback rate dynamically
    if (isPlayingBoth && audioContextRef.current) {
      const rate = deckA.bpm / deckB.originalBpm;
      if (sourceBRef.current) {
        sourceBRef.current.playbackRate.setValueAtTime(rate, audioContextRef.current.currentTime);
      }
    }
  };

  const syncDeckAToB = () => {
    if (!deckA.buffer || !deckB.buffer) {
      alert("Please load tracks onto both Deck A and Deck B to sync.");
      return;
    }
    setDeckA(prev => ({
      ...prev,
      bpm: deckB.bpm
    }));
    setTargetBpm(deckB.bpm);

    if (isPlayingBoth && audioContextRef.current) {
      const rate = deckB.bpm / deckA.originalBpm;
      if (sourceARef.current) {
        sourceARef.current.playbackRate.setValueAtTime(rate, audioContextRef.current.currentTime);
      }
    }
  };

  const handlePlayBoth = async () => {
    if (!deckA.buffer || !deckB.buffer) {
      alert("Please load tracks onto both Deck A and Deck B first.");
      return;
    }

    if (isPlayingBoth) {
      stopBoth();
      return;
    }

    const ctx = audioContextRef.current;
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      await ctx.resume();
    }

    const startTime = ctx.currentTime + 0.1; // Small buffer for absolute alignment/sync start

    // --- Deck A Node setup ---
    const sourceA = ctx.createBufferSource();
    sourceA.buffer = deckA.buffer;
    sourceA.loop = true;

    const gainA = ctx.createGain();
    // Constant power formula: volume * Math.cos(crossfade * PI / 2)
    const factorA = Math.cos(crossfade * Math.PI / 2);
    gainA.gain.setValueAtTime(deckA.volume * factorA, ctx.currentTime);

    // Apply speed stretch rate
    const rateA = deckA.bpm / deckA.originalBpm;
    sourceA.playbackRate.setValueAtTime(rateA, ctx.currentTime);

    sourceA.connect(gainA);
    gainA.connect(ctx.destination);

    // --- Deck B Node setup ---
    const sourceB = ctx.createBufferSource();
    sourceB.buffer = deckB.buffer;
    sourceB.loop = true;

    const gainB = ctx.createGain();
    const factorB = Math.sin(crossfade * Math.PI / 2);
    gainB.gain.setValueAtTime(deckB.volume * factorB, ctx.currentTime);

    // Apply speed stretch rate
    const rateB = deckB.bpm / deckB.originalBpm;
    sourceB.playbackRate.setValueAtTime(rateB, ctx.currentTime);

    sourceB.connect(gainB);
    gainB.connect(ctx.destination);

    // Start both at exact same instant
    sourceA.start(startTime);
    sourceB.start(startTime);

    sourceARef.current = sourceA;
    sourceBRef.current = sourceB;
    gainARef.current = gainA;
    gainBRef.current = gainB;

    setIsPlayingBoth(true);
  };

  const stopBoth = () => {
    if (sourceARef.current) {
      try { sourceARef.current.stop(); } catch (err) {}
      sourceARef.current = null;
    }
    if (sourceBRef.current) {
      try { sourceBRef.current.stop(); } catch (err) {}
      sourceBRef.current = null;
    }
    gainARef.current = null;
    gainBRef.current = null;
    setIsPlayingBoth(false);
  };

  // Dynamically update crossfader volume blending
  useEffect(() => {
    if (gainARef.current && gainBRef.current && audioContextRef.current) {
      const ctx = audioContextRef.current;
      const factorA = Math.cos(crossfade * Math.PI / 2);
      const factorB = Math.sin(crossfade * Math.PI / 2);
      
      gainARef.current.gain.setValueAtTime(deckA.volume * factorA, ctx.currentTime);
      gainBRef.current.gain.setValueAtTime(deckB.volume * factorB, ctx.currentTime);
    }
  }, [crossfade, deckA.volume, deckB.volume]);

  // Dynamically update BPM changes
  const handleBpmSliderChange = (deckId: 'A' | 'B', val: number) => {
    if (deckId === 'A') {
      setDeckA(prev => ({ ...prev, bpm: val }));
      if (isPlayingBoth && sourceARef.current && audioContextRef.current) {
        const rate = val / deckA.originalBpm;
        sourceARef.current.playbackRate.setValueAtTime(rate, audioContextRef.current.currentTime);
      }
    } else {
      setDeckB(prev => ({ ...prev, bpm: val }));
      if (isPlayingBoth && sourceBRef.current && audioContextRef.current) {
        const rate = val / deckB.originalBpm;
        sourceBRef.current.playbackRate.setValueAtTime(rate, audioContextRef.current.currentTime);
      }
    }
  };

  return (
    <div className="space-y-6" id="mixer-tab-wrapper">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        
        {/* DECK A */}
        <div className="lg:col-span-5 bg-[#121417] border border-white/10 rounded-xl p-5 text-white shadow-xl flex flex-col justify-between relative overflow-hidden">
          <div className="absolute top-0 right-0 bg-orange-500 text-black font-black font-mono text-[10px] px-3 py-1 uppercase rounded-bl-lg">
            Deck A
          </div>

          <div className="space-y-4">
            <h3 className="text-lg font-bold text-orange-500 flex items-center gap-2">
              <Music className="w-5 h-5" /> Deck A Player
            </h3>

            <div className="border-2 border-dashed border-white/10 hover:border-orange-500 rounded-lg p-5 text-center transition-colors relative cursor-pointer bg-black/20">
              <input
                type="file"
                accept="audio/*"
                onChange={(e) => {
                  if (e.target.files && e.target.files[0]) {
                    handleFileUpload('A', e.target.files[0]);
                  }
                }}
                className="absolute inset-0 opacity-0 cursor-pointer"
              />
              {isLoadingA ? (
                <div className="flex flex-col items-center justify-center gap-1.5 py-2">
                  <RefreshCw className="w-8 h-8 animate-spin text-orange-500" />
                  <span className="text-xs text-slate-400">Decoding audio track...</span>
                </div>
              ) : (
                <>
                  <Upload className="w-8 h-8 mx-auto text-slate-500 mb-1" />
                  <span className="block text-xs font-semibold truncate text-slate-300">
                    {deckA.file ? deckA.file.name : "Load Base Track A"}
                  </span>
                </>
              )}
            </div>

            {deckA.buffer && (
              <div className="bg-[#181A1F] rounded-xl p-4 border border-white/5 space-y-3.5">
                <div className="grid grid-cols-2 gap-4 text-center">
                  <div className="bg-black/20 p-2.5 rounded-lg border border-white/5">
                    <span className="block text-[10px] text-slate-500 uppercase tracking-wider font-bold font-mono">Tempo (BPM)</span>
                    <span className="block text-2xl font-black text-orange-500 font-mono mt-0.5">{deckA.bpm}</span>
                    <span className="block text-[10px] text-slate-500 font-mono mt-0.5">Orig: {deckA.originalBpm}</span>
                  </div>
                  <div className="bg-black/20 p-2.5 rounded-lg border border-white/5">
                    <span className="block text-[10px] text-slate-500 uppercase tracking-wider font-bold font-mono">Musical Key</span>
                    <span className="block text-lg font-bold text-orange-400 mt-1">{deckA.key}</span>
                    <span className="block text-[10px] text-slate-500 font-mono mt-0.5">Camelot: {deckA.camelot}</span>
                  </div>
                </div>

                <div className="space-y-1">
                  <div className="flex justify-between text-xs text-slate-400 font-mono">
                    <span>Nudge / Tempo Bend</span>
                    <span>{deckA.bpm} BPM</span>
                  </div>
                  <input
                    type="range"
                    min={Math.round(deckA.originalBpm * 0.85)}
                    max={Math.round(deckA.originalBpm * 1.15)}
                    value={deckA.bpm}
                    onChange={(e) => handleBpmSliderChange('A', parseInt(e.target.value))}
                    className="w-full accent-orange-500 h-1 bg-white/10 rounded-lg cursor-pointer"
                  />
                </div>
              </div>
            )}
          </div>

          {deckA.buffer && (
            <div className="mt-4 pt-4 border-t border-white/10 space-y-3">
              <div className="flex justify-between text-xs text-slate-400">
                <span className="flex items-center gap-1"><Volume2 className="w-4 h-4" /> Deck Vol</span>
                <span>{Math.round(deckA.volume * 100)}%</span>
              </div>
              <input
                type="range"
                min="0"
                max="1"
                step="0.05"
                value={deckA.volume}
                onChange={(e) => setDeckA(prev => ({ ...prev, volume: parseFloat(e.target.value) }))}
                className="w-full accent-orange-500 h-1 bg-white/10 rounded-lg cursor-pointer"
              />
            </div>
          )}
        </div>

        {/* MIDDLE CROSSFADER CONTROL */}
        <div className="lg:col-span-2 bg-[#181A1F] border border-white/10 rounded-xl p-4 text-white shadow-xl flex flex-col justify-between items-center text-center space-y-6">
          <div className="w-full space-y-1">
            <span className="block text-[9px] uppercase tracking-wider text-slate-500 font-bold font-mono">Mix Lock</span>
            <div className="flex flex-col gap-2">
              <button
                onClick={syncDeckBToA}
                disabled={!deckA.buffer || !deckB.buffer}
                className="bg-orange-500 hover:bg-orange-600 disabled:bg-white/5 disabled:text-slate-600 disabled:border-white/5 text-black font-extrabold py-2 px-2.5 rounded-lg text-[10px] uppercase flex items-center justify-center gap-1 cursor-pointer transition-colors border border-orange-500 shadow-md shadow-orange-500/10"
              >
                Sync B → A
              </button>
              <button
                onClick={syncDeckAToB}
                disabled={!deckA.buffer || !deckB.buffer}
                className="bg-orange-500 hover:bg-orange-600 disabled:bg-white/5 disabled:text-slate-600 disabled:border-white/5 text-black font-extrabold py-2 px-2.5 rounded-lg text-[10px] uppercase flex items-center justify-center gap-1 cursor-pointer transition-colors border border-orange-500 shadow-md shadow-orange-500/10"
              >
                Sync A → B
              </button>
            </div>
          </div>

          <div className="space-y-4 w-full">
            <button
              onClick={handlePlayBoth}
              disabled={!deckA.buffer || !deckB.buffer}
              id="mixer-master-play-btn"
              className={`w-full py-4 px-3 rounded-xl font-bold flex flex-col items-center justify-center gap-1 transition-all cursor-pointer ${
                isPlayingBoth 
                  ? 'bg-red-500 hover:bg-red-600 text-white shadow-lg active:scale-95' 
                  : 'bg-orange-500 hover:bg-orange-600 text-black font-extrabold shadow-md active:scale-95 disabled:bg-black/20 disabled:text-slate-600'
              }`}
            >
              {isPlayingBoth ? (
                <>
                  <Pause className="w-5 h-5 fill-current" />
                  <span className="text-xs uppercase mt-0.5">Stop Decks</span>
                </>
              ) : (
                <>
                  <Play className="w-5 h-5 fill-current" />
                  <span className="text-xs uppercase mt-0.5">Play Decks</span>
                </>
              )}
            </button>
          </div>

          <div className="w-full space-y-1 pb-2">
            <div className="flex justify-between text-[10px] font-bold text-slate-500 px-1 font-mono">
              <span>Deck A</span>
              <span>Deck B</span>
            </div>
            <input
              type="range"
              min="0"
              max="1"
              step="0.01"
              value={crossfade}
              onChange={(e) => setCrossfade(parseFloat(e.target.value))}
              className="w-full accent-orange-500 h-2 bg-white/10 rounded-lg cursor-pointer"
            />
            <span className="block text-[9px] text-slate-400 font-bold uppercase tracking-wider mt-1.5 font-mono">
              🎚️ Crossfader
            </span>
          </div>
        </div>

        {/* DECK B */}
        <div className="lg:col-span-5 bg-[#121417] border border-white/10 rounded-xl p-5 text-white shadow-xl flex flex-col justify-between relative overflow-hidden">
          <div className="absolute top-0 left-0 bg-orange-500 text-black font-black font-mono text-[10px] px-3 py-1 uppercase rounded-br-lg">
            Deck B
          </div>

          <div className="space-y-4">
            <h3 className="text-lg font-bold text-orange-500 flex items-center gap-2">
              <Music className="w-5 h-5" /> Deck B Player
            </h3>

            <div className="border-2 border-dashed border-white/10 hover:border-orange-500 rounded-lg p-5 text-center transition-colors relative cursor-pointer bg-black/20">
              <input
                type="file"
                accept="audio/*"
                onChange={(e) => {
                  if (e.target.files && e.target.files[0]) {
                    handleFileUpload('B', e.target.files[0]);
                  }
                }}
                className="absolute inset-0 opacity-0 cursor-pointer"
              />
              {isLoadingB ? (
                <div className="flex flex-col items-center justify-center gap-1.5 py-2">
                  <RefreshCw className="w-8 h-8 animate-spin text-orange-500" />
                  <span className="text-xs text-slate-400">Decoding audio track...</span>
                </div>
              ) : (
                <>
                  <Upload className="w-8 h-8 mx-auto text-slate-500 mb-1" />
                  <span className="block text-xs font-semibold truncate text-slate-300">
                    {deckB.file ? deckB.file.name : "Load Overlay Track B"}
                  </span>
                </>
              )}
            </div>

            {deckB.buffer && (
              <div className="bg-[#181A1F] rounded-xl p-4 border border-white/5 space-y-3.5">
                <div className="grid grid-cols-2 gap-4 text-center">
                  <div className="bg-black/20 p-2.5 rounded-lg border border-white/5">
                    <span className="block text-[10px] text-slate-500 uppercase tracking-wider font-bold font-mono">Tempo (BPM)</span>
                    <span className="block text-2xl font-black text-orange-500 font-mono mt-0.5">{deckB.bpm}</span>
                    <span className="block text-[10px] text-slate-500 font-mono mt-0.5">Orig: {deckB.originalBpm}</span>
                  </div>
                  <div className="bg-black/20 p-2.5 rounded-lg border border-white/5">
                    <span className="block text-[10px] text-slate-500 uppercase tracking-wider font-bold font-mono">Musical Key</span>
                    <span className="block text-lg font-bold text-orange-400 mt-1">{deckB.key}</span>
                    <span className="block text-[10px] text-slate-500 font-mono mt-0.5">Camelot: {deckB.camelot}</span>
                  </div>
                </div>

                <div className="space-y-1">
                  <div className="flex justify-between text-xs text-slate-400 font-mono">
                    <span>Nudge / Tempo Bend</span>
                    <span>{deckB.bpm} BPM</span>
                  </div>
                  <input
                    type="range"
                    min={Math.round(deckB.originalBpm * 0.85)}
                    max={Math.round(deckB.originalBpm * 1.15)}
                    value={deckB.bpm}
                    onChange={(e) => handleBpmSliderChange('B', parseInt(e.target.value))}
                    className="w-full accent-orange-500 h-1 bg-white/10 rounded-lg cursor-pointer"
                  />
                </div>
              </div>
            )}
          </div>

          {deckB.buffer && (
            <div className="mt-4 pt-4 border-t border-white/10 space-y-3">
              <div className="flex justify-between text-xs text-slate-400">
                <span className="flex items-center gap-1"><Volume2 className="w-4 h-4" /> Deck Vol</span>
                <span>{Math.round(deckB.volume * 100)}%</span>
              </div>
              <input
                type="range"
                min="0"
                max="1"
                step="0.05"
                value={deckB.volume}
                onChange={(e) => setDeckB(prev => ({ ...prev, volume: parseFloat(e.target.value) }))}
                className="w-full accent-orange-500 h-1 bg-white/10 rounded-lg cursor-pointer"
              />
            </div>
          )}
        </div>

      </div>

      <div className="bg-[#121417] border border-white/10 rounded-xl p-4 flex items-start gap-3">
        <AlertCircle className="w-5 h-5 text-orange-500 shrink-0 mt-0.5" />
        <div className="text-xs text-slate-400 leading-relaxed">
          <span className="font-bold text-slate-300 block mb-0.5 font-mono uppercase tracking-wide">Auto Beatmatching & Phase Lock Tip:</span>
          When you click **Sync B → A**, Deck B's playback rate is precisely warped so its tempo locks to Deck A's current grid. Constant-power crossfader ensures a smooth volume transition at the blend point.
        </div>
      </div>
    </div>
  );
}
