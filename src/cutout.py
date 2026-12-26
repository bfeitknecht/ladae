# /// script
# requires-python = ">=3.11"
# dependencies = ["rembg[cpu]==2.0.90"]
# ///
"""Cut the subject out of a photo and crop to it: cutout.py MODEL SOURCE TARGET."""

import sys

from PIL import Image
from rembg import new_session, remove

model, source, target = sys.argv[1:]
with Image.open(source) as photo:
    profile = photo.info.get("icc_profile")
    result = remove(photo.convert("RGB"), session=new_session(model))
alpha = result.getchannel("A")
if model == "u2net":
    # This mask is small and soft. Keep its inner half: no edge of background.
    alpha = alpha.point(lambda a: max(0, a - 128) * 2)
    result.putalpha(alpha)
box = alpha.point(lambda a: 255 if a > 16 else 0).getbbox()
if box is None:
    sys.exit("No subject found. Set cutout = false in the manifest.")
result.crop(box).save(target, format="PNG", icc_profile=profile)
