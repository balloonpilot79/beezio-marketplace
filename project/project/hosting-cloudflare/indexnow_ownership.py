"""Production-only IndexNow ownership file; never part of a preview artifact."""
import argparse
import os
import re
import sys
from pathlib import Path
from urllib.request import HTTPRedirectHandler, Request, build_opener

ORIGIN = "https://beezio.co"
KEY_PATTERN = re.compile(r"[A-Za-z0-9-]{8,128}")


def key_from_env():
    # This is the existing publish-only IndexNow configuration. Never print it.
    value = os.environ.get("INDEXNOW_KEY", "").strip()
    if not KEY_PATTERN.fullmatch(value):
        raise ValueError("Missing or invalid IndexNow ownership configuration")
    return value


def stage(dist, key):
    # Add exactly one public protocol file after the approved-artifact hash passes.
    # Never overwrite a reviewed asset, including a symlink.
    if not dist.is_dir():
        raise ValueError("Missing approved release directory")
    with (dist / (key + ".txt")).open("xb") as file:
        file.write(key.encode("ascii"))


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, *_args, **_kwargs):
        return None


def verify(key, opener=None):
    opener = opener or build_opener(NoRedirect())
    url = f"{ORIGIN}/{key}.txt"
    with opener.open(Request(url, headers={"User-Agent": "Beezio-Directory-Publisher"}), timeout=15) as response:
        if response.status != 200 or response.geturl() != url or response.read(129) != key.encode("ascii"):
            raise ValueError("Canonical ownership file not available")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("action", choices=["stage", "verify"])
    parser.add_argument("--dist", type=Path, default=Path("dist"))
    args = parser.parse_args()
    try:
        key = key_from_env()
        if args.action == "stage":
            stage(args.dist, key)
            print("IndexNow ownership file staged in production-only release.")
        else:
            verify(key)
            print("Canonical IndexNow ownership file verified.")
        return 0
    except (ValueError, OSError, UnicodeError):
        # Exceptions can contain a URL or filename with the key. Do not print them.
        print("::error::IndexNow ownership check failed; directory notification queue remains intact.", file=sys.stderr)
        return 1


if __name__ == "__main__":
    sys.exit(main())
