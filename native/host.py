import base64
import io
import json
from pathlib import Path
import struct
import sys
import wave

ROOT = Path(__file__).resolve().parent
sys.path.insert(0, str(ROOT / "lib"))
import onnxruntime as ort
from piper import PiperConfig, PiperVoice, SynthesisConfig
from piper.voice import ESPEAK_DATA_DIR


def send(**data):
    raw = json.dumps(data).encode()
    sys.stdout.buffer.write(struct.pack("=I", len(raw)) + raw)
    sys.stdout.buffer.flush()


def main():
    model = next((ROOT / "voices").glob("*.onnx"))
    options = ort.SessionOptions()
    options.intra_op_num_threads = 3
    options.add_session_config_entry("session.intra_op.allow_spinning", "0")
    voice = PiperVoice(
        config=PiperConfig.from_dict(json.loads(Path(str(model) + ".json").read_text())),
        session=ort.InferenceSession(str(model), options, providers=["CPUExecutionProvider"]),
        espeak_data_dir=ESPEAK_DATA_DIR,
    )
    while header := sys.stdin.buffer.read(4):
        size, = struct.unpack("=I", header)
        if size > 16384:
            return
        request = json.loads(sys.stdin.buffer.read(size))
        key = request["id"]
        try:
            speaker = int(request["speaker"])
            text = request["text"]
            if not 0 <= speaker < voice.config.num_speakers or not 0 < len(text) <= 400:
                raise ValueError()
            buf = io.BytesIO()
            with wave.open(buf, "wb") as output:
                voice.synthesize_wav(text, output, syn_config=SynthesisConfig(speaker_id=speaker))
            audio = buf.getvalue()
            for i in range(0, len(audio), 480000):
                send(id=key, chunk=base64.b64encode(audio[i:i+480000]).decode())
            send(id=key, done=True)
        except Exception:
            send(id=key, error="Could not speak this passage. Try skipping ahead.")


if __name__ == "__main__":
    main()
