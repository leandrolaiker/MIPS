# MIPS - Muñequera Inteligente Preventiva Señalizadora

## Proyecto Final - Tecnicatura en Electrónica

El MIPS es un dispositivo wearable que monitorea signos vitales y condiciones ambientales, integrando un Arduino Nano con sensores de temperatura, radiación UV y pulsioximetría, y una dashboard web en Flask/MQTT para visualizar los datos en tiempo real.

---

## Visión General

El proyecto consta de dos partes principales:

1. **Firmware (Arduino)**: Ejecuta en un Arduino Nano y gestiona los sensores, la pantalla OLED, el LED RGB, el buzzer y el botón. Recorre cíclicamente tres módulos:
   - **Temperatura** (7 s): Mide con sensor LM35, indica verde/rojo/azul según el estado
   - **Radiación UV** (5 s): Mide con sensor ML8511, indica niveles con colores y alarma sonora
   - **Pulsioxímetro** (15 s): Mide frecuencia cardíaca y SpO2 con sensor MAX30102

2. **Dashboard Web (Flask)**: Recibe datos por MQTT y los muestra en una interfaz moderna con gráficos, indicadores de rango y estado de conexión.

---

## Hardware

| Componente | Descripción |
|---|---|
| Arduino Nano (ATmega328P) | Microcontrolador principal |
| Sensor de temperatura LM35 | Mide temperatura corporal |
| Sensor UV ML8511 | Mide radiación UV ambiental |
| Módulo pulsioximetría MAX30102 | Mide frecuencia cardíaca y SpO2 |
| Pantalla OLED 128x64 (SH1106, I2C) | Muestra lecturas y estados |
| LED RGB (cátodo común) | Indica estados visualmente |
| Buzzer pasivo | Alarmas sonoras |
| Pulsador | Silencia alarmas temporalmente |

### Conexiones Arduino

| Función | Pin |
|---|---|
| Pulsador (INPUT_PULLUP) | D2 |
| Buzzer | D3 |
| LED rojo | D9 |
| LED azul | D10 |
| LED verde | D11 |
| LM35 (salida) | A7 |
| ML8511 (salida) | A1 |
| Referencia 3,3 V (ML8511) | A0 |
| OLED y MAX30102 (SDA/SCL) | A4 / A5 |

**Librerías necesarias** (instalar desde gestor de librerías Arduino):
- **U8g2** (se usa `U8x8lib`)
- **SparkFun MAX3010x Pulse and Proximity Sensor Library**

### Compilación y Carga

Abrir `MIPS.ino` con el IDE de Arduino, seleccionar la placa *Arduino Nano* y subir el sketch.

O con `arduino-cli`:
```bash
arduino-cli compile --fqbn arduino:avr:nano MIPS
```

Los archivos `.h` deben quedar en la misma carpeta que el `.ino`.

### Configuración

| Constante | Archivo | Descripción |
|---|---|---|
| `TEMP_FIEBRE_C`, `TEMP_HIPOTERMIA_C` | `LM35.h` | Umbrales de alarma de temperatura |
| `VREF_MV`, `TEMP_OFFSET_C` | `LM35.h` | Referencia analógica y corrección de calibración |
| `DURACION_TEMP_MS`, `DURACION_UV_MS`, `DURACION_PULSO_MS` | Varios archivos | Tiempo de cada pantalla |
| `LED_ENCENDIDO`, `LED_APAGADO` | `config.h` | Polaridad del LED RGB |

---

## Dashboard Web

La aplicación Flask recibe lecturas por MQTT y las muestra en tiempo real.

### Instalación Local

1. **Iniciar un broker MQTT** (ej. Mosquitto):
   ```bash
   mosquitto -v
   ```

2. **Instalar dependencias Python y ejecutar**:
   ```bash
   python3 -m pip install -r requirements.txt
   python3 app.py
   ```

3. **Abrir** <http://127.0.0.1:5000>.

### Variables de Entorno

| Variable | Default | Propósito |
|---|---|---|
| `MQTT_HOST` | `127.0.0.1` | Hostname o IP del broker |
| `MQTT_PORT` | `1883` | Puerto del broker |
| `MQTT_TOPIC` | `monitor/vitals` | Tópico para publicar y suscribirse |
| `MQTT_CLIENT_ID` | `mips-armwrap` | ID base del cliente MQTT |
| `MQTT_USERNAME` | (opcional) | Usuario del broker |
| `MQTT_PASSWORD` | (opcional) | Contraseña del broker |
| `MQTT_PUBLISH_INTERVAL` | `2` | Intervalo del simulador (segundos) |
| `SIMULATOR_ENABLED` | `true` | Desactivar con `false` para usar lecturas reales |
| `FLASK_HOST` | `127.0.0.1` | Dirección Flask |
| `FLASK_PORT` | `5000` | Puerto HTTP |

### Uso con Mosquitto

```bash
# Con simulador activado (predeterminado)
MQTT_HOST=192.168.1.20 MQTT_TOPIC=clinic/vitals python3 app.py

# Sin simulador (solo suscriptor)
SIMULATOR_ENABLED=false python3 app.py

# Publicar una muestra manualmente
SIMULATOR_ENABLED=false python3 app.py
# En otra terminal:
mosquitto_pub -h 127.0.0.1 -t monitor/vitals -m '{"BPM":72,"Temperatura":36.7,"Indice UV":3,"SpO2":98}'
```

### Endpoints API

- `GET /` - Dashboard HTML
- `GET /api/vitals` - JSON con los últimos datos y estado del broker

---

## Estructura del Proyecto

```
MIPS/
├── README.md              # Documentación unificada (este archivo)
├── firmware/              # Código firmware Arduino
│   ├── MIPS.ino           # Bucle principal e inicialización
│   ├── config.h           # Pines, configuración LED/pantalla
│   ├── LM35.h             # Sensor de temperatura y alarmas
│   ├── UV.h               # Sensor de radiación UV y alarmas
│   └── PULSOX.h           # Sensor pulsioximetría (HR y SpO2)
└── web/                   # Dashboard web Flask/MQTT
    ├── app.py             # Aplicación Flask principal
    ├── MIPS.html          # Interfaz de usuario
    ├── requirements.txt   # Dependencias Python
    ├── static/            # CSS, JS e imágenes
    └── tests/             # Pruebas unitarias
```

---

## Limitaciones

- No es un dispositivo médico. Los valores de temperatura, pulso y SpO2 no sirven para diagnóstico.
- La SpO2 usa una aproximación lineal sin calibrar contra un oxímetro de referencia.
- Los niveles UV son orientativos: la calibración se basó en estudios con el mismo hardware (ML8511) realizados en Los Angeles y Hong Kong.
- El LM35 debería calibrarse contra un termómetro de referencia. Si la placa no se alimenta a 5 V, ajustar `VREF_MV`.
- El LED RGB solo muestra los ocho colores básicos (manejo con salidas digitales).
- Requiere un Nano u otra placa con el pin analógico A7.

---

## Licencias y Referencias

- Basado en librerías open-source: U8g2, SparkFun MAX3010x
- Diseño inspirado en proyectos de wearables para monitoreo de signos vitales
