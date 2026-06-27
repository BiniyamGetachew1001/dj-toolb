# DJ Tool — Claude Code Project Context

## Project Goal
Build a local Python desktop app that:
- Separates any audio file into stems (vocals, drums, bass, melody)
- Lets the user swap, mute, retune, and effect each stem
- Auto-beatmatches and transitions between two tracks
- Exports the final mix as WAV or MP3

## Tech Stack
- Python 3.10+
- Gradio (UI)
- Demucs (stem separation)
- librosa (BPM, key, pitch shift)
- pedalboard (effects)
- pydub (audio manipulation and export)
- soundfile (reading/writing audio)
- numpy (audio array math)

## Folder Structure
Dj/
├── CLAUDE.md
├── app.py
├── separator.py
├── effects.py
├── mixer.py
├── analyzer.py
├── exporter.py
├── requirements.txt
└── outputs/

## Rules
- Always use CPU fallback if no GPU detected
- Gradio UI must have tabs: Separator | Effects | Mixer | Analyzer | Export
- All processed audio saved to /outputs
- Keep each module independent