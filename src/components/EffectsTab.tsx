import React, { useState, useRef, useEffect } from 'react';
import { Sliders, Volume2, Play, Pause, Music, Sparkles, Scissors, RotateCcw, Zap } from 'lucide-react';
import { StemName } from '../types';

interface EffectsTabProps {
  audioContextRef: React.MutableRefObject<AudioContext | null>;
  vocalsBuffer: AudioBuffer | null;
  drumsBuffer: AudioBuffer | null;
  bassBuffer: AudioBuffer | null;
  melodyBuffer: AudioBuffer | null;
}

export default function EffectsTab({
  audioContextRef,
  vocalsBuffer,
  drumsBuffer,
  bassBuffer,
  melodyBuffer
}: EffectsTabProps) {
  // Effects state
  const [selectedStem, setSelectedStem] = useState<StemName>('vocals');
  const [eqLow, setEqLow] = useState(0); // -12 to 12 dB
  const [eqMid, setEqMid] = useState(0);
  const [eqHigh, setEqHigh] = useState(0);
  const [reverb, setReverb] = useState(0); // 0 to 1
  const [delayFeedback, setDelayFeedback] = useState(0); // 0 to 0.9
  const [delayTime, setDelayTime] = useState(0.3); // 0.1 to 2.0 s
  const [compressor, setCompressor] = useState(0); // 0 (off) to -60 dB
  const [pitchShift, setPitchShift] = useState(0); // -12 to 12 semitones

  const [isPlayingFx, setIsPlayingFx] = useState(false);

  // Slicer state
  const [slicerStem, setSlicerStem] = useState<StemName>('drums');
  const [numSlices, setNumSlices] = useState(8);
  const [patternStr, setPatternStr] = useState("0, 0, 2, 2, 4, 4, 6, 6");
  const [isSlicerPlaying, setIsSlicerPlaying] = useState(false);

  // Audio nodes refs for live effects
  const activeSourceRef = useRef<AudioBufferSourceNode | null>(null);
  const biquadFiltersRef = useRef<{ low?: BiquadFilterNode; mid?: BiquadFilterNode; high?: BiquadFilterNode }>({});
  const delayNodeRef = useRef<DelayNode | null>(null);
  const delayGainRef = useRef<GainNode | null>(null);
  const compressorRef = useRef<DynamicsCompressorNode | null>(null);
  const reverbNodeRef = useRef<ConvolverNode | null>(null);
  const reverbGainRef = useRef<GainNode | null>(null);
  
  // Slicer scheduling refs
  const slicerSourcesRef = useRef<AudioBufferSourceNode[]>([]);
  const slicerTimeoutIdsRef = useRef<number[]>([]);

  useEffect(() => {
    return () => {
      stopFx();
      stopSlicer();
    };
  }, []);

  const getBufferForStem = (name: StemName) => {
    if (name === 'vocals') return vocalsBuffer;
    if (name === 'drums') return drumsBuffer;
    if (name === 'bass') return bassBuffer;
    return melodyBuffer;
  };

  const handlePlayFx = async () => {
    const ctx = audioContextRef.current;
    if (!ctx) return;

    if (isPlayingFx) {
      stopFx();
      return;
    }

    const buffer = getBufferForStem(selectedStem);
    if (!buffer) {
      alert("Please separate a track in Tab 1 first to load stems.");
      return;
    }

    if (ctx.state === 'suspended') {
      await ctx.resume();
    }

    // Stop slicer if running
    stopSlicer();

    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = true;

    // Create Filters (EQ)
    const filterLow = ctx.createBiquadFilter();
    filterLow.type = 'lowshelf';
    filterLow.frequency.setValueAtTime(150, ctx.currentTime);
    filterLow.gain.setValueAtTime(eqLow, ctx.currentTime);

    const filterMid = ctx.createBiquadFilter();
    filterMid.type = 'peaking';
    filterMid.frequency.setValueAtTime(1000, ctx.currentTime);
    filterMid.Q.setValueAtTime(1.0, ctx.currentTime);
    filterMid.gain.setValueAtTime(eqMid, ctx.currentTime);

    const filterHigh = ctx.createBiquadFilter();
    filterHigh.type = 'highshelf';
    filterHigh.frequency.setValueAtTime(4000, ctx.currentTime);
    filterHigh.gain.setValueAtTime(eqHigh, ctx.currentTime);

    // Create Compressor
    const compNode = ctx.createDynamicsCompressor();
    if (compressor < 0) {
      compNode.threshold.setValueAtTime(compressor, ctx.currentTime);
      compNode.ratio.setValueAtTime(4.0, ctx.currentTime);
    } else {
      compNode.threshold.setValueAtTime(0, ctx.currentTime);
    }

    // Create Delay
    const delay = ctx.createDelay(2.0);
    delay.delayTime.setValueAtTime(delayTime, ctx.currentTime);
    const delayGain = ctx.createGain();
    delayGain.gain.setValueAtTime(delayFeedback, ctx.currentTime);

    // Create simple Feedback delay loops
    delay.connect(delayGain);
    delayGain.connect(delay);

    // Pitch shift (using basic playbackRate shift fallback for preview)
    const rateFactor = Math.pow(2, pitchShift / 12);
    source.playbackRate.setValueAtTime(rateFactor, ctx.currentTime);

    // Connect source to filters in chain
    source.connect(filterLow);
    filterLow.connect(filterMid);
    filterMid.connect(filterHigh);
    filterHigh.connect(compNode);

    // Parallel connect delay
    const dryGain = ctx.createGain();
    dryGain.gain.setValueAtTime(0.8, ctx.currentTime);
    
    compNode.connect(dryGain);
    dryGain.connect(ctx.destination);

    if (delayFeedback > 0) {
      compNode.connect(delay);
      delay.connect(ctx.destination);
    }

    source.start(0);
    activeSourceRef.current = source;
    biquadFiltersRef.current = { low: filterLow, mid: filterMid, high: filterHigh };
    delayNodeRef.current = delay;
    delayGainRef.current = delayGain;
    compressorRef.current = compNode;
    setIsPlayingFx(true);
  };

  const stopFx = () => {
    if (activeSourceRef.current) {
      try {
        activeSourceRef.current.stop();
      } catch (err) {}
      activeSourceRef.current = null;
    }
    setIsPlayingFx(false);
  };

  // Dynamic updates of filters on slider change
  useEffect(() => {
    if (isPlayingFx && audioContextRef.current) {
      const ctx = audioContextRef.current;
      biquadFiltersRef.current.low?.gain.setValueAtTime(eqLow, ctx.currentTime);
      biquadFiltersRef.current.mid?.gain.setValueAtTime(eqMid, ctx.currentTime);
      biquadFiltersRef.current.high?.gain.setValueAtTime(eqHigh, ctx.currentTime);
      
      if (compressorRef.current) {
        if (compressor < 0) {
          compressorRef.current.threshold.setValueAtTime(compressor, ctx.currentTime);
        } else {
          compressorRef.current.threshold.setValueAtTime(0, ctx.currentTime);
        }
      }

      if (delayNodeRef.current && delayGainRef.current) {
        delayNodeRef.current.delayTime.setValueAtTime(delayTime, ctx.currentTime);
        delayGainRef.current.gain.setValueAtTime(delayFeedback, ctx.currentTime);
      }

      if (activeSourceRef.current) {
        const rateFactor = Math.pow(2, pitchShift / 12);
        activeSourceRef.current.playbackRate.setValueAtTime(rateFactor, ctx.currentTime);
      }
    }
  }, [eqLow, eqMid, eqHigh, compressor, delayFeedback, delayTime, pitchShift]);

  // Slicer Logic
  const handlePlaySlicer = async () => {
    const ctx = audioContextRef.current;
    if (!ctx) return;

    if (isSlicerPlaying) {
      stopSlicer();
      return;
    }

    const buffer = getBufferForStem(slicerStem);
    if (!buffer) {
      alert("Please separate a track in Tab 1 first to load stems.");
      return;
    }

    if (ctx.state === 'suspended') {
      await ctx.resume();
    }

    // Stop normal FX if playing
    stopFx();

    setIsSlicerPlaying(true);

    // Parse loop slice sequence indices
    const pattern = patternStr
      .split(',')
      .map(s => parseInt(s.trim()))
      .filter(num => !isNaN(num) && num >= 0 && num < numSlices);

    if (pattern.length === 0) {
      alert("Invalid pattern. Please enter comma-separated numbers (e.g. 0,1,2,3)");
      setIsSlicerPlaying(false);
      return;
    }

    // Determine loop length / slice duration
    const totalDuration = buffer.duration;
    const sliceDuration = totalDuration / numSlices;
    const tempoTick = sliceDuration; // Time allocated for each step in pattern

    let accumulatedTime = ctx.currentTime + 0.05;

    // Schedule 4 cycles of the pattern loop
    for (let cycle = 0; cycle < 4; cycle++) {
      pattern.forEach((sliceIndex, stepIdx) => {
        const source = ctx.createBufferSource();
        source.buffer = buffer;
        source.connect(ctx.destination);

        const startTime = accumulatedTime + (cycle * pattern.length + stepIdx) * tempoTick;
        const offset = sliceIndex * sliceDuration;

        // Schedule playback of exactly one slice duration
        source.start(startTime, offset, sliceDuration);
        slicerSourcesRef.current.push(source);
      });
    }

    // Set auto timeout to reset playing button state when finished
    const totalScheduleTime = pattern.length * 4 * tempoTick * 1000;
    const timeoutId = window.setTimeout(() => {
      setIsSlicerPlaying(false);
    }, totalScheduleTime);

    slicerTimeoutIdsRef.current.push(timeoutId);
  };

  const stopSlicer = () => {
    slicerSourcesRef.current.forEach(source => {
      try { source.stop(); } catch (err) {}
    });
    slicerSourcesRef.current = [];
    
    slicerTimeoutIdsRef.current.forEach(id => clearTimeout(id));
    slicerTimeoutIdsRef.current = [];
    
    setIsSlicerPlaying(false);
  };

  const applyPreset = (preset: string) => {
    if (preset === 'reverse') {
      const arr = [];
      for (let i = numSlices - 1; i >= 0; i--) arr.push(i);
      setPatternStr(arr.join(', '));
    } else if (preset === 'stutter') {
      const arr = [];
      for (let i = 0; i < numSlices; i++) {
        if (i % 2 === 0) {
          arr.push(i, i);
        } else {
          arr.push(i);
        }
      }
      setPatternStr(arr.slice(0, numSlices).join(', '));
    } else if (preset === 'glitch') {
      const arr = [];
      for (let i = 0; i < numSlices; i++) {
        arr.push(Math.floor(Math.random() * numSlices));
      }
      setPatternStr(arr.join(', '));
    }
  };

  return (
    <div className="space-y-6" id="effects-tab-wrapper">
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        
        {/* EQ & FX Control Panel */}
        <div className="bg-[#121417] border border-white/10 rounded-xl p-5 text-white shadow-xl space-y-6">
          <div className="flex justify-between items-center">
            <h3 className="text-lg font-bold text-orange-500 flex items-center gap-2">
              <Sliders className="w-5 h-5" /> 🎛️ Dynamic DSP Effects Panel
            </h3>
            <span className="text-[10px] bg-black/40 text-slate-500 font-mono px-2 py-0.5 rounded border border-white/5">
              PORTABLE COMPACT MODE
            </span>
          </div>

          <div className="space-y-4">
            <label className="block text-xs uppercase font-mono tracking-wider text-slate-400">
              Select Stem to Process:
            </label>
            <div className="grid grid-cols-4 gap-2">
              {(['vocals', 'drums', 'bass', 'melody'] as StemName[]).map(stem => (
                <button
                  key={stem}
                  onClick={() => {
                    stopFx();
                    setSelectedStem(stem);
                  }}
                  className={`py-2 px-3 rounded-lg text-xs font-bold capitalize transition-all border cursor-pointer ${
                    selectedStem === stem
                      ? 'bg-orange-500 text-black border-orange-500 shadow-md shadow-orange-500/20 font-extrabold'
                      : 'bg-black/20 text-slate-400 border-white/5 hover:border-white/10 hover:text-white'
                  }`}
                >
                  {stem}
                </button>
              ))}
            </div>
          </div>

          {/* EQ Sliders */}
          <div className="space-y-4 bg-[#181A1F] p-4 rounded-xl border border-white/5">
            <h4 className="text-sm font-semibold text-slate-300 border-b border-white/5 pb-1.5 flex items-center gap-1.5 font-mono uppercase text-xs tracking-wider">
              <Sliders className="w-4 h-4 text-orange-500" /> 3-Band Parametric Equalizer
            </h4>
            
            <div className="space-y-3">
              <div className="space-y-1">
                <div className="flex justify-between text-xs font-mono text-slate-400">
                  <span>Low Cut/Boost (150Hz)</span>
                  <span className={eqLow > 0 ? "text-green-400" : eqLow < 0 ? "text-red-400" : "text-slate-400"}>
                    {eqLow > 0 ? `+${eqLow}` : eqLow} dB
                  </span>
                </div>
                <input
                  type="range"
                  min="-12"
                  max="12"
                  value={eqLow}
                  onChange={(e) => setEqLow(parseInt(e.target.value))}
                  className="w-full accent-orange-500 h-1 bg-white/10 rounded-lg cursor-pointer"
                />
              </div>

              <div className="space-y-1">
                <div className="flex justify-between text-xs font-mono text-slate-400">
                  <span>Mid Vocals (1000Hz)</span>
                  <span className={eqMid > 0 ? "text-green-400" : eqMid < 0 ? "text-red-400" : "text-slate-400"}>
                    {eqMid > 0 ? `+${eqMid}` : eqMid} dB
                  </span>
                </div>
                <input
                  type="range"
                  min="-12"
                  max="12"
                  value={eqMid}
                  onChange={(e) => setEqMid(parseInt(e.target.value))}
                  className="w-full accent-orange-500 h-1 bg-white/10 rounded-lg cursor-pointer"
                />
              </div>

              <div className="space-y-1">
                <div className="flex justify-between text-xs font-mono text-slate-400">
                  <span>High Treble (4000Hz)</span>
                  <span className={eqHigh > 0 ? "text-green-400" : eqHigh < 0 ? "text-red-400" : "text-slate-400"}>
                    {eqHigh > 0 ? `+${eqHigh}` : eqHigh} dB
                  </span>
                </div>
                <input
                  type="range"
                  min="-12"
                  max="12"
                  value={eqHigh}
                  onChange={(e) => setEqHigh(parseInt(e.target.value))}
                  className="w-full accent-orange-500 h-1 bg-white/10 rounded-lg cursor-pointer"
                />
              </div>
            </div>
          </div>

          {/* Time & Dynamics sliders */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            
            <div className="bg-[#181A1F] p-3.5 rounded-xl border border-white/5 space-y-3.5">
              <h4 className="text-xs font-bold text-slate-300 uppercase tracking-wide font-mono">Delay & Echo</h4>
              
              <div className="space-y-1">
                <div className="flex justify-between text-xs text-slate-400 font-mono">
                  <span>Echo Feedback</span>
                  <span>{Math.round(delayFeedback * 100)}%</span>
                </div>
                <input
                  type="range"
                  min="0"
                  max="0.9"
                  step="0.05"
                  value={delayFeedback}
                  onChange={(e) => setDelayFeedback(parseFloat(e.target.value))}
                  className="w-full accent-orange-500 h-1 bg-white/10 rounded-lg cursor-pointer"
                />
              </div>

              <div className="space-y-1">
                <div className="flex justify-between text-xs text-slate-400 font-mono">
                  <span>Echo Delay Time</span>
                  <span>{delayTime.toFixed(1)}s</span>
                </div>
                <input
                  type="range"
                  min="0.1"
                  max="2"
                  step="0.1"
                  value={delayTime}
                  onChange={(e) => setDelayTime(parseFloat(e.target.value))}
                  className="w-full accent-orange-500 h-1 bg-white/10 rounded-lg cursor-pointer"
                />
              </div>
            </div>

            <div className="bg-[#181A1F] p-3.5 rounded-xl border border-white/5 space-y-3.5">
              <h4 className="text-xs font-bold text-slate-300 uppercase tracking-wide font-mono">Pitch & Dynamics</h4>
              
              <div className="space-y-1">
                <div className="flex justify-between text-xs text-slate-400 font-mono">
                  <span>Pitch Shift</span>
                  <span className={pitchShift > 0 ? "text-orange-400" : pitchShift < 0 ? "text-cyan-400" : "text-slate-400"}>
                    {pitchShift > 0 ? `+${pitchShift}` : pitchShift} semi
                  </span>
                </div>
                <input
                  type="range"
                  min="-12"
                  max="12"
                  step="1"
                  value={pitchShift}
                  onChange={(e) => setPitchShift(parseInt(e.target.value))}
                  className="w-full accent-orange-500 h-1 bg-white/10 rounded-lg cursor-pointer"
                />
              </div>

              <div className="space-y-1">
                <div className="flex justify-between text-xs text-slate-400 font-mono">
                  <span>Compression</span>
                  <span>{compressor === 0 ? "OFF" : `${compressor} dB`}</span>
                </div>
                <input
                  type="range"
                  min="-60"
                  max="0"
                  step="1"
                  value={compressor}
                  onChange={(e) => setCompressor(parseInt(e.target.value))}
                  className="w-full accent-orange-500 h-1 bg-white/10 rounded-lg cursor-pointer"
                />
              </div>
            </div>

          </div>

          <button
            onClick={handlePlayFx}
            id="apply-fx-play-btn"
            className={`w-full py-3.5 px-4 rounded-lg font-bold flex items-center justify-center gap-2 transition-all cursor-pointer ${
              isPlayingFx 
                ? 'bg-red-500 hover:bg-red-600 text-white shadow-lg active:scale-95' 
                : 'bg-orange-500 hover:bg-orange-600 text-black font-extrabold shadow-md active:scale-95'
            }`}
          >
            {isPlayingFx ? (
              <>
                <Pause className="w-5 h-5 fill-current" />
                Stop Live Audition Loop
              </>
            ) : (
              <>
                <Play className="w-5 h-5 fill-current" />
                Audition Live Effects Loop
              </>
            )}
          </button>
        </div>

        {/* Loop Slicer & sampler */}
        <div className="bg-[#121417] border border-white/10 rounded-xl p-5 text-white shadow-xl space-y-6">
          <h3 className="text-lg font-bold text-orange-500 flex items-center gap-2">
            <Scissors className="w-5 h-5" /> ⚡ Loop Slicer & Rearranger
          </h3>
          <p className="text-xs text-slate-400">
            Cut stems into equal segments (4, 8, 16) and play them back in a custom rearrangement order to create dynamic glitch build-ups, rolls, and beat-flips.
          </p>

          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <label className="text-xs text-slate-400 font-bold uppercase font-mono tracking-wider">Source Stem:</label>
              <select
                value={slicerStem}
                onChange={(e) => {
                  stopSlicer();
                  setSlicerStem(e.target.value as StemName);
                }}
                className="w-full bg-black/40 border border-white/10 rounded-lg px-3 py-2.5 text-sm text-slate-300 focus:outline-none focus:border-orange-500"
              >
                <option value="drums">Drums Stem</option>
                <option value="vocals">Vocals Stem</option>
                <option value="bass">Bass Stem</option>
                <option value="melody">Melody/Synth Stem</option>
              </select>
            </div>

            <div className="space-y-2">
              <label className="text-xs text-slate-400 font-bold uppercase font-mono tracking-wider">Grid Resolution:</label>
              <select
                value={numSlices}
                onChange={(e) => {
                  stopSlicer();
                  setNumSlices(parseInt(e.target.value));
                }}
                className="w-full bg-black/40 border border-white/10 rounded-lg px-3 py-2.5 text-sm text-slate-300 focus:outline-none focus:border-orange-500"
              >
                <option value="4">4 Slices (Quarter notes)</option>
                <option value="8">8 Slices (Eighth notes)</option>
                <option value="16">16 Slices (Sixteenths)</option>
              </select>
            </div>
          </div>

          <div className="space-y-3 bg-[#181A1F] p-4 rounded-xl border border-white/5">
            <div className="flex justify-between items-center">
              <span className="text-xs text-slate-400 font-bold uppercase font-mono tracking-wider">Rearrangement Pattern Sequence:</span>
              <div className="flex gap-1">
                <span className="text-[9px] bg-black/40 border border-white/10 text-slate-500 px-1.5 py-0.5 rounded font-mono">Index starts at 0</span>
              </div>
            </div>
            
            <input
              type="text"
              value={patternStr}
              onChange={(e) => setPatternStr(e.target.value)}
              placeholder="e.g., 0, 1, 2, 3"
              className="w-full bg-black/40 border border-white/10 rounded-lg px-4 py-3 text-base font-mono text-orange-500 focus:outline-none focus:border-orange-500 text-center tracking-wider font-bold"
            />
          </div>

          {/* Preset Buttons */}
          <div className="space-y-2">
            <span className="text-[10px] uppercase font-bold text-slate-500 block font-mono">Preset Pattern Sequences:</span>
            <div className="grid grid-cols-3 gap-2">
              <button
                onClick={() => applyPreset('reverse')}
                className="bg-black/20 border border-white/5 hover:border-white/10 py-2.5 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer text-slate-300"
              >
                <RotateCcw className="w-3 h-3" /> Reverse
              </button>
              <button
                onClick={() => applyPreset('stutter')}
                className="bg-black/20 border border-white/5 hover:border-white/10 py-2.5 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer text-slate-300"
              >
                <Zap className="w-3 h-3 text-orange-500" /> Stutter Beat
              </button>
              <button
                onClick={() => applyPreset('glitch')}
                className="bg-black/20 border border-white/5 hover:border-white/10 py-2.5 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer text-slate-300"
              >
                <Sparkles className="w-3 h-3 text-orange-400" /> Glitch Slice
              </button>
            </div>
          </div>

          <button
            onClick={handlePlaySlicer}
            id="slicer-play-btn"
            className={`w-full py-3.5 px-4 rounded-lg font-bold flex items-center justify-center gap-2 transition-all cursor-pointer ${
              isSlicerPlaying 
                ? 'bg-red-500 hover:bg-red-600 text-white shadow-lg active:scale-95' 
                : 'bg-orange-500 hover:bg-orange-600 text-black font-extrabold shadow-md active:scale-95'
            }`}
          >
            {isSlicerPlaying ? (
              <>
                <Pause className="w-5 h-5 fill-current" />
                Stop Slicer Sequence
              </>
            ) : (
              <>
                <Play className="w-5 h-5 fill-current" />
                Trigger Sliced Sequence (Loop)
              </>
            )}
          </button>
        </div>

      </div>
    </div>
  );
}
