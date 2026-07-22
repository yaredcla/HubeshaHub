import { router } from "expo-router";
import { useEffect, useState } from "react";
import { FlatList, Image, ImageBackground, Linking, RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import { Button } from "../components/Button";
import { CategoryPill } from "../components/CategoryPill";
import { ImagePreview } from "../components/ImagePreview";
import { ProductCard } from "../components/ProductCard";
import { Screen } from "../components/Screen";
import { useToast } from "../components/Toast";
import { useCart } from "../hooks/useCart";
import { useRefreshOnFocus } from "../hooks/useRefreshOnFocus";
import { api } from "../services/api";
import { normalizeProducts, productImages } from "../services/products";
import { colors } from "../services/theme";

export default function HomeScreen() {
  const [site, setSite] = useState(null);
  const [categories, setCategories] = useState([]);
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [preview, setPreview] = useState({ visible: false, images: [], index: 0, title: "" });
  const { count } = useCart();
  const toast = useToast();

  async function load({ showFull = false } = {}) {
    if (showFull) setLoading(true);
    setRefreshing(true);
    setError("");
    try {
      const [siteData, categoryRows, productRows] = await Promise.all([
        api.getSite(),
        api.getCategories(),
        api.getAllProducts()
      ]);
      setSite(siteData);
      setCategories(categoryRows);
      const normalizedProducts = normalizeProducts(productRows);
      setProducts(normalizedProducts);
      if (__DEV__) {
        console.log("Home loaded products:", normalizedProducts.length);
        console.log("Home loaded categories:", categoryRows.length);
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

  const settings = site?.settings || {};
  const appName = settings.website_name || "Habesha Hub";
  const logoUrl = settings.logo_url || settings.mobile_app_logo_url || "";
  const tutorial = site?.tutorialVideo;
  const tutorialUrl = tutorial?.url || site?.tutorial_url;
  const tutorialVisible = tutorial?.is_visible || site?.tutorial_visible;
  const featured = products.filter((item) => item.is_featured).slice(0, 10);
  const newArrivals = products.filter((item) => item.is_new_arrival).slice(0, 10);
  const latest = products;

  return (
    <Screen loading={loading} error={error} onRetry={() => load({ showFull: true })}>
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={refreshing && !loading} onRefresh={() => load()} tintColor={colors.green} />}
      >
        <ImageBackground source={{ uri: settings.hero_background_image }} style={styles.hero} imageStyle={styles.heroImage}>
          <View style={styles.heroOverlay}>
            <View style={styles.brandRow}>
              {logoUrl ? <Image source={{ uri: logoUrl }} style={styles.logo} /> : null}
              <Text style={styles.eyebrow}>{appName}</Text>
            </View>
            <Text style={styles.title}>{settings.hero_title || "China imports for Ethiopian customers"}</Text>
            <Text style={styles.subtitle}>{settings.hero_subtitle || "Browse products, add to cart, and call with your order reference."}</Text>
            <View style={styles.actions}>
              <Button title="Shop Products" onPress={() => router.push("/products")} />
              <Button title="Marketplace" variant="secondary" onPress={() => router.push("/marketplace")} />
              <Button title="Sell" variant="secondary" onPress={() => router.push("/seller")} />
              <Button title={`Cart (${count})`} variant="secondary" onPress={() => router.push("/cart")} />
            </View>
          </View>
        </ImageBackground>

        {settings.promotional_banner ? <Text style={styles.banner}>{settings.promotional_banner}</Text> : null}

        <View style={styles.section}>
          <View style={styles.sectionHead}>
            <Text style={styles.sectionTitle}>Categories</Text>
            <Text style={styles.linkText} onPress={() => router.push("/categories")}>View all</Text>
          </View>
          <FlatList
            horizontal
            showsHorizontalScrollIndicator={false}
            data={[{ id: "", name: "All", slug: "" }, ...categories]}
            keyExtractor={(item) => item.id || "all"}
            contentContainerStyle={styles.categoryRail}
            renderItem={({ item }) => (
              <CategoryPill label={item.name} active={!item.slug} onPress={() => router.push(item.slug ? `/products?category=${item.slug}` : "/products")} />
            )}
          />
        </View>

        <Section title="Featured Products" data={featured.length ? featured : latest.slice(0, 8)} onPreview={(product, index = 0) => setPreview({ visible: true, images: productImages(product), index, title: product.name || "Product image" })} />
        <Section title="New Arrivals" data={newArrivals.length ? newArrivals : latest.slice(0, 8)} onPreview={(product, index = 0) => setPreview({ visible: true, images: productImages(product), index, title: product.name || "Product image" })} />
        <Section title="All Latest Products" data={latest} onPreview={(product, index = 0) => setPreview({ visible: true, images: productImages(product), index, title: product.name || "Product image" })} />
        {tutorialVisible && tutorialUrl ? (
          <View style={styles.tutorial}>
            <Text style={styles.sectionTitle}>{tutorial?.title || site?.tutorial_title || "How to use Habesha Hub"}</Text>
            <Text style={styles.tutorialText}>{tutorial?.description || site?.tutorial_description || "Watch a quick guide before submitting your cart."}</Text>
            <Button title={tutorial?.button_text || site?.tutorial_button_text || "Press here for tutorial on how to use Habesha Hub"} onPress={() => Linking.openURL(tutorialUrl)} />
          </View>
        ) : null}

        <View style={styles.navGrid}>
          <Button title="Browse Categories" variant="secondary" onPress={() => router.push("/categories")} />
          <Button title="Contact Us" variant="secondary" onPress={() => router.push("/contact")} />
          <Button title="Sell on Habesha Hub" variant="secondary" onPress={() => router.push("/seller")} />
        </View>
        <ImagePreview
          visible={preview.visible}
          images={preview.images}
          initialIndex={preview.index}
          title={preview.title}
          onClose={() => setPreview({ visible: false, images: [], index: 0, title: "" })}
        />
      </ScrollView>
    </Screen>
  );
}

function Section({ title, data, onPreview }) {
  if (!data.length) return null;
  return (
    <View style={styles.section}>
      <Text style={styles.sectionTitle}>{title}</Text>
      <FlatList
        horizontal
        showsHorizontalScrollIndicator={false}
        data={data}
        keyExtractor={(item) => item._listKey || String(item.id)}
        ItemSeparatorComponent={() => <View style={{ width: 12 }} />}
        renderItem={({ item }) => <View style={{ width: 196 }}><ProductCard product={item} onPreview={onPreview} /></View>}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  content: {
    padding: 16,
    gap: 18
  },
  hero: {
    minHeight: 360,
    borderRadius: 22,
    overflow: "hidden",
    backgroundColor: colors.greenDark
  },
  heroImage: {
    borderRadius: 22
  },
  heroOverlay: {
    flex: 1,
    justifyContent: "flex-end",
    padding: 20,
    backgroundColor: "rgba(4, 95, 49, 0.68)",
    gap: 10
  },
  eyebrow: {
    color: colors.gold,
    fontWeight: "900"
  },
  brandRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10
  },
  logo: {
    width: 38,
    height: 38,
    borderRadius: 10,
    backgroundColor: "rgba(255,255,255,0.2)"
  },
  title: {
    color: "#fff",
    fontSize: 30,
    lineHeight: 34,
    fontWeight: "900"
  },
  subtitle: {
    color: "#fff",
    fontSize: 15,
    lineHeight: 22
  },
  actions: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
    marginTop: 8
  },
  banner: {
    padding: 14,
    borderRadius: 12,
    backgroundColor: "#fff5d6",
    borderColor: colors.gold,
    borderWidth: 1,
    color: colors.ink,
    fontWeight: "800"
  },
  section: {
    gap: 12
  },
  sectionHead: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 12
  },
  sectionTitle: {
    color: colors.ink,
    fontSize: 22,
    fontWeight: "900"
  },
  linkText: {
    color: colors.greenDark,
    fontWeight: "900"
  },
  categoryRail: {
    gap: 10,
    paddingRight: 16
  },
  navGrid: {
    gap: 10,
    paddingBottom: 16
  },
  tutorial: {
    gap: 10,
    padding: 16,
    borderRadius: 18,
    backgroundColor: colors.goldSoft,
    borderWidth: 1,
    borderColor: colors.gold
  },
  tutorialText: {
    color: colors.muted,
    lineHeight: 20
  }
});
