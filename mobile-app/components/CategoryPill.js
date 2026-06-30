import { Pressable, StyleSheet, Text } from "react-native";
import { colors } from "../services/theme";

export function CategoryPill({ label, active, onPress }) {
  return (
    <Pressable onPress={onPress} style={[styles.pill, active && styles.active]}>
      <Text style={[styles.text, active && styles.activeText]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  pill: {
    minHeight: 38,
    paddingHorizontal: 14,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.paper,
    justifyContent: "center"
  },
  active: {
    backgroundColor: colors.green,
    borderColor: colors.green
  },
  text: {
    color: colors.ink,
    fontWeight: "800"
  },
  activeText: {
    color: "#fff"
  }
});
