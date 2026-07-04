import { Link } from "expo-router";
import { useEffect, useState } from "react";
import { FlatList, Image, Pressable, RefreshControl, StyleSheet, Text, TextInput, View } from "react-native";
import { Screen } from "../components/Screen";
import { useToast } from "../components/Toast";
import { useRefreshOnFocus } from "../hooks/useRefreshOnFocus";
import { api } from "../services/api";
import { colors, shadow } from "../services/theme";

export default function CategoriesScreen() {
  const [categories, setCategories] = useState([]);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const toast = useToast();

  async function load(value = search) {
    setRefreshing(true);
    setError("");
    try {
      const rows = await api.getCategories(value);
      setCategories(rows);
      if (__DEV__) console.log("Categories loaded:", rows.length);
    } catch (err) {
      setError(err.message);
      toast.show(err.message, "error");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }

  useEffect(() => {
    load("");
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => load(search), 350);
    return () => clearTimeout(timer);
  }, [search]);
  useRefreshOnFocus(() => load(search));

  return (
    <Screen loading={loading} error={error && !categories.length ? error : ""} onRetry={() => load(search)}>
      <View style={styles.wrap}>
        <TextInput value={search} onChangeText={setSearch} placeholder="Search categories" style={styles.input} />
        <FlatList
          data={categories}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.list}
          refreshControl={<RefreshControl refreshing={refreshing && !loading} onRefresh={() => load(search)} tintColor={colors.green} />}
          ListEmptyComponent={<Text style={styles.empty}>No categories found.</Text>}
          renderItem={({ item }) => (
            <Link href={{ pathname: "/products", params: { category: item.slug } }} asChild>
              <Pressable style={styles.card}>
                {item.image_url ? <Image source={{ uri: item.image_url }} style={styles.image} /> : <View style={[styles.image, styles.imageFallback]}><Text style={styles.imageFallbackText}>Habesha Hub</Text></View>}
                <View style={styles.body}>
                  <Text style={styles.title} numberOfLines={1}>{item.name}</Text>
                  <Text style={styles.description} numberOfLines={2}>{item.description}</Text>
                  <Text style={styles.count}>{item.product_count || 0} products</Text>
                </View>
              </Pressable>
            </Link>
          )}
        />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, padding: 16, backgroundColor: colors.soft },
  input: {
    minHeight: 48,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.paper,
    borderRadius: 16,
    paddingHorizontal: 14,
    marginBottom: 12
  },
  list: { gap: 12, paddingBottom: 20 },
  card: {
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 18,
    overflow: "hidden",
    ...shadow
  },
  image: { width: "100%", height: 150, backgroundColor: colors.line },
  imageFallback: { alignItems: "center", justifyContent: "center", backgroundColor: colors.goldSoft },
  imageFallbackText: { color: colors.greenDark, fontWeight: "900" },
  body: { padding: 14, gap: 6 },
  title: { fontSize: 18, fontWeight: "900", color: colors.ink },
  description: { color: colors.muted },
  count: { color: colors.greenDark, fontWeight: "900" },
  empty: { textAlign: "center", color: colors.muted, marginTop: 30, fontWeight: "800" }
});
