import os
import torch
import shutil
import logging
from pathlib import Path

# Configure logging
logging.basicConfig(level=logging.INFO, format="%(asctime)s - %(levelname)s - %(message)s")
logger = logging.getLogger(__name__)

class StemSeparator:
    def __init__(self, model_name="htdemucs"):
        """
        Initializes the Demucs Separator.
        model_name: "htdemucs" (default 4-stem model) or "htdemucs_ft"
        """
        self.model_name = model_name
        # Auto-detect device (CUDA, MPS for Mac, or CPU fallback)
        if torch.cuda.is_available():
            self.device = "cuda"
        elif hasattr(torch.backends, "mps") and torch.backends.mps.is_available():
            self.device = "mps"
        else:
            self.device = "cpu"
        
        logger.info(f"Using stem separation device: {self.device} with model: {self.model_name}")
        self.separator = None

    def _load_separator(self):
        """Lazy load separator to save memory when starting the app."""
        if self.separator is None:
            try:
                import demucs.api
                self.separator = demucs.api.Separator(
                    model=self.model_name,
                    device=self.device,
                    shifts=1,
                    overlap=0.25
                )
                logger.info("Demucs separator loaded successfully.")
            except ImportError:
                logger.error("Demucs is not installed. Run 'pip install demucs'.")
                raise ImportError("Demucs is not installed. Please install Demucs to run separation.")
            except Exception as e:
                logger.error(f"Error loading Demucs: {e}")
                raise e

    def separate(self, audio_path: str, output_dir: str) -> dict:
        """
        Separates the input audio file into 4 stems.
        Returns a dictionary with paths to the separated stems.
        """
        self._load_separator()
        
        if not os.path.exists(audio_path):
            raise FileNotFoundError(f"Input audio file not found: {audio_path}")
            
        os.makedirs(output_dir, exist_ok=True)
        base_name = Path(audio_path).stem
        song_output_dir = os.path.join(output_dir, base_name)
        os.makedirs(song_output_dir, exist_ok=True)
        
        logger.info(f"Starting separation for: {audio_path}")
        
        import demucs.api
        try:
            # Separate the audio file
            origin, stems = self.separator.separate_audio_file(audio_path)
            
            stem_paths = {}
            # Demucs 4-stem outputs: vocals, drums, bass, other
            for stem_name, stem_tensor in stems.items():
                stem_file_name = f"{stem_name}.wav"
                stem_file_path = os.path.join(song_output_dir, stem_file_name)
                
                # Save audio stem (using Demucs' saving utility)
                demucs.api.save_audio(
                    stem_tensor,
                    stem_file_path,
                    samplerate=self.separator.samplerate
                )
                stem_paths[stem_name] = stem_file_path
                logger.info(f"Saved stem '{stem_name}' to {stem_file_path}")
                
            return {
                "success": True,
                "message": "Separation completed successfully.",
                "stems": stem_paths,
                "output_dir": song_output_dir
            }
            
        except Exception as e:
            logger.error(f"Error during audio separation: {e}")
            return {
                "success": False,
                "message": f"Separation failed: {str(e)}",
                "stems": {}
            }

if __name__ == "__main__":
    # Standard quick test block
    import sys
    if len(sys.argv) > 1:
        sep = StemSeparator()
        result = sep.separate(sys.argv[1], "./outputs")
        print("Result:", result)
    else:
        print("Please provide an audio file path to run separator tests.")
