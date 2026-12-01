# /// script
# requires-python = ">=3.11"
# dependencies = []
# ///

import hashlib
import json
import os
import re
import sys
from typing import NamedTuple

VERSION = 1
MASK = "0"
RULES: dict[str, tuple[bytes, tuple[int, ...]]] = {
    "0902": (bytes.fromhex("490201"), (3,)),
    "224193": (bytes.fromhex("624193"), (3, 20, 37, 54)),
}
UNOWNED = {
    "ATH0": "ATH0 replies are not parsed; the project never uses ATH0",
    "22F190": "62 F1 90 reply layout never recorded on hardware",
}
_VIN_CHARS = re.compile(rb"[0-9A-Z]*")
_HEX = re.compile(r"[0-9A-Fa-f]+")

Spot = tuple[int, int]


class Message(NamedTuple):
    tx_line: int
    cmd: str
    header: str
    length: int
    payload: bytes
    spots: list[tuple[Spot, Spot]]


def _norm(cmd: str) -> str:
    return cmd.removesuffix("\r").replace(" ", "").upper()


def _replies(records: list[dict]):
    txs = [i for i, r in enumerate(records) if r["dir"] == "tx"]
    for i, j in zip(txs, [*txs[1:], len(records)], strict=True):
        chars = [(c, (k, n)) for k in range(i + 1, j) if records[k]["dir"] == "rx"
                 for n, c in enumerate(records[k]["data"])]
        yield i, _norm(records[i]["data"]), chars


def _frames(chars: list[tuple[str, Spot]]):
    piece: list[tuple[str, Spot]] = []
    for c, spot in [*chars, ("\r", (-1, -1))]:
        if c in "\r\n>":
            text = "".join(ch for ch, _ in piece)
            if _HEX.fullmatch(text):
                yield text.upper(), [s for _, s in piece]
            piece = []
        elif c != " ":
            piece.append((c, spot))


def messages(records: list[dict]) -> list[Message]:
    out: list[Message] = []
    for i, cmd, chars in _replies(records):
        started: list[list] = []
        open_: dict[str, list] = {}
        for text, spots in _frames(chars):
            h = 8 if len(text) % 2 == 0 else 3
            header, pci, body = text[:h], text[h:h + 1], h + 1
            if pci == "0" and len(text) > body:
                n, body = int(text[h + 1], 16), body + 1
                msg = [header, n, bytearray(), [], None]
            elif pci == "1" and len(text) >= h + 4:
                n, body = int(text[h + 1:h + 4], 16), h + 4
                msg = open_[header] = [header, n, bytearray(), [], 1]
            elif pci == "2" and len(text) > body:
                msg, seq, body = open_.get(header), int(text[h + 1], 16), body + 1
                if msg is None or msg[4] != seq or len(msg[2]) >= msg[1]:
                    if cmd in RULES:
                        raise ValueError(f"L{i + 1} {cmd} {header}: unexpected CF (sequence {seq})")
                    continue
                msg[4] = (seq + 1) & 0xF
            else:
                continue
            if pci != "2":
                started.append(msg)
            for k in range(body, len(text) - 1, 2):
                if len(msg[2]) < msg[1]:
                    msg[2].append(int(text[k:k + 2], 16))
                    msg[3].append((spots[k], spots[k + 1]))
        for hd, n, p, s, _ in started:
            if cmd in RULES and len(p) < n:
                raise ValueError(f"L{i + 1} {cmd} {hd}: reply incomplete ({len(p)} of {n} bytes)")
        out += [Message(i + 1, cmd, hd, n, bytes(p), s) for hd, n, p, s, _ in started]
    return out


def _qualifies(m: Message) -> bool:
    return m.cmd in RULES and m.payload.startswith(RULES[m.cmd][0])


def _check(text: str) -> list[dict]:
    if not text.endswith("\n"):
        raise ValueError("input does not end in a newline")
    records = []
    for n, line in enumerate(text[:-1].split("\n"), 1):
        try:
            ok = json.dumps(record := json.loads(line)) == line
        except json.JSONDecodeError:
            ok = False
        if not ok:
            raise ValueError(f"line {n} is not in json.dumps form")
        records.append(record)
    return records


def _refuse_unowned(records: list[dict]) -> None:
    first_tx = next((i for i, r in enumerate(records) if r["dir"] == "tx"), len(records))
    early = [(c, (k, n)) for k in range(first_tx) if records[k]["dir"] == "rx"
             for n, c in enumerate(records[k]["data"])]
    if next(_frames(early), None) is not None:
        raise ValueError("hex reply before the first tx")
    for i, r in enumerate(records):
        if r["dir"] == "tx" and _norm(r["data"]) in UNOWNED:
            raise ValueError(f"L{i + 1} {_norm(r['data'])}: {UNOWNED[_norm(r['data'])]}")


def redact(text: str, source: str, source_sha256: str) -> tuple[str, list[str]]:
    records = _check(text)
    _refuse_unowned(records)
    lines = text[:-1].split("\n")
    edits: dict[int, dict[int, str]] = {}
    serials: set[bytes] = set()
    found = [m for m in messages(records) if _qualifies(m)]
    for m in found:
        for o in RULES[m.cmd][1]:
            if not _VIN_CHARS.fullmatch(m.payload[o:o + 17]):
                raise ValueError(f"L{m.tx_line} {m.cmd} {m.header}: VIN byte outside 0-9A-Z")
            if len(m.payload) >= o + 17 and m.payload[o + 11:o + 17] != MASK.encode() * 6:
                serials.add(m.payload[o + 11:o + 17])
            for a, b in m.spots[o + 11:o + 17]:
                for (k, n), digit in zip((a, b), f"{ord(MASK):02X}", strict=True):
                    edits.setdefault(k, {})[n] = digit
    for k, chars in edits.items():
        data = list(records[k]["data"])
        for n, digit in chars.items():
            data[n] = digit
        new = json.dumps({**records[k], "data": "".join(data)})
        if len(new) != len(lines[k]):
            raise ValueError(f"line {k + 1}: masking changed the line length")
        lines[k] = new
    marker = {"t": records[-1]["t"], "dir": "meta", "redacted": "vin-serial", "source": source,
              "source_sha256": source_sha256, "script": "tools/spike/redact_vin.py",
              "script_version": VERSION, "masked_messages": len(found)}
    out = "\n".join([*lines, json.dumps(marker)]) + "\n"
    _safety_net(out, serials)
    return out, [f"L{m.tx_line} {m.cmd} {m.header}" for m in found]


def _safety_net(out: str, serials: set[bytes]) -> None:
    if not serials:
        return
    records = [json.loads(line) for line in out[:-1].split("\n")]
    rx = ["".join(c for c, _ in chars if c not in "\r ") for _, _, chars in _replies(records)]
    payloads = [m.payload for m in messages(records)]
    for s in serials:
        forms = (s.decode("ascii"), s.hex().upper(), s.hex())
        if (any(f in out for f in forms) or any(forms[1] in r or forms[2] in r for r in rx)
                or any(s in p for p in payloads)):
            raise ValueError("a VIN serial survives masking; no output written")


def main(argv: list[str] | None = None) -> int:
    args = sys.argv[1:] if argv is None else argv
    if len(args) != 1:
        print("usage: redact_vin.py <recording.jsonl>", file=sys.stderr)
        return 2
    src = args[0]
    try:
        if src.endswith(".redacted.jsonl"):
            raise ValueError("input is already a .redacted.jsonl copy")
        with open(src, "rb") as f:
            raw = f.read()
        out, entries = redact(raw.decode("utf-8"), os.path.basename(src), hashlib.sha256(raw).hexdigest())
        dst = os.path.splitext(src)[0] + ".redacted.jsonl"
        try:
            with open(dst, "x", encoding="utf-8", newline="") as f:
                f.write(out)
        except FileExistsError:
            raise ValueError(f"output exists, not overwritten: {dst}") from None
    except ValueError as e:
        print(f"refused: {e}", file=sys.stderr)
        return 1
    print(dst)
    print(f"{out.count(chr(10))} lines")
    print("\n".join(entries) if entries else "no VIN found")
    return 0


if __name__ == "__main__":
    sys.exit(main())
