import { ActivityIndicator, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { colors } from "../services/theme";

export function Screen({ children, loading, error, onRetry }) {
  return (
    <SafeAreaView style={styles.safe}>
      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color={colors.green} />
          <Text style={styles.muted}>Loading...</Text>
        </View>
      ) : error ? (
        <View style={styles.center}>
          <Text style={styles.error}>{error}</Text>
          {onRetry ? <Text onPress={onRetry} style={styles.retry}>Try again</Text> : null}
        </View>
      ) : children}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: colors.soft
  },
  center: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
    gap: 12
  },
  muted: {
    color: colors.muted,
    fontWeight: "700"
  },
  error: {
    color: colors.danger,
    textAlign: "center",
    fontWeight: "800"
  },
  retry: {
    color: colors.green,
    fontWeight: "900"
  }
});
