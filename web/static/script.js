document.addEventListener('DOMContentLoaded', () => {
    const config = window.MIPS_CONFIG;
    if (!config) {
        throw new Error('No se pudo cargar la configuración de MIPS.');
    }

    const { referenceRanges, uv } = config;
    const staleAfterMs = Number(config.staleAfterMs);
    if (!Number.isFinite(staleAfterMs) || staleAfterMs <= 0) {
        throw new Error('MIPS_CONFIG.staleAfterMs debe ser un número positivo.');
    }

    const validateRange = (name, range) => {
        if (
            !range
            || !Number.isFinite(range.minimum)
            || !Number.isFinite(range.maximum)
            || range.minimum >= range.maximum
        ) {
            throw new Error(`El rango de referencia de ${name} no es válido.`);
        }
        for (const threshold of [range.criticalBelow, range.criticalAbove]) {
            if (threshold !== null && threshold !== undefined && !Number.isFinite(threshold)) {
                throw new Error(`El umbral crítico de ${name} no es válido.`);
            }
        }
    };

    validateRange('frecuencia cardíaca', referenceRanges?.bpm);
    validateRange('temperatura corporal', referenceRanges?.temperature);
    validateRange('saturación de oxígeno', referenceRanges?.spo2);

    const overallStatus = document.getElementById('overallStatus');
    const connectionStatus = document.querySelector('.connection-status');
    const readingTimestamp = document.getElementById('readingTimestamp');
    const readingFreshness = document.getElementById('readingFreshness');
    const readingFreshnessText = document.getElementById('readingFreshnessText');
    const measurementsTitle = document.getElementById('measurements-title');
    const simulationNote = document.getElementById('simulationNote');
    const traceToggle = document.getElementById('traceToggle');
    const heartbeat = document.getElementById('heartbeat');
    const heartbeatSvg = heartbeat?.querySelector('svg');
    const heartCard = document.querySelector('.metric-card--heart');
    const metricCards = [...document.querySelectorAll('.metric-card')];
    const motionPreference = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    let brokerConnected = false;
    let serverUnavailable = false;
    let hasReadings = false;
    let readingsAreStale = false;
    let latestReadingReceivedAt = null;
    let lastRenderedReadingKey = null;
    let lastPulseReadingKey = null;

    const numberFormat = new Intl.NumberFormat('es', { maximumFractionDigits: 1 });
    const formatNumber = (value) => numberFormat.format(value);
    const formatTime = (timestamp) => {
        if (!Number.isFinite(timestamp)) return null;
        return new Intl.DateTimeFormat('es', {
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit',
        }).format(timestamp);
    };

    const setReference = (elementId, range, unit) => {
        const element = document.getElementById(elementId);
        if (element) {
            element.textContent = `Referencia orientativa: ${formatNumber(range.minimum)}–${formatNumber(range.maximum)} ${unit}`;
        }
    };
    setReference('bpmReference', referenceRanges.bpm, 'lpm');
    setReference('tempReference', referenceRanges.temperature, '°C');
    setReference('spo2Reference', referenceRanges.spo2, '%');
    const uvGuidance = document.getElementById('uvGuidance');
    if (uvGuidance) {
        uvGuidance.textContent = `Protección recomendada desde índice ${formatNumber(uv.protectionFrom)}.`;
    }

    const updateHeartbeatMotion = () => {
        const paused = traceToggle?.getAttribute('aria-pressed') === 'true'
            || motionPreference?.matches === true;
        if (paused) heartbeatSvg?.pauseAnimations?.();
        else heartbeatSvg?.unpauseAnimations?.();
    };
    motionPreference?.addEventListener('change', updateHeartbeatMotion);
    updateHeartbeatMotion();

    traceToggle?.addEventListener('click', () => {
        const paused = traceToggle.getAttribute('aria-pressed') !== 'true';
        traceToggle.setAttribute('aria-pressed', String(paused));
        traceToggle.setAttribute(
            'aria-label',
            paused ? 'Reanudar trazo decorativo' : 'Pausar trazo decorativo',
        );
        updateHeartbeatMotion();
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
        const card = element.closest('.metric-card');
        if (card) card.dataset.readingState = kind;
    };

    const rangeStatus = (value, range) => {
        if (range.criticalBelow !== null && range.criticalBelow !== undefined && value <= range.criticalBelow) {
            return {
                label: 'Crítico configurado · por debajo',
                kind: 'critical',
            };
        }
        if (range.criticalAbove !== null && range.criticalAbove !== undefined && value >= range.criticalAbove) {
            return {
                label: 'Crítico configurado · por encima',
                kind: 'critical',
            };
        }
        if (value < range.minimum) {
            return {
                label: 'Fuera de rango · por debajo',
                kind: 'alert',
            };
        }
        if (value > range.maximum) {
            return {
                label: 'Fuera de rango · por encima',
                kind: 'alert',
            };
        }
        return { label: 'En rango orientativo', kind: 'normal' };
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

    const pulseHeart = () => {
        if (!heartCard) return;
        heartCard.classList.remove('has-new-reading');
        window.requestAnimationFrame(() => heartCard.classList.add('has-new-reading'));
    };

    const renderReadings = (readings) => {
        const bpm = readNumber(readings, 'BPM', 'bpm', 'Frecuencia Cardíaca', 'Frecuencia Cardiaca');
        const temperature = readNumber(readings, 'Temperatura', 'Temperatura Corporal', 'Temp', 'temp');
        const uvIndex = readNumber(readings, 'Indice UV', 'Índice UV', 'indiceUV', 'UV', 'uv');
        const spo2 = readNumber(readings, 'SpO2', 'spo2', 'Saturación de Oxígeno', 'Saturacion de Oxigeno');

        if (showValue('bpm', bpm)) {
            const status = rangeStatus(bpm, referenceRanges.bpm);
            setStatus(document.getElementById('bpmStatus'), status.label, status.kind);
        }

        if (showValue('tempValue', temperature, 1)) {
            const status = rangeStatus(temperature, referenceRanges.temperature);
            setStatus(document.getElementById('tempStatus'), status.label, status.kind);
        }

        if (showValue('indiceUV', uvIndex, 1, 0)) {
            const tier = uvIndex <= uv.lowMaximum ? { label: 'Bajo', kind: 'normal' }
                : uvIndex <= uv.moderateMaximum ? { label: 'Moderado', kind: 'moderate' }
                    : uvIndex <= uv.highMaximum ? { label: 'Alto', kind: 'alert' }
                        : uvIndex <= uv.veryHighMaximum ? { label: 'Muy alto', kind: 'alert' }
                            : { label: 'Extremo', kind: 'alert' };
            setStatus(document.getElementById('uvTier'), tier.label, tier.kind);

            const progress = document.getElementById('uvProgress');
            if (progress) {
                progress.style.width = `${Math.max(0, Math.min(100, (uvIndex / uv.scaleMaximum) * 100))}%`;
                progress.dataset.level = tier.kind;
            }
        }

        if (showValue('spo2Value', spo2)) {
            const status = rangeStatus(spo2, referenceRanges.spo2);
            setStatus(document.getElementById('spo2Status'), status.label, status.kind);

            const meter = document.getElementById('spo2Meter');
            if (meter) {
                meter.style.setProperty('--progress', `${Math.max(0, Math.min(100, spo2)) * 3.6}deg`);
                meter.dataset.state = status.kind;
                meter.setAttribute(
                    'aria-label',
                    `Saturación de oxígeno: ${new Intl.NumberFormat('es', { maximumFractionDigits: 0 }).format(spo2)} por ciento`,
                );
            }
        }

    };

    const renderConnection = (state) => {
        if (!overallStatus) return;

        brokerConnected = state.broker_connected === true;
        if (!brokerConnected) {
            overallStatus.textContent = state.broker_state === 'connecting' ? 'Conectando' : 'Sin conexión';
            if (connectionStatus) {
                connectionStatus.dataset.state = state.broker_state === 'connecting' ? 'connecting' : 'offline';
            }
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

    const updateFreshness = () => {
        if (!readingFreshness || !readingFreshnessText) return;

        const ageMs = latestReadingReceivedAt === null ? Number.POSITIVE_INFINITY : Date.now() - latestReadingReceivedAt;
        const stale = hasReadings && (
            !brokerConnected
            || serverUnavailable
            || !Number.isFinite(ageMs)
            || ageMs > staleAfterMs
        );
        readingsAreStale = stale;
        const receivedTime = formatTime(latestReadingReceivedAt);
        metricCards.forEach((card) => card.classList.toggle('is-stale', stale));

        if (measurementsTitle) {
            measurementsTitle.textContent = !hasReadings
                ? 'Esperando lecturas'
                : stale ? 'Últimas lecturas recibidas' : 'Lecturas en tiempo real';
        }

        if (!hasReadings) {
            readingFreshness.className = 'reading-freshness is-empty';
            readingFreshnessText.textContent = serverUnavailable
                ? 'Servidor sin respuesta · aún no hay lecturas.'
                : brokerConnected
                    ? 'Esperando la primera lectura.'
                    : 'Sin conexión · aún no hay lecturas.';
            if (readingTimestamp) {
                readingTimestamp.textContent = serverUnavailable
                    ? 'Inicia Flask para recibir las lecturas de MIPS.'
                    : 'Esperando la primera lectura.';
            }
            return;
        }

        if (readingTimestamp) {
            readingTimestamp.textContent = receivedTime
                ? `Última recepción: ${receivedTime}.`
                : 'Hora de recepción no disponible.';
        }

        if (stale) {
            const offlineMessage = serverUnavailable
                ? 'Servidor sin respuesta'
                : brokerConnected ? 'Lectura desactualizada' : 'Sin conexión · lectura desactualizada';
            const timeMessage = receivedTime ? ` Último dato recibido a las ${receivedTime}.` : '';
            readingFreshness.className = `reading-freshness ${brokerConnected && !serverUnavailable ? 'is-stale' : 'is-offline'}`;
            readingFreshnessText.textContent = `${offlineMessage}.${timeMessage} Se conserva el último dato; no es actual.`;
            return;
        }

        readingFreshness.className = 'reading-freshness is-current';
        readingFreshnessText.textContent = receivedTime
            ? `Lectura actualizada · recibida a las ${receivedTime}.`
            : 'Lectura recibida hace unos instantes.';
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
            serverUnavailable = false;

            if (state.data) {
                hasReadings = true;
                const readingKey = state.reading_received_at || state.data.timestamp || JSON.stringify(state.data);
                const receivedAt = Date.parse(state.reading_received_at || state.data.timestamp || '');
                latestReadingReceivedAt = Number.isFinite(receivedAt) ? receivedAt : null;

                if (readingKey !== lastRenderedReadingKey) {
                    renderReadings(state.data);
                    lastRenderedReadingKey = readingKey;
                    if (brokerConnected && readingKey !== lastPulseReadingKey) {
                        pulseHeart();
                    }
                    lastPulseReadingKey = readingKey;
                }
            }
        } catch (error) {
            if (!serverUnavailable) {
                console.error('No se pudieron consultar las lecturas MQTT.', error);
            }
            serverUnavailable = true;
            brokerConnected = false;
            if (overallStatus) overallStatus.textContent = 'Servidor sin respuesta';
            if (connectionStatus) connectionStatus.dataset.state = 'offline';
        }

        updateFreshness();
        window.setTimeout(pollReadings, 1000);
    };

    updateFreshness();
    pollReadings();
});
