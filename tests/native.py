"""Smoke-test the installed native messaging host with two voices."""
import array
import base64
import io
import json
from pathlib import Path
import struct
import subprocess
import wave

host = Path.home() / ".local/share/lilt-reader/lilt"
with subprocess.Popen([host], stdin=subprocess.PIPE, stdout=subprocess.PIPE) as proc:
    for i in [0, 5, 904]:
        data = json.dumps(dict(id=i, speaker=i, text="This is a test of local speech.")).encode()
        proc.stdin.write(struct.pack("=I", len(data)) + data)
        proc.stdin.flush()
        buf = io.BytesIO()
        while True:
            size, = struct.unpack("=I", proc.stdout.read(4))
            assert size < 1024 * 1024
            result = json.loads(proc.stdout.read(size))
            assert result["id"] == i
            if i == 904:
                assert result["error"]
                break
            if result.get("done"):
                buf.seek(0)
                with wave.open(buf) as wav:
                    samples = array.array("h", wav.readframes(wav.getnframes()))
                    assert wav.getframerate() == 22050 and len(samples) > 11025
                    assert max(samples) > 1000
                    print(f"Voice {i + 1}: {len(samples)/22050:.2f} s, peak {max(samples)}")
                break
            buf.write(base64.b64decode(result["chunk"]))
    proc.stdin.close()
    assert proc.wait(timeout=10) == 0
