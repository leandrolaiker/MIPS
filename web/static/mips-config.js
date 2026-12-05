// Existing display ranges only; verify them against device specifications and professional guidance before clinical use.
// MQTT configuration - these can be overridden via window.MIPS_MQTT_CONFIG or environment variables
const mqttDefaults = {
    host: "mqtts://broker.hivemq.cloud",
    wsPort: 8000,
    wsPath: "/mqtt",
    username: "mips_reader",
    password: "read-only",
};

// Read MQTT config from environment variables (server-side) or use defaults
// In production, these should be set at build time or via server-side configuration
window.MIPS_MQTT_CONFIG = Object.freeze({
    host: typeof MQTT_HOST !== "undefined" ? MQTT_HOST : mqttDefaults.host,
    wsPort: typeof MQTT_WS_PORT !== "undefined" ? parseInt(MQTT_WS_PORT, 10) : mqttDefaults.wsPort,
    wsPath: typeof MQTT_WS_PATH !== "undefined" ? MQTT_WS_PATH : mqttDefaults.wsPath,
    username: typeof MQTT_USERNAME !== "undefined" ? MQTT_USERNAME : mqttDefaults.username,
    password: typeof MQTT_PASSWORD !== "undefined" ? MQTT_PASSWORD : mqttDefaults.password,
});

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