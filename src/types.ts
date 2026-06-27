export type StemName = 'vocals' | 'drums' | 'bass' | 'melody';

export interface StemData {
  name: StemName;
  label: string;
  file: File | null;
  buffer: AudioBuffer | null;
  muted: boolean;
  volume: number;
  url: string | null;
  swappedFile: File | null;
  swappedBuffer: AudioBuffer | null;
}

export interface TrackData {
  id: 'A' | 'B';
  name: string;
  file: File | null;
  buffer: AudioBuffer | null;
  bpm: number;
  originalBpm: number;
  key: string;
  camelot: string;
  playing: boolean;
  volume: number;
  pitchShift: number; // semitones (-12 to +12)
}

export interface AnalysisResult {
  filename: string;
  bpm: number;
  key: string;
  camelot: string;
  compatibleKeys: Array<{
    key: string;
    camelot: string;
    relation: string;
  }>;
}
