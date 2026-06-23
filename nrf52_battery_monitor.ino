#include <Arduino.h>
#include "nrf_saadc.h"

#define BUTTON_PIN          2
#define DEBOUNCE_MS         50
#define PRESS_WINDOW_MS     500
#define PRESSES_TO_REPORT   5
#define ADC_SAMPLES         16    // More samples = less noise, ~16 is sweet spot
#define ADC_RESOLUTION      4095  // 12-bit

volatile bool buttonFlag    = false;
volatile unsigned long lastPressTime = 0;
volatile int pressCount     = 0;

// ─── SAADC ───────────────────────────────────────────────────────────────────
// Sample VDD multiple times and return the median to reject outliers.
// On CR2032 this matters — a single sample during a BLE event can read 200mV low.

float readBatteryVoltage() {
  nrf_saadc_resolution_set(NRF_SAADC_RESOLUTION_12BIT);
  nrf_saadc_enable();

  nrf_saadc_channel_config_t config = NRF_SAADC_CHANNEL_CONFIG_DEFAULT;
  config.reference  = NRF_SAADC_REFERENCE_INTERNAL; // 0.6V
  config.gain       = NRF_SAADC_GAIN1_6;            // range = 3.6V
  config.acq_time   = NRF_SAADC_ACQTIME_40US;       // longer acquisition = more stable on CR2032
  config.input      = NRF_SAADC_INPUT_VDD;

  nrf_saadc_channel_init(0, &config);

  int16_t result = 0;
  nrf_saadc_buffer_init(&result, 1);

  int16_t samples[ADC_SAMPLES];
  for (int i = 0; i < ADC_SAMPLES; i++) {
    nrf_saadc_event_clear(NRF_SAADC_EVENT_STARTED);
    nrf_saadc_task_trigger(NRF_SAADC_TASK_START);
    while (!nrf_saadc_event_check(NRF_SAADC_EVENT_STARTED));
    nrf_saadc_event_clear(NRF_SAADC_EVENT_STARTED);

    nrf_saadc_event_clear(NRF_SAADC_EVENT_END);
    nrf_saadc_task_trigger(NRF_SAADC_TASK_SAMPLE);
    while (!nrf_saadc_event_check(NRF_SAADC_EVENT_END));
    nrf_saadc_event_clear(NRF_SAADC_EVENT_END);

    samples[i] = result;

    nrf_saadc_event_clear(NRF_SAADC_EVENT_STOPPED);
    nrf_saadc_task_trigger(NRF_SAADC_TASK_STOP);
    while (!nrf_saadc_event_check(NRF_SAADC_EVENT_STOPPED));
    nrf_saadc_event_clear(NRF_SAADC_EVENT_STOPPED);

    delayMicroseconds(200); // brief gap between samples
  }

  nrf_saadc_disable();

  // Insertion sort then take median — rejects voltage sag spikes from BLE bursts
  for (int i = 1; i < ADC_SAMPLES; i++) {
    int16_t key = samples[i];
    int j = i - 1;
    while (j >= 0 && samples[j] > key) {
      samples[j + 1] = samples[j];
      j--;
    }
    samples[j + 1] = key;
  }
  float median = samples[ADC_SAMPLES / 2];

  // voltage = (raw / 4095) * 0.6V * 6
  return (median / (float)ADC_RESOLUTION) * 0.6f * 6.0f;
}

// ─── CR2032 discharge curve for nRF52840 ─────────────────────────────────────
//
// Based on Renata CR2032 / Energizer CR2032 datasheets at ~1–5mA pulse load.
// Key characteristics:
//   - Open circuit: 3.3V (ignore this, it drops immediately under any load)
//   - Resting voltage fresh cell under light load: ~3.0V
//   - The curve is VERY flat — 90% of capacity is discharged between 3.0–2.5V
//   - Sharp knee below 2.5V → rapid death
//   - nRF52840 BLE unreliable below ~2.0V
//
// WITHOUT a voltage regulator (direct connect):
//   The nRF52840's VDD IS the battery voltage. Readings are direct.
//
// WITH a regulator (e.g. 3.0V LDO):
//   VDD will be fixed at 3.0V until the battery can't sustain it.
//   Voltage measurement becomes useless — you'd need to measure VBAT before the reg.
//   Come back to this once your PCB design is finalized.
//
// Accuracy expectation: ±10–15% is realistic for CR2032 without load profiling.
// To improve further, log actual voltage vs measured capacity on a real cell.

int batteryPercent(float v) {
  if (v >= 3.00f) return 100;
  if (v <= 2.00f) return 0;

  // Piecewise linear — breakpoints derived from CR2032 discharge curve at ~2mA avg
  // Format: { voltage, percent }
  // The flat middle region (3.0 → 2.5V) holds ~80% of total capacity
  static const struct { float v; int pct; } curve[] = {
    { 3.00f, 100 },
    { 2.95f,  95 },
    { 2.90f,  87 },
    { 2.85f,  78 },
    { 2.80f,  68 },
    { 2.75f,  57 },
    { 2.70f,  46 },
    { 2.65f,  36 },
    { 2.60f,  27 },
    { 2.55f,  19 },
    { 2.50f,  13 },
    { 2.40f,   7 },
    { 2.30f,   3 },
    { 2.00f,   0 },
  };
  const int N = sizeof(curve) / sizeof(curve[0]);

  for (int i = 0; i < N - 1; i++) {
    if (v >= curve[i + 1].v) {
      float t = (v - curve[i + 1].v) / (curve[i].v - curve[i + 1].v);
      return curve[i + 1].pct + (int)(t * (float)(curve[i].pct - curve[i + 1].pct));
    }
  }
  return 0;
}

// ─── Button ISR ───────────────────────────────────────────────────────────────
void buttonISR() {
  unsigned long now = millis();
  if (now - lastPressTime < DEBOUNCE_MS) return;
  lastPressTime = now;

  if (now - lastPressTime > PRESS_WINDOW_MS) {
    pressCount = 1;
  } else {
    pressCount++;
  }
  buttonFlag = true;
}

// ─── Setup ────────────────────────────────────────────────────────────────────
void setup() {
  Serial.begin(115200);
  pinMode(BUTTON_PIN, INPUT_PULLUP);
  attachInterrupt(digitalPinToInterrupt(BUTTON_PIN), buttonISR, FALLING);
}

// ─── Loop ─────────────────────────────────────────────────────────────────────
void loop() {
  if (buttonFlag) {
    buttonFlag = false;

    if (pressCount >= PRESSES_TO_REPORT) {
      pressCount = 0;

      // Small delay after button activity so the BLE radio settles
      // This meaningfully improves reading accuracy on CR2032
      delay(5);

      float voltage = readBatteryVoltage();
      int   percent = batteryPercent(voltage);

      Serial.print("VDD: ");
      Serial.print(voltage, 3);
      Serial.print("V  |  Battery: ");
      Serial.print(percent);
      Serial.println("%");

      // BLE send — matches useBLE.ts BAT: prefix
      String msg = "BAT:" + String(percent);
      // batteryCharacteristic.writeValue(msg);
    }
  }

  __WFI(); // low-power wait
}
