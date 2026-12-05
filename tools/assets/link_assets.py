"""Link the private asset repository into the paths the asset tools read.

The MAX originals, the FBX baked from them and the Blender work files live in a private
repository (`RUN_AND_RAID_assets`, Git LFS). This project keeps only the tools and the game
models. Each path below becomes a link to its folder there: a directory junction on Windows, a
symbolic link elsewhere. The repository is found at `RUN_RAID_ASSETS`, or beside this project.

    python tools/assets/link_assets.py
"""

import os
import subprocess
import sys
from pathlib import Path

from library import ROOT

# This project's path: the folder in the asset repository.
LINKS = {
    "asset-sources/player": "max",
    "asset-sources/baked-fbx": "fbx",
    ".asset-work/player-release/Blender": "blender",
    ".asset-work/max-preservation/blend": "preservation/blend",
    ".asset-work/max-preservation/native-edit": "preservation/native-edit",
    ".asset-work/max-preservation/authoring": "preservation/authoring",
    ".asset-work/max-preservation/extended-edit": "preservation/extended-edit",
}


def asset_root():
    return Path(os.environ.get("RUN_RAID_ASSETS") or ROOT.parent / "RUN_AND_RAID_assets").resolve()


def link(path, target):
    if path.is_symlink() or path.is_junction():
        if path.resolve() == target.resolve():
            return False
        path.unlink() if path.is_symlink() else os.rmdir(path)
    elif path.exists():
        raise SystemExit(f"{path} is a real folder: move its files into {target} first")
    path.parent.mkdir(parents=True, exist_ok=True)
    if os.name == "nt":
        subprocess.run(["cmd", "/c", "mklink", "/J", str(path), str(target)], check=True,
                       stdout=subprocess.DEVNULL)
    else:
        path.symlink_to(target, target_is_directory=True)
    return True


def main():
    root = asset_root()
    if not (root / ".git").exists():
        sys.exit(f"No asset repository at {root}: clone it there or set RUN_RAID_ASSETS")
    for relative, folder in LINKS.items():
        target = root / folder
        if not target.is_dir():
            sys.exit(f"Missing {target}")
        if link(ROOT / relative, target):
            print(f"{relative} -> {target}")


if __name__ == "__main__":
    main()
