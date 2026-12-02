"""Original supply reveal cues. Standard-library synthesis; no sampled game audio."""
import math
import random
import struct
import wave
from pathlib import Path

RATE = 44100
DIST = Path(__file__).resolve().parents[1] / 'dist'

def bell(t, frequency, decay=0.25):
    if t < 0:
        return 0
    attack = min(1, t / 0.004)
    return attack * math.exp(-t / decay) * (
        math.sin(2 * math.pi * frequency * t)
        + .26 * math.sin(2 * math.pi * frequency * 2.76 * t) * math.exp(-t / .13)
        + .12 * math.sin(2 * math.pi * frequency * 5.41 * t) * math.exp(-t / .07))

def make(name, duration, sample):
    rng = random.Random(29)
    values = [sample(i / RATE, rng) for i in range(round(duration * RATE))]
    peak = max(max(abs(v) for v in values), .01)
    # Preserve a quiet lead-in/fade and headroom for the existing volume control.
    values = [v / peak * .68 * min(1, (duration - i / RATE) / .06) for i, v in enumerate(values)]
    with wave.open(str(DIST / name), 'wb') as output:
        output.setparams((1, 2, RATE, 0, 'NONE', 'not compressed'))
        output.writeframes(b''.join(struct.pack('<h', round(v * 32767)) for v in values))
    print(name, duration, 'seconds')

make('sfx-supply-open.wav', .4, lambda t, rng:
     .23 * (rng.random() * 2 - 1) * math.sin(math.pi * t / .4) ** 2
     + .18 * math.sin(2 * math.pi * (180 * t + 300 * t * t)) * math.sin(math.pi * t / .4)
     + .12 * bell(t - .03, 523.25, .12))
make('sfx-supply-card.wav', 1.2, lambda t, rng:
     .45 * bell(t, 1046.5, .43)
     + .25 * bell(t, 1569.75, .35)
     + .33 * bell(t - .075, 1318.51, .3)
     + .35 * bell(t - .15, 1567.98, .32)
     + .29 * bell(t - .225, 2093, .38)
     + .04 * (rng.random() * 2 - 1) * math.exp(-t / .055))
make('sfx-supply-shards.wav', .32, lambda t, rng:
     .35 * bell(t, 659.25, .075) + .2 * bell(t - .045, 987.77, .09))
