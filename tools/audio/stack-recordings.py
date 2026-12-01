"""Align independent takes of an authorized one-shot and render their sample-wise median."""

import argparse
import json
from pathlib import Path
import wave

import numpy as np
from scipy import signal


def read_mono(path):
    with wave.open(str(path), "rb") as source:
        if source.getnchannels() != 1 or source.getsampwidth() != 2:
            raise ValueError(f"{path}: expected a mono 16-bit PCM WAV")
        return source.getframerate(), np.frombuffer(
            source.readframes(source.getnframes()), dtype="<i2"
        ).astype(np.float64)


def centered(take):
    return take - np.mean(take)


def align(take, reference, start, radius):
    length = reference.size
    first = max(0, start - radius)
    last = min(take.size - length, start + radius)
    if last < first:
        raise ValueError("recording is too short for the search window")
    scan = take[first : last + length]
    # A sliding zero-mean normalized correlation favors shared waveform over loudness.
    dots = signal.correlate(scan, reference, mode="valid", method="fft")
    sums = np.r_[0, np.cumsum(scan)]
    squares = np.r_[0, np.cumsum(scan * scan)]
    energy = squares[length:] - squares[:-length] - (sums[length:] - sums[:-length]) ** 2 / length
    norm = np.linalg.norm(reference) * np.sqrt(np.maximum(energy, 0))
    scores = np.divide(dots, norm, out=np.zeros_like(dots), where=norm > 0)
    index = int(np.argmax(scores))
    location = first + index
    score = float(np.clip(scores[index], -1, 1))
    return location, score, take[location : location + length]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("takes", type=Path, nargs="+", help="reference WAV followed by other takes")
    parser.add_argument("--start-ms", type=float, required=True, help="window start in the reference")
    parser.add_argument("--length-ms", type=float, required=True, help="window length to keep")
    parser.add_argument("--search-ms", type=float, default=100, help="maximum alignment offset")
    parser.add_argument("--min-score", type=float, default=0.35, help="minimum normalized correlation")
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    if len(args.takes) < 3:
        parser.error("three or more independent takes are required")
    if not (args.start_ms >= 0 and args.length_ms > 0 and args.search_ms >= 0 and 0 < args.min_score <= 1):
        parser.error("invalid timing or correlation threshold")

    rate, wav = read_mono(args.takes[0])
    start, length, radius = (round(value * rate / 1000) for value in (
        args.start_ms, args.length_ms, args.search_ms
    ))
    reference = wav[start : start + length]
    if reference.size != length or length < 2 or np.ptp(reference) == 0:
        parser.error("the reference window must contain a complete, non-silent sound")
    report = [{"file": str(args.takes[0]), "offsetMs": 0, "score": 1.0, "used": True}]
    reference = centered(reference)
    aligned = [reference]
    for path in args.takes[1:]:
        take_rate, take = read_mono(path)
        if take_rate != rate:
            parser.error(f"{path}: sample rate must match the reference ({rate} Hz)")
        try:
            location, score, window = align(take, reference, start, radius)
        except ValueError as error:
            report.append({"file": str(path), "used": False, "reason": str(error)})
            continue
        used = score >= args.min_score
        report.append({
            "file": str(path), "offsetMs": round(1000 * (location - start) / rate, 2),
            "score": round(score, 4), "used": used,
        })
        if used:
            aligned.append(centered(window))

    print(json.dumps(report, ensure_ascii=True, indent=2))
    if len(aligned) < 3:
        parser.error("fewer than three takes passed alignment; no WAV was written")
    output = np.median(np.stack(aligned), axis=0)
    pcm = np.round(np.clip(output, -32768, 32767)).astype("<i2")
    with args.output.open("xb") as file, wave.open(file, "wb") as writer:
        writer.setparams((1, 2, rate, 0, "NONE", "not compressed"))
        writer.writeframes(pcm.tobytes())


if __name__ == "__main__":
    main()
