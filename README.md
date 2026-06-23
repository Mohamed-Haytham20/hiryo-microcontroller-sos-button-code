# ESP32 BLE Button Counter — Project Overview

A full-stack embedded + mobile project that connects a physical ESP32 button to a React Native app over Bluetooth Low Energy (BLE). Pressing the hardware button increments a counter on your phone in real time. A separate nRF52840 firmware module handles battery monitoring for coin-cell-powered button variants.

---

## Project Structure

```
project/
├── esp32_ble_button.ino          # ESP32 BLE peripheral firmware
├── nrf52_battery_monitor.ino     # nRF52840 battery monitor firmware
├── hooks/
│   └── useBLE.ts                 # React Native BLE connection hook
└── screens/
    └── HomeScreen.tsx            # Main app UI screen
```

---

## File Reference

### 1. `esp32_ble_button.ino` — ESP32 BLE Button Server Firmware

**Platform:** ESP32 (Arduino framework)

The firmware that runs on the ESP32 hardware. It sets the device up as a BLE peripheral (server) and advertises itself under the name `ESP32_Button`. It creates a GATT service and a notifiable characteristic using the UUIDs that the mobile app expects. When the physical button on GPIO 0 is pressed, the ESP32 sends a `"PRESS"` BLE notification to any connected phone. If the phone disconnects, advertising restarts automatically so reconnection is seamless.

**Key details:**
- BLE Service UUID: `12345678-1234-1234-1234-123456789abc`
- BLE Characteristic UUID: `abcd1234-ab12-ab12-ab12-abcdef123456`
- Button pin: GPIO 0 (active LOW, internal pull-up)
- Signals sent: `"PRESS"` on every button press

---

### 2. `nrf52_battery_monitor.ino` — nRF52840 Battery Monitor Firmware

**Platform:** Nordic nRF52840 (Arduino framework)

Firmware for a coin-cell-powered button variant built on the nRF52840 MCU. Rather than using a high-level library, it directly accesses the hardware SAADC (Successive Approximation ADC) peripheral to measure the supply voltage (VDD) with high accuracy. To reject the voltage sag spikes caused by BLE radio bursts on CR2032 cells, it takes 16 samples, sorts them with an insertion sort, and uses the median value. The raw ADC reading is converted to a voltage, then mapped to a battery percentage using a piecewise linear curve derived from the CR2032 discharge profile.

A button interrupt service routine (ISR) counts presses. Every 5 presses, a battery measurement is taken and the result is formatted as `BAT:XX` — ready to transmit over BLE to the mobile app.

**Key details:**
- ADC input: VDD (direct battery connection, no regulator)
- Sampling: 16 samples, median filter
- Battery curve: 14-point piecewise linear, calibrated to CR2032 at ~2mA
- Trigger: every 5 button presses
- Output format: `"BAT:XX"` (e.g. `"BAT:87"`)

> **Note:** This file targets the **nRF52840**, not the ESP32. The two firmware files are for different hardware variants of the physical button.

---

### 3. `useBLE.ts` — BLE Connection Hook

**Platform:** React Native (TypeScript)

A custom React hook that encapsulates the entire BLE lifecycle for the mobile app. It requests the necessary Bluetooth and location permissions on Android, scans for a device named `ESP32_Button`, connects to it, and simultaneously monitors two BLE characteristics:

- **Button characteristic** — receives `"PRESS"`, `"S"`, `"L"`, `"D"` signals from the ESP32 and forwards them to the screen via a callback.
- **Battery characteristic** — reads the standard BLE Battery Service (UUID `0x180F`) and forwards the level string via a second callback.

The hook exposes `scanAndConnect`, `disconnect`, `isScanning`, `status`, and `connectedDevice` for use in the UI.

A fully commented-out second implementation is included in the file with more advanced features:
- Auto-reconnect to the last device on app launch (via `AsyncStorage`)
- Android foreground service to keep the BLE connection alive in the background
- Device-list scan mode (shows all nearby ESP devices, user taps to connect)

**Key details:**
- Target device name: `ESP32_Button`
- Scan timeout: 10 seconds
- Battery fallback: defaults to `"100"` if battery service is absent

---

### 4. `HomeScreen.tsx` — Counter Home Screen

**Platform:** React Native (TypeScript)

The main screen of the mobile app. It displays three things: a BLE connect/disconnect button, a large counter readout in the format `battery-0-count`, and a manual increment button for testing without hardware.

It consumes the `useBLE` hook and maps incoming button signals to counter operations:

| Signal | Action       |
|--------|--------------|
| `PRESS` or `S` | Counter +1 |
| `L`    | Counter −1   |
| `D`    | Counter +2   |

A commented-out second version of the screen adds a live scrollable device list that populates during scanning, letting the user tap a specific device to connect rather than auto-connecting by name.

**Key details:**
- Dark theme (`#0f0f0f` background)
- Counter display: `{battery}-0-{count}` (e.g. `87-0-5`)
- Manual increment button for hardware-free testing

---

## BLE UUID Reference

| Name                  | UUID                                   |
|-----------------------|----------------------------------------|
| Button Service        | `12345678-1234-1234-1234-123456789abc` |
| Button Characteristic | `abcd1234-ab12-ab12-ab12-abcdef123456` |
| Battery Service       | `0000180f-0000-1000-8000-00805f9b34fb` |
| Battery Characteristic| `00002a19-0000-1000-8000-00805f9b34fb` |

---

## How It All Fits Together

```
[ Physical Button ]
       │
       ▼ GPIO press
[ ESP32 / nRF52840 ]
       │
       ▼ BLE NOTIFY "PRESS" / "BAT:87"
[ useBLE.ts hook ]
       │
       ▼ callback(signal)
[ HomeScreen.tsx ]
       │
       ▼ setCount / setBattery
[ UI updates instantly ]
```

1. The **ESP32 firmware** advertises over BLE and sends a `"PRESS"` notification on each button press.
2. The **useBLE hook** scans, connects, and pipes raw BLE values into React state via callbacks.
3. The **HomeScreen** renders the live counter and connection controls.
4. The **nRF52840 firmware** is an alternative hardware target that adds accurate CR2032 battery reporting on top of the same button signalling pattern.
