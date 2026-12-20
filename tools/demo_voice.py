"""Speak the demo deck with a cloned voice (Chatterbox TTS).

Usage: python tools/demo_voice.py <reference.wav> [clip ids, comma-separated]
Reads public/demo/deck.json. Writes public/demo/audio/<id>.m4a and adds sentence times to
public/demo/audio/cues.json. Clips that exist are skipped unless you name them.
Every sentence is checked with Whisper and spoken again if words are missing.
Needs a GPU, ffmpeg, and: pip install chatterbox-tts openai-whisper
"""
import difflib, json, os, re, subprocess, sys
import numpy as np, soundfile as sf, torch, whisper, librosa
from chatterbox.tts import ChatterboxTTS

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "public", "demo", "audio")
GAP = 0.32


def words(t):
    t = t.lower().replace("a i", "ai").replace("sixty-six", "66").replace("’", "'")
    return re.findall(r"[a-z0-9']+", t)


def main():
    ref, only = sys.argv[1], set(sys.argv[2].split(",")) if len(sys.argv) > 2 else None
    os.makedirs(OUT, exist_ok=True)
    deck = json.load(open(os.path.join(ROOT, "public", "demo", "deck.json"), encoding="utf-8"))
    clips = [(s["id"], [s["say"]] if s.get("question") else s["text"]) for s in deck["slides"]]
    clips += [(f"{k}{i}", [t]) for k, v in deck["feedback"].items() for i, t in enumerate(v)]
    path = os.path.join(OUT, "cues.json")
    cues = json.load(open(path, encoding="utf-8")) if os.path.exists(path) else {}
    asr = whisper.load_model("small.en", device="cpu")
    tts = ChatterboxTTS.from_pretrained(device="cuda")
    tts.prepare_conditionals(ref, exaggeration=0.5)
    for cid, lines in clips:
        done = cid in cues and os.path.exists(os.path.join(OUT, cid + ".m4a"))
        if (only and cid not in only) or (done and not only):
            continue
        parts, times, pos = [], [], 0.0
        for line in lines:
            best = None
            for seed in range(4):
                torch.manual_seed(100 + seed)
                y = tts.generate(line, exaggeration=0.5, cfg_weight=0.4).cpu()[0].numpy()
                y, _ = librosa.effects.trim(y, top_db=38)
                heard = asr.transcribe(librosa.resample(y, orig_sr=tts.sr, target_sr=16000), language="en", fp16=False)["text"]
                score = difflib.SequenceMatcher(None, words(line), words(heard)).ratio()
                if best is None or score > best[0]:
                    best = (score, y, heard)
                if score >= 0.95:
                    break
            if best[0] < 0.95:
                print(f"  check {cid}: {best[0]:.2f} | {line} | {best[2]}", flush=True)
            y = best[1]
            times.append([round(pos, 2), round(pos + len(y) / tts.sr, 2)])
            parts += [y, np.zeros(int(GAP * tts.sr), dtype=np.float32)]
            pos += len(y) / tts.sr + GAP
        wav = os.path.join(OUT, cid + ".wav")
        sf.write(wav, np.concatenate(parts), tts.sr)
        subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", wav, "-af", "loudnorm=I=-17:TP=-1.5", "-ar", "44100", "-c:a", "aac", "-b:a", "80k", "-movflags", "+faststart", wav[:-3] + "m4a"], check=True)
        os.remove(wav)
        cues[cid] = times
        json.dump(cues, open(path, "w", encoding="utf-8"))
        print(f"{cid}: {pos:.1f}s", flush=True)


if __name__ == "__main__":
    main()
