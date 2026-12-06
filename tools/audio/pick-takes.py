# Pick the takes to adopt for every planned sound without listening: decode each candidate, cut it
# as tools/audio/trim.mjs analyseTake does, and rank by objective faults (clipping, a faint take,
# dead air, a length far from the plan's; for voices, from the original's short efforts). Only
# takes made from the current prompt or line count. Adopt the list with
# `elevenlabs.mjs adopt <out.json> --replace`.
# Needs numpy and miniaudio. docs/restoration/SOUND-PRODUCTION.md#자동-채택
# usage: python tools/audio/pick-takes.py <project root> <assets audio dir> <out.json> [excluded.txt]
# `excluded.txt` lists take names to pass over, one a line (a voice take heard as a word).
import json, sys
from pathlib import Path
import numpy as np, miniaudio

root, audio, out = Path(sys.argv[1]), Path(sys.argv[2]), Path(sys.argv[3])
excluded = set(Path(sys.argv[4]).read_text('utf8').split()) if len(sys.argv) > 4 else set()
plan = json.loads((root / 'tools/audio/sound-plan.json').read_text('utf8'))
voices = json.loads((root / 'tools/audio/voices.json').read_text('utf8'))
defaults = plan['defaults']
FLOOR, LEAD, TAIL, TARGET, CEIL = 0.02, 0.005, 0.04, 0.18, 0.95

def decode(path):
    d = miniaudio.decode_file(str(path), output_format=miniaudio.SampleFormat.FLOAT32)
    x = np.frombuffer(d.samples, dtype=np.float32).reshape(-1, d.nchannels)
    return x, d.sample_rate

def analyse(x, sr):
    level = np.abs(x).max(axis=1)
    peak = float(level.max()) if len(level) else 0.0
    if peak <= 0: return None
    above = np.nonzero(level >= peak * FLOOR)[0]
    first, last = int(above[0]), int(above[-1])
    start = max(0, first - round(LEAD * sr))
    end = min(len(level), last + 1 + round(TAIL * sr))
    rms = float(np.sqrt(np.mean(level[start:end] ** 2)))
    gain = min(CEIL / peak, TARGET / max(rms, 1e-9))
    clipped = float(np.mean(level >= 0.985))
    # Share of the cut that actually sounds (frames above 10% of peak): a long near-silent
    # stretch in the middle means two events or dead air.
    frame = max(1, int(0.02 * sr))
    seg = level[start:end]
    frames = [seg[i:i + frame].max() for i in range(0, len(seg), frame)] or [0]
    busy = float(np.mean(np.array(frames) >= peak * 0.1))
    r = lambda v: round(v, 3)
    return dict(offset=r(start / sr), duration=r((end - start) / sr), gain=r(gain), peak=r(peak),
                rms=rms, clipped=clipped, busy=busy, total=len(level) / sr)

picks, report = [], []
for sound in plan['sounds']:
    folder = audio / 'candidates' / sound['id']
    if not folder.exists(): continue
    want = sound.get('variants', defaults['variants'][sound['kind']])
    scored = []
    for mp3 in sorted(folder.glob('*.mp3')):
        if mp3.stem in excluded: continue
        meta = json.loads(mp3.with_suffix('.json').read_text('utf8'))
        # Only takes made from what the plan asks for now: older prompts and lines stay unused.
        actor = voices.get(sound.get('voice'))
        wanted = sound['text'] if sound['kind'] == 'voice' and actor else sound['prompt']
        if meta.get('request', {}).get('text') != wanted: continue
        if sound['kind'] == 'voice' and meta.get('voiceId') != (actor or {}).get('voiceId'): continue
        a = analyse(*decode(mp3))
        if not a or a['peak'] < 0.02 or a['duration'] < 0.06: continue
        if sound.get('loop'):
            # A loop plays whole: its seam is where the generator put it.
            a.update(offset=0.0, duration=round(a['total'], 3))
            cost = a['clipped'] * 50
        elif sound['kind'] == 'sfx':
            target = sound['seconds']
            cost = (a['clipped'] * 50 + abs(a['duration'] - target) / target
                    + a['offset'] * 2 + (1 - a['busy']) * 0.8)
        else:
            # The original's efforts last 0.3-0.5 s; a defeat or an ultimate may run longer. A long
            # read has usually drifted into a second sound.
            event = sound['id'].split('-voice-')[1]
            target = {'ko': 1.2, 'ult': 1.0}.get(event, 0.45)
            cost = a['clipped'] * 50 + abs(a['duration'] - target) / target + (1 - a['busy']) * 0.5
        # A faint take is mostly hiss once brought up to level.
        cost += max(0, 0.15 - a['peak']) * 20
        scored.append((cost, mp3.stem, a))
    scored.sort(key=lambda s: s[0])
    for cost, take, a in scored[:want]:
        picks.append(dict(id=sound['id'], take=take, offset=a['offset'], duration=a['duration'], gain=a['gain']))
    report.append((sound['id'], len(scored), [round(c, 2) for c, _, _ in scored[:want]]))

out.write_text(json.dumps(picks, indent=1), 'utf8')
short = [r for r in report if r[1] < 1]
print(f'{len(picks)} takes for {len(report)} sounds; empty: {short}')
for r in report[:8]: print(r)
