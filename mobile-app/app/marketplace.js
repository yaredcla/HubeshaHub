import { router } from "expo-router";
import { useEffect, useState } from "react";
import { FlatList, Image, Pressable, RefreshControl, StyleSheet, Text, TextInput, View } from "react-native";
import { Button } from "../components/Button";
import { CategoryPill } from "../components/CategoryPill";
import { ImagePreview } from "../components/ImagePreview";
import { Screen } from "../components/Screen";
import { useToast } from "../components/Toast";
import { useCart } from "../hooks/useCart";
import { useRefreshOnFocus } from "../hooks/useRefreshOnFocus";
import { api } from "../services/api";
import { money } from "../services/format";
import { colors, shadow } from "../services/theme";

function normalizeListing(listing, index = 0) {
  const images = Array.isArray(listing.images) ? listing.images.filter((image) => image?.url) : [];
  if (!images.length && listing.main_image_url) images.push({ id: `${listing.id}-main`, url: listing.main_image_url, alt: listing.title });
  return {
    ...listing,
    id: String(listing.id || ""),
    slug: String(listing.slug || listing.id || ""),
    images,
    variants: Array.isArray(listing.variants) ? listing.variants : [],
    _listKey: String(listing.id || `${listing.slug || "listing"}-${index}`)
  };
}

function listingImages(listing) {
  return (listing?.images || []).map((image, index) => ({ id: String(image.id || `${listing.id}-${index}`), url: image.url, alt: image.alt || listing.title || "Listing image" }));
}

export default function MarketplaceScreen() {
  const [categories, setCategories] = useState([]);
  const [listings, setListings] = useState([]);
  const [category, setCategory] = useState("");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [preview, setPreview] = useState({ visible: false, images: [], index: 0, title: "" });
  const { addMarketplaceItem } = useCart();
  const toast = useToast();

  async function load({ showFull = false, nextSearch = search, nextCategory = category } = {}) {
    if (showFull) setLoading(true);
    setRefreshing(true);
    setError("");
    try {
      const [categoryRows, listingResult] = await Promise.all([
        api.getMarketplaceCategories(),
        api.getMarketplaceListings({ search: nextSearch, category: nextCategory, limit: 48 })
      ]);
      const normalized = (listingResult.items || []).map(normalizeListing);
      setCategories(categoryRows || []);
      setListings(normalized);
      if (__DEV__) {
        console.log("Marketplace loaded listings:", normalized.length);
        console.log("Marketplace loaded categories:", categoryRows?.length || 0);
        console.log("Marketplace selected category:", nextCategory);
      }
    } catch (err) {
      setError(err.message);
      toast.show(err.message, "error");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }

  useEffect(() => {
    load({ showFull: true });
  }, []);
  useRefreshOnFocus(() => load());

  function chooseCategory(nextCategory) {
    setCategory(nextCategory);
    load({ nextCategory });
  }

  function changeSearch(value) {
    setSearch(value);
    load({ nextSearch: value });
  }

  return (
    <Screen loading={loading} error={error && !listings.length ? error : ""} onRetry={() => load({ showFull: true })}>
      <FlatList
        data={listings}
        keyExtractor={(item) => item._listKey}
        numColumns={2}
        columnWrapperStyle={styles.row}
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={refreshing && !loading} onRefresh={() => load()} tintColor={colors.green} />}
        ListHeaderComponent={(
          <View style={styles.header}>
            <Text style={styles.title}>Marketplace</Text>
            <Text style={styles.subtext}>Seller listings are added live from the Habesha Hub admin-approved marketplace.</Text>
            <TextInput value={search} onChangeText={changeSearch} placeholder="Search seller products" style={styles.input} />
            <FlatList
              horizontal
              showsHorizontalScrollIndicator={false}
              data={[{ id: "", name: "All", slug: "" }, ...categories]}
              keyExtractor={(item) => item.id || "all"}
              contentContainerStyle={styles.categoryRail}
              renderItem={({ item }) => <CategoryPill label={item.name} active={category === item.slug} onPress={() => chooseCategory(item.slug || "")} />}
            />
            <Text style={styles.subtext}>{listings.length} marketplace listing{listings.length === 1 ? "" : "s"} loaded</Text>
          </View>
        )}
        ListEmptyComponent={<Text style={styles.empty}>No marketplace listings found.</Text>}
        renderItem={({ item }) => (
          <ListingCard
            listing={item}
            onPreview={() => setPreview({ visible: true, images: listingImages(item), index: 0, title: item.title || "Listing image" })}
            onAdd={() => {
              if (item.variants?.length) router.push(`/marketplace/${item.slug || item.id}`);
              else {
                addMarketplaceItem(item);
                toast.show("Marketplace item added to cart.");
              }
            }}
          />
        )}
      />
      <ImagePreview visible={preview.visible} images={preview.images} initialIndex={preview.index} title={preview.title} onClose={() => setPreview({ visible: false, images: [], index: 0, title: "" })} />
    </Screen>
  );
}

function ListingCard({ listing, onPreview, onAdd }) {
  const image = listing.images?.[0]?.url;
  const [imageFailed, setImageFailed] = useState(false);
  return (
    <Pressable onPress={() => router.push(`/marketplace/${listing.slug || listing.id}`)} style={({ pressed }) => [styles.card, pressed && styles.pressed]}>
      <Pressable onPress={(event) => { event.stopPropagation?.(); onPreview(); }}>
        {image && !imageFailed ? <Image source={{ uri: image }} style={styles.image} onError={() => setImageFailed(true)} /> : <View style={[styles.image, styles.fallback]}><Text style={styles.fallbackText}>Habesha Hub</Text></View>}
      </Pressable>
      <View style={styles.cardBody}>
        <Text style={styles.category} numberOfLines={1}>{listing.category_name || "Marketplace"}</Text>
        <Text style={styles.itemTitle} numberOfLines={2}>{listing.title}</Text>
        <Text style={styles.seller} numberOfLines={1}>Sold by {listing.seller_name || listing.business_name || "seller"}</Text>
        <Text style={styles.price}>{money(listing.price_etb)}</Text>
        <Button title={listing.variants?.length ? "Options" : "Add"} onPress={onAdd} style={styles.smallButton} />
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, gap: 14, paddingBottom: 36 },
  header: { gap: 12, marginBottom: 8 },
  title: { color: colors.ink, fontSize: 28, fontWeight: "900" },
  subtext: { color: colors.muted, lineHeight: 20 },
  input: { minHeight: 48, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.white, borderRadius: 14, paddingHorizontal: 14 },
  categoryRail: { gap: 10, paddingVertical: 4 },
  row: { gap: 12 },
  card: { flex: 1, marginBottom: 12, backgroundColor: colors.white, borderWidth: 1, borderColor: "#eadfca", borderRadius: 16, overflow: "hidden", ...shadow },
  pressed: { opacity: 0.84 },
  image: { width: "100%", aspectRatio: 1.08, backgroundColor: colors.line },
  fallback: { alignItems: "center", justifyContent: "center", backgroundColor: colors.goldSoft },
  fallbackText: { color: colors.greenDark, fontWeight: "900" },
  cardBody: { padding: 10, gap: 6 },
  category: { color: colors.greenDark, fontSize: 12, fontWeight: "900" },
  itemTitle: { color: colors.ink, fontWeight: "900", minHeight: 38 },
  seller: { color: colors.muted, fontSize: 12 },
  price: { color: colors.green, fontWeight: "900" },
  smallButton: { minHeight: 42 },
  empty: { textAlign: "center", color: colors.muted, fontWeight: "800", marginVertical: 30 }
});
