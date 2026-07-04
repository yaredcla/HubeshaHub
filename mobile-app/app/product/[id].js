import { useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { FlatList, Image, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { Button } from "../../components/Button";
import { ImagePreview } from "../../components/ImagePreview";
import { Screen } from "../../components/Screen";
import { useToast } from "../../components/Toast";
import { useCart } from "../../hooks/useCart";
import { useRefreshOnFocus } from "../../hooks/useRefreshOnFocus";
import { api } from "../../services/api";
import { money, variantLabel, variantPrice } from "../../services/format";
import { normalizeProduct, productImages } from "../../services/products";
import { colors } from "../../services/theme";

export default function ProductDetailScreen() {
  const { id } = useLocalSearchParams();
  const [product, setProduct] = useState(null);
  const [selectedImage, setSelectedImage] = useState("");
  const [selectedVariant, setSelectedVariant] = useState(null);
  const [loading, setLoading] = useState(true);
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState("");
  const [preview, setPreview] = useState({ visible: false, images: [], index: 0, title: "" });
  const [imageFailed, setImageFailed] = useState(false);
  const { addItem } = useCart();
  const toast = useToast();

  async function load() {
    setLoading(true);
    setError("");
    try {
      const row = normalizeProduct(await api.getProduct(id));
      setProduct(row);
      setSelectedImage(row.images?.[0]?.url || "");
      setImageFailed(false);
      setSelectedVariant(null);
    } catch (err) {
      setError(err.message);
      toast.show(err.message, "error");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, [id]);
  useRefreshOnFocus(load);

  function addToCart() {
    if (product.variants?.length && !selectedVariant) {
      toast.show("Please choose a size, color, or model.", "error");
      return;
    }
    setAdding(true);
    addItem(product, selectedVariant);
    setTimeout(() => {
      setAdding(false);
      toast.show("Product added to cart.");
    }, 200);
  }

  const price = product ? variantPrice(product, selectedVariant) : 0;
  const images = productImages(product);
  const selectedImageIndex = Math.max(images.findIndex((image) => image.url === selectedImage), 0);

  useEffect(() => {
    setImageFailed(false);
  }, [selectedImage]);

  return (
    <Screen loading={loading} error={error} onRetry={load}>
      {product ? (
        <ScrollView contentContainerStyle={styles.content}>
          <Pressable onPress={() => setPreview({ visible: true, images, index: selectedImageIndex, title: product.name || "Product image" })}>
            {selectedImage && !imageFailed ? <Image source={{ uri: selectedImage }} style={styles.mainImage} onError={() => setImageFailed(true)} /> : <View style={[styles.mainImage, styles.imageFallback]}><Text style={styles.imageFallbackText}>Habesha Hub</Text></View>}
          </Pressable>
          {images.length ? (
            <FlatList
              horizontal
              data={images}
              keyExtractor={(item) => item.id}
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.thumbs}
              renderItem={({ item }) => (
                <Pressable onPress={() => setSelectedImage(item.url)} onLongPress={() => setPreview({ visible: true, images, index: images.findIndex((image) => image.url === item.url), title: product.name || "Product image" })}>
                  <Image source={{ uri: item.url }} style={[styles.thumb, selectedImage === item.url && styles.activeThumb]} />
                </Pressable>
              )}
            />
          ) : null}
          <Text style={styles.category}>{product.category_name || "General"}</Text>
          <Text style={styles.title}>{product.name}</Text>
          <Text style={styles.price}>{money(price)}</Text>
          <Text style={styles.description}>{product.description}</Text>
          <Text style={styles.stock}>Stock: {(selectedVariant?.stock_status || product.stock_status || "").replaceAll("_", " ")}</Text>

          {product.variants?.length ? (
            <View style={styles.variants}>
              <Text style={styles.sectionTitle}>Choose option</Text>
              {product.variants.map((variant) => {
                const disabled = variant.stock_status === "out_of_stock";
                return (
                  <Pressable
                    key={variant.id}
                    disabled={disabled}
                    onPress={() => setSelectedVariant(variant)}
                    style={[styles.variant, selectedVariant?.id === variant.id && styles.variantActive, disabled && styles.variantDisabled]}
                  >
                    <Text style={[styles.variantText, selectedVariant?.id === variant.id && styles.variantTextActive]}>{variantLabel(variant)}</Text>
                    <Text style={styles.variantMeta}>{money(variantPrice(product, variant))}{disabled ? " - out of stock" : ""}</Text>
                  </Pressable>
                );
              })}
            </View>
          ) : null}

          <Button title="Add to Cart" loading={adding} onPress={addToCart} />
          <ImagePreview
            visible={preview.visible}
            images={preview.images}
            initialIndex={preview.index}
            title={preview.title}
            onClose={() => setPreview({ visible: false, images: [], index: 0, title: "" })}
          />
        </ScrollView>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, gap: 12, paddingBottom: 30 },
  mainImage: { width: "100%", aspectRatio: 1, borderRadius: 22, backgroundColor: colors.line },
  imageFallback: { alignItems: "center", justifyContent: "center", backgroundColor: colors.goldSoft },
  imageFallbackText: { color: colors.greenDark, fontWeight: "900", fontSize: 20 },
  thumbs: { gap: 10 },
  thumb: { width: 72, height: 72, borderRadius: 12, borderWidth: 2, borderColor: "transparent" },
  activeThumb: { borderColor: colors.green },
  category: { color: colors.greenDark, fontWeight: "900" },
  title: { fontSize: 26, lineHeight: 31, color: colors.ink, fontWeight: "900" },
  price: { color: colors.green, fontSize: 22, fontWeight: "900" },
  description: { color: colors.muted, lineHeight: 22 },
  stock: { color: colors.ink, fontWeight: "800" },
  variants: { gap: 8 },
  sectionTitle: { fontSize: 17, fontWeight: "900", color: colors.ink },
  variant: { padding: 12, borderRadius: 14, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.white },
  variantActive: { borderColor: colors.green, backgroundColor: "#e7f4df" },
  variantDisabled: { opacity: 0.5 },
  variantText: { color: colors.ink, fontWeight: "900" },
  variantTextActive: { color: colors.greenDark },
  variantMeta: { color: colors.muted, marginTop: 2 }
});
