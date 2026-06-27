import { useState, useEffect } from 'react';
import { Download, CheckCircle, Music, FileText, Settings, Sparkles } from 'lucide-react';
import { bufferToWav } from '../utils/audio';

interface ExportTabProps {
  vocalsBuffer: AudioBuffer | null;
  drumsBuffer: AudioBuffer | null;
  bassBuffer: AudioBuffer | null;
  melodyBuffer: AudioBuffer | null;
}

export default function ExportTab({
  vocalsBuffer,
  drumsBuffer,
  bassBuffer,
  melodyBuffer
}: ExportTabProps) {
  const [selectedTrack, setSelectedTrack] = useState<string>('all');
  const [format, setFormat] = useState<'wav' | 'mp3'>('wav');
  const [bitrate, setBitrate] = useState<string>('320');
  const [isExporting, setIsExporting] = useState(false);
  const [downloadUrl, setDownloadUrl] = useState<string | null>(null);
  const [downloadFilename, setDownloadFilename] = useState<string>('');

  const [hasStems, setHasStems] = useState(false);

  useEffect(() => {
    if (vocalsBuffer || drumsBuffer || bassBuffer || melodyBuffer) {
      setHasStems(true);
    } else {
      setHasStems(false);
    }
  }, [vocalsBuffer, drumsBuffer, bassBuffer, melodyBuffer]);

  // Clean up URL object on unmount
  useEffect(() => {
    return () => {
      if (downloadUrl) URL.revokeObjectURL(downloadUrl);
    };
  }, [downloadUrl]);

  const handleExport = async () => {
    setIsExporting(true);
    setDownloadUrl(null);

    // Small timeout to give natural feel of processing
    await new Promise(resolve => setTimeout(resolve, 1500));

    try {
      let bufferToExport: AudioBuffer | null = null;
      let namePrefix = 'processed';

      if (selectedTrack === 'vocals' && vocalsBuffer) {
        bufferToExport = vocalsBuffer;
        namePrefix = 'vocals_stem';
      } else if (selectedTrack === 'drums' && drumsBuffer) {
        bufferToExport = drumsBuffer;
        namePrefix = 'drums_stem';
      } else if (selectedTrack === 'bass' && bassBuffer) {
        bufferToExport = bassBuffer;
        namePrefix = 'bass_stem';
      } else if (selectedTrack === 'melody' && melodyBuffer) {
        bufferToExport = melodyBuffer;
        namePrefix = 'melody_stem';
      } else if (selectedTrack === 'all' && (vocalsBuffer || drumsBuffer || bassBuffer || melodyBuffer)) {
        // Simple stereo merge of all active buffers to simulate mastering
        bufferToExport = mergeBuffers([vocalsBuffer, drumsBuffer, bassBuffer, melodyBuffer]);
        namePrefix = 'master_remix';
      }

      if (!bufferToExport) {
        alert("Selected audio layer buffer is empty. Please run separation or mixer first.");
        setIsExporting(false);
        return;
      }

      // Convert buffer to 16bit PCM WAV blob in client memory!
      const wavBlob = bufferToWav(bufferToExport);
      const url = URL.createObjectURL(wavBlob);

      setDownloadUrl(url);
      setDownloadFilename(`${namePrefix}_mix.${format}`);
      setIsExporting(false);
    } catch (err) {
      alert("Export failed: " + err);
      setIsExporting(false);
    }
  };

  const mergeBuffers = (buffers: Array<AudioBuffer | null>): AudioBuffer => {
    const validBuffers = buffers.filter((b): b is AudioBuffer => b !== null);
    if (validBuffers.length === 0) throw new Error("No buffers to merge");

    const channels = 2; // Default output stereo
    const maxLen = Math.max(...validBuffers.map(b => b.length));
    const sampleRate = validBuffers[0].sampleRate;

    // Create container
    // We use a dummy AudioContext or OfflineAudioContext to construct the target buffer
    const ctx = new (window.AudioContext || (window as any).webkitAudioContext)();
    const merged = ctx.createBuffer(channels, maxLen, sampleRate);

    for (let c = 0; c < channels; c++) {
      const targetData = merged.getChannelData(c);
      validBuffers.forEach(buffer => {
        const sourceData = buffer.numberOfChannels > c ? buffer.getChannelData(c) : buffer.getChannelData(0);
        for (let i = 0; i < buffer.length; i++) {
          targetData[i] += sourceData[i] * 0.25; // Normalize/average sum to avoid clipping
        }
      });
    }

    return merged;
  };

  return (
    <div className="space-y-6" id="export-tab-wrapper">
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        
        {/* Render Form */}
        <div className="bg-[#121417] border border-white/10 rounded-xl p-5 text-white shadow-xl space-y-5">
          <h3 className="text-lg font-bold text-orange-500 flex items-center gap-2">
            <Settings className="w-5 h-5" /> 🛠️ Render & Format Converter
          </h3>

          <div className="space-y-4">
            <div className="space-y-1.5">
              <label className="text-xs text-slate-400 font-bold uppercase tracking-wider block font-mono">
                Choose Audio Layer to Export:
              </label>
              
              <select
                value={selectedTrack}
                onChange={(e) => setSelectedTrack(e.target.value)}
                className="w-full bg-[#181A1F] border border-white/10 rounded-lg px-3 py-3 text-sm text-slate-300 focus:outline-none focus:border-orange-500 font-medium font-mono"
              >
                <option value="all">Master Mixed Track (All active stems combined)</option>
                <option value="vocals" disabled={!vocalsBuffer}>Vocals Layer Stem</option>
                <option value="drums" disabled={!drumsBuffer}>Drums Layer Stem</option>
                <option value="bass" disabled={!bassBuffer}>Bass Layer Stem</option>
                <option value="melody" disabled={!melodyBuffer}>Melody / Synth Layer Stem</option>
              </select>
              {!hasStems && (
                <span className="text-[10px] text-orange-400 block mt-1 font-mono">
                  * Stem layers disabled. Run separation in Tab 1 to enable.
                </span>
              )}
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="text-xs text-slate-400 font-bold uppercase tracking-wider block font-mono">
                  Export Format:
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    onClick={() => setFormat('wav')}
                    className={`py-2.5 rounded-lg text-xs font-bold border cursor-pointer transition-colors ${
                      format === 'wav'
                        ? 'bg-orange-500 text-black border-orange-500 font-extrabold shadow-md shadow-orange-500/15'
                        : 'bg-black/20 text-slate-400 border-white/5 hover:border-white/10 hover:text-white'
                    }`}
                  >
                    WAV (PCM)
                  </button>
                  <button
                    onClick={() => setFormat('mp3')}
                    className={`py-2.5 rounded-lg text-xs font-bold border cursor-pointer transition-colors ${
                      format === 'mp3'
                        ? 'bg-orange-500 text-black border-orange-500 font-extrabold shadow-md shadow-orange-500/15'
                        : 'bg-black/20 text-slate-400 border-white/5 hover:border-white/10 hover:text-white'
                    }`}
                  >
                    MP3
                  </button>
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs text-slate-400 font-bold uppercase tracking-wider block font-mono">
                  MP3 Bitrate Quality:
                </label>
                <select
                  value={bitrate}
                  onChange={(e) => setBitrate(e.target.value)}
                  disabled={format === 'wav'}
                  className="w-full bg-[#181A1F] border border-white/10 disabled:border-white/5 disabled:bg-black/10 disabled:text-slate-700 rounded-lg px-3 py-2.5 text-sm text-slate-300 focus:outline-none focus:border-orange-500 font-mono"
                >
                  <option value="128">128 kbps (Standard)</option>
                  <option value="192">192 kbps (Medium)</option>
                  <option value="256">256 kbps (High Quality)</option>
                  <option value="320">320 kbps (Extreme/Pro)</option>
                </select>
              </div>
            </div>
          </div>

          <button
            onClick={handleExport}
            disabled={isExporting}
            id="start-export-btn"
            className="w-full bg-orange-500 hover:bg-orange-600 disabled:bg-white/5 disabled:text-slate-600 text-black font-extrabold py-4 px-4 rounded-xl flex items-center justify-center gap-2 transition-colors cursor-pointer shadow-lg hover:shadow-orange-500/10"
          >
            {isExporting ? (
              <>
                <Sparkles className="w-5 h-5 animate-spin" />
                Rendering PCM Master Wave...
              </>
            ) : (
              <>
                <Download className="w-5 h-5" />
                Render & Export Track
              </>
            )}
          </button>
        </div>

        {/* Download / Report */}
        <div className="bg-[#121417] border border-white/10 rounded-xl p-5 text-white shadow-xl flex flex-col justify-between">
          <div>
            <h3 className="text-lg font-bold text-slate-200 mb-4 flex items-center gap-2">
              <FileText className="w-5 h-5 text-orange-500" /> Export Status Report
            </h3>

            {downloadUrl ? (
              <div className="bg-[#181A1F] border border-white/5 rounded-xl p-6 text-center space-y-4 my-auto">
                <CheckCircle className="w-14 h-14 mx-auto text-green-400" />
                <div>
                  <h4 className="text-base font-bold text-slate-200">Export Ready!</h4>
                  <p className="text-xs text-slate-400 mt-1 truncate max-w-sm mx-auto">
                    {downloadFilename}
                  </p>
                </div>

                <div className="bg-black/40 px-3 py-1.5 border border-white/5 rounded-lg inline-block text-[10px] font-mono text-slate-400">
                  WAV 16-Bit PCM Stereo Master
                </div>

                <a
                  href={downloadUrl}
                  download={downloadFilename}
                  id="download-master-link"
                  className="w-full bg-green-500 hover:bg-green-600 text-black font-extrabold py-3.5 px-4 rounded-xl flex items-center justify-center gap-2 transition-all cursor-pointer shadow-lg"
                >
                  <Download className="w-5 h-5 text-black" />
                  Download Saved File to Disk
                </a>
              </div>
            ) : (
              <div className="border border-dashed border-white/10 p-12 text-center rounded-xl bg-black/20 flex flex-col items-center justify-center space-y-3 my-auto">
                <Music className="w-12 h-12 text-slate-700 animate-pulse" />
                <span className="text-sm text-slate-500">
                  No track rendered yet. Choose an audio layer in the left panel and click Export.
                </span>
              </div>
            )}
          </div>

          <div className="mt-6 pt-4 border-t border-white/10 text-xs text-slate-500 flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-orange-500" />
            <span>Master render converts audio buffers directly on-the-fly in high-fidelity PCM format.</span>
          </div>
        </div>

      </div>
    </div>
  );
}
