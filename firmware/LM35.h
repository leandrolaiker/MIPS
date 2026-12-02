#pragma once

#include "config.h"

// Referencia analógica por defecto (Vcc). Ajustar si la placa se alimenta distinto de 5 V.
const float VREF_MV = 5000.0;
const float TEMP_OFFSET_C = 0.0;
const float TEMP_FIEBRE_C = 37.5;
const float TEMP_HIPOTERMIA_C = 35.0;

const byte MUESTRAS_LM35 = 100;
const unsigned long DURACION_TEMP_MS = 7000;

const int TONOS_TEMP[] = {261, 277, 294, 311, 330, 349, 370, 392, 415, 440};
const byte CANTIDAD_TONOS_TEMP = sizeof(TONOS_TEMP) / sizeof(TONOS_TEMP[0]);

enum EstadoTemp : byte { TEMP_NORMAL, TEMP_FIEBRE, TEMP_HIPOTERMIA };

float leerTemperatura() {
  analogRead(PIN_LM35);  // descarta la primera lectura tras cambiar de canal
  unsigned long suma = 0;
  for (byte i = 0; i < MUESTRAS_LM35; i++) {
    suma += analogRead(PIN_LM35);
  }
  float milivolts = (float)suma / MUESTRAS_LM35 * VREF_MV / 1024.0;
  return milivolts / 10.0 + TEMP_OFFSET_C;  // 10 mV por °C
}

EstadoTemp clasificarTemperatura(float t) {
  if (t >= TEMP_FIEBRE_C) return TEMP_FIEBRE;
  if (t < TEMP_HIPOTERMIA_C) return TEMP_HIPOTERMIA;
  return TEMP_NORMAL;
}

void mostrarTemp(float t, EstadoTemp estado) {
  char buf[8];
  dtostrf(t, 5, 1, buf);
  u8x8.drawString(7, 3, buf);
  u8x8.drawString(13, 3, "C");

  switch (estado) {
    case TEMP_FIEBRE:     u8x8.drawString(1, 5, "Fiebre        "); break;
    case TEMP_HIPOTERMIA: u8x8.drawString(1, 5, "Hipotermia    "); break;
    default:              u8x8.drawString(1, 5, "Normal        "); break;
  }
}

void temp() {
  static int estadoPrevio = -1;
  static bool silenciada = false;

  pantalla("Temperatura");
  u8x8.drawString(1, 3, "Temp:");

  unsigned long inicio = millis();
  unsigned long ultimaPantalla = inicio - REFRESCO_PANTALLA_MS;
  unsigned long ultimoSerial = inicio - 1000;

  while (millis() - inicio < DURACION_TEMP_MS) {
    float t = leerTemperatura();
    EstadoTemp estado = clasificarTemperatura(t);
    unsigned long ahora = millis();

    if ((int)estado != estadoPrevio) {
      estadoPrevio = estado;
      silenciada = false;
    }

    switch (estado) {
      case TEMP_FIEBRE:     rgb(true, false, false); break;
      case TEMP_HIPOTERMIA: rgb(false, false, true); break;
      default:              rgb(false, true, false); break;
    }

    bool alarma = (estado != TEMP_NORMAL);
    if (alarma && !silenciada && botonPresionado()) silenciada = true;
    if (alarma && !silenciada) {
      sonar(TONOS_TEMP, CANTIDAD_TONOS_TEMP, estado == TEMP_HIPOTERMIA);
    } else {
      silenciar();
    }

    if (ahora - ultimaPantalla >= REFRESCO_PANTALLA_MS) {
      ultimaPantalla = ahora;
      mostrarTemp(t, estado);
    }

    if (ahora - ultimoSerial >= 1000) {
      ultimoSerial = ahora;
      Serial.print(F("Temperatura: "));
      Serial.print(t, 1);
      Serial.println(F(" C"));
    }
  }

  silenciar();
}
