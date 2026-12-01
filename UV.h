#pragma once

#include "config.h"

const unsigned long DURACION_UV_MS = 5000;
const unsigned long PERIODO_LECTURA_UV_MS = 1000;

// Mapeo de la hoja de datos del ML8511: 0,99 V -> 0 mW/cm2 y 2,8 V -> 15 mW/cm2.
const float UV_VOLTS_MIN = 0.99;
const float UV_VOLTS_MAX = 2.8;
const float UV_IRRADIANCIA_MAX = 15.0;

const int TONOS_UV_MODERADO[] = {277, 311, 349, 392, 440, 494};
const int TONOS_UV_ALTO[] = {261, 277, 311, 330, 370, 392};
const int TONOS_UV_MUY_ALTO[] = {294, 311, 349, 370, 392, 415};
const int TONOS_UV_EXTREMO[] = {311, 330, 349, 370, 392, 415};
const byte CANTIDAD_TONOS_UV = 6;

struct CategoriaUV {
  const char* texto;
  bool rojo, verde, azul;
  const int* notas;
};

const CategoriaUV CATEGORIAS_UV[] = {
  {"BAJO     ", false, true,  false, nullptr},
  {"MODERADO ", true,  true,  false, TONOS_UV_MODERADO},
  {"ALTO     ", true,  true,  false, TONOS_UV_ALTO},
  {"MUY ALTO ", true,  false, false, TONOS_UV_MUY_ALTO},
  {"EXTREMO  ", true,  false, true,  TONOS_UV_EXTREMO},
};

int promedioAnalogico(byte pin) {
  analogRead(pin);  // descarta la primera lectura tras cambiar de canal
  unsigned int suma = 0;
  for (byte i = 0; i < 8; i++) {
    suma += analogRead(pin);
  }
  return suma / 8;
}

// La tensión de 3,3 V de la placa se usa como referencia para compensar la alimentación.
float leerIrradianciaUV() {
  int uv = promedioAnalogico(PIN_UV);
  int ref = promedioAnalogico(PIN_REF_3V3);
  if (ref <= 0) return 0.0;

  float volts = 3.3 * uv / ref;
  float irradiancia = (volts - UV_VOLTS_MIN) * UV_IRRADIANCIA_MAX / (UV_VOLTS_MAX - UV_VOLTS_MIN);
  return irradiancia < 0 ? 0 : irradiancia;
}

// Niveles aproximados a partir de la irradiancia en mW/cm2; no es un índice UV calibrado.
const CategoriaUV* categoriaUV(float irradiancia) {
  int nivel = (int)irradiancia;
  if (nivel <= 2) return &CATEGORIAS_UV[0];
  if (nivel <= 5) return &CATEGORIAS_UV[1];
  if (nivel <= 7) return &CATEGORIAS_UV[2];
  if (nivel <= 10) return &CATEGORIAS_UV[3];
  return &CATEGORIAS_UV[4];
}

void UV() {
  static const CategoriaUV* categoriaPrevia = nullptr;
  static bool silenciada = false;

  pantalla("Radiacion UV");
  u8x8.drawString(1, 3, "UV:");
  u8x8.drawString(1, 5, "Nivel:");
  rgb(false, false, false);

  const CategoriaUV* categoria = nullptr;
  unsigned long inicio = millis();
  unsigned long ultimaLectura = inicio - PERIODO_LECTURA_UV_MS;

  while (millis() - inicio < DURACION_UV_MS) {
    unsigned long ahora = millis();

    if (ahora - ultimaLectura >= PERIODO_LECTURA_UV_MS) {
      ultimaLectura = ahora;

      float irradiancia = leerIrradianciaUV();
      categoria = categoriaUV(irradiancia);
      if (categoria != categoriaPrevia) {
        categoriaPrevia = categoria;
        silenciada = false;
      }

      char buf[8];
      dtostrf(irradiancia, 5, 1, buf);
      u8x8.drawString(4, 3, buf);
      u8x8.drawString(10, 3, "mW/cm2");
      u8x8.drawString(7, 5, categoria->texto);
      rgb(categoria->rojo, categoria->verde, categoria->azul);

      Serial.print(F("UV: "));
      Serial.print(irradiancia, 1);
      Serial.print(F(" mW/cm2 - "));
      Serial.println(categoria->texto);
    }

    bool alarma = categoria != nullptr && categoria->notas != nullptr;
    if (alarma && !silenciada && botonPresionado()) silenciada = true;
    if (alarma && !silenciada) {
      sonar(categoria->notas, CANTIDAD_TONOS_UV, false);
    } else {
      silenciar();
    }
  }

  silenciar();
}
