"""Refresh only the three generic images. Never copy a personal card."""
from pathlib import Path
from shutil import copyfile

root = Path(__file__).resolve().parent
target = root / "docs" / "firmware"
target.mkdir(parents=True, exist_ok=True)
for name in ("bootloader.bin", "partitions.bin", "firmware.bin"):
    copyfile(root / ".pio" / "build" / "lcdwiki" / name, target / name)
