import librosa
import numpy as np
import logging

logger = logging.getLogger(__name__)

# Key names lists
KEYS_MAJOR = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B']
KEYS_MINOR = ['Cm', 'C#m', 'Dm', 'D#m', 'Em', 'Fm', 'F#m', 'Gm', 'G#m', 'Am', 'A#m', 'Bm']

# Krumhansl-Schmuckler Key Profiles for Major and Minor
PROFILE_MAJOR = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88]
PROFILE_MINOR = [6.33, 2.68, 3.52, 5.38, 2.60, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17]

# Camelot Wheel Mapping
CAMELOT_MAP = {
    # Major (B)
    'C': '8B', 'C#': '3B', 'D': '10B', 'D#': '5B', 'E': '12B', 'F': '7B',
    'F#': '2B', 'G': '9B', 'G#': '4B', 'A': '11B', 'A#': '6B', 'B': '1B',
    # Minor (A)
    'Cm': '5A', 'C#m': '12A', 'Dm': '7A', 'D#m': '2A', 'Em': '9A', 'Fm': '4A',
    'F#m': '11A', 'Gm': '6A', 'G#m': '1A', 'Am': '8A', 'A#m': '3A', 'Bm': '10A'
}

# Reverse Camelot Map to find name from Camelot Code
REVERSE_CAMELOT = {v: k for k, v in CAMELOT_MAP.items()}

class AudioAnalyzer:
    def __init__(self):
        pass

    def detect_bpm(self, y, sr) -> float:
        """
        Detects the tempo (BPM) of the given audio signal.
        """
        try:
            # Librosa 0.10+ returns tempo as an array or a float
            onset_env = librosa.onset.onset_strength(y=y, sr=sr)
            tempo, _ = librosa.beat.beat_track(onset_envelope=onset_env, sr=sr)
            
            # Extract float value
            if isinstance(tempo, np.ndarray):
                bpm = float(tempo[0]) if len(tempo) > 0 else 120.0
            else:
                bpm = float(tempo)
                
            return round(bpm, 2)
        except Exception as e:
            logger.error(f"Error detecting BPM: {e}")
            return 120.0

    def detect_key(self, y, sr) -> str:
        """
        Detects the musical key using Krumhansl-Schmuckler profile correlation.
        """
        try:
            # Get chromagram
            chroma = librosa.feature.chroma_cqt(y=y, sr=sr)
            chroma_mean = np.mean(chroma, axis=1)
            
            best_corr = -1.0
            best_key = "C"
            
            # Test all major keys (0 to 11 rotations)
            for i in range(12):
                rotated_profile = np.roll(PROFILE_MAJOR, i)
                corr = np.corrcoef(chroma_mean, rotated_profile)[0, 1]
                if corr > best_corr:
                    best_corr = corr
                    best_key = KEYS_MAJOR[i]
                    
            # Test all minor keys (0 to 11 rotations)
            for i in range(12):
                rotated_profile = np.roll(PROFILE_MINOR, i)
                corr = np.corrcoef(chroma_mean, rotated_profile)[0, 1]
                if corr > best_corr:
                    best_corr = corr
                    best_key = KEYS_MINOR[i]
                    
            return best_key
        except Exception as e:
            logger.error(f"Error detecting Key: {e}")
            return "C"

    def get_camelot_code(self, key: str) -> str:
        """Returns the Camelot code for a standard key string."""
        return CAMELOT_MAP.get(key, "Unknown")

    def get_compatible_keys(self, key: str) -> list:
        """
        Suggests harmonically compatible keys using the Camelot Wheel.
        Compatible keys:
        - Same code (energy change / vertical transition)
        - +/- 1 hour (adjacent steps)
        - Major to minor / minor to major transition (A <-> B)
        """
        code = self.get_camelot_code(key)
        if code == "Unknown":
            return []
            
        number = int(code[:-1])
        letter = code[-1]
        
        # Calculate adjacent numbers (wrap around 1 to 12)
        prev_num = 12 if number == 1 else number - 1
        next_num = 1 if number == 12 else number + 1
        opposite_letter = 'B' if letter == 'A' else 'A'
        
        compatible_codes = [
            f"{number}{opposite_letter}",  # Same number, different mode
            f"{prev_num}{letter}",          # Step back
            f"{next_num}{letter}"           # Step forward
        ]
        
        suggestions = []
        for c in compatible_codes:
            name = REVERSE_CAMELOT.get(c, "")
            if name:
                suggestions.append({
                    "key": name,
                    "camelot": c,
                    "relation": "Relative Key" if c.endswith(opposite_letter) else "Adjacent Key"
                })
                
        return suggestions

    def analyze_file(self, file_path: str) -> dict:
        """
        Fully analyzes a file for BPM, key, and compatible mixes.
        """
        try:
            logger.info(f"Loading and analyzing file: {file_path}")
            # Load only the first 60 seconds of the track to speed up analysis
            y, sr = librosa.load(file_path, duration=60.0)
            
            bpm = self.detect_bpm(y, sr)
            key = self.detect_key(y, sr)
            camelot = self.get_camelot_code(key)
            compatible = self.get_compatible_keys(key)
            
            return {
                "success": True,
                "bpm": bpm,
                "key": key,
                "camelot": camelot,
                "compatible_keys": compatible
            }
        except Exception as e:
            logger.error(f"Failed to analyze file {file_path}: {e}")
            return {
                "success": False,
                "error": str(e)
            }

if __name__ == "__main__":
    import sys
    if len(sys.argv) > 1:
        analyzer = AudioAnalyzer()
        res = analyzer.analyze_file(sys.argv[1])
        print("Analysis:", res)
    else:
        print("Please provide a file to test the audio analyzer.")
