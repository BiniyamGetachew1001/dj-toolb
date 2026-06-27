import os
import numpy as np
import librosa
import soundfile as sf
import logging
from analyzer import AudioAnalyzer

logger = logging.getLogger(__name__)

class AudioMixer:
    def __init__(self):
        self.analyzer = AudioAnalyzer()

    def time_stretch_audio(self, y: np.ndarray, rate: float) -> np.ndarray:
        """
        Stretches or shrinks the audio using Librosa's WSOLA/Phase Vocoder.
        rate > 1.0 speeds up the audio (increases BPM)
        rate < 1.0 slows down the audio (decreases BPM)
        """
        if rate == 1.0 or abs(rate - 1.0) < 0.001:
            return y
            
        logger.info(f"Stretching audio with rate factor: {rate}")
        try:
            if y.ndim > 1:
                stretched_channels = []
                for ch in range(y.shape[0]):
                    stretched_ch = librosa.effects.time_stretch(y=y[ch], rate=rate)
                    stretched_channels.append(stretched_ch)
                return np.stack(stretched_channels)
            else:
                return librosa.effects.time_stretch(y=y, rate=rate)
        except Exception as e:
            logger.error(f"Error time-stretching audio: {e}")
            return y

    def mix_tracks(
        self,
        track_a_path: str,
        track_b_path: str,
        output_path: str,
        target_bpm: float = None,
        crossfade_value: float = 0.5  # 0.0 (all Track A) to 1.0 (all Track B)
    ) -> dict:
        """
        Loads two tracks, time-stretches Track B to match Track A's BPM (or a specific target BPM),
        aligns their lengths, and blends them using a constant-power crossfader.
        """
        try:
            if not os.path.exists(track_a_path):
                raise FileNotFoundError(f"Track A not found: {track_a_path}")
            if not os.path.exists(track_b_path):
                raise FileNotFoundError(f"Track B not found: {track_b_path}")

            logger.info("Loading track A...")
            y_a, sr_a = librosa.load(track_a_path, sr=None, mono=False)
            logger.info("Loading track B...")
            y_b, sr_b = librosa.load(track_b_path, sr=None, mono=False)

            # Resample Track B to match Track A's sample rate if they differ
            if sr_a != sr_b:
                logger.info(f"Resampling Track B from {sr_b}Hz to match Track A's {sr_a}Hz")
                y_b = librosa.resample(y_b, orig_sr=sr_b, target_sr=sr_a)
                sr_b = sr_a

            # Detect BPM for both tracks to calculate stretch rates
            logger.info("Analyzing track tempos for beatmatching...")
            bpm_a = self.analyzer.detect_bpm(y_a if y_a.ndim == 1 else y_a[0], sr_a)
            bpm_b = self.analyzer.detect_bpm(y_b if y_b.ndim == 1 else y_b[0], sr_b)

            logger.info(f"Original Tempos -> Track A: {bpm_a} BPM, Track B: {bpm_b} BPM")

            if target_bpm is None:
                target_bpm = bpm_a

            # Stretch rates
            rate_a = target_bpm / bpm_a
            rate_b = target_bpm / bpm_b

            # Apply time stretching to sync tempos
            if abs(rate_a - 1.0) > 0.005:
                logger.info(f"Syncing Track A to {target_bpm} BPM (factor {rate_a:.3f})")
                y_a = self.time_stretch_audio(y_a, rate_a)
            if abs(rate_b - 1.0) > 0.005:
                logger.info(f"Syncing Track B to {target_bpm} BPM (factor {rate_b:.3f})")
                y_b = self.time_stretch_audio(y_b, rate_b)

            # Ensure both are stereo or both mono for mixing
            if y_a.ndim != y_b.ndim:
                if y_a.ndim == 1: # Convert A to stereo
                    y_a = np.stack([y_a, y_a])
                else: # Convert B to stereo
                    y_b = np.stack([y_b, y_b])

            # Align lengths (pad shorter track with zeros)
            len_a = y_a.shape[-1]
            len_b = y_b.shape[-1]
            max_len = max(len_a, len_b)

            if len_a < max_len:
                pad_width = max_len - len_a
                if y_a.ndim > 1:
                    y_a = np.pad(y_a, ((0, 0), (0, pad_width)), mode='constant')
                else:
                    y_a = np.pad(y_a, (0, pad_width), mode='constant')
            elif len_b < max_len:
                pad_width = max_len - len_b
                if y_b.ndim > 1:
                    y_b = np.pad(y_b, ((0, 0), (0, pad_width)), mode='constant')
                else:
                    y_b = np.pad(y_b, (0, pad_width), mode='constant')

            # Calculate gains using constant power crossfade
            # This avoids the dip in the middle compared to a linear crossfade
            gain_a = np.cos(crossfade_value * np.pi / 2.0)
            gain_b = np.sin(crossfade_value * np.pi / 2.0)

            logger.info(f"Applying crossfade (Value: {crossfade_value:.2f}) -> Gain A: {gain_a:.2f}, Gain B: {gain_b:.2f}")

            # Mix down
            mixed_audio = (y_a * gain_a) + (y_b * gain_b)

            # Normalize to avoid digital clipping
            max_val = np.max(np.abs(mixed_audio))
            if max_val > 1.0:
                logger.info("Normalizing mixed output to avoid clipping.")
                mixed_audio = mixed_audio / max_val

            # Save the file
            os.makedirs(os.path.dirname(output_path), exist_ok=True)
            if mixed_audio.ndim > 1:
                sf.write(output_path, mixed_audio.T, sr_a)
            else:
                sf.write(output_path, mixed_audio, sr_a)

            logger.info(f"Mixing completed successfully. Saved to {output_path}")
            return {
                "success": True,
                "output_path": output_path,
                "bpm": target_bpm
            }

        except Exception as e:
            logger.error(f"Error mixing audio tracks: {e}")
            return {
                "success": False,
                "error": str(e)
            }

if __name__ == "__main__":
    # Test block
    import sys
    if len(sys.argv) > 2:
        mixer = AudioMixer()
        res = mixer.mix_tracks(sys.argv[1], sys.argv[2], "./outputs/mixed_test.wav", crossfade_value=0.5)
        print("Mix Result:", res)
    else:
        print("Please provide two audio file paths to run the mixer test.")
