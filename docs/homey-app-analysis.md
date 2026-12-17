# Homey "Aqara Community App" — `lumi_lunar_acn01` driver analysis

Source: Homey App Store build of `ai.zigbee.aqara` **v2.2.0** (live build 6), downloaded by a
self-hosted Homey server (`ghcr.io/athombv/homey-shs`) and pulled from the server's apps dir.
The store tarball is publicly fetchable from the CDN:

- URL: `https://apps.homeycdn.net/app/ai.zigbee.aqara/6/835d70b2-b05b-4ca9-a617-c823677154c0/398a680f-cd01-42d4-86cb-e96fc390be91.tar.gz`
- Size: 13,731,324 bytes, MD5 `8c3b121c413ba6a7f133f0a754e386e8`

The app is generated from templates (`templates/vendors/aqara/lumi_lunar_acn01.json`) via
`@ai-zigbee` runtime/cluster packages. The lunar driver is small and consists only of
declarative capability links.

## Driver definition (`app.json` → drivers `lumi_lunar_acn01`)

```
manufacturerName: ["aqara", "LUMI"]
productId:        ["lumi.lunar.acn01"]
endpoints:
  "1":
    clusters:  [64704]   # 0xFCC0 manuSpecificLumi
    bindings:  [64704]
capabilities: alarm_occupancy, measure_heart_rate, measure_respiratory_rate
settings / commands / events / derivations: none
```

## Capability → attribute links (`device.generated.js`)

| Capability | FCC0 attribute | Wire type | Manufacturer code | Access |
|---|---|---|---|---|
| `alarm_occupancy` ("In bed") | `0x0122` `LUNAR_PRESENCE` | uint8 | **forbidden** (no mfgCode) | report |
| `measure_heart_rate` | `0x01A6` `LUNAR_HEART_RATE` | uint8 | forbidden | report |
| `measure_respiratory_rate` | `0x01A7` `LUNAR_RESPIRATORY_RATE` | uint8 | forbidden | report |

Occupancy is mapped 0 → false, 1 → true (unknown values raise). Heart rate and respiratory
rate have range 0–255, 0 decimals, read-only.

## Conclusions

- The app is a pure attribute-subscription driver: bind cluster `0xFCC0`, subscribe to reports
  for `0x0122`, `0x01A6`, `0x01A7`. It does **not** decode `0xFFF2` or send any init/configure
  commands, and it does not reference any other lunar-specific attributes.
- These are the same attributes and semantics as zigbee2mqtt issue #31829 (appVersion 31).
- On firmware 24 (our unit), `0x01A6`/`0x01A7` reads answer `UNSUPPORTED_ATTRIBUTE` and those
  reports are never emitted; only `0x0122` works. So this driver would show occupancy only on
  fw 24 — the author's unit must be running firmware where `0x01A6`/`0x01A7` exist (appVersion
  31 per the issue), or the device has a hardware revision we have not seen.
