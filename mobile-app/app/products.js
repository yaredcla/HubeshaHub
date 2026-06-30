import { useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { FlatList, StyleSheet, Text, TextInput, View } from "react-native";
import { CategoryPill } from "../components/CategoryPill";
import { ProductCard } from "../components/ProductCard";
import { Screen } from "../components/Screen";
import { useToast } from "../components/Toast";
import { api } from "../services/api";
import { colors } from "../services/theme";

export default function ProductsScreen() {
  const params = useLocalSearchParams();
  const [categories, setCategories] = useState([]);
  const [products, setProducts] = useState([]);
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState(params.category || "");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const toast = useToast();

  async function load({ showFull = false } = {}) {
    if (showFull) setLoading(true);
    setRefreshing(true);
    setError("");
    try {
      const [categoryRows, productRows] = await Promise.all([
        api.getCategories(),
        api.getProducts({ search, category })
      ]);
      setCategories(categoryRows);
      setProducts(productRows.items || []);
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

  useEffect(() => {
    const timer = setTimeout(() => load(), 350);
    return () => clearTimeout(timer);
  }, [search, category]);

  return (
    <Screen loading={loading} error={error && !products.length ? error : ""} onRetry={() => load({ showFull: true })}>
      <View style={styles.wrap}>
        <TextInput value={search} onChangeText={setSearch} placeholder="Search products" style={styles.input} />
        <FlatList
          horizontal
          data={[{ id: "", name: "All", slug: "" }, ...categories]}
          keyExtractor={(item) => item.id || "all"}
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.filters}
          renderItem={({ item }) => (
            <CategoryPill label={item.name} active={(category || "") === (item.slug || "")} onPress={() => setCategory(item.slug || "")} />
          )}
        />
        {refreshing && !loading ? <Text style={styles.loadingText}>Loading...</Text> : null}
        <FlatList
          data={products}
          keyExtractor={(item) => item.id}
          numColumns={2}
          columnWrapperStyle={styles.row}
          contentContainerStyle={styles.list}
          ListEmptyComponent={<Text style={styles.empty}>No products found.</Text>}
          renderItem={({ item }) => <ProductCard product={item} />}
        />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, padding: 16 },
  input: {
    minHeight: 48,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.paper,
    borderRadius: 12,
    paddingHorizontal: 14,
    marginBottom: 10
  },
  filters: { gap: 8, paddingBottom: 12 },
  loadingText: { color: colors.greenDark, fontWeight: "800", marginBottom: 8 },
  list: { gap: 12, paddingBottom: 24 },
  row: { gap: 12, marginBottom: 12 },
  empty: { textAlign: "center", color: colors.muted, marginTop: 30, fontWeight: "800" }
});
