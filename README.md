# Aqara ZNSMBL11LM — Zigbee2MQTT external converter

External converter for the **Aqara Smart Sleep Monitoring Belt** (model `ZNSMBL11LM`, Zigbee
model ID `lumi.lunar.acn01`).

> Verified on firmware **appVersion 24** (dateCode `20200819`) with Zigbee2MQTT 2.14.4 /
> zigbee-herdsman-converters 26.139.0. Firmware 31 attribute support is implemented from
> upstream issue #31829 but untested on a fw 31 unit. See *Firmware discrepancy* below.

## Firmware discrepancy (important)

The only public Zigbee2MQTT device-support report ([Koenkk/zigbee2mqtt#31829](https://github.com/Koenkk/zigbee2mqtt/issues/31829),
closed as stale — "not planned") documents a set of `manuSpecificLumi` (0xFCC0) attributes that
it says were captured from a unit reporting **appVersion 31**. That map is **not valid for
appVersion 24**:

- A full read scan of 0xFCC0 attributes `0x0000`–`0x05FF` (with and without manufacturer code
  `0x115F`, idle and during an active streaming session) on appVersion 24 found **no**
  attributes at `0x01A0`–`0x01A7` (heart rate, respiratory rate, sleep state, thresholds) or
  `0x00DF`; every one answers ZCL `UNSUPPORTED_ATTRIBUTE` (134).
- What appVersion 24 actually exposes on 0xFCC0:

| Attribute | Status on fw 24 | Value / notes |
|---|---|---|
| `0x0122` | report-only (read → `FAILURE`) | Presence / in-bed: `1` while body contact, `0` after release; reported on transition |
| `0x00F7` | report-only (read → `FAILURE`) | LUMI TLV heartbeat blob, reported every ~5m17s and around sessions |
| `0xFFF2` | report-only | Octet-string streaming payload every 6 s while body contact; decoded — see `docs/fff2-notes.md` |
| `0x0134` | report-only (read → `FAILURE`) | unknown |
| `0x0120` | readable | uint8, `4` (static, unknown meaning) |
| `0x0121` | readable | uint8, `2` (static) |
| `0x0123` | readable | uint8, `4` (static) |
| `0x0124` | readable | uint8, `3` (static) |
| `0x0131` | readable | uint8, `3` (static) |
| `0x0132` | readable | uint8, `1` (static; possibly the "reporting mode" setting) |
| `0x0133` | readable | uint8, `1` (static) |
| `0x0006` | readable | octet string (16 bytes) |
| `0x0007` | readable | octet string (8 bytes) |
| `0x00FA` | readable | bool `0` |
| `0x00FE` | readable | empty string |
| `0x00FF` | readable | empty octet string |
| `0x00E4`, `0x00FC` | write-only (read → `WRITE_ONLY` 143) | exist but cannot be read |

- All readable unknown attributes above were re-read with a body on the belt (presence `1`,
  streaming active): every value was **identical** to the off-body baseline, including the
  `0x0006`/`0x0007` buffers (`84 1f 13 51 dc 63 eb 74 86 b2 9b 23 23 74 68 a3`, `00 00 00 00 1b ad 26 e1`).
- The periodic `0x00F7` TLV blob (tags 3,5,8,10,12,13,16,17) is mostly constant, but **tag 13
  (0x0d)** was `2` in all 58 reports taken while a body was on the belt and `0` in all 10
  off-body reports of the overnight capture — likely an in-bed/awake flag (arrives only every
  ~5 min).
- All attribute reports from this device arrive **without** the manufacturer-specific frame bit
  (unlike many Aqara devices).
- No heart-rate / respiratory-rate / sleep-state **attributes** were found anywhere in 0xFCC0
  on appVersion 24. Those values are instead carried in the `0xFFF2` stream, decoded from an
  overnight capture (3169 frames, 2026-12-19): payload offset 4 = heart rate estimate (55–85
  bpm, mean 60.9), offset 6 `>> 3` = respiratory rate (10–23/min, mean 14.0; low 3 bits always
  `0b001`), offset 8 = movement flag (with a movement value at offset 5). Details and caveats:
  [docs/fff2-notes.md](docs/fff2-notes.md).

The converter decodes the `0xFFF2` stream on appVersion 24 for `heart_rate`,
`respiratory_rate` and `body_movement`, and defines the appVersion 31 attributes (from #31829) as well so a
newer-firmware unit can also produce `sleep_state`, the four alarm thresholds and the direct
HR/RR attributes. On appVersion 24 the entities that receive data are `occupancy` (`true` on
body contact, `false` on release), `heart_rate`, `respiratory_rate` and `body_movement`;
`sleep_state` and the thresholds stay empty.


## What you get

| Entity | appVersion 24 | appVersion 31 |
|---|---|---|
| `occupancy` ("in bed") | yes (report) | yes |
| `heart_rate` (bpm) | yes, decoded from `0xFFF2` stream | yes (`0x01A6` attribute) |
| `respiratory_rate` (1/min) | yes, decoded from `0xFFF2` stream | yes (`0x01A7` attribute) |
| `body_movement` (binary, current 6 s report) | yes, decoded from `0xFFF2` flag | untested (same stream family, unknown fw31 layout) |
| `sleep_state` (awake/asleep) | no (not in fw 24) | yes (`0x01A0` attribute) |
| `heart_rate_*_threshold`, `respiration_rate_*_threshold` | no (entities stay empty) | yes (`0x01A2`–`0x01A5`) |

Updates arrive every 6 s while the band is in body contact. Heart rate and respiratory rate
are device estimates (smoothed, not medical-grade); see `docs/fff2-notes.md` for the stream layout.

## Installation (external converter)

Copy `lunar.js` into the Zigbee2MQTT data directory's `external_converters/` folder
(e.g. `/config/zigbee2mqtt/external_converters/lunar.js` on the Home Assistant add-on) and
restart Zigbee2MQTT. It can also be hot-loaded without restarting:

```sh
mosquitto_pub -t zigbee2mqtt/bridge/request/converter/save \
  -m "$(jq -n --rawfile code lunar.js '{name:"lunar.js", code:$code}')"
```

## Captures

- `captures/fw24-session-2026-12-17.txt` — raw attribute reports from one 3-minute session
  (presence transition, 0x00F7 blob, 0xFFF2 stream frames).
- `docs/fff2-notes.md` — 0xFFF2 layout and decoded fields (heart rate, respiratory rate, movement).

## References

- https://zigbee.blakadder.com/Aqara_ZNSMBL11LM.html
- https://github.com/Koenkk/zigbee2mqtt/issues/31829
- Aqara LANLink device catalogue for the hub-side view of the same device:
  https://github.com/absent42/Aqara-LANLink/blob/main/docs/catalogue/by-model/lunar_acn01.md
- 0xFFF2 framing documented for Aqara FP1 (same outer envelope):
  https://github.com/dresden-elektronik/deconz-rest-plugin/issues/5928
- Homey "Aqara Community App" (ai.zigbee.aqara v2.2.0) lunar driver analysis — it only
  subscribes to 0x0122 / 0x01A6 / 0x01A7 (no FFF2 decode):
  [docs/homey-app-analysis.md](docs/homey-app-analysis.md)

## Troubleshooting

- Check the Zigbee2MQTT log for `Loaded external converter 'lunar.js'.` — if missing, the file
  is not in the right folder or has a syntax error.
- `occupancy`, `heart_rate` and `respiratory_rate` only update while the band detects body
  contact and sends its 6 s stream; while idle they keep their last value or stay unknown.
- `sleep_state` and the four threshold numbers are for firmware appVersion 31 units; on
  appVersion 24 they have no data and reading/writing the attributes is rejected by the device.
  That is expected, not an installation problem.
- OTA updates are handled by Zigbee2MQTT itself (image type `0x1288`, manufacturer `0x115F`);
  `0.0.0_0024` is the newest publicly available firmware.

## Upstream status

This is an external converter, not yet part of zigbee-herdsman-converters. Once included there
(Zigbee2MQTT release), no manual installation is needed.
