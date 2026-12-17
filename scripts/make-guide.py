"""Rebuild the 22-second 3D video, landmark cache, audio measurements and captions."""

import json
import struct
import subprocess
import sys
import tempfile
from pathlib import Path
from zipfile import ZipFile

import numpy as np

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "public/demos"
SAMPLE_RATE = 24_000
DURATION = 22
LINES = [
    "Welcome to Talk Is Cheap. This face and voice are synthetic.",
    "Watch the points around my eyes as I look to the side.",
    "The green waveform follows my voice.",
    "Drag the playhead to compare the two signals.",
    "The amber line is a simulation. It cannot detect lies.",
    "Choose upload video to review your own recording.",
]


def geometry(work):
    # The float16 v1 task contains a neutral mesh, independent of all recordings.
    with ZipFile(ROOT / "public/vision/face_landmarker.task") as task:
        data = task.read("geometry_pipeline_metadata_landmarks.binarypb")

    def varint(i):
        s = x = 0
        while i < len(data):
            t = data[i]
            i += 1
            x |= (t & 127) << s
            if t < 128:
                return x, i
            s += 7
        raise ValueError("Truncated mesh metadata")

    length, start = varint(1)
    end = start + length
    # Mesh3d vertex_buffer is a sequence of independent float fields (x,y,z,u,v).
    i = start + 4
    points = []
    while i < end and data[i] == 29:
        points.append(struct.unpack_from("<f", data, i + 1)[0])
        i += 5
    triangles = []
    while i < end and data[i] == 32:
        t, i = varint(i + 1)
        triangles.append(t)
    if len(points) != 468 * 5 or len(triangles) != 898 * 3 or max(triangles) >= 468:
        raise ValueError("Expected the MediaPipe Face Landmarker float16 v1 mesh")
    xyz = np.array(points, dtype=np.float32).reshape(468, 5)[:, :3]
    xyz.tofile(work / "xyz.f32")
    np.array(triangles, dtype=np.int32).tofile(work / "tri.i32")


def narration(work):
    rate = SAMPLE_RATE
    audio = [np.zeros(int(0.36 * rate), np.float32)]
    cues = []
    for text in LINES:
        phrase = subprocess.check_output(
            [
                "ffmpeg",
                "-v",
                "error",
                "-f",
                "lavfi",
                "-i",
                f"flite=text='{text}':voice=slt",
                "-ac",
                "1",
                "-ar",
                str(rate),
                "-f",
                "f32le",
                "-",
            ]
        )
        phrase = np.frombuffer(phrase, np.float32)
        (nz,) = np.where(np.abs(phrase) > 0.008)
        phrase = phrase[max(0, nz[0] - 1200) : nz[-1] + 2400] * 0.79
        start = sum(map(len, audio)) / rate
        audio.extend([phrase, np.zeros(int(0.53 * rate), np.float32)])
        cues.append(
            {"start": round(start, 2), "end": round(start + len(phrase) / rate, 2), "text": text}
        )
    samples = np.concatenate(audio)
    voice = np.pad(samples, (0, DURATION * rate - len(samples)))
    voice.tofile(work / "voice.f32")
    peaks = np.sqrt((voice.reshape(-1, rate // 30) ** 2).mean(axis=1))
    norm = np.clip((peaks / np.percentile(peaks, 93)) ** 0.63, 0, 1.0)
    amplitudes = np.convolve(norm, [0.14, 0.36, 0.34, 0.16], mode="same")
    amplitudes.astype("float32").tofile(work / "lips.f32")
    (work / "guide.cues.json").write_text(json.dumps(cues, indent=2) + "\n")


def render(work):
    subprocess.run(
        ["g++", "-O3", "-ffast-math", "-std=c++17", ROOT / "scripts/studio.cpp", "-o", "studio"],
        check=True,
        cwd=work,
    )
    with subprocess.Popen([work / "studio"], stdout=subprocess.PIPE, cwd=work) as frames:
        subprocess.run(
            [
                "ffmpeg",
                "-v",
                "error",
                "-f",
                "rawvideo",
                "-pix_fmt",
                "rgb24",
                "-s",
                "1280x720",
                "-r",
                "30",
                "-i",
                "-",
                "-f",
                "f32le",
                "-ar",
                str(SAMPLE_RATE),
                "-ac",
                "1",
                "-i",
                "voice.f32",
                "-c:v",
                "libx264",
                "-preset",
                "fast",
                "-crf",
                "19",
                "-g",
                "30",
                "-threads",
                "3",
                "-pix_fmt",
                "yuv420p",
                "-c:a",
                "aac",
                "-b:a",
                "80k",
                "-movflags",
                "+faststart",
                "guide.mp4",
            ],
            stdin=frames.stdout,
            cwd=work,
            check=True,
        )
        if frames.wait():
            raise RuntimeError("Rendering failed")
    subprocess.run(
        [
            "ffmpeg",
            "-v",
            "error",
            "-ss",
            "5.6",
            "-i",
            "guide.mp4",
            "-frames:v",
            "1",
            "-q:v",
            "3",
            "guide.jpg",
        ],
        check=True,
        cwd=work,
    )
    for ext in ["mp4", "bin", "cues.json", "jpg"]:
        f = work / f"guide.{ext}"
        (OUT / f.name).write_bytes(f.read_bytes())
    subprocess.run(["node", "scripts/prepare-audio.mjs"], cwd=ROOT, check=True)


if __name__ == "__main__":
    if sys.byteorder != "little":
        raise SystemExit("The demo renderer requires a little-endian processor.")
    with tempfile.TemporaryDirectory() as tmp:
        work = Path(tmp)
        geometry(work)
        narration(work)
        render(work)
