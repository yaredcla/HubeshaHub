import { Pressable, StyleSheet, Text } from "react-native";
import { colors } from "../services/theme";

export function CategoryPill({ label, active, onPress }) {
  return (
    <Pressable onPress={onPress} style={[styles.pill, active && styles.active]}>
      <Text style={[styles.text, active && styles.activeText]} numberOfLines={1} ellipsizeMode="tail">{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  pill: {
    height: 42,
    maxWidth: 150,
    paddingHorizontal: 16,
    borderRadius: 21,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.white,
    justifyContent: "center",
    alignItems: "center"
  },
  active: {
    backgroundColor: colors.green,
    borderColor: colors.green
  },
  text: {
    color: colors.ink,
    fontWeight: "900",
    fontSize: 13
  },
  activeText: {
    color: "#fff"
  }
});
