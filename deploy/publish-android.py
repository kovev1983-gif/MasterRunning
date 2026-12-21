"""Publish a verified Virgin42 APK before advertising its immutable URL."""
import hashlib
import json
import os
import re
import shutil
import sys
import tempfile
from pathlib import Path


def publish(source, destination, release):
    manifest = source / "updates.json"
    raw = manifest.read_bytes()
    if len(raw) > 16384:
        raise ValueError("Oversized update manifest")
    meta = json.loads(raw)
    build, digest = meta["build"], meta["sha256"]
    if (type(build) is not int or build <= 0 or build != release["build"]
            or meta["version"] != release.get("androidVersion", release["version"]) or meta["packageId"] != "ru.vergin42.sport"
            or not re.fullmatch("[a-f0-9]{64}", digest)):
        raise ValueError("Incompatible update metadata")
    name = f"Virgin42-{build}-{digest[:12]}.apk"
    archive = source / name
    if (meta["file"] != name or archive.stat().st_size != meta["bytes"]
            or not 0 < meta["bytes"] <= 128 * 1024 * 1024):
        raise ValueError("APK size/name mismatch")
    if hashlib.sha256(archive.read_bytes()).hexdigest() != digest:
        raise ValueError("APK checksum mismatch")
    destination.mkdir(mode=0o755, parents=True, exist_ok=True)
    current = destination / "updates.json"
    if current.exists():
        previous = json.loads(current.read_bytes())
        if previous["build"] > build or (previous["build"] == build and previous["sha256"] != digest):
            raise ValueError("A build number cannot be reused for a different APK")

    def replace(src, output):
        fd, tmp = tempfile.mkstemp(dir=destination)
        try:
            with os.fdopen(fd, "wb") as target, src.open("rb") as original:
                shutil.copyfileobj(original, target)
                target.flush()
                os.fsync(target.fileno())
            os.chmod(tmp, 0o644)
            os.replace(tmp, destination / output)
        finally:
            if os.path.exists(tmp):
                os.unlink(tmp)

    replace(archive, name)
    replace(archive, "Virgin42.apk")
    replace(manifest, "updates.json")


if __name__ == "__main__":
    source, destination, release = map(Path, sys.argv[1:])
    publish(source, destination, json.loads(release.read_bytes()))
