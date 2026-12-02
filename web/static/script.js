document.addEventListener('DOMContentLoaded', () => {
    const overallStatus = document.getElementById('overallStatus');
    const connectionStatus = document.querySelector('.connection-status');
    const readingTimestamp = document.getElementById('readingTimestamp');
    const simulationNote = document.getElementById('simulationNote');
    const readingAlert = document.getElementById('readingAlert');
    const readingAlertMessage = document.getElementById('readingAlertMessage');
    const traceToggle = document.getElementById('traceToggle');
    const heartbeat = document.getElementById('heartbeat');
    const rangeWarnings = new Map();
    let serverUnavailable = false;

    traceToggle?.addEventListener('click', () => {
        const paused = traceToggle.getAttribute('aria-pressed') !== 'true';
        traceToggle.setAttribute('aria-pressed', String(paused));
        traceToggle.setAttribute(
            'aria-label',
            paused ? 'Reanudar trazo decorativo' : 'Pausar trazo decorativo',
        );
        heartbeat?.classList.toggle('is-paused', paused);
    });

    const readNumber = (readings, ...keys) => {
        for (const key of keys) {
            const value = readings?.[key];
            if (value === undefined || value === null || String(value).trim() === '') {
                continue;
            }

            const number = Number(String(value).trim().replace(',', '.'));
            if (Number.isFinite(number)) return number;
        }

        return null;
    };

    const setStatus = (element, label, kind) => {
        if (!element) return;
        element.textContent = label;
        element.className = `metric-status is-${kind}`;
    };

    const rangeStatus = (value, minimum, maximum, name, normalLabel = 'Dentro del rango') => {
        if (value < minimum) {
            return { label: 'Por debajo del rango', kind: 'attention', warning: `${name}: por debajo del rango.` };
        }
        if (value > maximum) {
            return { label: 'Por encima del rango', kind: 'attention', warning: `${name}: por encima del rango.` };
        }
        return { label: normalLabel, kind: 'normal', warning: null };
    };

    const updateReadingAlert = () => {
        if (!readingAlert || !readingAlertMessage) return;

        const warnings = [...rangeWarnings.values()];
        if (warnings.length === 0) {
            readingAlert.hidden = true;
            readingAlertMessage.textContent = '';
            return;
        }

        const confirmation = warnings.length === 1 ? 'Confirma la lectura.' : 'Confirma las lecturas.';
        const message = `${warnings.join(' ')} ${confirmation} MIPS no sustituye una evaluación profesional.`;
        if (readingAlertMessage.textContent !== message) {
            readingAlertMessage.textContent = message;
        }
        readingAlert.hidden = false;
    };

    const showValue = (elementId, value, digits = 0, minimumDigits = digits) => {
        const element = document.getElementById(elementId);
        if (!element || value === null) return false;
        element.textContent = new Intl.NumberFormat('es', {
            maximumFractionDigits: digits,
            minimumFractionDigits: minimumDigits,
        }).format(value);
        return true;
    };

    const renderReadings = (readings) => {
        const bpm = readNumber(readings, 'BPM', 'bpm', 'Frecuencia Cardíaca', 'Frecuencia Cardiaca');
        const temperature = readNumber(readings, 'Temperatura', 'Temperatura Corporal', 'Temp', 'temp');
        const uv = readNumber(readings, 'Indice UV', 'Índice UV', 'indiceUV', 'UV', 'uv');
        const spo2 = readNumber(readings, 'SpO2', 'spo2', 'Saturación de Oxígeno', 'Saturacion de Oxigeno');

        if (showValue('bpm', bpm)) {
            const status = rangeStatus(bpm, 60, 100, 'Frecuencia cardíaca', 'En rango de referencia');
            setStatus(document.getElementById('bpmStatus'), status.label, status.kind);
            if (status.warning) rangeWarnings.set('bpm', status.warning);
            else rangeWarnings.delete('bpm');
        }

        if (showValue('tempValue', temperature, 1)) {
            const status = rangeStatus(temperature, 35, 42, 'Temperatura corporal');
            setStatus(document.getElementById('tempStatus'), status.label, status.kind);
            if (status.warning) rangeWarnings.set('temperature', status.warning);
            else rangeWarnings.delete('temperature');
        }

        if (showValue('indiceUV', uv, 1, 0)) {
            const tier = uv <= 2 ? 'Bajo'
                : uv <= 5 ? 'Moderado'
                    : uv <= 7 ? 'Alto'
                        : uv <= 10 ? 'Muy alto'
                            : 'Extremo';
            setStatus(document.getElementById('uvTier'), tier, uv >= 3 ? 'attention' : 'normal');

            const progress = document.getElementById('uvProgress');
            if (progress) {
                progress.style.width = `${Math.max(0, Math.min(100, (uv / 11) * 100))}%`;
            }
        }

        if (showValue('spo2Value', spo2)) {
            const status = rangeStatus(spo2, 95, 100, 'Saturación de oxígeno');
            setStatus(document.getElementById('spo2Status'), status.label, status.kind);
            if (status.warning) rangeWarnings.set('spo2', status.warning);
            else rangeWarnings.delete('spo2');

            const meter = document.getElementById('spo2Meter');
            if (meter) {
                meter.style.setProperty('--progress', `${Math.max(0, Math.min(100, spo2)) * 3.6}deg`);
                meter.setAttribute(
                    'aria-label',
                    `Saturación de oxígeno: ${new Intl.NumberFormat('es', { maximumFractionDigits: 0 }).format(spo2)} por ciento`,
                );
            }
        }

        updateReadingAlert();

        if (readingTimestamp && readings.timestamp) {
            const date = new Date(readings.timestamp);
            readingTimestamp.textContent = Number.isNaN(date.getTime())
                ? 'Última lectura recibida'
                : `Última lectura: ${new Intl.DateTimeFormat('es', {
                    hour: '2-digit',
                    minute: '2-digit',
                    second: '2-digit',
                }).format(date)}`;
        }
    };

    const renderConnection = (state) => {
        if (!overallStatus) return;

        const connected = state.broker_connected === true;

        if (!connected) {
            overallStatus.textContent = state.broker_state === 'connecting' ? 'Conectando' : 'Sin conexión';
            if (connectionStatus) connectionStatus.dataset.state = state.broker_state === 'connecting' ? 'connecting' : 'offline';
        } else if (state.data?.simulated) {
            overallStatus.textContent = 'Simulación activa';
            if (connectionStatus) connectionStatus.dataset.state = 'simulated';
        } else {
            overallStatus.textContent = 'Conectado';
            if (connectionStatus) connectionStatus.dataset.state = 'connected';
        }

        if (simulationNote) {
            simulationNote.hidden = state.simulator_enabled !== true && state.data?.simulated !== true;
        }
    };

    if (window.location.protocol === 'file:') {
        if (overallStatus) overallStatus.textContent = 'Inicia Flask';
        if (readingTimestamp) readingTimestamp.textContent = 'Inicia Flask para recibir las lecturas de MIPS.';
        return;
    }

    const pollReadings = async () => {
        try {
            const response = await fetch('/api/vitals', {
                headers: { Accept: 'application/json' },
                cache: 'no-store',
            });
            if (!response.ok) {
                throw new Error(`El servidor respondió con HTTP ${response.status}`);
            }

            const state = await response.json();
            renderConnection(state);
            if (state.data) renderReadings(state.data);
            serverUnavailable = false;
        } catch (error) {
            if (!serverUnavailable) {
                console.error('No se pudieron consultar las lecturas MQTT.', error);
            }
            serverUnavailable = true;
            if (overallStatus) overallStatus.textContent = 'Servidor sin respuesta';
            if (connectionStatus) connectionStatus.dataset.state = 'offline';
        }

        window.setTimeout(pollReadings, 1000);
    };

    pollReadings();
});
