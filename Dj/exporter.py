import os
import numpy as np
import soundfile as sf
import librosa
import logging
from pydub import AudioSegment

logger = logging.getLogger(__name__)

class AudioExporter:
    def __init__(self):
        pass

    def convert_format(self, input_path: str, output_path: str, format_type: str = "wav", bitrate: str = "320k") -> bool:
        """
        Converts an audio file between WAV and MP3 formats.
        Uses Pydub for MP3 encoding/decoding.
        """
        try:
            logger.info(f"Converting format: {input_path} -> {output_path} (Format: {format_type})")
            
            # Load input
            if input_path.lower().endswith('.wav'):
                sound = AudioSegment.from_wav(input_path)
            elif input_path.lower().endswith('.mp3'):
                sound = AudioSegment.from_mp3(input_path)
            else:
                sound = AudioSegment.from_file(input_path)

            # Export
            os.makedirs(os.path.dirname(output_path), exist_ok=True)
            sound.export(output_path, format=format_type.lower(), bitrate=bitrate)
            logger.info("Format conversion completed.")
            return True
            
        except Exception as e:
            logger.error(f"Error converting audio format: {e}")
            logger.info("Attempting backup conversion using soundfile (WAV only)...")
            try:
                # Fallback to soundfile for WAV format
                if format_type.lower() == "wav":
                    y, sr = librosa.load(input_path, sr=None, mono=False)
                    if y.ndim > 1:
                        sf.write(output_path, y.T, sr)
                    else:
                        sf.write(output_path, y, sr)
                    return True
                raise e
            except Exception as fe:
                logger.error(f"Backup format conversion failed: {fe}")
                return False

    def slice_and_rearrange(
        self,
        input_path: str,
        output_path: str,
        num_slices: int = 8,
        rearrange_sequence: list = None,
        format_type: str = "wav"
    ) -> dict:
        """
        Slices the input audio file into N equal pieces (bars/beats),
        and rebuilds it by concatenating them in the specified sequence order.
        Example rearrange_sequence: [0, 2, 1, 3, 0, 2, 1, 3] (for 4 slices)
        """
        try:
            if not os.path.exists(input_path):
                raise FileNotFoundError(f"Input file not found: {input_path}")

            logger.info(f"Slicing audio: {input_path} into {num_slices} segments...")
            y, sr = librosa.load(input_path, sr=None, mono=False)

            # Determine samples per slice
            total_samples = y.shape[-1]
            samples_per_slice = total_samples // num_slices

            # Extract all slices
            slices = []
            for i in range(num_slices):
                start = i * samples_per_slice
                end = start + samples_per_slice if i < num_slices - 1 else total_samples
                
                if y.ndim > 1:
                    slice_data = y[:, start:end]
                else:
                    slice_data = y[start:end]
                slices.append(slice_data)

            # Use default sequential order if none provided
            if rearrange_sequence is None:
                rearrange_sequence = list(range(num_slices))

            logger.info(f"Rearranging slices with pattern: {rearrange_sequence}")
            
            # Concatenate slices in requested order
            rearranged_slices = []
            for index in rearrange_sequence:
                # Wrap indices to protect against index out of range
                idx = index % num_slices
                rearranged_slices.append(slices[idx])

            # Concatenate numpy arrays
            rearranged_audio = np.concatenate(rearranged_slices, axis=-1)

            # Write temp file
            temp_wav = output_path + ".temp.wav"
            os.makedirs(os.path.dirname(output_path), exist_ok=True)
            
            if rearranged_audio.ndim > 1:
                sf.write(temp_wav, rearranged_audio.T, sr)
            else:
                sf.write(temp_wav, rearranged_audio, sr)

            # Convert to target format if not wav
            if format_type.lower() != "wav":
                success = self.convert_format(temp_wav, output_path, format_type=format_type)
                if os.path.exists(temp_wav):
                    os.remove(temp_wav)
                if not success:
                    raise Exception("Format conversion failed during slicing export.")
            else:
                # Rename temp file to output path
                if os.path.exists(output_path):
                    os.remove(output_path)
                os.rename(temp_wav, output_path)

            logger.info(f"Loop slicing and export completed: {output_path}")
            return {
                "success": True,
                "output_path": output_path,
                "num_slices": num_slices,
                "pattern": rearrange_sequence
            }

        except Exception as e:
            logger.error(f"Error slicing and rearranging audio: {e}")
            return {
                "success": False,
                "error": str(e)
            }

if __name__ == "__main__":
    # Test block
    import sys
    if len(sys.argv) > 1:
        exporter = AudioExporter()
        # Test rearranging first 4 slices in reverse
        res = exporter.slice_and_rearrange(sys.argv[1], "./outputs/rearranged_test.wav", num_slices=4, rearrange_sequence=[3, 2, 1, 0])
        print("Slicer result:", res)
    else:
        print("Please provide an audio file to test the exporter module.")
