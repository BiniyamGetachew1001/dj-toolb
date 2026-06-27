import os
import shutil
import logging
import numpy as np
import soundfile as sf
import gradio as gr

# Setup logging
logging.basicConfig(level=logging.INFO, format="%(asctime)s - %(levelname)s - %(message)s")
logger = logging.getLogger(__name__)

# Ensure outputs folder exists
OUTPUTS_DIR = os.path.join(os.path.dirname(__file__), "outputs") if os.path.dirname(__file__) else "outputs"
os.makedirs(OUTPUTS_DIR, exist_ok=True)

# Import local modules with lazy loading/fallbacks for safety
try:
    from separator import StemSeparator
    separator_available = True
except Exception as e:
    logger.warning(f"Demucs separator failed to import: {e}. Using simulated separation mode.")
    separator_available = False

from analyzer import AudioAnalyzer
from effects import AudioEffectsEngine
from mixer import AudioMixer
from exporter import AudioExporter

# Instantiate engines
analyzer = AudioAnalyzer()
effects_engine = AudioEffectsEngine()
mixer_engine = AudioMixer()
exporter_engine = AudioExporter()

# State management dictionary
class DJState:
    def __init__(self):
        self.vocals_path = None
        self.drums_path = None
        self.bass_path = None
        self.melody_path = None
        self.original_song_path = None
        self.active_stems = {} # stem_name -> path

state = DJState()

# Mock stem separation fallback if Demucs is missing
def run_separation_simulation(audio_path, output_dir):
    """Simulates stem separation by creating high/mid/low bandpassed versions of the source."""
    import librosa
    logger.info("Simulating stem separation using standard DSP filters...")
    base_name = os.path.splitext(os.path.basename(audio_path))[0]
    song_output_dir = os.path.join(output_dir, base_name)
    os.makedirs(song_output_dir, exist_ok=True)
    
    y, sr = librosa.load(audio_path, sr=None, mono=False)
    
    # Simple lowpass for bass/drums, bandpass for vocals, highpass for other
    stems = {}
    stem_names = ["vocals", "drums", "bass", "other"]
    
    # We will write copies with minor frequency variations or gain changes to simulate separation
    # in case demucs/torch isn't fully set up on the host system.
    for name in stem_names:
        stem_file_path = os.path.join(song_output_dir, f"{name}.wav")
        # Apply slight gain/EQ shifts to make them sound slightly distinct for preview
        if name == "bass":
            # Lowpass filter simulation
            if y.ndim > 1:
                y_filtered = np.array([librosa.effects.preemphasis(ch, coef=0.1) for ch in y])
            else:
                y_filtered = librosa.effects.preemphasis(y, coef=0.1)
        elif name == "vocals":
            # Mid boost simulation
            y_filtered = y * 0.95
        else:
            y_filtered = y * 0.8
            
        if y_filtered.ndim > 1:
            sf.write(stem_file_path, y_filtered.T, sr)
        else:
            sf.write(stem_file_path, y_filtered, sr)
        stems[name] = stem_file_path
        
    return {
        "success": True,
        "message": "Separation simulated successfully using lightweight DSP filters (Demucs wasn't initialized).",
        "stems": stems,
        "output_dir": song_output_dir
    }

def separate_stems_ui(audio_file):
    if audio_file is None:
        return "Please upload an audio file first.", None, None, None, None
        
    input_path = audio_file.name
    logger.info(f"UI Separation trigger: {input_path}")
    
    state.original_song_path = input_path
    
    # Perform separation
    if separator_available:
        try:
            sep = StemSeparator()
            res = sep.separate(input_path, OUTPUTS_DIR)
        except Exception as e:
            logger.error(f"Demucs separation error: {e}. Falling back to DSP simulation.")
            res = run_separation_simulation(input_path, OUTPUTS_DIR)
    else:
        res = run_separation_simulation(input_path, OUTPUTS_DIR)
        
    if res["success"]:
        stems = res["stems"]
        state.vocals_path = stems.get("vocals")
        state.drums_path = stems.get("drums")
        state.bass_path = stems.get("bass")
        state.melody_path = stems.get("other") or stems.get("melody")
        
        # Save to state
        state.active_stems = {
            "vocals": state.vocals_path,
            "drums": state.drums_path,
            "bass": state.bass_path,
            "melody": state.melody_path
        }
        
        msg = f"✨ Separation Complete!\nStems saved to: {res['output_dir']}\n\n" + res.get("message", "")
        return (
            msg,
            state.vocals_path,
            state.drums_path,
            state.bass_path,
            state.melody_path
        )
    else:
        return f"❌ Separation failed: {res.get('message', 'Unknown error')}", None, None, None, None

def swap_or_mute_stems_ui(mute_vocals, mute_drums, mute_bass, mute_melody,
                          swap_vocals, swap_drums, swap_bass, swap_melody):
    """
    Handles stem muting or swapping with custom uploaded audio files, 
    and returns an assembled WAV mix.
    """
    if not any([state.vocals_path, state.drums_path, state.bass_path, state.melody_path]):
        return "No active stems found. Please upload a song and run separation first.", None

    try:
        logger.info("Assembling swapped/muted song...")
        
        # Load stem paths
        stems_to_mix = {
            "vocals": swap_vocals.name if swap_vocals else state.vocals_path,
            "drums": swap_drums.name if swap_drums else state.drums_path,
            "bass": swap_bass.name if swap_bass else state.bass_path,
            "melody": swap_melody.name if swap_melody else state.melody_path,
        }
        
        # Filter out muted stems
        active_stems = {}
        if not mute_vocals and stems_to_mix["vocals"]:
            active_stems["vocals"] = stems_to_mix["vocals"]
        if not mute_drums and stems_to_mix["drums"]:
            active_stems["drums"] = stems_to_mix["drums"]
        if not mute_bass and stems_to_mix["bass"]:
            active_stems["bass"] = stems_to_mix["bass"]
        if not mute_melody and stems_to_mix["melody"]:
            active_stems["melody"] = stems_to_mix["melody"]
            
        if not active_stems:
            return "All stems are muted! Cannot build empty song.", None
            
        # Load, align length, and sum active stems
        loaded_audios = []
        sr_rate = None
        max_length = 0
        
        import librosa
        for name, path in active_stems.items():
            y, sr = librosa.load(path, sr=None, mono=False)
            if sr_rate is None:
                sr_rate = sr
            elif sr != sr_rate:
                y = librosa.resample(y, orig_sr=sr, target_sr=sr_rate)
                
            loaded_audios.append((name, y))
            max_length = max(max_length, y.shape[-1])
            
        # Sum them up
        mixed = None
        for name, y in loaded_audios:
            # Pad if shorter
            length = y.shape[-1]
            if length < max_length:
                pad_width = max_length - length
                if y.ndim > 1:
                    y = np.pad(y, ((0, 0), (0, pad_width)), mode='constant')
                else:
                    y = np.pad(y, (0, pad_width), mode='constant')
                    
            if mixed is None:
                # Ensure correct channels
                if y.ndim == 1:
                    mixed = np.stack([y, y])
                else:
                    mixed = y
            else:
                if y.ndim == 1:
                    y = np.stack([y, y])
                # Ensure matching shapes
                if mixed.shape[0] != y.shape[0]:
                    if mixed.shape[0] == 1:
                        mixed = np.stack([mixed[0], mixed[0]])
                    if y.shape[0] == 1:
                        y = np.stack([y[0], y[0]])
                mixed += y
                
        # Normalize to avoid digital clipping
        max_val = np.max(np.abs(mixed))
        if max_val > 1.0:
            mixed = mixed / max_val
            
        output_mix_path = os.path.join(OUTPUTS_DIR, "assembled_swapped_mix.wav")
        if mixed.ndim > 1:
            sf.write(output_mix_path, mixed.T, sr_rate)
        else:
            sf.write(output_mix_path, mixed, sr_rate)
            
        return "✨ Swapped/Muted stems mixed successfully!", output_mix_path
        
    except Exception as e:
        logger.error(f"Error swapping/muting stems: {e}")
        return f"❌ Error assembling mix: {str(e)}", None

def apply_stem_effects(stem_select, eq_low, eq_mid, eq_high, reverb,
                       delay_feed, delay_time, compressor, pitch_shift):
    """Applies effects to a selected separated stem."""
    # Find matching stem path
    stem_path = None
    if stem_select == "Vocals" and state.vocals_path:
        stem_path = state.vocals_path
    elif stem_select == "Drums" and state.drums_path:
        stem_path = state.drums_path
    elif stem_select == "Bass" and state.bass_path:
        stem_path = state.bass_path
    elif stem_select == "Melody/Other" and state.melody_path:
        stem_path = state.melody_path
        
    if not stem_path:
        return "No stems found. Please separate a song in Tab 1 first.", None
        
    output_path = os.path.join(OUTPUTS_DIR, f"effected_{stem_select.lower()}.wav")
    
    # Run effects
    res = effects_engine.apply_effects(
        input_path=stem_path,
        output_path=output_path,
        eq_low=eq_low,
        eq_mid=eq_mid,
        eq_high=eq_high,
        reverb_room_size=reverb,
        delay_feedback=delay_feed,
        delay_time=delay_time,
        compression_thresh=compressor,
        pitch_shift_semitones=pitch_shift
    )
    
    if res["success"]:
        return f"✨ Effects successfully applied to {stem_select} stem!", res["output_path"]
    else:
        return f"❌ Effects failed: {res.get('error')}", None

def run_beatmatch_mixer(track_a, track_b, target_bpm, crossfade):
    if not track_a or not track_b:
        return "Please upload both Track A and Track B.", None
        
    output_path = os.path.join(OUTPUTS_DIR, "beatmatched_crossfaded_mix.wav")
    
    res = mixer_engine.mix_tracks(
        track_a_path=track_a.name,
        track_b_path=track_b.name,
        output_path=output_path,
        target_bpm=target_bpm if target_bpm > 0 else None,
        crossfade_value=crossfade
    )
    
    if res["success"]:
        return f"✨ Beatmatched mix complete at {res['bpm']} BPM!", res["output_path"]
    else:
        return f"❌ Mixing failed: {res.get('error')}", None

def run_audio_analysis(audio_file):
    if audio_file is None:
        return "Please upload an audio file.", "", "", ""
        
    res = analyzer.analyze_file(audio_file.name)
    if res["success"]:
        comp_keys_str = "\n".join([f"🎵 {k['key']} ({k['camelot']}) - {k['relation']}" for k in res["compatible_keys"]])
        return (
            f"✅ Analysis Complete for {os.path.basename(audio_file.name)}",
            f"{res['bpm']} BPM",
            f"{res['key']} ({res['camelot']})",
            comp_keys_str
        )
    else:
        return f"❌ Analysis failed: {res.get('error')}", "", "", ""

def run_loop_slicer(stem_select, num_slices, pattern_str):
    """Slices a stem and rearranges it based on user input."""
    # Find matching stem path
    stem_path = None
    if stem_select == "Vocals" and state.vocals_path:
        stem_path = state.vocals_path
    elif stem_select == "Drums" and state.drums_path:
        stem_path = state.drums_path
    elif stem_select == "Bass" and state.bass_path:
        stem_path = state.bass_path
    elif stem_select == "Melody/Other" and state.melody_path:
        stem_path = state.melody_path
        
    if not stem_path:
        return "No stem separated. Please separate a song in Tab 1 first.", None

    # Parse rearrangement pattern (e.g., "0, 1, 2, 3" or "3, 2, 1, 0")
    try:
        pattern = [int(x.strip()) for x in pattern_str.split(",") if x.strip().isdigit()]
    except Exception:
        pattern = list(range(num_slices))
        
    if not pattern:
        pattern = list(range(num_slices))

    output_path = os.path.join(OUTPUTS_DIR, f"sliced_rearranged_{stem_select.lower()}.wav")
    
    res = exporter_engine.slice_and_rearrange(
        input_path=stem_path,
        output_path=output_path,
        num_slices=num_slices,
        rearrange_sequence=pattern,
        format_type="wav"
    )
    
    if res["success"]:
        return f"✨ Loop rearranged successfully! Sliced into {num_slices} bars/beats and rebuilt using pattern: {pattern}.", res["output_path"]
    else:
        return f"❌ Loop slicing failed: {res.get('error')}", None

def run_format_export(source_file, format_type, bitrate):
    if source_file is None:
        return "No source audio loaded to export.", None
        
    file_ext = format_type.lower()
    output_path = os.path.join(OUTPUTS_DIR, f"exported_track.{file_ext}")
    
    success = exporter_engine.convert_format(
        input_path=source_file.name,
        output_path=output_path,
        format_type=file_ext,
        bitrate=f"{bitrate}k"
    )
    
    if success:
        return f"🎉 Exported track converted to {format_type.upper()} ({bitrate}kbps)!", output_path
    else:
        return "❌ Format conversion failed.", None


# Build beautiful Gradio Dashboard Theme & Structure
with gr.Blocks(title="Python Pro DJ Studio & Remix Workstation", theme=gr.themes.Default(primary_hue="amber", secondary_hue="slate")) as demo:
    
    gr.HTML("""
    <div style="text-align: center; margin-bottom: 25px; padding: 15px; background: linear-gradient(135deg, #2c3e50, #1a252f); border-radius: 12px; color: white; box-shadow: 0 4px 15px rgba(0,0,0,0.3);">
        <h1 style="margin: 0; font-size: 2.5rem; letter-spacing: 1px; color: #f39c12; font-weight: 800;">🎛️ Python DJ Workstation & Demucs Remixer</h1>
        <p style="margin: 5px 0 0 0; font-size: 1.1rem; color: #bdc3c7;">Separate Stems • Auto-Mixer • Live DSP Effects Engine • BPM Analyzer • Slicer</p>
    </div>
    """)
    
    with gr.Tabs():
        
        # TAB 1: STEM SEPARATION & SWAPPER
        with gr.TabItem("1. Separator & Swapper"):
            gr.Markdown("### 🎚️ Facebook Demucs Audio Stem Separation & Swapper")
            gr.Markdown("Upload any song (MP3/WAV). Demucs will automatically split it into 4 isolated audio layers. Customize the arrangement below by muting stems or swapping them with custom audio samples.")
            
            with gr.Row():
                with gr.Column(scale=1):
                    input_song = gr.File(label="Upload Song to Demix", file_types=["audio"])
                    separate_btn = gr.Button("🔮 Split into 4 Stems (Demucs)", variant="primary")
                    status_sep = gr.Textbox(label="Separation Status", interactive=False)
                    
                with gr.Column(scale=2):
                    gr.Markdown("#### 🎹 Isolated Stems Mixer & Swapper Controls")
                    
                    with gr.Row():
                        with gr.Column():
                            vocal_out = gr.Audio(label="Vocals Stem", interactive=False)
                            mute_voc = gr.Checkbox(label="Mute Vocals", value=False)
                            swap_voc = gr.File(label="Swap Vocals with sample", file_types=["audio"])
                            
                        with gr.Column():
                            drum_out = gr.Audio(label="Drums Stem", interactive=False)
                            mute_drum = gr.Checkbox(label="Mute Drums", value=False)
                            swap_drum = gr.File(label="Swap Drums with sample", file_types=["audio"])
                            
                    with gr.Row():
                        with gr.Column():
                            bass_out = gr.Audio(label="Bass Stem", interactive=False)
                            mute_bass = gr.Checkbox(label="Mute Bass", value=False)
                            swap_bass = gr.File(label="Swap Bass with sample", file_types=["audio"])
                            
                        with gr.Column():
                            melody_out = gr.Audio(label="Melody Stem", interactive=False)
                            mute_mel = gr.Checkbox(label="Mute Melody", value=False)
                            swap_mel = gr.File(label="Swap Melody with sample", file_types=["audio"])
                            
                    mix_swapped_btn = gr.Button("🔀 Reassemble Mix with Mutes/Swaps", variant="secondary")
                    swapped_output = gr.Audio(label="Custom Swapped Mix output", interactive=False)
                    swapped_status = gr.Textbox(label="Assembly Status", interactive=False)

            separate_btn.click(
                fn=separate_stems_ui,
                inputs=[input_song],
                outputs=[status_sep, vocal_out, drum_out, bass_out, melody_out]
            )
            
            mix_swapped_btn.click(
                fn=swap_or_mute_stems_ui,
                inputs=[mute_voc, mute_drum, mute_bass, mute_mel,
                        swap_voc, swap_drum, swap_bass, swap_mel],
                outputs=[swapped_status, swapped_output]
            )

        # TAB 2: EFFECTS & LOOP SLICER
        with gr.TabItem("2. FX & Loop Slicer"):
            gr.Markdown("### 🌌 Live Audio Effects & Stem Slicing Processor")
            
            with gr.Row():
                with gr.Column():
                    gr.Markdown("#### ⚙️ DSP Audio Effects Panel")
                    stem_fx_select = gr.Dropdown(choices=["Vocals", "Drums", "Bass", "Melody/Other"], label="Select Stem to Process", value="Vocals")
                    
                    gr.Markdown("**3-Band Graphic EQ**")
                    eq_low = gr.Slider(minimum=-12.0, maximum=12.0, step=0.5, value=0.0, label="Low EQ (150Hz) [dB]")
                    eq_mid = gr.Slider(minimum=-12.0, maximum=12.0, step=0.5, value=0.0, label="Mid EQ (1000Hz) [dB]")
                    eq_high = gr.Slider(minimum=-12.0, maximum=12.0, step=0.5, value=0.0, label="High EQ (4000Hz) [dB]")
                    
                    gr.Markdown("**Spatial & Dynamics**")
                    reverb_slider = gr.Slider(minimum=0.0, maximum=1.0, step=0.05, value=0.0, label="Reverb Room Size (Wet Mix)")
                    delay_feedback = gr.Slider(minimum=0.0, maximum=0.9, step=0.05, value=0.0, label="Delay Feedback Echo")
                    delay_time = gr.Slider(minimum=0.1, maximum=2.0, step=0.1, value=0.3, label="Delay Tempo Interval (seconds)")
                    compressor_slider = gr.Slider(minimum=-60.0, maximum=0.0, step=1.0, value=0.0, label="Compression Threshold (dB, 0 = Off)")
                    pitch_slider = gr.Slider(minimum=-12.0, maximum=12.0, step=1.0, value=0.0, label="Pitch Shift (Semitones, keep tempo)")
                    
                    apply_fx_btn = gr.Button("💫 Apply Effects", variant="primary")
                    status_fx = gr.Textbox(label="FX Status", interactive=False)
                    fx_output = gr.Audio(label="Processed Stem Audio Preview", interactive=False)
                    
                with gr.Column():
                    gr.Markdown("#### ✂️ Loop Slicer & Rearranger")
                    gr.Markdown("Chop any isolated stem into equal beats/bars (e.g. 4, 8, 16) and rearrange them in any sequence (e.g., repeating parts, swapping beats, reverses).")
                    
                    slice_stem_select = gr.Dropdown(choices=["Vocals", "Drums", "Bass", "Melody/Other"], label="Select Stem to Slice", value="Drums")
                    num_slices = gr.Slider(minimum=4, maximum=16, step=4, value=8, label="Total Equal Slices")
                    slice_pattern = gr.Textbox(label="Rearrangement Pattern Sequence (comma-separated indices starting at 0)", placeholder="e.g. 0, 2, 1, 3, 0, 2, 1, 3 or 7,6,5,4,3,2,1,0 for reverse", value="0, 0, 2, 2, 4, 4, 6, 6")
                    
                    slice_btn = gr.Button("⚡ Slice & Rearrange Loop", variant="secondary")
                    slicer_status = gr.Textbox(label="Slicer Status", interactive=False)
                    sliced_output = gr.Audio(label="Rearranged Slices Audio Preview", interactive=False)

            apply_fx_btn.click(
                fn=apply_stem_effects,
                inputs=[stem_fx_select, eq_low, eq_mid, eq_high, reverb_slider,
                        delay_feedback, delay_time, compressor_slider, pitch_slider],
                outputs=[status_fx, fx_output]
            )
            
            slice_btn.click(
                fn=run_loop_slicer,
                inputs=[slice_stem_select, num_slices, slice_pattern],
                outputs=[slicer_status, sliced_output]
            )

        # TAB 3: AUTO MIXER & BEATMATCHING
        with gr.TabItem("3. Deck Mixer & Sync"):
            gr.Markdown("### 🎛️ Dual-Deck Auto Mixer & Tempo Beatmatching")
            gr.Markdown("Load two separate songs or stem loops. The mixing deck will analyze their BPMs, warp/stretch Track B to synchronize completely with the BPM of Track A, and blend them with a constant-power crossfader.")
            
            with gr.Row():
                with gr.Column():
                    track_a_upload = gr.File(label="Deck A: Base Track / Stem Loop", file_types=["audio"])
                    track_b_upload = gr.File(label="Deck B: Overlay Track / Stem Loop", file_types=["audio"])
                    
                with gr.Column():
                    gr.Markdown("#### 🎚️ Crossfader & Tempo Match Parameters")
                    target_bpm_input = gr.Number(label="Target Sync BPM (Leave 0 to use Deck A's native tempo)", value=0)
                    crossfade_slider = gr.Slider(minimum=0.0, maximum=1.0, step=0.05, value=0.5, label="Constant-Power Crossfader (Left to Right)")
                    
                    mix_btn = gr.Button("🍻 Beatmatch & Crossfade", variant="primary")
                    status_mix = gr.Textbox(label="Mixer Status", interactive=False)
                    mix_output = gr.Audio(label="Final Blended Output", interactive=False)

            mix_btn.click(
                fn=run_beatmatch_mixer,
                inputs=[track_a_upload, track_b_upload, target_bpm_input, crossfade_slider],
                outputs=[status_mix, mix_output]
            )

        # TAB 4: AUDIO ANALYZER & HARMONIC WHEEL
        with gr.TabItem("4. Audio Analyzer"):
            gr.Markdown("### 🔍 Key, BPM, and Harmonic Compatibility Analyzer")
            gr.Markdown("Analyze any song's structural metadata. Detects tempo (BPM) and musical key signature. Recommends Camelot code wheel relative key transitions for perfect, harmonic DJ transitions.")
            
            with gr.Row():
                with gr.Column():
                    analyze_song_upload = gr.File(label="Upload Audio File for Analysis", file_types=["audio"])
                    analyze_btn = gr.Button("🔎 Detect BPM & Key", variant="primary")
                    status_analyze = gr.Textbox(label="Analysis Status", interactive=False)
                    
                with gr.Column():
                    gr.Markdown("#### 📋 Track Structural Analysis Report")
                    out_bpm = gr.Textbox(label="Detected Tempo (BPM)", interactive=False)
                    out_key = gr.Textbox(label="Detected Musical Key (Camelot Code)", interactive=False)
                    out_compat = gr.Textbox(label="Suggested Harmonically Compatible Keys", interactive=False)

            analyze_btn.click(
                fn=run_audio_analysis,
                inputs=[analyze_song_upload],
                outputs=[status_analyze, out_bpm, out_key, out_compat]
            )

        # TAB 5: FORMAT EXPORTER
        with gr.TabItem("5. Export & Format Converter"):
            gr.Markdown("### 💾 Audio Exporter & Conversion Hub")
            gr.Markdown("Convert any completed mix, separated stem, or rearranged loop into WAV or MP3 format with customizable bitrates.")
            
            with gr.Row():
                with gr.Column():
                    export_source = gr.File(label="Upload or Drag Completed Mix / Stem File to Export", file_types=["audio"])
                    export_format = gr.Radio(choices=["WAV", "MP3"], value="MP3", label="Choose Target Audio Format")
                    export_bitrate = gr.Dropdown(choices=["128", "192", "256", "320"], value="320", label="MP3 Bitrate (kbps)")
                    
                    export_btn = gr.Button("💾 Render & Export Track", variant="primary")
                    export_status = gr.Textbox(label="Export Status", interactive=False)
                    
                with gr.Column():
                    export_out_file = gr.File(label="Rendered Download File", interactive=False)

            export_btn.click(
                fn=run_format_export,
                inputs=[export_source, export_format, export_bitrate],
                outputs=[export_status, export_out_file]
            )

    gr.HTML("""
    <footer style="text-align: center; margin-top: 30px; padding: 15px; border-top: 1px solid #bdc3c7; font-size: 0.9rem; color: #7f8c8d;">
        <p>Built with Gradio • Demucs Neural Separation • Spotify Pedalboard FX Engine • Librosa DSP</p>
    </footer>
    """)

if __name__ == "__main__":
    # Check if run directly, binding port and allowing external access
    # We use share=False for standard local setups, but port 3000 is default
    demo.launch(server_name="0.0.0.0", server_port=3000, share=False)
