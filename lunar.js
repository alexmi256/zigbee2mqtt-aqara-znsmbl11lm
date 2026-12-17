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
        exposes.numeric('heart_rate', ea.STATE).withUnit('bpm').withDescription('Heart rate'),
        exposes.numeric('respiratory_rate', ea.STATE).withUnit('1/min').withDescription('Respiratory rate'),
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
