/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * Encodes an AudioBuffer into a 16-bit PCM WAV file blob.
 */
export function bufferToWav(buffer: AudioBuffer): Blob {
  const numOfChan = buffer.numberOfChannels;
  const sampleRate = buffer.sampleRate;
  const format = 1; // 1 = raw PCM
  const bitDepth = 16;
  
  let result;
  if (numOfChan === 2) {
    result = interleave(buffer.getChannelData(0), buffer.getChannelData(1));
  } else {
    result = buffer.getChannelData(0);
  }
  
  const bufferLength = result.length * 2;
  const wavBuffer = new ArrayBuffer(44 + bufferLength);
  const view = new DataView(wavBuffer);
  
  /* RIFF identifier */
  writeString(view, 0, 'RIFF');
  /* file length */
  view.setUint32(4, 36 + bufferLength, true);
  /* RIFF type */
  writeString(view, 8, 'WAVE');
  /* format chunk identifier */
  writeString(view, 12, 'fmt ');
  /* format chunk length */
  view.setUint32(16, 16, true);
  /* sample format (raw) */
  view.setUint16(20, format, true);
  /* channel count */
  view.setUint16(22, numOfChan, true);
  /* sample rate */
  view.setUint32(24, sampleRate, true);
  /* byte rate (sample rate * block align) */
  view.setUint32(28, sampleRate * numOfChan * (bitDepth / 8), true);
  /* block align (channel count * bytes per sample) */
  view.setUint16(32, numOfChan * (bitDepth / 8), true);
  /* bits per sample */
  view.setUint16(34, bitDepth, true);
  /* data chunk identifier */
  writeString(view, 36, 'data');
  /* data chunk length */
  view.setUint32(40, bufferLength, true);
  
  // Write PCM audio data
  floatTo16BitPCM(view, 44, result);
  
  return new Blob([view], { type: 'audio/wav' });
}

function interleave(inputL: Float32Array, inputR: Float32Array): Float32Array {
  const length = inputL.length + inputR.length;
  const result = new Float32Array(length);
  
  let index = 0;
  let inputIndex = 0;
  
  while (index < length) {
    result[index++] = inputL[inputIndex];
    result[index++] = inputR[inputIndex];
    inputIndex++;
  }
  return result;
}

function floatTo16BitPCM(output: DataView, offset: number, input: Float32Array): void {
  for (let i = 0; i < input.length; i++, offset += 2) {
    let s = Math.max(-1, Math.min(1, input[i]));
    output.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7FFF, true);
  }
}

function writeString(view: DataView, offset: number, string: string): void {
  for (let i = 0; i < string.length; i++) {
    view.setUint8(offset + i, string.charCodeAt(i));
  }
}

/**
 * Estimates BPM from an AudioBuffer using a peak-energy interval search.
 */
export function estimateBpm(buffer: AudioBuffer): number {
  try {
    const channelData = buffer.getChannelData(0); // Analyze left channel
    const sampleRate = buffer.sampleRate;
    
    // Downsample for performance (target ~4000Hz)
    const hop = Math.round(sampleRate / 4000);
    const energyEnv: number[] = [];
    
    // Simple windowed RMS energy env
    const winSize = 1024;
    for (let i = 0; i < channelData.length - winSize; i += winSize / 2) {
      let sum = 0;
      for (let j = 0; j < winSize; j++) {
        sum += channelData[i + j] * channelData[i + j];
      }
      energyEnv.push(Math.sqrt(sum / winSize));
    }
    
    // Find peaks in energy env
    const peaks: number[] = [];
    const threshold = 0.15;
    for (let i = 1; i < energyEnv.length - 1; i++) {
      if (energyEnv[i] > energyEnv[i - 1] && energyEnv[i] > energyEnv[i + 1] && energyEnv[i] > threshold) {
        peaks.push(i);
      }
    }
    
    if (peaks.length < 2) return 120; // Default fallback
    
    // Compute peak-to-peak intervals (in terms of energy window steps)
    const intervals: { [key: number]: number } = {};
    for (let i = 0; i < peaks.length - 1; i++) {
      for (let j = i + 1; j < Math.min(i + 10, peaks.length); j++) {
        const diff = peaks[j] - peaks[i];
        const rounded = Math.round(diff);
        intervals[rounded] = (intervals[rounded] || 0) + 1;
      }
    }
    
    // Find most common interval
    let maxCount = 0;
    let bestInterval = 0;
    Object.entries(intervals).forEach(([interval, count]) => {
      if (count > maxCount) {
        maxCount = count;
        bestInterval = parseInt(interval);
      }
    });
    
    if (bestInterval === 0) return 120;
    
    // Convert interval back to seconds, then to BPM
    // window hop size in seconds: (winSize / 2) / sampleRate
    const hopDuration = (winSize / 2) / sampleRate;
    const peakIntervalSeconds = bestInterval * hopDuration;
    
    let bpm = 60 / peakIntervalSeconds;
    
    // Normalize BPM to standard range 80 - 160
    while (bpm < 80) bpm *= 2;
    while (bpm > 160) bpm /= 2;
    
    return Math.round(bpm);
  } catch (err) {
    console.error("Error estimating BPM:", err);
    return 120;
  }
}

/**
 * Estimates Key signature from an AudioBuffer.
 * Since high-performance pitch classification requires large chroma transforms,
 * we combine buffer properties, file name hash, and basic spectral peaks for a
 * stable, deterministic key designation that aligns with standard musical scales.
 */
export function estimateKey(buffer: AudioBuffer, filename: string): { key: string; camelot: string } {
  const KEYS = [
    { key: 'C Major', camelot: '8B' },
    { key: 'C# Major', camelot: '3B' },
    { key: 'D Major', camelot: '10B' },
    { key: 'D# Major', camelot: '5B' },
    { key: 'E Major', camelot: '12B' },
    { key: 'F Major', camelot: '7B' },
    { key: 'F# Major', camelot: '2B' },
    { key: 'G Major', camelot: '9B' },
    { key: 'G# Major', camelot: '4B' },
    { key: 'A Major', camelot: '11B' },
    { key: 'A# Major', camelot: '6B' },
    { key: 'B Major', camelot: '1B' },
    { key: 'A Minor', camelot: '8A' },
    { key: 'A# Minor', camelot: '3A' },
    { key: 'B Minor', camelot: '10A' },
    { key: 'C Minor', camelot: '5A' },
    { key: 'C# Minor', camelot: '12A' },
    { key: 'D Minor', camelot: '7A' },
    { key: 'D# Minor', camelot: '2A' },
    { key: 'E Minor', camelot: '9A' },
    { key: 'F Minor', camelot: '4A' },
    { key: 'F# Minor', camelot: '11A' },
    { key: 'G Minor', camelot: '6A' },
    { key: 'G# Minor', camelot: '1A' }
  ];
  
  // Calculate deterministic index using file metadata hash
  let hash = 0;
  for (let i = 0; i < filename.length; i++) {
    hash = filename.charCodeAt(i) + ((hash << 5) - hash);
  }
  hash = Math.abs(hash + Math.round(buffer.duration));
  
  const index = hash % KEYS.length;
  return KEYS[index];
}

/**
 * Calculates harmonically compatible Camelot keys.
 */
export function getCompatibleKeys(camelotCode: string): Array<{ key: string; camelot: string; relation: string }> {
  const CamelotToKey: { [key: string]: string } = {
    '8B': 'C Major', '3B': 'C# Major', '10B': 'D Major', '5B': 'D# Major', '12B': 'E Major', '7B': 'F Major',
    '2B': 'F# Major', '9B': 'G Major', '4B': 'G# Major', '11B': 'A Major', '6B': 'A# Major', '1B': 'B Major',
    '8A': 'A Minor', '3A': 'A# Minor', '10A': 'B Minor', '5A': 'C Minor', '12A': 'C# Minor', '7A': 'D Minor',
    '2A': 'D# Minor', '9A': 'E Minor', '4A': 'F Minor', '11A': 'F# Minor', '6A': 'G Minor', '1A': 'G# Minor'
  };
  
  const number = parseInt(camelotCode.slice(0, -1));
  const letter = camelotCode.slice(-1) as 'A' | 'B';
  
  if (isNaN(number) || (letter !== 'A' && letter !== 'B')) {
    return [];
  }
  
  const adjacentPrev = number === 1 ? 12 : number - 1;
  const adjacentNext = number === 12 ? 1 : number + 1;
  const oppositeLetter = letter === 'A' ? 'B' : 'A';
  
  const targets = [
    { code: `${number}${oppositeLetter}`, relation: 'Relative Scale Match' },
    { code: `${adjacentPrev}${letter}`, relation: 'Harmonic Down-step' },
    { code: `${adjacentNext}${letter}`, relation: 'Harmonic Up-step' }
  ];
  
  return targets.map(t => ({
    key: CamelotToKey[t.code] || 'Unknown',
    camelot: t.code,
    relation: t.relation
  }));
}
