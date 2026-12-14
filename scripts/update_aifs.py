# /// script
# requires-python = ">=3.11"
# dependencies = ["eccodes==2.50.1", "numpy==2.5.5"]
# ///
"""Refresh the home page's North Pacific 500 hPa wind field atomically."""

from datetime import UTC, datetime, timedelta
from http.client import HTTPException
from pathlib import Path
from urllib.request import Request, urlopen
import json
import logging
import time

import eccodes as ec
import numpy as np

OUTPUT = Path(__file__).resolve().parents[1] / "public" / "aifs.json"
MIRRORS = (
    "https://ecmwf-forecasts.s3.eu-central-1.amazonaws.com",
    "https://storage.googleapis.com/ecmwf-open-data",
)
LEVEL_HPA = 500
FIELDS = {"u", "v"}
STEP = 0.25
WEST, EAST = 154, 222
SOUTH, NORTH = 21, 62


def decode(raw, key, run, valid):
    message = ec.codes_new_from_message(raw)
    try:
        expected = {
            "shortName": key, "units": "m s**-1", "gridType": "regular_ll",
            "typeOfLevel": "isobaricInhPa", "level": LEVEL_HPA,
            "Ni": 1440, "Nj": 721, "scanningMode": 0,
            "iDirectionIncrementInDegrees": STEP, "jDirectionIncrementInDegrees": STEP,
            "latitudeOfFirstGridPointInDegrees": 90,
            "longitudeOfFirstGridPointInDegrees": 180,
            "dataDate": int(run.strftime("%Y%m%d")), "dataTime": run.hour * 100,
            "validityDate": int(valid.strftime("%Y%m%d")), "validityTime": valid.hour * 100,
            "numberOfMissing": 0,
        }
        for name, value in expected.items():
            if ec.codes_get(message, name) != value:
                raise ValueError(f"Unexpected {name} in {key}")
        grid = ec.codes_get_values(message).reshape(721, 1440)
    finally:
        ec.codes_release(message)
    # The source starts at 180°E. Wrap the crop across the date line without resampling.
    rows = slice(round((90 - NORTH) / STEP), round((90 - SOUTH) / STEP) + 1)
    columns = np.arange(round((WEST - 180) / STEP), round((EAST - 180) / STEP) + 1)
    subset = grid[rows, columns % grid.shape[1]]
    if not np.isfinite(subset).all():
        raise ValueError(f"Non-finite values in {key}")
    return np.rint(subset * 10).astype(int).ravel().tolist()


def download(mirror, run, valid):
    hours = int((valid - run).total_seconds() / 3600)
    base = f"{mirror}/{run:%Y%m%d/%H}z/aifs-single/0p25/oper/{run:%Y%m%d%H}0000-{hours}h-oper-fc"
    with urlopen(base + ".index", timeout=15) as response:
        entries = [json.loads(line) for line in response]
    fields = {}
    for entry in entries:
        key = entry["param"]
        if key not in FIELDS or entry["levtype"] != "pl" or entry["model"] != "aifs-single":
            continue
        if str(entry["levelist"]) != str(LEVEL_HPA):
            continue
        start, size = entry["_offset"], entry["_length"]
        end = start + size - 1
        request = Request(base + ".grib2", headers={"Range": f"bytes={start}-{end}"})
        with urlopen(request, timeout=25) as response:
            if response.status != 206 or not response.headers.get("Content-Range", "").startswith(f"bytes {start}-{end}/"):
                raise ValueError("Invalid range response")
            raw = response.read(size + 1)
        if len(raw) != size or not raw.startswith(b"GRIB") or not raw.endswith(b"7777"):
            raise ValueError(f"Incomplete GRIB message for {key}")
        fields[key] = decode(raw, key, run, valid)
    if fields.keys() != FIELDS:
        raise ValueError("Incomplete AIFS forecast")
    return {
        "run": run.strftime("%Y-%m-%dT%H:00:00Z"),
        "valid": valid.strftime("%Y-%m-%dT%H:00:00Z"),
        "levelHpa": LEVEL_HPA,
        "source": base + ".grib2",
        "grid": {"step": STEP, "west": WEST, "east": EAST, "south": SOUTH, "north": NORTH},
        **fields,
    }


def main():
    now = datetime.now(UTC)
    valid = now.replace(hour=now.hour // 6 * 6, minute=0, second=0, microsecond=0)
    for lead in (6, 12):
        for mirror in MIRRORS:
            try:
                frame = download(mirror, valid - timedelta(hours=lead), valid)
            except (HTTPException, OSError, ValueError, KeyError, ec.CodesInternalError) as error:
                logging.warning("%s (+%dh): %s", mirror, lead, error)
                time.sleep(2)
                continue
            temp = OUTPUT.with_suffix(".tmp")
            temp.write_text(json.dumps(frame, separators=(",", ":")), encoding="utf-8")
            temp.replace(OUTPUT)
            print(f"Wind at {LEVEL_HPA} hPa valid {frame['valid']} from {frame['source']}")
            return
    raise SystemExit("No complete forecast available. Previous forecast preserved.")


if __name__ == "__main__":
    main()
