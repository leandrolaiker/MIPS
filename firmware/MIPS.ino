#include "LM35.h"
#include "UV.h"
#include "PULSOX.h"

void setup() {
  Serial.begin(115200);

  u8x8.begin();
  u8x8.setPowerSave(0);
  u8x8.setFont(u8x8_font_chroma48medium8_r);

  pinMode(PIN_LED_ROJO, OUTPUT);
  pinMode(PIN_LED_VERDE, OUTPUT);
  pinMode(PIN_LED_AZUL, OUTPUT);
  pinMode(PIN_PULSADOR, INPUT_PULLUP);
  pinMode(PIN_UV, INPUT);
  pinMode(PIN_REF_3V3, INPUT);
  rgb(false, false, false);

  if (!iniciarPulso()) {
    pantalla("Pulsoximetro");
    u8x8.drawString(1, 3, "MAX30102 no");
    u8x8.drawString(1, 4, "encontrado");
    Serial.println(F("MAX30102 no encontrado: revisar conexiones y alimentacion"));
    while (true);
  }
}

void loop() {
  temp();
  UV();
  PULSOX();
}
