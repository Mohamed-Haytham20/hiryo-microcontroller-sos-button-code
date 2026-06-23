import { useState } from "react";
import { Alert, PermissionsAndroid, Platform } from "react-native";
import { BleManager } from "react-native-ble-plx";
import { atob } from "react-native-quick-base64";

const SERVICE_UUID = "12345678-1234-1234-1234-123456789abc";
const CHARACTERISTIC_UUID = "abcd1234-ab12-ab12-ab12-abcdef123456";
const BATTERY_SERVICE_UUID = "0000180f-0000-1000-8000-00805f9b34fb";
const BATTERY_CHAR_UUID = "00002a19-0000-1000-8000-00805f9b34fb";
const DEVICE_NAME = "ESP32_Button";

let bleManager: BleManager | null = null;

function getManager(): BleManager {
  if (!bleManager) {
    bleManager = new BleManager();
  }
  return bleManager;
}

export function useBLE(
  onButtonPress: (signal: string) => void,
  onBatteryUpdate: (level: string) => void
) {
  const [connectedDevice, setConnectedDevice] = useState<any>(null);
  const [isScanning, setIsScanning] = useState(false);
  const [status, setStatus] = useState("Disconnected");

  const requestPermissions = async (): Promise<boolean> => {
    if (Platform.OS === "android") {
      const apiLevel = Platform.Version;
      if (apiLevel >= 31) {
        const results = await PermissionsAndroid.requestMultiple([
          PermissionsAndroid.PERMISSIONS.BLUETOOTH_SCAN,
          PermissionsAndroid.PERMISSIONS.BLUETOOTH_CONNECT,
          PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION,
        ]);
        return Object.values(results).every(
          (r) => r === PermissionsAndroid.RESULTS.GRANTED
        );
      } else {
        const result = await PermissionsAndroid.request(
          PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION
        );
        return result === PermissionsAndroid.RESULTS.GRANTED;
      }
    }
    return true;
  };

  const scanAndConnect = async () => {
    const hasPermission = await requestPermissions();
    if (!hasPermission) {
      Alert.alert("Permission denied", "Bluetooth permissions are required.");
      return;
    }

    const manager = getManager();
    setIsScanning(true);
    setStatus("Scanning...");

    manager.startDeviceScan(null, null, async (error, device) => {
      if (error) {
        console.error("Scan error:", error);
        setStatus("Scan error");
        setIsScanning(false);
        return;
      }

      if (device?.name === DEVICE_NAME) {
        manager.stopDeviceScan();
        setIsScanning(false);
        setStatus("Connecting...");

        try {
          const connected = await device.connect();
          await connected.discoverAllServicesAndCharacteristics();
          setConnectedDevice(connected);
          setStatus("Connected ✓");

          // Button characteristic
          connected.monitorCharacteristicForService(
            SERVICE_UUID,
            CHARACTERISTIC_UUID,
            (err: any, characteristic: any) => {
              if (err) {
                if (err.errorCode === 2) return;
                console.error("Monitor error:", err);
                return;
              }
              if (characteristic?.value) {
                const raw = atob(characteristic.value).trim();
                console.log("Received:", raw);
                onButtonPress(raw);
              }
            }
          );

          // Battery characteristic
          try {
            connected.monitorCharacteristicForService(
              BATTERY_SERVICE_UUID,
              BATTERY_CHAR_UUID,
              (err: any, characteristic: any) => {
                if (err) {
                  if (err.errorCode === 2) return;
                  console.error("Battery monitor error:", err);
                  return;
                }
                if (characteristic?.value) {
                  const raw = atob(characteristic.value).trim();
                  console.log("Battery:", raw);
                  onBatteryUpdate(raw);
                }
              }
            );
          } catch (e) {
            console.log("Battery service not found, using default 100");
          }

          connected.onDisconnected(() => {
            setConnectedDevice(null);
            setStatus("Disconnected");
          });
        } catch (e) {
          console.error("Connection error:", e);
          setStatus("Connection failed");
        }
      }
    });

    setTimeout(() => {
      manager.stopDeviceScan();
      setIsScanning(false);
      if (!connectedDevice) setStatus("Device not found");
    }, 10000);
  };

  const disconnect = async () => {
    if (connectedDevice) {
      await connectedDevice.cancelConnection();
      setConnectedDevice(null);
      setStatus("Disconnected");
    }
  };

  return { scanAndConnect, disconnect, isScanning, status, connectedDevice };
}