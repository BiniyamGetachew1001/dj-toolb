import os
import numpy as np
import soundfile as sf
import librosa
import logging
from pedalboard import Pedalboard, Reverb, Delay, Compressor, PeakFilter

logger = logging.getLogger(__name__)

class AudioEffectsEngine:
    def __init__(self):
        pass

    def pitch_shift(self, y: np.ndarray, sr: int, n_steps: float) -> np.ndarray:
        """
        Pitch shifts the audio array by n_steps semitones without changing tempo.
        """
        if n_steps == 0:
            return y
            
        logger.info(f"Pitch shifting by {n_steps} semitones...")
        try:
            # Check if stereo
            if y.ndim > 1:
                # Process each channel independently
                shifted_channels = []
                for ch in range(y.shape[0]):
                    shifted_ch = librosa.effects.pitch_shift(y=y[ch], sr=sr, n_steps=n_steps)
                    shifted_channels.append(shifted_ch)
                return np.stack(shifted_channels)
            else:
                return librosa.effects.pitch_shift(y=y, sr=sr, n_steps=n_steps)
        except Exception as e:
            logger.error(f"Error pitch shifting: {e}")
            return y

    def apply_effects(
        self,
        input_path: str,
        output_path: str,
        eq_low: float = 0.0,       # dB boost/cut (-12 to +12)
        eq_mid: float = 0.0,       # dB boost/cut (-12 to +12)
        eq_high: float = 0.0,      # dB boost/cut (-12 to +12)
        reverb_room_size: float = 0.0,  # 0.0 (dry) to 1.0 (wet/large room)
        delay_feedback: float = 0.0,    # 0.0 to 0.95
        delay_time: float = 0.3,       # Delay time in seconds (0.1 to 2.0)
        compression_thresh: float = 0.0, # dB (-60 to 0, 0 means no compression)
        pitch_shift_semitones: float = 0.0
    ) -> dict:
        """
        Applies a list of effects to an audio file and exports the output.
        """
        try:
            if not os.path.exists(input_path):
                raise FileNotFoundError(f"Source file not found: {input_path}")
                
            logger.info(f"Applying effects to: {input_path} -> {output_path}")
            
            # Load audio using librosa (keep original sample rate and stereo)
            y, sr = librosa.load(input_path, sr=None, mono=False)
            
            # 1. Pitch Shift first
            if pitch_shift_semitones != 0:
                y = self.pitch_shift(y, sr, pitch_shift_semitones)
                
            # Create a Pedalboard container
            board = Pedalboard()
            
            # 2. Apply EQ Filters
            if eq_low != 0:
                board.append(PeakFilter(cutoff_frequency_hz=150.0, gain_db=eq_low, q=1.0))
            if eq_mid != 0:
                board.append(PeakFilter(cutoff_frequency_hz=1000.0, gain_db=eq_mid, q=1.0))
            if eq_high != 0:
                board.append(PeakFilter(cutoff_frequency_hz=4000.0, gain_db=eq_high, q=1.0))
                
            # 3. Apply Compressor
            if compression_thresh < 0:
                board.append(Compressor(threshold_db=compression_thresh, ratio=4.0))
                
            # 4. Apply Delay
            if delay_feedback > 0:
                board.append(Delay(delay_seconds=delay_time, feedback=delay_feedback, mix=0.25))
                
            # 5. Apply Reverb
            if reverb_room_size > 0:
                board.append(Reverb(room_size=reverb_room_size, wet_level=0.3, dry_level=0.7))
                
            # Apply pedalboard to numpy array
            # Note: Pedalboard expects stereo arrays of shape (channels, samples)
            # If mono, it will be (samples,).
            effected = board(y, sr)
            
            # Save using soundfile
            # Soundfile expects (samples, channels) on output, so transpose back if stereo
            os.makedirs(os.path.dirname(output_path), exist_ok=True)
            if effected.ndim > 1:
                sf.write(output_path, effected.T, sr)
            else:
                sf.write(output_path, effected, sr)
                
            logger.info(f"Effects applied successfully. Saved to: {output_path}")
            return {
                "success": True,
                "output_path": output_path
            }
            
        except Exception as e:
            logger.error(f"Error applying effects: {e}")
            return {
                "success": False,
                "error": str(e)
            }

if __name__ == "__main__":
    # Test block
    import sys
    if len(sys.argv) > 1:
        engine = AudioEffectsEngine()
        res = engine.apply_effects(sys.argv[1], "./outputs/effected_test.wav", eq_low=6.0, reverb_room_size=0.6)
        print("Result:", res)
    else:
        print("Please provide a file to test the effects engine.")
