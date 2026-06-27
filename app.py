import gradio as gr
import os

os.makedirs("outputs", exist_ok=True)

with gr.Blocks(title="DJ Tool", theme=gr.themes.Soft()) as app:
    gr.Markdown("# 🎧 DJ Tool")
    gr.Markdown("Stem separation · Effects · Mixing · Analysis · Export")

    with gr.Tabs():

        with gr.Tab("🎵 Separator"):
            gr.Markdown("### Split any song into stems")
            sep_audio = gr.Audio(type="filepath", label="Upload Song (MP3 or WAV)")
            sep_btn = gr.Button("Separate Stems", variant="primary")
            with gr.Row():
                out_vocals = gr.Audio(label="Vocals", interactive=False)
                out_drums = gr.Audio(label="Drums", interactive=False)
            with gr.Row():
                out_bass = gr.Audio(label="Bass", interactive=False)
                out_other = gr.Audio(label="Melody / Other", interactive=False)
            sep_status = gr.Textbox(label="Status", interactive=False)

            def separate_stems(audio_path):
                if audio_path is None:
                    return None, None, None, None, "No file uploaded"
                try:
                    import subprocess, glob
                    result = subprocess.run(
                        ["python", "-m", "demucs", "--two-stems=no", "-o", "outputs", audio_path],
                        capture_output=True, text=True
                    )
                    base = os.path.splitext(os.path.basename(audio_path))[0]
                    stem_dir = glob.glob(f"outputs/htdemucs/{base}")[0]
                    vocals = f"{stem_dir}/vocals.wav"
                    drums  = f"{stem_dir}/drums.wav"
                    bass   = f"{stem_dir}/bass.wav"
                    other  = f"{stem_dir}/other.wav"
                    return vocals, drums, bass, other, "Done!"
                except Exception as e:
                    return None, None, None, None, f"Error: {str(e)}"

            sep_btn.click(separate_stems, inputs=sep_audio,
                          outputs=[out_vocals, out_drums, out_bass, out_other, sep_status])

        with gr.Tab("🎚️ Effects"):
            gr.Markdown("### Apply effects to a stem")
            fx_audio = gr.Audio(type="filepath", label="Upload Stem")
            with gr.Row():
                pitch = gr.Slider(-12, 12, value=0, step=1, label="Pitch Shift (semitones)")
                reverb = gr.Slider(0, 1, value=0.2, step=0.05, label="Reverb")
            with gr.Row():
                bass_boost = gr.Slider(-20, 20, value=0, step=1, label="Bass EQ (dB)")
                treble_boost = gr.Slider(-20, 20, value=0, step=1, label="Treble EQ (dB)")
            fx_btn = gr.Button("Apply Effects", variant="primary")
            fx_out = gr.Audio(label="Processed Audio", interactive=False)
            fx_status = gr.Textbox(label="Status", interactive=False)

            def apply_effects(audio_path, pitch_steps, reverb_amount, bass_db, treble_db):
                if audio_path is None:
                    return None, "No file uploaded"
                try:
                    import soundfile as sf
                    import numpy as np
                    import librosa
                    from pedalboard import Pedalboard, Reverb, LowShelfFilter, HighShelfFilter
                    y, sr = librosa.load(audio_path, sr=None, mono=False)
                    if y.ndim == 1:
                        y = y[np.newaxis, :]
                    if pitch_steps != 0:
                        y = np.array([librosa.effects.pitch_shift(ch, sr=sr, n_steps=pitch_steps) for ch in y])
                    board = Pedalboard([
                        LowShelfFilter(cutoff_frequency_hz=200, gain_db=bass_db),
                        HighShelfFilter(cutoff_frequency_hz=4000, gain_db=treble_db),
                        Reverb(room_size=reverb_amount),
                    ])
                    processed = board(y, sr)
                    out_path = "outputs/fx_output.wav"
                    sf.write(out_path, processed.T, sr)
                    return out_path, "Effects applied!"
                except Exception as e:
                    return None, f"Error: {str(e)}"

            fx_btn.click(apply_effects,
                         inputs=[fx_audio, pitch, reverb, bass_boost, treble_boost],
                         outputs=[fx_out, fx_status])

        with gr.Tab("📊 Analyzer"):
            gr.Markdown("### Detect BPM and musical key")
            ana_audio = gr.Audio(type="filepath", label="Upload Song")
            ana_btn = gr.Button("Analyze", variant="primary")
            with gr.Row():
                bpm_out = gr.Textbox(label="BPM")
                key_out = gr.Textbox(label="Key")
            compatible_out = gr.Textbox(label="Compatible Keys for Mixing")

            def analyze_audio(audio_path):
                if audio_path is None:
                    return "—", "—", "—"
                try:
                    import librosa
                    y, sr = librosa.load(audio_path, sr=None, mono=True)
                    tempo, _ = librosa.beat.beat_track(y=y, sr=sr)
                    chroma = librosa.feature.chroma_cqt(y=y, sr=sr)
                    chroma_mean = chroma.mean(axis=1)
                    notes = ['C','C#','D','D#','E','F','F#','G','G#','A','A#','B']
                    detected_key = notes[chroma_mean.argmax()]
                    compatible = {
                        'C':['G','F','Am','Em'],'G':['D','C','Em','Bm'],
                        'D':['A','G','Bm','F#m'],'A':['E','D','F#m','C#m'],
                        'F':['C','Bb','Dm','Am'],'Bb':['F','Eb','Gm','Dm'],
                    }
                    compat = compatible.get(detected_key, ['Try keys a 4th or 5th away'])
                    return f"{float(tempo):.1f} BPM", f"{detected_key} Major", ", ".join(compat)
                except Exception as e:
                    return "Error", "Error", str(e)

            ana_btn.click(analyze_audio, inputs=ana_audio,
                          outputs=[bpm_out, key_out, compatible_out])

        with gr.Tab("🎛️ Mixer"):
            gr.Markdown("### Beatmatch and crossfade two tracks")
            with gr.Row():
                mix_a = gr.Audio(type="filepath", label="Track A")
                mix_b = gr.Audio(type="filepath", label="Track B")
            crossfade = gr.Slider(0, 1, value=0.5, step=0.05, label="Crossfade (0 = full A, 1 = full B)")
            mix_btn = gr.Button("Mix Tracks", variant="primary")
            mix_out = gr.Audio(label="Mixed Output", interactive=False)
            mix_status = gr.Textbox(label="Status", interactive=False)

            def mix_tracks(path_a, path_b, fade):
                if path_a is None or path_b is None:
                    return None, "Upload both tracks"
                try:
                    import librosa
                    import soundfile as sf
                    import numpy as np
                    y_a, sr_a = librosa.load(path_a, sr=44100, mono=True)
                    y_b, sr_b = librosa.load(path_b, sr=44100, mono=True)
                    tempo_a, _ = librosa.beat.beat_track(y=y_a, sr=sr_a)
                    tempo_b, _ = librosa.beat.beat_track(y=y_b, sr=sr_b)
                    if float(tempo_b) > 0:
                        rate = float(tempo_a) / float(tempo_b)
                        y_b = librosa.effects.time_stretch(y_b, rate=rate)
                    min_len = min(len(y_a), len(y_b))
                    y_a, y_b = y_a[:min_len], y_b[:min_len]
                    mixed = (1 - fade) * y_a + fade * y_b
                    out_path = "outputs/mixed.wav"
                    sf.write(out_path, mixed, 44100)
                    return out_path, f"Mixed! Track A BPM: {float(tempo_a):.1f} → Track B stretched to match"
                except Exception as e:
                    return None, f"Error: {str(e)}"

            mix_btn.click(mix_tracks, inputs=[mix_a, mix_b, crossfade],
                          outputs=[mix_out, mix_status])

        with gr.Tab("💾 Export"):
            gr.Markdown("### Export any audio file")
            exp_audio = gr.Audio(type="filepath", label="Upload Audio to Export")
            exp_format = gr.Radio(["wav", "mp3"], value="wav", label="Format")
            exp_btn = gr.Button("Export", variant="primary")
            exp_out = gr.File(label="Download File")
            exp_status = gr.Textbox(label="Status", interactive=False)

            def export_audio(audio_path, fmt):
                if audio_path is None:
                    return None, "No file uploaded"
                try:
                    from pydub import AudioSegment
                    audio = AudioSegment.from_file(audio_path)
                    out_path = f"outputs/export_output.{fmt}"
                    audio.export(out_path, format=fmt)
                    return out_path, f"Exported as {fmt.upper()}!"
                except Exception as e:
                    return None, f"Error: {str(e)}"

            exp_btn.click(export_audio, inputs=[exp_audio, exp_format],
                          outputs=[exp_out, exp_status])

app.launch(server_name="0.0.0.0", server_port=7860)
