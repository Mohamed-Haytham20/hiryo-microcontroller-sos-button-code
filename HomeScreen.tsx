import React, { useState } from "react";
import {
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useBLE } from "../../hooks/useBLE";

export default function HomeScreen() {
  const [count, setCount] = useState(1);
  const [battery, setBattery] = useState("100");

  const handleButtonPress = (signal: string) => {
    console.log("Signal:", signal);
    if (signal === "PRESS" || signal === "S") {
      setCount((prev) => prev + 1);
    } else if (signal === "L") {
      setCount((prev) => prev - 1);
    } else if (signal === "D") {
      setCount((prev) => prev + 2);
    }
  };

  const handleBatteryUpdate = (level: string) => {
    setBattery(level);
  };

  const { scanAndConnect, disconnect, isScanning, status, connectedDevice } =
    useBLE(handleButtonPress, handleBatteryUpdate);

  const isConnected = !!connectedDevice;

  return (
    <SafeAreaView style={styles.container}>

      <View style={styles.bluetoothContainer}>
        <Text style={styles.statusText}>
          Status: {isConnected ? "Connected" : "Disconnected"}
        </Text>

        {!isConnected ? (
          <TouchableOpacity
            style={[styles.bluetoothButton, isScanning && styles.disabledButton]}
            onPress={scanAndConnect}
            disabled={isScanning}
          >
            <Text style={styles.bluetoothButtonText}>
              {isScanning ? "Connecting..." : "Connect to ESP32"}
            </Text>
          </TouchableOpacity>
        ) : (
          <TouchableOpacity style={styles.disconnectButton} onPress={disconnect}>
            <Text style={styles.bluetoothButtonText}>Disconnect ESP32</Text>
          </TouchableOpacity>
        )}
      </View>

      <View style={styles.numberContainer}>
        <Text style={styles.numberText}>{battery}-0-{count}</Text>
      </View>

      <TouchableOpacity
        style={styles.button}
        onPress={() => setCount((prev) => prev + 1)}
      >
        <Text style={styles.buttonText}>Manual Increment</Text>
      </TouchableOpacity>

    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, justifyContent: "space-between", alignItems: "center", padding: 20, paddingTop: 60, backgroundColor: "#0f0f0f" },
  bluetoothContainer: { width: "100%", alignItems: "center", marginBottom: 20 },
  statusText: { fontSize: 16, marginBottom: 10, fontWeight: "600", color: "#fff" },
  bluetoothButton: { backgroundColor: "#28a745", paddingHorizontal: 30, paddingVertical: 12, borderRadius: 20, marginBottom: 10 },
  disabledButton: { backgroundColor: "#6c757d", opacity: 0.6 },
  disconnectButton: { backgroundColor: "#dc3545", paddingHorizontal: 30, paddingVertical: 12, borderRadius: 20, marginBottom: 10 },
  bluetoothButtonText: { color: "white", fontSize: 16, fontWeight: "bold", textAlign: "center" },
  numberContainer: { flex: 1, justifyContent: "center", alignItems: "center", width: "100%" },
  numberText: { fontSize: 48, fontWeight: "bold", textAlign: "center", lineHeight: 80, color: "#fff" },
  button: { backgroundColor: "#007AFF", paddingHorizontal: 40, paddingVertical: 15, borderRadius: 25, marginBottom: 50 },
  buttonText: { color: "white", fontSize: 18, fontWeight: "bold", textAlign: "center" },
});
