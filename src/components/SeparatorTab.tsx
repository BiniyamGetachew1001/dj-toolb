import React, { useState, useRef, useEffect } from 'react';
import { Volume2, Play, Pause, RefreshCw, Upload, AlertCircle, HelpCircle, Scissors, Music } from 'lucide-react';
import { StemData, StemName } from '../types';
import { bufferToWav } from '../utils/audio';

interface SeparatorTabProps {
  audioContextRef: React.MutableRefObject<AudioContext | null>;
  vocalsBuffer: AudioBuffer | null;
  setVocalsBuffer: (buf: AudioBuffer | null) => void;
  drumsBuffer: AudioBuffer | null;
  setDrumsBuffer: (buf: AudioBuffer | null) => void;
  bassBuffer: AudioBuffer | null;
  setBassBuffer: (buf: AudioBuffer | null) => void;
  melodyBuffer: AudioBuffer | null;
  setMelodyBuffer: (buf: AudioBuffer | null) => void;
}

export default function SeparatorTab({
  audioContextRef,
  vocalsBuffer,
  setVocalsBuffer,
  drumsBuffer,
  setDrumsBuffer,
  bassBuffer,
  setBassBuffer,
  melodyBuffer,
  setMelodyBuffer
}: SeparatorTabProps) {
  const [file, setFile] = useState<File | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [progress, setProgress] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [masterVolume, setMasterVolume] = useState(0.8);
  const [stems, setStems] = useState<StemData[]>([
    { name: 'vocals', label: 'Vocals (Voice)', file: null, buffer: null, muted: false, volume: 1.0, url: null, swappedFile: null, swappedBuffer: null },
    { name: 'drums', label: 'Drums (Percussion)', file: null, buffer: null, muted: false, volume: 1.0, url: null, swappedFile: null, swappedBuffer: null },
    { name: 'bass', label: 'Bass (Low End)', file: null, buffer: null, muted: false, volume: 1.0, url: null, swappedFile: null, swappedBuffer: null },
    { name: 'melody', label: 'Melody / Synth', file: null, buffer: null, muted: false, volume: 1.0, url: null, swappedFile: null, swappedBuffer: null }
  ]);

  const sourceNodesRef = useRef<{ [key in StemName]?: AudioBufferSourceNode }>({});
  const gainNodesRef = useRef<{ [key in StemName]?: GainNode }>({});
  const masterGainRef = useRef<GainNode | null>(null);
  const [playPosition, setPlayPosition] = useState(0);
  const playbackStartRef = useRef<number>(0);
  const animationFrameRef = useRef<number | null>(null);
  const originalAudioBufferRef = useRef<AudioBuffer | null>(null);

  // Clean up nodes on unmount
  useEffect(() => {
    return () => {
      stopAll();
      if (animationFrameRef.current) cancelAnimationFrame(animationFrameRef.current);
    };
  }, []);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      setFile(e.target.files[0]);
    }
  };

  const handleSeparate = async () => {
    if (!file) return;
    setIsProcessing(true);
    setProgress(10);

    try {
      // Ensure AudioContext is running
      if (!audioContextRef.current) {
        audioContextRef.current = new (window.AudioContext || (window as any).webkitAudioContext)();
      }
      const ctx = audioContextRef.current;
      if (ctx.state === 'suspended') {
        await ctx.resume();
      }

      setProgress(25);
      const arrayBuffer = await file.arrayBuffer();
      setProgress(50);
      const originalBuffer = await ctx.decodeAudioData(arrayBuffer);
      originalAudioBufferRef.current = originalBuffer;
      setProgress(70);

      // Create browser-based frequency separation (live emulation of Demucs!)
      // This allows the user to actually hear stems immediately in real time
      const separation = await createWebStemSeparation(originalBuffer, ctx);
      
      setVocalsBuffer(separation.vocals);
      setDrumsBuffer(separation.drums);
      setBassBuffer(separation.bass);
      setMelodyBuffer(separation.melody);

      setStems(prev => prev.map(stem => {
        let buf: AudioBuffer;
        if (stem.name === 'vocals') buf = separation.vocals;
        else if (stem.name === 'drums') buf = separation.drums;
        else if (stem.name === 'bass') buf = separation.bass;
        else buf = separation.melody;

        // Generate temporary local audio blob URL for display/export
        const blob = bufferToWav(buf);
        const url = URL.createObjectURL(blob);

        return {
          ...stem,
          buffer: buf,
          url
        };
      }));

      setProgress(100);
      setTimeout(() => {
        setIsProcessing(false);
      }, 500);

    } catch (err) {
      console.error(err);
      alert('Error during audio separation decoding: ' + err);
      setIsProcessing(false);
    }
  };

  // Web Audio separation DSP model
  const createWebStemSeparation = async (originalBuffer: AudioBuffer, ctx: AudioContext) => {
    const length = originalBuffer.length;
    const sampleRate = originalBuffer.sampleRate;
    const channels = originalBuffer.numberOfChannels;

    // Create target offline rendering buffers to freeze separation
    const offlineCtxs = {
      vocals: new OfflineAudioContext(channels, length, sampleRate),
      drums: new OfflineAudioContext(channels, length, sampleRate),
      bass: new OfflineAudioContext(channels, length, sampleRate),
      melody: new OfflineAudioContext(channels, length, sampleRate)
    };

    const renderStems = async (name: 'vocals' | 'drums' | 'bass' | 'melody', setupFilters: (src: AudioScheduledSourceNode, destination: AudioNode, context: OfflineAudioContext) => void) => {
      const oCtx = offlineCtxs[name];
      const source = oCtx.createBufferSource();
      source.buffer = originalBuffer;

      setupFilters(source, oCtx.destination, oCtx);
      source.start(0);
      return await oCtx.startRendering();
    };

    // Lowpass filter for bass
    const bassBuffer = await renderStems('bass', (src, dest, oCtx) => {
      const filter = oCtx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(160, 0);
      src.connect(filter);
      filter.connect(dest);
    });

    // Highpass + bandpass combination for drums (to isolate kicks and hihat peaks)
    const drumsBuffer = await renderStems('drums', (src, dest, oCtx) => {
      const filterLow = oCtx.createBiquadFilter();
      filterLow.type = 'peaking';
      filterLow.frequency.setValueAtTime(80, 0); // Kicks
      filterLow.gain.setValueAtTime(6, 0);

      const filterHigh = oCtx.createBiquadFilter();
      filterHigh.type = 'highpass';
      filterHigh.frequency.setValueAtTime(4500, 0); // Cymbals/high hats

      // Mix of low and high shelf
      const merger = oCtx.createChannelMerger(2);
      src.connect(filterLow);
      filterLow.connect(dest);
      src.connect(filterHigh);
      filterHigh.connect(dest);
    });

    // Bandpass centered on human vocals (250Hz - 3400Hz)
    const vocalsBuffer = await renderStems('vocals', (src, dest, oCtx) => {
      const filter = oCtx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(1400, 0);
      filter.Q.setValueAtTime(0.8, 0);
      src.connect(filter);
      filter.connect(dest);
    });

    // Highpass + shelf to isolate general melody
    const melodyBuffer = await renderStems('melody', (src, dest, oCtx) => {
      const filter = oCtx.createBiquadFilter();
      filter.type = 'highpass';
      filter.frequency.setValueAtTime(320, 0);
      src.connect(filter);
      filter.connect(dest);
    });

    return { vocals: vocalsBuffer, drums: drumsBuffer, bass: bassBuffer, melody: melodyBuffer };
  };

  const handleCustomSampleUpload = async (stemName: StemName, file: File) => {
    if (!audioContextRef.current) {
      audioContextRef.current = new (window.AudioContext || (window as any).webkitAudioContext)();
    }
    const ctx = audioContextRef.current;
    try {
      const arrayBuffer = await file.arrayBuffer();
      const decodedBuffer = await ctx.decodeAudioData(arrayBuffer);

      setStems(prev => prev.map(s => {
        if (s.name === stemName) {
          return {
            ...s,
            swappedFile: file,
            swappedBuffer: decodedBuffer
          };
        }
        return s;
      }));
    } catch (err) {
      alert("Error loading custom sample: " + err);
    }
  };

  const handlePlayPause = async () => {
    const ctx = audioContextRef.current;
    if (!ctx) return;

    if (isPlaying) {
      stopAll();
    } else {
      if (ctx.state === 'suspended') {
        await ctx.resume();
      }
      playStems();
    }
  };

  const playStems = () => {
    const ctx = audioContextRef.current;
    if (!ctx) return;

    stopAll();

    // Setup master volume node
    const masterGain = ctx.createGain();
    masterGain.gain.setValueAtTime(masterVolume, ctx.currentTime);
    masterGain.connect(ctx.destination);
    masterGainRef.current = masterGain;

    const startTime = ctx.currentTime;
    playbackStartRef.current = startTime - playPosition;

    stems.forEach(stem => {
      // Choose whether to play the separated stem or the custom uploaded swap file
      const bufferToUse = stem.swappedBuffer || stem.buffer;
      if (!bufferToUse) return;

      const source = ctx.createBufferSource();
      source.buffer = bufferToUse;

      const gainNode = ctx.createGain();
      // Apply volume and muting
      const volume = stem.muted ? 0 : stem.volume;
      gainNode.gain.setValueAtTime(volume, ctx.currentTime);

      source.connect(gainNode);
      gainNode.connect(masterGain);

      // Start playing with absolute alignment
      source.start(startTime, playPosition % bufferToUse.duration);

      sourceNodesRef.current[stem.name] = source;
      gainNodesRef.current[stem.name] = gainNode;
    });

    setIsPlaying(true);
    updateTimeline();
  };

  const updateTimeline = () => {
    const ctx = audioContextRef.current;
    if (!ctx || !isPlaying) return;

    const currentOffset = ctx.currentTime - playbackStartRef.current;
    const maxDuration = originalAudioBufferRef.current?.duration || 1;
    setPlayPosition(currentOffset % maxDuration);

    animationFrameRef.current = requestAnimationFrame(updateTimeline);
  };

  const stopAll = () => {
    if (animationFrameRef.current) cancelAnimationFrame(animationFrameRef.current);
    
    (Object.values(sourceNodesRef.current) as any[]).forEach(node => {
      try {
        node?.stop();
      } catch (err) {}
    });
    
    sourceNodesRef.current = {};
    gainNodesRef.current = {};
    masterGainRef.current = null;
    setIsPlaying(false);
  };

  const handleMuteChange = (name: StemName) => {
    setStems(prev => prev.map(s => {
      if (s.name === name) {
        const nextMute = !s.muted;
        // Dynamically update active node gain
        const gainNode = gainNodesRef.current[name];
        if (gainNode && audioContextRef.current) {
          gainNode.gain.setValueAtTime(nextMute ? 0 : s.volume, audioContextRef.current.currentTime);
        }
        return { ...s, muted: nextMute };
      }
      return s;
    }));
  };

  const handleVolumeChange = (name: StemName, val: number) => {
    setStems(prev => prev.map(s => {
      if (s.name === name) {
        const gainNode = gainNodesRef.current[name];
        if (gainNode && audioContextRef.current && !s.muted) {
          gainNode.gain.setValueAtTime(val, audioContextRef.current.currentTime);
        }
        return { ...s, volume: val };
      }
      return s;
    }));
  };

  const handleMasterVolume = (val: number) => {
    setMasterVolume(val);
    if (masterGainRef.current && audioContextRef.current) {
      masterGainRef.current.gain.setValueAtTime(val, audioContextRef.current.currentTime);
    }
  };

  const handleTimelineChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const target = parseFloat(e.target.value);
    setPlayPosition(target);
    if (isPlaying) {
      stopAll();
      setTimeout(() => {
        playStems();
      }, 50);
    }
  };

  const resetSwappedStem = (name: StemName) => {
    setStems(prev => prev.map(s => {
      if (s.name === name) {
        return {
          ...s,
          swappedFile: null,
          swappedBuffer: null
        };
      }
      return s;
    }));
    if (isPlaying) {
      stopAll();
      setTimeout(() => {
        playStems();
      }, 50);
    }
  };

  const getStemStyles = (name: StemName) => {
    switch (name) {
      case 'vocals':
        return { border: 'border-t-2 border-t-orange-500', text: 'text-orange-500', bg: 'bg-orange-500/10', borderLight: 'border-orange-500/20', accent: 'accent-orange-500' };
      case 'drums':
        return { border: 'border-t-2 border-t-blue-500', text: 'text-blue-500', bg: 'bg-blue-500/10', borderLight: 'border-blue-500/20', accent: 'accent-blue-500' };
      case 'bass':
        return { border: 'border-t-2 border-t-green-500', text: 'text-green-500', bg: 'bg-green-500/10', borderLight: 'border-green-500/20', accent: 'accent-green-500' };
      default:
        return { border: 'border-t-2 border-t-purple-500', text: 'text-purple-500', bg: 'bg-purple-500/10', borderLight: 'border-purple-500/20', accent: 'accent-purple-500' };
    }
  };

  return (
    <div className="space-y-6" id="separator-tab-wrapper">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        
        {/* Upload Column */}
        <div className="lg:col-span-4 bg-[#121417] border border-white/10 rounded-xl p-5 text-white shadow-xl space-y-4">
          <h3 className="text-lg font-bold text-orange-500 flex items-center gap-2">
            <Upload className="w-5 h-5" /> Import Audio Track
          </h3>
          <p className="text-xs text-slate-400">
            Upload any vocal or instrumental track (WAV, MP3) to isolate its frequency stems.
          </p>

          <div className="border-2 border-dashed border-white/10 hover:border-orange-500/50 rounded-lg p-6 text-center transition-colors cursor-pointer relative bg-black/20">
            <input
              type="file"
              accept="audio/*"
              className="absolute inset-0 opacity-0 cursor-pointer"
              onChange={handleFileChange}
              id="file-selector-input"
            />
            <Music className="w-10 h-10 mx-auto text-slate-500 mb-2" />
            <span className="block text-sm text-slate-300 font-medium truncate max-w-full">
              {file ? file.name : "Select or drag an audio file"}
            </span>
            <span className="block text-xs text-slate-500 mt-1">WAV, MP3, M4A up to 30MB</span>
          </div>

          <button
            onClick={handleSeparate}
            disabled={!file || isProcessing}
            id="separate-stems-btn"
            className="w-full bg-orange-500 hover:bg-orange-600 disabled:bg-white/5 disabled:text-slate-600 text-black font-extrabold py-3 px-4 rounded-lg flex items-center justify-center gap-2 transition-colors cursor-pointer shadow-md shadow-orange-500/10"
          >
            {isProcessing ? (
              <>
                <RefreshCw className="w-5 h-5 animate-spin" />
                Separating Frequency Stems... ({progress}%)
              </>
            ) : (
              <>
                <Scissors className="w-5 h-5" />
                Isolate 4 Stems (Real-time DSP)
              </>
            )}
          </button>

          {isProcessing && (
            <div className="w-full bg-white/5 h-1.5 rounded-full overflow-hidden">
              <div 
                className="bg-orange-500 h-full transition-all duration-300"
                style={{ width: `${progress}%` }}
              ></div>
            </div>
          )}

          <div className="bg-[#181A1F] border border-white/5 p-3.5 rounded-xl flex items-start gap-2.5">
            <AlertCircle className="w-5 h-5 text-orange-400 shrink-0 mt-0.5" />
            <div className="text-xs text-slate-400 space-y-1">
              <span className="font-bold text-slate-300 block">Python Offline Note:</span>
              On your local machine, the Python desktop version uses **Facebook Demucs (AI neural separation)** to produce crystal-clear isolated stems. In this web preview, we perform high-fidelity **real-time DSP band filtering** so you can play and swap stems immediately!
            </div>
          </div>
        </div>

        {/* Separator Controls Mixer */}
        <div className="lg:col-span-8 bg-[#121417] border border-white/10 rounded-xl p-5 text-white shadow-xl flex flex-col justify-between">
          <div>
            <div className="flex justify-between items-center mb-4">
              <h3 className="text-lg font-bold text-slate-200">
                🎚️ Live Isolated Stems Mixer & Swapper
              </h3>
              {originalAudioBufferRef.current && (
                <div className="text-xs text-orange-400 border border-orange-500/25 px-2.5 py-1 rounded bg-orange-500/5 font-mono">
                  Duration: {originalAudioBufferRef.current.duration.toFixed(1)}s
                </div>
              )}
            </div>

            {vocalsBuffer ? (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {stems.map(stem => {
                  const sClass = getStemStyles(stem.name);
                  return (
                    <div key={stem.name} className={`bg-[#181A1F] border border-white/5 p-4 rounded-xl space-y-3 relative ${sClass.border}`}>
                      <div className="flex justify-between items-center">
                        <span className={`font-bold text-sm flex items-center gap-1.5 uppercase tracking-wide font-mono ${sClass.text}`}>
                          <span className={`w-2.5 h-2.5 rounded-full ${sClass.text.replace('text', 'bg')} animate-pulse`}></span>
                          {stem.label.split(' ')[0]}
                        </span>
                        {stem.swappedFile ? (
                          <button 
                            onClick={() => resetSwappedStem(stem.name)}
                            className="text-[10px] font-mono text-red-400 hover:text-red-300 bg-red-950/20 px-2 py-0.5 rounded border border-red-500/20 cursor-pointer"
                          >
                            Clear Swap
                          </button>
                        ) : (
                          <span className="text-[9px] text-slate-500 font-mono uppercase bg-black/40 px-1.5 py-0.5 rounded border border-white/5">
                            DSP Layer
                          </span>
                        )}
                      </div>

                      <div className="space-y-1">
                        <div className="flex justify-between text-[10px] uppercase font-mono text-slate-400">
                          <span>Volume</span>
                          <span>{Math.round(stem.volume * 100)}%</span>
                        </div>
                        <div className="flex items-center gap-3">
                          <Volume2 className="w-4 h-4 text-slate-500" />
                          <input
                            type="range"
                            min="0"
                            max="1.5"
                            step="0.05"
                            value={stem.volume}
                            onChange={(e) => handleVolumeChange(stem.name, parseFloat(e.target.value))}
                            disabled={stem.muted}
                            className={`w-full ${sClass.accent} h-1 bg-white/10 rounded-lg cursor-pointer`}
                          />
                        </div>
                      </div>

                      <div className="flex items-center justify-between gap-3 pt-1.5 border-t border-white/5">
                        <label className="flex items-center gap-2 cursor-pointer text-xs text-slate-300 font-mono">
                          <input
                            type="checkbox"
                            checked={stem.muted}
                            onChange={() => handleMuteChange(stem.name)}
                            className={`rounded border-white/10 ${sClass.accent} accent-orange-500`}
                          />
                          Mute Stem
                        </label>

                        {/* Swap file uploader */}
                        <div className="relative overflow-hidden cursor-pointer">
                          <button className="text-[10px] text-slate-300 font-semibold flex items-center gap-1 hover:text-orange-400 bg-black/40 border border-white/10 px-2 py-1 rounded cursor-pointer">
                            <Upload className="w-3 h-3" />
                            {stem.swappedFile ? "Swapped" : "Swap Sample"}
                          </button>
                          <input
                            type="file"
                            accept="audio/*"
                            onChange={(e) => {
                              if (e.target.files && e.target.files[0]) {
                                handleCustomSampleUpload(stem.name, e.target.files[0]);
                              }
                            }}
                            className="absolute inset-0 opacity-0 cursor-pointer w-full h-full"
                          />
                        </div>
                      </div>

                      {stem.swappedFile && (
                        <div className={`text-[10px] truncate mt-1 ${sClass.bg} border ${sClass.borderLight} px-2 py-1 rounded-md text-slate-300 font-mono`}>
                          Swap: {stem.swappedFile.name}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="border border-dashed border-white/10 p-12 text-center rounded-xl bg-black/20 flex flex-col items-center justify-center space-y-3">
                <Music className="w-12 h-12 text-slate-700 animate-pulse" />
                <span className="text-sm text-slate-500">
                  No track separated yet. Import an audio file in the left panel to load the multi-stem mixer.
                </span>
              </div>
            )}
          </div>

          {/* Master Transport Panel */}
          {vocalsBuffer && (
            <div className="mt-6 pt-5 border-t border-white/10 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  <button
                    onClick={handlePlayPause}
                    id="master-play-pause-btn"
                    className="bg-orange-500 hover:bg-orange-600 text-black w-12 h-12 rounded-full flex items-center justify-center font-bold transition-all cursor-pointer shadow-lg shadow-orange-500/20 active:scale-95"
                  >
                    {isPlaying ? <Pause className="w-6 h-6 fill-black text-black" /> : <Play className="w-6 h-6 fill-black text-black ml-0.5" />}
                  </button>
                  <div>
                    <span className="block text-sm font-semibold text-slate-200">
                      {isPlaying ? "Live Mix Audio Playing" : "Transport Ready"}
                    </span>
                    <span className="block text-xs text-slate-400">
                      Master Sync Node
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-3 bg-black/40 px-4 py-2 rounded-lg border border-white/5 w-full sm:w-auto">
                  <Volume2 className="w-4 h-4 text-slate-500" />
                  <span className="text-xs text-slate-400 w-8 font-mono">Master</span>
                  <input
                    type="range"
                    min="0"
                    max="1"
                    step="0.05"
                    value={masterVolume}
                    onChange={(e) => handleMasterVolume(parseFloat(e.target.value))}
                    className="w-full sm:w-32 accent-orange-500 h-1 bg-white/10 rounded-lg cursor-pointer"
                  />
                </div>
              </div>

              {/* Real-time slider Timeline */}
              <div className="space-y-1">
                <input
                  type="range"
                  min="0"
                  max={originalAudioBufferRef.current?.duration || 100}
                  step="0.1"
                  value={playPosition}
                  onChange={handleTimelineChange}
                  className="w-full accent-orange-500 h-1 bg-white/10 rounded-lg cursor-pointer"
                />
                <div className="flex justify-between text-[10px] text-slate-500 font-mono">
                  <span>{Math.floor(playPosition / 60)}:{(playPosition % 60).toFixed(0).padStart(2, '0')}</span>
                  <span>
                    {originalAudioBufferRef.current ? (
                      `${Math.floor(originalAudioBufferRef.current.duration / 60)}:${Math.floor(originalAudioBufferRef.current.duration % 60).toString().padStart(2, '0')}`
                    ) : "0:00"}
                  </span>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
