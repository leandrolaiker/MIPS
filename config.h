#pragma once

#include <Arduino.h>
#include <Wire.h>
#include <U8x8lib.h>
#include "MAX30105.h"

const byte PIN_PULSADOR = 2;
const byte PIN_BUZZER = 3;
const byte PIN_LED_ROJO = 9;
const byte PIN_LED_AZUL = 10;
const byte PIN_LED_VERDE = 11;
const byte PIN_LM35 = A7;
const byte PIN_UV = A1;
const byte PIN_REF_3V3 = A0;

// LED RGB de cátodo común. Para ánodo común, intercambiar los dos valores.
const byte LED_ENCENDIDO = HIGH;
const byte LED_APAGADO = LOW;

const unsigned long PERIODO_NOTA_MS = 1000;
const unsigned long REFRESCO_PANTALLA_MS = 250;

MAX30105 particleSensor;
U8X8_SH1106_128X64_NONAME_HW_I2C u8x8(/* reset=*/ U8X8_PIN_NONE);

static bool sonando = false;
static byte indiceNota = 0;
static unsigned long ultimoCambioNota = 0;

inline void rgb(bool rojo, bool verde, bool azul) {
  digitalWrite(PIN_LED_ROJO, rojo ? LED_ENCENDIDO : LED_APAGADO);
  digitalWrite(PIN_LED_VERDE, verde ? LED_ENCENDIDO : LED_APAGADO);
  digitalWrite(PIN_LED_AZUL, azul ? LED_ENCENDIDO : LED_APAGADO);
}

inline void pantalla(const char* titulo) {
  u8x8.clear();
  u8x8.drawString(1, 1, titulo);
}

// El pulsador va a masa con INPUT_PULLUP: presionado = LOW.
inline bool botonPresionado() {
  return digitalRead(PIN_PULSADOR) == LOW;
}

// Recorre las notas cada PERIODO_NOTA_MS. Debe llamarse en cada vuelta mientras dure la alarma.
inline void sonar(const int* notas, byte cantidad, bool descendente) {
  unsigned long ahora = millis();

  if (!sonando) {
    sonando = true;
    indiceNota = descendente ? cantidad - 1 : 0;
    ultimoCambioNota = ahora;
    tone(PIN_BUZZER, notas[indiceNota]);
    return;
  }

  if (ahora - ultimoCambioNota >= PERIODO_NOTA_MS) {
    ultimoCambioNota = ahora;
    if (descendente) {
      indiceNota = (indiceNota == 0) ? cantidad - 1 : indiceNota - 1;
    } else {
      indiceNota = (indiceNota + 1) % cantidad;
    }
    tone(PIN_BUZZER, notas[indiceNota]);
  }
}

inline void silenciar() {
  if (sonando) {
    noTone(PIN_BUZZER);
    sonando = false;
  }
}
