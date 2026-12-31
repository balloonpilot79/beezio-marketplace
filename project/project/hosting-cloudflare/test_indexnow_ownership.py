"""Synthetic fixtures only: never read real config or send network requests."""
import os
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import MagicMock, patch

from indexnow_ownership import key_from_env, stage, verify, ORIGIN

FIXTURE = "fixture-key-only"


def response(url, body, status=200):
    result = MagicMock()
    result.status = status
    result.geturl.return_value = url
    result.read.return_value = body
    result.__enter__.return_value = result
    return result


class OwnershipTests(unittest.TestCase):
    def test_only_new_protocol_file_added_and_no_existing_asset_overwritten(self):
        with TemporaryDirectory() as path:
            dist = Path(path)
            (dist / "index.html").write_bytes(b"approved preview")
            stage(dist, FIXTURE)
            self.assertEqual((dist / (FIXTURE + ".txt")).read_bytes(), FIXTURE.encode())
            self.assertEqual((dist / "index.html").read_bytes(), b"approved preview")
            self.assertEqual(len(list(dist.iterdir())), 2)
            with self.assertRaises(FileExistsError):
                stage(dist, FIXTURE)

    def test_invalid_configuration_fails_before_any_file_or_network(self):
        for value in ("", "short", "../not-valid", "has spaces"):
            with patch.dict(os.environ, {"INDEXNOW_KEY": value}, clear=True):
                with self.assertRaises(ValueError):
                    key_from_env()
        with patch.dict(os.environ, {"INDEXNOW_KEY": FIXTURE}, clear=True):
            self.assertEqual(key_from_env(), FIXTURE)

    def test_exact_apex_response_required(self):
        url = ORIGIN + "/" + FIXTURE + ".txt"
        opener = MagicMock()
        opener.open.return_value = response(url, FIXTURE.encode())
        verify(FIXTURE, opener)
        self.assertEqual(opener.open.call_args.args[0].full_url, url)
        for observed in [response(url, b"loading shell"), response(url, FIXTURE.encode()+b"\n"),
                         response("https://preview.pages.dev/" + FIXTURE + ".txt", FIXTURE.encode()),
                         response(url, FIXTURE.encode(), 404)]:
            opener.open.return_value = observed
            with self.assertRaises(ValueError):
                verify(FIXTURE, opener)


if __name__ == "__main__":
    unittest.main()
