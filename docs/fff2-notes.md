# `0xFFF2` streaming payload — decoded (firmware appVersion 24)

Observed on Aqara ZNSMBL11LM (`lumi.lunar.acn01`), firmware 24, from daytime sessions
(2026-12-17) and an overnight capture (2026-12-19, 3169 frames). Attribute reports on
`manuSpecificLumi` (0xFCC0), attribute `0xFFF2` (65522), data type 0x41 (octet string),
**without** manufacturer-specific frame header.

## Envelope

Outer envelope is the same family as Aqara FP1 (`lumi.motion.ac01`) for its `0xFFF2` packets
(see deCONZ issue #5928):

```
aa 74 <len> 84 <seq> <b> 09 41 <innerLen> 00 01 <innerLen-3> 6b <24|26> <ctr u16 BE> <payload...>
 |  |   |    |   |    |  |  |     |        |                          |    |       |
 |  |   |    |   |    |  |  |     |        |                          |    |       +-- fields (see below)
 |  |   |    |   |    |  |  |     |        |                          |    +--------- seconds-like clock counter, +6 per 6 s frame, continues across sessions
 |  |   |    |   |    |  |  |     |        |                          +------------ 0x24 on 2026-12-17 sessions, 0x26 throughout the 2026-12-19 night (unknown meaning)
 |  |   |    |   |    |  |  |     |        +--------------------------------------- inner octet-string header, innerLen-3 = payload length
 |  |   |    |   |    |  |  |     +---------------------------------------------- inner octet string (length innerLen)
 |  |   |    |   |    +--+--+---------------------------------------------------- TLV: tag 0x09, ZCL type 0x41 (octet string)
 |  |   |    +---+-------------------------------------------------------------- frame sequence number, increments by 1 per frame, wraps at 256
 |  |   +----------------------------------------------------------------------- frame length minus 6
 +--+--------------------------------------------------------------------------- magic
```

- `seq` increments by 1 across sessions (no gaps observed over the night).
- Session-end frames are short (total length 18): `aa 74 12 84 <seq> <b> 09 41 0f 00 01 0c
  6b <24|26> <ctr> 00…00`; payload is 12 bytes and heart rate = 0.
- Frame length is not a reliable activity signal (the issue's "length 48 = movement" does not
  hold on fw 24).

## Decoded payload fields (offsets into payload, i.e. after `6b <mode> <ctr 2B>`)

| Offset | Type | Meaning | Evidence |
|---|---|---|---|
| 4 | uint8 | **heart rate** (bpm) | overnight: 55–85, mean 60.9, median 60, smooth (mostly 0–3 bpm steps), transient peaks 75–85; daytime: 61–74 with physical activity |
| 5 | uint8 | movement value (0 otherwise; 17–53 observed when offset 8 = 1) | always 0 on 3001 of 3120 still frames; nonzero exactly when offset 8 = 1 |
| 6 | uint8 | **respiratory rate** in top 5 bits: `RR = byte >> 3`; low 3 bits = `0b001` on every observed frame | overnight: 10–23, mean 14.0, median 14, histogram peaks 12–15; daytime rest 15–18 |
| 8 | uint8 | movement flag: `1` on frames carrying a movement value in offset 5, `0` otherwise | 119/3120 frames (3.8%), 65 episodes; mean HR 62.3 vs 60.8 and RR 14.6 vs 14.0 on these frames |

In the converter, offset 8 is published as binary `body_movement` (`true`/`false`) on every 6 s frame while the band is in body contact.
| 9 | uint8 | unknown, 5–9 mostly (overnight) | |
| 10+ | var | unknown record list (see below) | |

Validation caveat: the heart-rate field was earlier briefly "ruled out" against a chest-strap
HR monitor (short sessions; the device value is clearly a smoothed estimate that does not
track a strap beat-for-beat). The overnight data is what makes heart rate + respiratory rate
convincing: a 6-hour in-bed recording gives physiological sleeping values (HR ~60, RR ~14),
smooth sequences, and small rises during movement frames. Treat it as an estimate, not a
medical-grade reading.

## Tail records

`payload` after offset ~10 is a sequence of varying records; lengths 24–41 bytes. Two recurring
patterns were seen (not decoded): short/short `[small][value]`-like pairs and longer blocks.
Records differ between "settling" and "steady" phases of a session. No checksums are present in
the frame header positions tested.

## Related: `0x00F7` periodic TLV blob (attribute 247)

Reported every ~5m15–5m20s. 68 reports captured overnight, TLV (tag, type, value):

- tag 3 = 24 (int8; was 28 on 2026-12-17)
- tag 5 = 87 (uint16; was 86)
- tag 8 = 280 (uint16)
- tag 10 = 0 (uint16; was 113 on 2026-12-17)
- tag 12 = 20 (uint8)
- **tag 13 = 2 in all 58 reports taken while a body was on the belt, 0 in all 10 reports while off** (also matched earlier daytime sessions: 2 on-body, 0 off-body) — an in-bed/awake state-like flag; seconds not capture; value 2 may be "awake/on bed"
- tag 16 = 1 (uint8), tag 17 = 0 (uint32)

## How to capture

Set `advanced.log_level: debug` in the Zigbee2MQTT configuration, restart, then read
`log/<date>/log.log` (files rotate at 10 MB: `log2.log` → `log1.log` → `log.log`) for
`Received Zigbee message from 'Aqara ZNSMBL11LM' … 65522` lines. Restore `log_level: info` afterwards.
