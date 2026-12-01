#pragma once

#include "config.h"

const byte BRILLO_LED = 0x1F;
const byte PROMEDIO_MUESTRAS = 8;
const byte MODO_LED = 2;  // rojo + infrarrojo
const int FRECUENCIA_MUESTREO = 400;
const int ANCHO_PULSO = 411;
const int RANGO_ADC = 4096;

// Con promedio de 8 muestras a 400 Hz el sensor entrega una muestra cada 20 ms.
const unsigned long PERIODO_MUESTRA_MS = 1000UL * PROMEDIO_MUESTRAS / FRECUENCIA_MUESTREO;

const unsigned long DURACION_PULSO_MS = 15000;
const unsigned long ARRANQUE_MS = 3000;
const uint32_t UMBRAL_DEDO_IR = 50000;
const int MUESTRAS_SPO2 = 100;
const long LATIDO_MIN_MS = 333;   // 180 lpm
const long LATIDO_MAX_MS = 1333;  // 45 lpm

const double FILTRO_PROMEDIO = 0.95;  // componente continua de rojo e infrarrojo
const double FILTRO_IR = 0.85;        // elimina la muesca dicrótica antes de detectar el flanco
const double FILTRO_BPM = 0.95;
const double FILTRO_SPO2 = 0.7;

static double aveRojo, aveIr;
static double sumaRojo, sumaIr;
static double irFiltrado, irFiltradoPrev;
static double bpmFiltrado, spo2Filtrado;
static long numMuestra, ultimoCruce, muestrasConDedo;
static int contadorSpo2;
static bool dedoPresente;

bool iniciarPulso() {
  if (!particleSensor.begin(Wire, I2C_SPEED_FAST)) return false;
  particleSensor.setup(BRILLO_LED, PROMEDIO_MUESTRAS, MODO_LED,
                       FRECUENCIA_MUESTREO, ANCHO_PULSO, RANGO_ADC);
  return true;
}

static void perderDedo() {
  sumaRojo = sumaIr = 0;
  bpmFiltrado = spo2Filtrado = 0;
  ultimoCruce = -1;
  muestrasConDedo = 0;
  contadorSpo2 = 0;
  dedoPresente = false;
}

static void reiniciarPulso() {
  aveRojo = aveIr = irFiltrado = irFiltradoPrev = 0;
  numMuestra = 0;
  perderDedo();
}

static void estimarLatido(double ir) {
  irFiltradoPrev = irFiltrado;
  irFiltrado = irFiltrado * FILTRO_IR + ir * (1.0 - FILTRO_IR);

  double actual = irFiltrado - aveIr;
  double previo = irFiltradoPrev - aveIr;

  // Cruce por cero descendente de la señal infrarroja filtrada.
  if (actual * previo < 0 && actual < 0) {
    if (ultimoCruce >= 0) {
      long ms = (numMuestra - ultimoCruce) * (long)PERIODO_MUESTRA_MS;
      if (ms > LATIDO_MIN_MS && ms < LATIDO_MAX_MS) {
        double bpm = 60000.0 / ms;
        bpmFiltrado = (bpmFiltrado == 0) ? bpm
                                         : bpmFiltrado * FILTRO_BPM + bpm * (1.0 - FILTRO_BPM);
      }
    }
    ultimoCruce = numMuestra;
  }
}

// Aproximación lineal sobre la relación R; sin calibración contra un oxímetro de referencia.
static void calcularSpO2() {
  double rmsRojo = sqrt(sumaRojo);
  double rmsIr = sqrt(sumaIr);

  if (aveRojo > 0 && aveIr > 0 && rmsIr > 0) {
    double r = (rmsRojo / aveRojo) / (rmsIr / aveIr);
    double spo2 = constrain(-23.3 * (r - 0.4) + 100.0, 0.0, 100.0);
    spo2Filtrado = (spo2Filtrado == 0) ? spo2
                                       : FILTRO_SPO2 * spo2Filtrado + (1.0 - FILTRO_SPO2) * spo2;
  }

  sumaRojo = sumaIr = 0;
  contadorSpo2 = 0;
}

static void procesarMuestra(uint32_t rojo, uint32_t ir) {
  numMuestra++;

  if (ir < UMBRAL_DEDO_IR) {
    perderDedo();
    return;
  }

  if (!dedoPresente) {
    dedoPresente = true;
    aveRojo = rojo;
    aveIr = ir;
    irFiltrado = irFiltradoPrev = ir;
  }

  muestrasConDedo++;
  aveRojo = aveRojo * FILTRO_PROMEDIO + rojo * (1.0 - FILTRO_PROMEDIO);
  aveIr = aveIr * FILTRO_PROMEDIO + ir * (1.0 - FILTRO_PROMEDIO);
  sumaRojo += (rojo - aveRojo) * (rojo - aveRojo);
  sumaIr += (ir - aveIr) * (ir - aveIr);

  estimarLatido(ir);

  if (++contadorSpo2 >= MUESTRAS_SPO2) calcularSpO2();
}

static bool medicionValida() {
  return dedoPresente
         && muestrasConDedo * PERIODO_MUESTRA_MS >= ARRANQUE_MS
         && bpmFiltrado > 0
         && spo2Filtrado > 0;
}

static void mostrarPulso() {
  char buf[8];

  if (!dedoPresente) {
    u8x8.drawString(8, 4, "---");
    u8x8.drawString(7, 5, "-----");
    u8x8.drawString(1, 7, "Sin dedo      ");
  } else if (!medicionValida()) {
    u8x8.drawString(8, 4, "___");
    u8x8.drawString(7, 5, "_____");
    u8x8.drawString(1, 7, "Iniciando...  ");
  } else {
    snprintf(buf, sizeof(buf), "%3d", (int)(bpmFiltrado + 0.5));
    u8x8.drawString(8, 4, buf);
    dtostrf(spo2Filtrado, 5, 1, buf);
    u8x8.drawString(7, 5, buf);
    u8x8.drawString(1, 7, "Midiendo...   ");
  }
}

void PULSOX() {
  pantalla("Pulsoximetro");
  u8x8.drawString(1, 4, "HR  :      BPM");
  u8x8.drawString(1, 5, "SpO2:       %");

  reiniciarPulso();
  particleSensor.clearFIFO();

  unsigned long inicio = millis();
  unsigned long ultimaPantalla = inicio - REFRESCO_PANTALLA_MS;

  while (millis() - inicio < DURACION_PULSO_MS) {
    particleSensor.check();
    while (particleSensor.available()) {
      procesarMuestra(particleSensor.getFIFORed(), particleSensor.getFIFOIR());
      particleSensor.nextSample();
    }

    unsigned long ahora = millis();
    if (ahora - ultimaPantalla >= 2 * REFRESCO_PANTALLA_MS) {
      ultimaPantalla = ahora;
      mostrarPulso();

      if (medicionValida()) {
        Serial.print(F("BPM: "));
        Serial.print(bpmFiltrado, 0);
        Serial.print(F("  SpO2: "));
        Serial.println(spo2Filtrado, 1);
      }
    }
  }
}
