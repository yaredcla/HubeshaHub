import { ActivityIndicator, Pressable, StyleSheet, Text } from "react-native";
import { colors } from "../services/theme";

export function Button({ title, onPress, loading, disabled, variant = "primary", style }) {
  const isDisabled = disabled || loading;
  return (
    <Pressable
      onPress={onPress}
      disabled={isDisabled}
      style={({ pressed }) => [
        styles.base,
        variant === "secondary" && styles.secondary,
        variant === "danger" && styles.danger,
        (pressed && !isDisabled) && styles.pressed,
        isDisabled && styles.disabled,
        style
      ]}
    >
      {loading ? <ActivityIndicator color={variant === "secondary" ? colors.greenDark : "#fff"} /> : null}
      <Text style={[styles.text, variant === "secondary" && styles.secondaryText]}>{title}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    minHeight: 48,
    paddingHorizontal: 16,
    borderRadius: 10,
    backgroundColor: colors.green,
    alignItems: "center",
    justifyContent: "center",
    flexDirection: "row",
    gap: 8
  },
  secondary: {
    backgroundColor: colors.paper,
    borderWidth: 1,
    borderColor: colors.line
  },
  danger: {
    backgroundColor: colors.danger
  },
  pressed: {
    opacity: 0.86
  },
  disabled: {
    opacity: 0.62
  },
  text: {
    color: "#fff",
    fontWeight: "800"
  },
  secondaryText: {
    color: colors.ink
  }
});
