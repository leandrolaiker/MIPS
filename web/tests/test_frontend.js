const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const script = fs.readFileSync(path.join(__dirname, '../static/script.js'), 'utf8');

test('renders normal, warning, critical, offline and stale reading states', async () => {
    let now = Date.parse('2026-12-02T16:30:00Z');
    class FixedDate extends Date {
        static now() {
            return now;
        }
    }

    const cards = ['heart', 'temperature', 'uv', 'oxygen'].map(() => ({
        dataset: {},
        classes: new Set(),
        classList: {
            toggle(name, force) {
                if (force) this.owner.classes.add(name);
                else this.owner.classes.delete(name);
            },
            add(name) {
                this.owner.classes.add(name);
            },
            remove(name) {
                this.owner.classes.delete(name);
            },
        },
    }));
    cards.forEach((card) => {
        card.classList.owner = card;
    });

    const statusCards = {
        bpmStatus: cards[0],
        tempStatus: cards[1],
        uvTier: cards[2],
        spo2Status: cards[3],
    };
    const heartbeatSvg = {
        paused: false,
        pauseAnimations() { this.paused = true; },
        unpauseAnimations() { this.paused = false; },
    };
    const ids = [
        'overallStatus', 'readingTimestamp', 'readingFreshness', 'readingFreshnessText',
        'measurements-title', 'simulationNote', 'traceToggle', 'heartbeat', 'bpm', 'bpmStatus',
        'bpmReference', 'tempValue', 'tempStatus', 'tempReference', 'indiceUV',
        'uvTier', 'uvProgress', 'uvGuidance', 'spo2Value', 'spo2Status',
        'spo2Reference', 'spo2Meter',
    ];
    const elements = new Map(ids.map((id) => {
        const element = {
            id,
            textContent: '',
            className: '',
            hidden: false,
            dataset: {},
            attributes: {},
            classes: new Set(),
            listeners: {},
            style: { setProperty() {}, width: '' },
            addEventListener(type, callback) { this.listeners[type] = callback; },
            setAttribute(name, value) { this.attributes[name] = value; },
            getAttribute(name) { return this.attributes[name] ?? null; },
            removeAttribute(name) { delete this.attributes[name]; },
            closest() { return statusCards[id] ?? null; },
            querySelector(selector) {
                return id === 'heartbeat' && selector === 'svg' ? heartbeatSvg : null;
            },
        };
        element.classList = {
            toggle(name, force) {
                if (force) this.owner.classes.add(name);
                else this.owner.classes.delete(name);
            },
            add(name) { this.owner.classes.add(name); },
            remove(name) { this.owner.classes.delete(name); },
            owner: element,
        };
        return [id, element];
    }));
    for (const id of ['bpm', 'tempValue', 'indiceUV', 'spo2Value']) {
        elements.get(id).textContent = '--';
    }
    for (const id of ['bpmStatus', 'tempStatus', 'uvTier', 'spo2Status']) {
        elements.get(id).textContent = 'Sin lectura';
        elements.get(id).className = 'metric-status is-empty';
    }
    elements.get('readingFreshness').className = 'reading-freshness is-empty';
    let onReady;
    let nextPoll;
    const connectionStatus = { dataset: {} };
    const state = {
        broker_connected: true,
        broker_state: 'connected',
        simulator_enabled: false,
        reading_received_at: null,
        data: null,
    };
    const config = {
        staleAfterMs: 15000,
        referenceRanges: {
            bpm: { minimum: 60, maximum: 100, criticalBelow: null, criticalAbove: null },
            temperature: { minimum: 35, maximum: 42, criticalBelow: null, criticalAbove: null },
            spo2: { minimum: 95, maximum: 100, criticalBelow: null, criticalAbove: null },
        },
        uv: {
            lowMaximum: 2,
            moderateMaximum: 5,
            highMaximum: 7,
            veryHighMaximum: 10,
            scaleMaximum: 11,
            protectionFrom: 3,
        },
    };
    let reduceMotion = false;
    let onMotionPreferenceChange;
    const window = {
        location: { protocol: 'http:' },
        MIPS_CONFIG: config,
        requestAnimationFrame(callback) { callback(); },
        setTimeout(callback) { nextPoll = callback; },
        matchMedia(query) {
            assert.equal(query, '(prefers-reduced-motion: reduce)');
            return {
                get matches() { return reduceMotion; },
                addEventListener(type, callback) {
                    if (type === 'change') onMotionPreferenceChange = callback;
                },
            };
        },
    };
    const document = {
        addEventListener(type, callback) {
            if (type === 'DOMContentLoaded') onReady = callback;
        },
        getElementById(id) {
            return elements.get(id) ?? null;
        },
        querySelector(selector) {
            if (selector === '.connection-status') return connectionStatus;
            if (selector === '.metric-card--heart') return cards[0];
            return null;
        },
        querySelectorAll(selector) {
            return selector === '.metric-card' ? cards : [];
        },
    };
    vm.runInNewContext(script, {
        document,
        window,
        Date: FixedDate,
        Intl,
        Number,
        String,
        JSON,
        Math,
        console,
        fetch: async () => ({ ok: true, json: async () => state }),
    });

    const tick = () => new Promise((resolve) => setImmediate(resolve));
    const poll = async () => {
        const callback = nextPoll;
        assert.equal(typeof callback, 'function');
        nextPoll = null;
        await callback();
        await tick();
    };

    onReady();
    await tick();
    assert.equal(elements.get('bpm').textContent, '--');
    assert.equal(elements.get('bpmStatus').textContent, 'Sin lectura');
    assert.equal(elements.get('readingFreshness').className, 'reading-freshness is-empty');

    elements.get('traceToggle').listeners.click();
    assert.equal(elements.get('traceToggle').attributes['aria-pressed'], 'true');
    assert.equal(heartbeatSvg.paused, true);
    elements.get('traceToggle').listeners.click();
    assert.equal(heartbeatSvg.paused, false);
    reduceMotion = true;
    onMotionPreferenceChange();
    assert.equal(heartbeatSvg.paused, true);
    reduceMotion = false;
    onMotionPreferenceChange();
    assert.equal(heartbeatSvg.paused, false);

    state.reading_received_at = new Date(now).toISOString();
    state.data = {
        BPM: 72,
        Temperatura: 36.7,
        'Indice UV': 4,
        SpO2: 98,
        timestamp: state.reading_received_at,
        simulated: false,
    };
    await poll();
    assert.equal(elements.get('bpmStatus').textContent, 'En rango orientativo');
    assert.equal(elements.get('uvTier').className, 'metric-status is-moderate');
    assert.equal(elements.get('readingFreshness').className, 'reading-freshness is-current');

    now += 1000;
    state.data.BPM = 110;
    state.reading_received_at = new Date(now).toISOString();
    state.data.timestamp = state.reading_received_at;
    await poll();
    assert.equal(elements.get('bpmStatus').className, 'metric-status is-alert');
    assert.equal(elements.get('bpmStatus').textContent, 'Fuera de rango · por encima');
    assert.equal(cards[0].dataset.readingState, 'alert');

    state.broker_connected = false;
    state.broker_state = 'disconnected';
    await poll();
    assert.equal(elements.get('bpm').textContent, '110');
    assert.match(elements.get('readingFreshnessText').textContent, /desactualizada/);
    assert.equal(cards[0].classes.has('is-stale'), true);

    state.broker_connected = true;
    state.broker_state = 'connected';
    config.referenceRanges.bpm.criticalAbove = 105;
    now += 1000;
    state.reading_received_at = new Date(now).toISOString();
    state.data.timestamp = state.reading_received_at;
    await poll();
    assert.equal(cards[0].dataset.readingState, 'critical');
    assert.match(elements.get('bpmStatus').textContent, /Crítico configurado/);

    now += 16000;
    await poll();
    assert.equal(elements.get('readingFreshness').className, 'reading-freshness is-stale');
});
