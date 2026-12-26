# /// script
# requires-python = ">=3.11"
# dependencies = ["rembg[cpu]==2.0.90"]
# ///
import sys
from pathlib import Path

from rembg import new_session, remove

source, target = map(Path, sys.argv[1:])
target.write_bytes(remove(source.read_bytes(), session=new_session("u2netp")))
