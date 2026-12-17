# `0xFFF2` streaming payload — working notes (firmware appVersion 24)

Observed on Aqara ZNSMBL11LM (`lumi.lunar.acn01`), firmware 24, 2026-12-17.
Attribute reports on `manuSpecificLumi` (0xFCC0), attribute `0xFFF2` (65522), data type 0x41
(octet string), **without** manufacturer-specific frame header.

## Envelope

Every frame starts with the same outer envelope also used by Aqara FP1 (`lumi.motion.ac01`) for
its `0xFFF2` packets (see deCONZ issue #5928):

```
aa 74 <len> 84 <seq> <b> 09 41 <inner_len> <inner...>
 |  |   |    |   |    |  |  |     |
 |  |   |    |   |    |  |  |     +-- inner length (octet-string length of tag 0x09 record)
 |  |   |    |   |    |  +--+-------- TLV: tag 0x09, ZCL type 0x41 (octet string), length
 |  |   |    |   |    +--------------- byte that varies (signed-looking small value; unknown)
 |  |   |    +---+-------------------- frame sequence number, increments by 1 per frame (global)
 |  |   +----------------------------- frame length (total length - 6)
 +--+--------------------------------- magic/header
```

- `seq` is a global rolling counter across sessions (0x07 at the start of the first capture,
  0x48 at the end of the second).
- `<inner>` always starts with `00 01 <n> ...`, where `n = len(inner) - 3`.
- After the 3-byte inner header, the first four bytes are `6b 24 <ctr_hi> <ctr_lo>`. The
  16-bit big-endian `ctr` increases by 6 every 6 s report and freezes/resumes across sessions
  (a seconds-like uptime/clock counter; e.g. 12495, 12501, … → 13179, 13185 …).
- Session end frames are short: `aa 74 12 84 <seq> <b> 09 41 0f 00 01 0c 6b 24 <ctr> 00…00`.

Measured frame lengths over 66 frames: 24 (session end, ×2), 38–57 during streaming (most
38–49). Length is not a reliable movement signal on fw 24 (the issue's note about length 48 =
movement was observed on appVersion 31 only).

## Inner payload (after `00 01 <n> 6b 24 <ctr 2B>`)

Layout is not decoded yet. Observations from two sessions (27 + 27 frames):

- One byte looks heart-rate-like: 60–74 throughout, stable around 71, drifting to 60–61 near
 session end. *(Hypothesis — not yet validated against a measured heart rate.)*
- Two distinct tail patterns appear within a session ("phase 1" ~ first 90–130 s while active
  movement/contact changes, then "phase 2"): phase 1 contains a fixed `02 57` pair and larger
  values; phase 2 contains chains of small numbers and values around 0x3e–0x6b. The trigger for
  the transition is unknown (movement/contact flag, settling, acquisition phase?).
- One byte is 1 during phase 1 and 0 during phase 2; another is 0 during phase 2.
- Nothing resembling `0x01A0`..`0x01A7` attribute reports is sent separately on fw 24.

If the heart-rate hypothesis can be confirmed (e.g. exercising before a session raises the
field), the converter can expose `heart_rate` by parsing this stream. Help wanted on the rest.

## How to capture

Set `advanced.log_level: debug` in the Zigbee2MQTT configuration, restart, then read
`log/<date>/log.log` for `Received Zigbee message from 'Aqara ZNSMBL11LM' … 65522` lines, or
subscribe to MQTT. Restore `log_level: info` afterwards.
