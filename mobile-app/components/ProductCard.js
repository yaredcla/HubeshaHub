import { Image, Pressable, StyleSheet, Text, View } from "react-native";
import { router } from "expo-router";
import { useEffect, useState } from "react";
import { money } from "../services/format";
import { productImages } from "../services/products";
import { colors, shadow } from "../services/theme";

export function ProductCard({ product, onPreview, cardStyle }) {
  const images = productImages(product);
  const image = images[0]?.url;
  const hasVariants = Array.isArray(product.variants) && product.variants.length > 0;
  const [imageFailed, setImageFailed] = useState(false);
  useEffect(() => setImageFailed(false), [image]);
  const openProduct = () => router.push(`/product/${product.slug || product.id}`);
  const openPreview = () => {
    if (onPreview) onPreview(product, 0);
  };

  return (
    <Pressable onPress={openProduct} style={({ pressed }) => [styles.card, cardStyle, pressed && styles.pressed]}>
      <Pressable onPress={(event) => { event.stopPropagation?.(); openPreview(); }}>
        {image && !imageFailed ? (
          <Image source={{ uri: image }} style={styles.image} onError={() => setImageFailed(true)} />
        ) : (
          <View style={[styles.image, styles.imageFallback]}><Text style={styles.imageFallbackText}>Habesha Hub</Text></View>
        )}
      </Pressable>
      <View style={styles.body}>
        <View style={styles.metaRow}>
          <Text style={styles.category} numberOfLines={1}>{product.category_name || "General"}</Text>
          <Text style={styles.stock} numberOfLines={1}>{String(product.stock_status || "in_stock").replaceAll("_", " ")}</Text>
        </View>
        <Text style={styles.title} numberOfLines={2}>{product.name || "Unnamed product"}</Text>
        <View style={styles.footer}>
          <Text style={styles.price}>{money(product.price)}</Text>
          {hasVariants ? <Text style={styles.variantTag}>Options</Text> : null}
        </View>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.white,
    borderColor: "#eadfca",
    borderWidth: 1,
    borderRadius: 16,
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
  imageFallback: {
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.goldSoft
  },
  imageFallbackText: {
    color: colors.greenDark,
    fontWeight: "900"
  },
  body: {
    padding: 12,
    gap: 8
  },
  metaRow: {
    flexDirection: "row",
    gap: 8,
    alignItems: "center"
  },
  category: {
    flex: 1,
    color: colors.greenDark,
    fontWeight: "800",
    fontSize: 12
  },
  stock: {
    color: colors.red,
    fontWeight: "900",
    fontSize: 10,
    textTransform: "capitalize"
  },
  title: {
    color: colors.ink,
    fontWeight: "900",
    fontSize: 15,
    minHeight: 38
  },
  footer: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  price: {
    color: colors.green,
    fontWeight: "900"
  },
  variantTag: {
    color: colors.greenDark,
    backgroundColor: colors.goldSoft,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    fontSize: 10,
    fontWeight: "900"
  }
});
