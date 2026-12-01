# MIPS

Monitor multisensor para Arduino Nano que mide temperatura, radiación UV y pulso/SpO2. Muestra los resultados en una pantalla OLED y los indica con un único LED RGB y un buzzer.

## Funcionamiento

El programa recorre tres pantallas de forma cíclica:

| Módulo | Duración | Sensor | Indicación |
|---|---|---|---|
| Temperatura | 7 s | LM35 | LED verde (normal), rojo (fiebre), azul (hipotermia) |
| Radiación UV | 5 s | ML8511 | LED según el nivel; alarma sonora en niveles moderado o superior |
| Pulsioxímetro | 15 s | MAX30102 | Frecuencia cardíaca y SpO2 en pantalla |

Las alarmas de temperatura y UV suenan mientras la condición persista. El pulsador las silencia hasta que cambie el estado.

### Niveles UV

El nivel se obtiene de la irradiancia en mW/cm² (parte entera):

| Nivel | Texto | LED |
|---|---|---|
| 0–2 | BAJO | verde |
| 3–5 | MODERADO | amarillo |
| 6–7 | ALTO | amarillo |
| 8–10 | MUY ALTO | rojo |
| ≥ 11 | EXTREMO | magenta |

### Pulsioxímetro

Apoyar el dedo sobre el sensor sin presionar. Tras unos 3 s de arranque se muestran los valores. La frecuencia cardíaca se estima a partir de los cruces por cero descendentes de la señal infrarroja filtrada. La SpO2 se calcula con la relación de las componentes alternas de rojo e infrarrojo mediante una aproximación lineal.

## Hardware

- Arduino Nano (ATmega328P)
- Sensor de temperatura LM35
- Sensor UV ML8511
- Módulo de pulsioximetría MAX30102 (se usa con la librería MAX30105)
- Pantalla OLED 128x64 con controlador SH1106, por I2C
- LED RGB de cátodo común
- Buzzer pasivo
- Pulsador

## Conexiones

| Función | Pin |
|---|---|
| Pulsador (a masa, `INPUT_PULLUP`) | D2 |
| Buzzer | D3 |
| LED rojo | D9 |
| LED azul | D10 |
| LED verde | D11 |
| LM35 (salida) | A7 |
| ML8511 (salida) | A1 |
| Pin 3,3 V de la placa (referencia del ML8511) | A0 |
| OLED y MAX30102 (SDA / SCL) | A4 / A5 |

El ML8511 se alimenta con el pin de 3,3 V del Nano, que además se conecta a A0 para compensar variaciones de alimentación. Para un LED de ánodo común, intercambiar `LED_ENCENDIDO` y `LED_APAGADO` en `config.h`.

## Librerías

Instalables desde el gestor de librerías del IDE de Arduino:

- **U8g2** (se usa `U8x8lib`)
- **SparkFun MAX3010x Pulse and Proximity Sensor Library**

## Compilación

Abrir `MIPS.ino` con el IDE de Arduino, seleccionar la placa *Arduino Nano* y subir el sketch. Con `arduino-cli`:

```
arduino-cli compile --fqbn arduino:avr:nano MIPS
```

Los archivos `.h` deben quedar en la misma carpeta que el `.ino`.

## Configuración

| Constante | Archivo | Descripción |
|---|---|---|
| `TEMP_FIEBRE_C`, `TEMP_HIPOTERMIA_C` | `LM35.h` | Umbrales de alarma de temperatura |
| `VREF_MV`, `TEMP_OFFSET_C` | `LM35.h` | Referencia analógica y corrección de calibración |
| `DURACION_TEMP_MS`, `DURACION_UV_MS`, `DURACION_PULSO_MS` | `LM35.h`, `UV.h`, `PULSOX.h` | Tiempo de cada pantalla |
| `LED_ENCENDIDO`, `LED_APAGADO` | `config.h` | Polaridad del LED RGB |
| `BRILLO_LED`, `PROMEDIO_MUESTRAS`, `FRECUENCIA_MUESTREO` | `PULSOX.h` | Configuración del MAX30102 |

## Estructura

```
MIPS/
├── MIPS.ino     Inicialización y ciclo principal
├── config.h     Pines, objetos compartidos, LED, pantalla y buzzer
├── LM35.h       Medición de temperatura y alarma
├── UV.h         Medición de radiación UV y alarma
└── PULSOX.h     Frecuencia cardíaca y SpO2
```

## Limitaciones

- No es un dispositivo médico. Los valores de temperatura, pulso y SpO2 no sirven para diagnóstico.
- La SpO2 usa una aproximación lineal sin calibrar contra un oxímetro de referencia.
- Los niveles UV son orientativos: se derivan de la irradiancia del ML8511, que no tiene ponderación eritemática, y no equivalen a un índice UV calibrado.
- El LM35 debería calibrarse contra un termómetro de referencia. Si la placa no se alimenta a 5 V, ajustar `VREF_MV`.
- El LED RGB se maneja con salidas digitales, por lo que solo muestra los ocho colores básicos.
- Requiere un Nano u otra placa con el pin analógico A7.
- El código compila para ATmega328P. La versión revisada no se probó en hardware.
