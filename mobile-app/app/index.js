import { router } from "expo-router";
import { useEffect, useState } from "react";
import { FlatList, ImageBackground, Linking, ScrollView, StyleSheet, Text, View } from "react-native";
import { Button } from "../components/Button";
import { ProductCard } from "../components/ProductCard";
import { Screen } from "../components/Screen";
import { useToast } from "../components/Toast";
import { useCart } from "../hooks/useCart";
import { api } from "../services/api";
import { colors } from "../services/theme";

export default function HomeScreen() {
  const [site, setSite] = useState(null);
  const [featured, setFeatured] = useState([]);
  const [newest, setNewest] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const { count } = useCart();
  const toast = useToast();

  async function load() {
    setLoading(true);
    setError("");
    try {
      const [siteData, featuredData, newestData] = await Promise.all([
        api.getSite(),
        api.getProducts({ featured: true }),
        api.getProducts({ newest: true })
      ]);
      setSite(siteData);
      setFeatured(featuredData.items || []);
      setNewest(newestData.items || []);
    } catch (err) {
      setError(err.message);
      toast.show(err.message, "error");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, []);

  const settings = site?.settings || {};

  return (
    <Screen loading={loading} error={error} onRetry={load}>
      <ScrollView contentContainerStyle={styles.content}>
        <ImageBackground source={{ uri: settings.hero_background_image }} style={styles.hero} imageStyle={styles.heroImage}>
          <View style={styles.heroOverlay}>
            <Text style={styles.eyebrow}>{settings.website_name || "Habesha Hub"}</Text>
            <Text style={styles.title}>{settings.hero_title || "China imports for Ethiopian customers"}</Text>
            <Text style={styles.subtitle}>{settings.hero_subtitle || "Browse products, add to cart, and call with your Cart ID."}</Text>
            <View style={styles.actions}>
              <Button title="Shop Products" onPress={() => router.push("/products")} />
              <Button title={`Cart (${count})`} variant="secondary" onPress={() => router.push("/cart")} />
            </View>
          </View>
        </ImageBackground>

        {settings.promotional_banner ? <Text style={styles.banner}>{settings.promotional_banner}</Text> : null}

        <Section title="Featured Products" data={featured} />
        <Section title="New Arrivals" data={newest} />
        {site?.tutorialVideo?.is_visible && site.tutorialVideo.url ? (
          <View style={styles.tutorial}>
            <Text style={styles.sectionTitle}>{site.tutorialVideo.title || "How to use Habesha Hub"}</Text>
            <Text style={styles.tutorialText}>{site.tutorialVideo.description || "Watch a quick guide before submitting your cart."}</Text>
            <Button title="Watch Tutorial" onPress={() => Linking.openURL(site.tutorialVideo.url)} />
          </View>
        ) : null}

        <View style={styles.navGrid}>
          <Button title="Browse Categories" variant="secondary" onPress={() => router.push("/categories")} />
          <Button title="Contact Us" variant="secondary" onPress={() => router.push("/contact")} />
        </View>
      </ScrollView>
    </Screen>
  );
}

function Section({ title, data }) {
  if (!data.length) return null;
  return (
    <View style={styles.section}>
      <Text style={styles.sectionTitle}>{title}</Text>
      <FlatList
        horizontal
        showsHorizontalScrollIndicator={false}
        data={data}
        keyExtractor={(item) => item.id}
        ItemSeparatorComponent={() => <View style={{ width: 12 }} />}
        renderItem={({ item }) => <View style={{ width: 190 }}><ProductCard product={item} /></View>}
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
    borderRadius: 18,
    overflow: "hidden",
    backgroundColor: colors.greenDark
  },
  heroImage: {
    borderRadius: 18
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
  sectionTitle: {
    color: colors.ink,
    fontSize: 22,
    fontWeight: "900"
  },
  navGrid: {
    gap: 10,
    paddingBottom: 16
  },
  tutorial: {
    gap: 10,
    padding: 16,
    borderRadius: 14,
    backgroundColor: colors.paper,
    borderWidth: 1,
    borderColor: colors.line
  },
  tutorialText: {
    color: colors.muted,
    lineHeight: 20
  }
});
