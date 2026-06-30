import { Image, Pressable, StyleSheet, Text, View } from "react-native";
import { Link } from "expo-router";
import { money } from "../services/format";
import { colors, shadow } from "../services/theme";

export function ProductCard({ product }) {
  const image = product.images?.[0]?.url;
  return (
    <Link href={`/product/${product.slug || product.id}`} asChild>
      <Pressable style={({ pressed }) => [styles.card, pressed && styles.pressed]}>
        <Image source={{ uri: image }} style={styles.image} />
        <View style={styles.body}>
          <Text style={styles.category}>{product.category_name || "General"}</Text>
          <Text style={styles.title} numberOfLines={2}>{product.name}</Text>
          <Text style={styles.price}>{money(product.price)}</Text>
        </View>
      </Pressable>
    </Link>
  );
}

const styles = StyleSheet.create({
  card: {
    flex: 1,
    minWidth: 160,
    backgroundColor: colors.paper,
    borderColor: colors.line,
    borderWidth: 1,
    borderRadius: 12,
    overflow: "hidden",
    ...shadow
  },
  pressed: {
    opacity: 0.84
  },
  image: {
    width: "100%",
    aspectRatio: 1.15,
    backgroundColor: colors.line
  },
  body: {
    padding: 12,
    gap: 6
  },
  category: {
    color: colors.greenDark,
    fontWeight: "800",
    fontSize: 12
  },
  title: {
    color: colors.ink,
    fontWeight: "800",
    fontSize: 15
  },
  price: {
    color: colors.green,
    fontWeight: "900"
  }
});
