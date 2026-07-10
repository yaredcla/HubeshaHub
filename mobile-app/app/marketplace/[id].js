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
import { money } from "../../services/format";
import { colors } from "../../services/theme";

function normalizeListing(listing) {
  const images = Array.isArray(listing?.images) ? listing.images.filter((image) => image?.url) : [];
  if (!images.length && listing?.main_image_url) images.push({ id: `${listing.id}-main`, url: listing.main_image_url, alt: listing.title });
  return { ...listing, id: String(listing.id || ""), images, variants: Array.isArray(listing?.variants) ? listing.variants : [] };
}

function listingImages(listing) {
  return (listing?.images || []).map((image, index) => ({ id: String(image.id || `${listing.id}-${index}`), url: image.url, alt: image.alt || listing.title || "Listing image" }));
}

function variantLabel(variant) {
  return [variant?.label, variant?.sku ? `SKU: ${variant.sku}` : ""].filter(Boolean).join(" | ");
}

function variantPrice(listing, variant) {
  return Math.max(Number(listing?.price_etb || 0) + Number(variant?.price_adjustment_etb || 0), 0);
}

export default function MarketplaceDetailScreen() {
  const { id } = useLocalSearchParams();
  const [listing, setListing] = useState(null);
  const [selectedImage, setSelectedImage] = useState("");
  const [selectedVariant, setSelectedVariant] = useState(null);
  const [loading, setLoading] = useState(true);
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState("");
  const [preview, setPreview] = useState({ visible: false, images: [], index: 0, title: "" });
  const [imageFailed, setImageFailed] = useState(false);
  const { addMarketplaceItem } = useCart();
  const toast = useToast();

  async function load() {
    setLoading(true);
    setError("");
    try {
      const row = normalizeListing(await api.getMarketplaceListing(id));
      setListing(row);
      setSelectedImage(row.images?.[0]?.url || "");
      setSelectedVariant(null);
      setImageFailed(false);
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
    if (listing.variants?.length && !selectedVariant) {
      toast.show("Please choose a size, color, or model.", "error");
      return;
    }
    setAdding(true);
    addMarketplaceItem(listing, selectedVariant);
    setTimeout(() => {
      setAdding(false);
      toast.show("Marketplace item added to cart.");
    }, 200);
  }

  const images = listingImages(listing);
  const selectedImageIndex = Math.max(images.findIndex((image) => image.url === selectedImage), 0);
  const price = listing ? variantPrice(listing, selectedVariant) : 0;

  useEffect(() => {
    setImageFailed(false);
  }, [selectedImage]);

  return (
    <Screen loading={loading} error={error} onRetry={load}>
      {listing ? (
        <ScrollView contentContainerStyle={styles.content}>
          <Pressable onPress={() => setPreview({ visible: true, images, index: selectedImageIndex, title: listing.title || "Listing image" })}>
            {selectedImage && !imageFailed ? <Image source={{ uri: selectedImage }} style={styles.mainImage} onError={() => setImageFailed(true)} /> : <View style={[styles.mainImage, styles.imageFallback]}><Text style={styles.imageFallbackText}>Habesha Hub</Text></View>}
          </Pressable>
          {images.length ? (
            <FlatList
              horizontal
              data={images}
              keyExtractor={(item) => item.id}
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.thumbs}
              renderItem={({ item }) => <Pressable onPress={() => setSelectedImage(item.url)}><Image source={{ uri: item.url }} style={[styles.thumb, selectedImage === item.url && styles.activeThumb]} /></Pressable>}
            />
          ) : null}
          <Text style={styles.category}>{listing.category_name || "Marketplace"}</Text>
          <Text style={styles.title}>{listing.title}</Text>
          <Text style={styles.price}>{money(price)}</Text>
          <Text style={styles.seller}>Sold by {listing.seller_name || listing.business_name || "seller"}</Text>
          <Text style={styles.description}>{listing.description}</Text>
          <Text style={styles.stock}>Stock: {selectedVariant ? Number(selectedVariant.stock_quantity || 0) : Number(listing.stock_quantity || 0)} available</Text>
          {listing.variants?.length ? (
            <View style={styles.variants}>
              <Text style={styles.sectionTitle}>Choose option</Text>
              {listing.variants.map((variant) => {
                const disabled = Number(variant.stock_quantity || 0) <= 0;
                return (
                  <Pressable key={variant.id} disabled={disabled} onPress={() => setSelectedVariant(variant)} style={[styles.variant, selectedVariant?.id === variant.id && styles.variantActive, disabled && styles.variantDisabled]}>
                    <Text style={[styles.variantText, selectedVariant?.id === variant.id && styles.variantTextActive]}>{variantLabel(variant)}</Text>
                    <Text style={styles.variantMeta}>{money(variantPrice(listing, variant))}{disabled ? " - out of stock" : ""}</Text>
                  </Pressable>
                );
              })}
            </View>
          ) : null}
          <Button title="Add to Cart" loading={adding} onPress={addToCart} />
          <ImagePreview visible={preview.visible} images={preview.images} initialIndex={preview.index} title={preview.title} onClose={() => setPreview({ visible: false, images: [], index: 0, title: "" })} />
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
  seller: { color: colors.muted, fontWeight: "800" },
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
