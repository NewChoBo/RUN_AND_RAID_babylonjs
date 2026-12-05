"""Join numbered PNG frames into a looping GIF.

    python tools/engine/frames-to-gif.py <folder> <out.gif> <width> <height> <milliseconds>

The frames are the files named 000.png, 001.png and so on in the folder. Each is scaled to the
given size and gets its own palette, so a flash of light keeps its colours.
"""

import glob
import os
import sys
import tempfile

from PIL import Image

folder, out, width, height, milliseconds = sys.argv[1:6]
size = (int(width), int(height))
frames = []
for path in sorted(glob.glob(os.path.join(folder, "[0-9][0-9][0-9].png"))):
    with Image.open(path) as original:
        frame = original.convert("RGB").resize(size, Image.Resampling.LANCZOS)
        frames.append(frame.quantize(colors=256, dither=Image.Dither.FLOYDSTEINBERG))
if not frames:
    sys.exit("no frames in " + folder)
with tempfile.NamedTemporaryFile(dir=os.path.dirname(out), suffix=".gif", delete=False) as temp:
    temporary = temp.name
try:
    frames[0].save(
        temporary,
        save_all=True,
        append_images=frames[1:],
        duration=int(milliseconds),
        loop=0,
        disposal=1,
    )
    os.replace(temporary, out)
finally:
    if os.path.exists(temporary):
        os.unlink(temporary)
print(out, len(frames), "frames", os.path.getsize(out) // 1024, "kB")
