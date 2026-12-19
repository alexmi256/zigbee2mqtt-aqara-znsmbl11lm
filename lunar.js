'use strict';

// External converter for Aqara ZNSMBL11LM Smart Sleep Monitoring Belt (zigbeeModel: lumi.lunar.acn01).
// Tested against firmware appVersion 24 (dateCode 20200819). See README for firmware notes.

const exposes = require('zigbee-herdsman-converters/lib/exposes');
const modernExtend = require('zigbee-herdsman-converters/lib/modernExtend');
const ea = exposes.access;

const LUMI_MFG = 0x115f;

// manuSpecificLumi (0xFCC0) attribute definitions.
// Attributes 0x01A0..0x01A7 come from zigbee2mqtt issue #31829 (reported on appVersion 31);
// they answer UNSUPPORTED_ATTRIBUTE on appVersion 24. 0x0122 is the only sensor value
// observable on appVersion 24 (reported unsolicited, read returns FAILURE).
const LUNAR_CLUSTER = {
    name: 'manuSpecificLumi',
    ID: 0xfcc0,
    manufacturerCode: LUMI_MFG,
    attributes: {
        lunarPresence: {name: 'lunarPresence', ID: 0x0122, type: 0x20},
        // appVersion 31 attributes (unverified on appVersion 24; reads return UNSUPPORTED_ATTRIBUTE there)
        sleepState: {name: 'sleepState', ID: 0x01a0, type: 0x20},
        sleepStateMirror: {name: 'sleepStateMirror', ID: 0x01a1, type: 0x20},
        heartRateHighThreshold: {name: 'heartRateHighThreshold', ID: 0x01a2, type: 0x20, write: true},
        heartRateLowThreshold: {name: 'heartRateLowThreshold', ID: 0x01a3, type: 0x20, write: true},
        respirationRateHighThreshold: {name: 'respirationRateHighThreshold', ID: 0x01a4, type: 0x20, write: true},
        respirationRateLowThreshold: {name: 'respirationRateLowThreshold', ID: 0x01a5, type: 0x20, write: true},
        heartRate: {name: 'heartRate', ID: 0x01a6, type: 0x20},
        respirationRate: {name: 'respirationRate', ID: 0x01a7, type: 0x20},
    },
    commands: {},
    commandsResponse: {},
};

const NUMERIC_ALIASES = {
    290: 'lunarPresence',
    416: 'sleepState',
    417: 'sleepStateMirror',
    418: 'heartRateHighThreshold',
    419: 'heartRateLowThreshold',
    420: 'respirationRateHighThreshold',
    421: 'respirationRateLowThreshold',
    422: 'heartRate',
    423: 'respirationRate',
};


// 0xFFF2 stream frames (sent every 6 s while the band is in body contact).
// Observed layout on fw 24:
//   aa 74 <len> 84 <seq> <b> 09 41 <innerLen> 00 01 <innerLen-3> 6b <24|26> <ctr u16 BE> <payload...>
// payload[4] = heart rate estimate (bpm), payload[6] = (respiratoryRate << 3) | 1,
// payload[8] = 1 on frames carrying a movement value in payload[5], 0 otherwise.
const parseStreamFrame = (buf) => {
    if (!Buffer.isBuffer(buf) || buf.length < 28) return null;
    if (buf[0] !== 0xaa || buf[1] !== 0x74 || buf[3] !== 0x84) return null;
    if (buf[6] !== 0x09 || buf[7] !== 0x41 || buf[8] !== buf.length - 9) return null;
    const inner = buf.subarray(9);
    if (inner[0] !== 0x00 || inner[1] !== 0x01 || inner[2] !== inner.length - 3) return null;
    const d = inner.subarray(3);
    if (d.length < 16 || d[0] !== 0x6b) return null;
    const rrRaw = d[6];
    return {
        heartRate: d[4],
        respirationRate: (rrRaw & 7) === 1 ? rrRaw >> 3 : undefined,
        movement: d[8] === 1,
    };
};

const fzLunar = {
    cluster: 'manuSpecificLumi',
    type: ['attributeReport', 'readResponse'],
    convert: (model, msg, publish, options, meta) => {
        const d = msg.data;
        const get = (name) => {
            if (d[name] !== undefined) return d[name];
            for (const [id, n] of Object.entries(NUMERIC_ALIASES)) {
                if (n === name && d[id] !== undefined) return d[id];
            }
            return undefined;
        };
        const p = {};
        const streamBuf = d[65522];
        if (Buffer.isBuffer(streamBuf)) {
            const s = parseStreamFrame(streamBuf);
            if (s) {
                if (s.heartRate >= 30 && s.heartRate <= 220) p.heart_rate = s.heartRate;
                if (s.respirationRate !== undefined && s.respirationRate >= 4 && s.respirationRate <= 40) {
                    p.respiratory_rate = s.respirationRate;
                }
                p.body_movement = s.movement;
            }
        }
        const presence = get('lunarPresence');
        if (presence !== undefined) p.occupancy = presence === 1;
        const sleepState = get('sleepState');
        if (sleepState !== undefined) p.sleep_state = sleepState === 1 ? 'awake' : sleepState === 2 ? 'asleep' : undefined;
        const hr = get('heartRate');
        if (hr !== undefined && hr > 0) p.heart_rate = hr;
        const rr = get('respirationRate');
        if (rr !== undefined && rr > 0) p.respiratory_rate = rr;
        const hh = get('heartRateHighThreshold');
        if (hh !== undefined) p.heart_rate_high_threshold = hh;
        const hl = get('heartRateLowThreshold');
        if (hl !== undefined) p.heart_rate_low_threshold = hl;
        const rh = get('respirationRateHighThreshold');
        if (rh !== undefined) p.respiration_rate_high_threshold = rh;
        const rl = get('respirationRateLowThreshold');
        if (rl !== undefined) p.respiration_rate_low_threshold = rl;
        if (Object.keys(p).length > 0) return p;
    },
};

const thresholdExposes = [
    exposes.numeric('heart_rate_high_threshold', ea.STATE_SET).withUnit('bpm').withValueMin(1).withValueMax(255),
    exposes.numeric('heart_rate_low_threshold', ea.STATE_SET).withUnit('bpm').withValueMin(1).withValueMax(255),
    exposes.numeric('respiration_rate_high_threshold', ea.STATE_SET).withUnit('1/min').withValueMin(1).withValueMax(255),
    exposes.numeric('respiration_rate_low_threshold', ea.STATE_SET).withUnit('1/min').withValueMin(1).withValueMax(255),
];

const definition = {
    zigbeeModel: ['lumi.lunar.acn01'],
    model: 'ZNSMBL11LM',
    vendor: 'Aqara',
    description: 'Smart sleep monitoring belt',
    extend: [modernExtend.deviceAddCustomCluster('manuSpecificLumi', LUNAR_CLUSTER)],
    fromZigbee: [fzLunar],
    toZigbee: [
        {
            key: ['heart_rate_high_threshold', 'heart_rate_low_threshold', 'respiration_rate_high_threshold', 'respiration_rate_low_threshold'],
            convertSet: async (entity, key, value, meta) => {
                const attrName = key.replace(/_([a-z])/g, (m, c) => c.toUpperCase());
                await entity.write('manuSpecificLumi', {[attrName]: value}, {manufacturerCode: undefined});
                return {state: {[key]: value}};
            },
            convertGet: async (entity, key, meta) => {
                const attrName = key.replace(/_([a-z])/g, (m, c) => c.toUpperCase());
                await entity.read('manuSpecificLumi', [attrName], {manufacturerCode: undefined});
            },
        },
    ],
    exposes: [
        exposes.binary('occupancy', ea.STATE, 'Presence').withDescription('Presence on the band (in bed / body contact)'),
        exposes.numeric('heart_rate', ea.STATE).withUnit('bpm').withDescription('Heart rate (bpm; from 0xFFF2 stream on fw 24, or 0x01A6 on fw 31)'),
        exposes.numeric('respiratory_rate', ea.STATE).withUnit('1/min').withDescription('Respiratory rate (from 0xFFF2 stream on fw 24, or 0x01A7 on fw 31)'),
        exposes.binary('body_movement', ea.STATE).withDescription('Body movement detected in the current 6 s stream report (restlessness)'),
        exposes.enum('sleep_state', ea.STATE, ['awake', 'asleep']).withDescription('Sleep state'),
        ...thresholdExposes,
    ],
    configure: async (device, coordinatorEndpoint) => {
        const ep = device.getEndpoint(1);
        device.addCustomCluster('manuSpecificLumi', LUNAR_CLUSTER);
        // Probe the appVersion 31 attributes; ignore failures (appVersion 24 answers UNSUPPORTED_ATTRIBUTE).
        try {
            await ep.read('manuSpecificLumi', [0x01a0, 0x01a1, 0x01a2, 0x01a3, 0x01a4, 0x01a5, 0x01a6, 0x01a7], {
                manufacturerCode: undefined,
                timeout: 4000,
            });
        } catch (err) {
            // expected on appVersion 24
        }
    },
};

module.exports = definition;
