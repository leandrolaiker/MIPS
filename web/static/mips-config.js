// Existing display ranges only; verify them against device specifications and professional guidance before clinical use.
window.MIPS_CONFIG = Object.freeze({
    staleAfterMs: 15000,
    referenceRanges: Object.freeze({
        bpm: Object.freeze({ minimum: 60, maximum: 100, criticalBelow: null, criticalAbove: null }),
        temperature: Object.freeze({ minimum: 35, maximum: 42, criticalBelow: null, criticalAbove: null }),
        spo2: Object.freeze({ minimum: 95, maximum: 100, criticalBelow: null, criticalAbove: null }),
    }),
    uv: Object.freeze({
        lowMaximum: 2,
        moderateMaximum: 5,
        highMaximum: 7,
        veryHighMaximum: 10,
        scaleMaximum: 11,
        protectionFrom: 3,
    }),
});
