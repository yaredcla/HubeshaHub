import { useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { FlatList, RefreshControl, StyleSheet, Text, TextInput, View, useWindowDimensions } from "react-native";
import { Button } from "../components/Button";
import { CategoryPill } from "../components/CategoryPill";
import { ImagePreview } from "../components/ImagePreview";
import { ProductCard } from "../components/ProductCard";
import { Screen } from "../components/Screen";
import { useToast } from "../components/Toast";
import { useRefreshOnFocus } from "../hooks/useRefreshOnFocus";
import { api } from "../services/api";
import { normalizeProducts, productImages } from "../services/products";
import { colors } from "../services/theme";

const PRODUCTS_PER_PAGE = 8;

export default function ProductsScreen() {
  const params = useLocalSearchParams();
  const initialCategory = Array.isArray(params.category) ? params.category[0] : params.category;
  const [categories, setCategories] = useState([]);
  const [products, setProducts] = useState([]);
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState(initialCategory || "");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [preview, setPreview] = useState({ visible: false, images: [], index: 0, title: "" });
  const [page, setPage] = useState(1);
  const { width } = useWindowDimensions();
  const toast = useToast();
  const cardWidth = Math.floor((width - 44) / 2);
  const totalPages = Math.max(1, Math.ceil(products.length / PRODUCTS_PER_PAGE));
  const currentPage = Math.min(page, totalPages);
  const visibleProducts = products.slice((currentPage - 1) * PRODUCTS_PER_PAGE, currentPage * PRODUCTS_PER_PAGE);

  async function load({ showFull = false } = {}) {
    if (showFull) setLoading(true);
    setRefreshing(true);
    setError("");
    try {
      const [categoryRows, rawProducts] = await Promise.all([
        api.getCategories(),
        api.getAllProducts({ search, category })
      ]);
      const productRows = normalizeProducts(rawProducts);
      setCategories(categoryRows);
      setProducts(productRows);
      if (__DEV__) {
        const nextTotalPages = Math.max(1, Math.ceil(productRows.length / PRODUCTS_PER_PAGE));
        const nextPage = Math.min(page, nextTotalPages);
        console.log("RAW PRODUCTS:", rawProducts.map((product) => ({
          id: product.id,
          slug: product.slug,
          name: product.name,
          category_id: product.category_id,
          category_name: product.category_name,
          images: product.images?.length || 0,
          variants: product.variants?.length || 0
        })));
        console.log("FINAL FLATLIST PRODUCTS:", productRows.map((product) => ({
          id: product.id,
          key: product._listKey,
          name: product.name,
          category_id: product.category_id,
          category_name: product.category_name
        })));
        console.log("Products loaded:", productRows.length);
        console.log("Categories loaded:", categoryRows.length);
        console.log("Selected category:", category || "all");
        console.log("FlatList keys:", productRows.map((product) => product._listKey));
        console.log("Visible paginated products:", {
          page: nextPage,
          perPage: PRODUCTS_PER_PAGE,
          totalPages: nextTotalPages,
          visible: productRows.slice((nextPage - 1) * PRODUCTS_PER_PAGE, nextPage * PRODUCTS_PER_PAGE).length
        });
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

  useEffect(() => {
    setCategory(initialCategory || "");
    setPage(1);
  }, [initialCategory]);

  useEffect(() => {
    const timer = setTimeout(() => load(), 350);
    return () => clearTimeout(timer);
  }, [search, category]);

  useEffect(() => {
    setPage(1);
  }, [search, category]);

  useEffect(() => {
    if (page > totalPages) setPage(totalPages);
  }, [page, totalPages]);

  useRefreshOnFocus(() => load());

  function handleSearchChange(value) {
    setSearch(value);
    setPage(1);
  }

  function handleCategoryChange(nextCategory) {
    setCategory(nextCategory);
    setPage(1);
  }

  function renderPagination() {
    if (!products.length) return null;
    return (
      <View style={styles.pagination}>
        <Button
          title="Previous"
          variant="secondary"
          disabled={currentPage <= 1}
          onPress={() => setPage((value) => Math.max(1, value - 1))}
          style={styles.pageButton}
        />
        <View style={styles.pageCounter}>
          <Text style={styles.pageText}>Page {currentPage} of {totalPages}</Text>
          <Text style={styles.pageSubtext}>{products.length} total product{products.length === 1 ? "" : "s"}</Text>
        </View>
        <Button
          title="Next"
          variant="secondary"
          disabled={currentPage >= totalPages}
          onPress={() => setPage((value) => Math.min(totalPages, value + 1))}
          style={styles.pageButton}
        />
      </View>
    );
  }

  return (
    <Screen loading={loading} error={error && !products.length ? error : ""} onRetry={() => load({ showFull: true })}>
      <View style={styles.wrap}>
        <TextInput value={search} onChangeText={handleSearchChange} placeholder="Search products" style={styles.input} />
        <Text style={styles.resultText}>{products.length} product{products.length === 1 ? "" : "s"} loaded</Text>
        <FlatList
          horizontal
          data={[{ id: "", name: "All", slug: "" }, ...categories]}
          keyExtractor={(item) => item.id || "all"}
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.filters}
          ItemSeparatorComponent={() => <View style={{ width: 10 }} />}
          renderItem={({ item }) => (
            <CategoryPill label={item.name} active={(category || "") === (item.slug || "")} onPress={() => handleCategoryChange(item.slug || "")} />
          )}
        />
        {refreshing && !loading ? <Text style={styles.loadingText}>Loading...</Text> : null}
        <FlatList
          data={visibleProducts}
          keyExtractor={(item) => item._listKey}
          numColumns={2}
          columnWrapperStyle={styles.row}
          contentContainerStyle={styles.list}
          refreshControl={<RefreshControl refreshing={refreshing && !loading} onRefresh={() => load()} tintColor={colors.green} />}
          ListEmptyComponent={<Text style={styles.empty}>No products found.</Text>}
          ListFooterComponent={renderPagination}
          renderItem={({ item }) => (
            <View style={{ width: cardWidth }}>
              <ProductCard
                product={item}
                onPreview={(product, index = 0) => setPreview({ visible: true, images: productImages(product), index, title: product.name || "Product image" })}
              />
            </View>
          )}
        />
        <ImagePreview
          visible={preview.visible}
          images={preview.images}
          initialIndex={preview.index}
          title={preview.title}
          onClose={() => setPreview({ visible: false, images: [], index: 0, title: "" })}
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
    marginBottom: 8
  },
  resultText: { color: colors.greenDark, fontWeight: "900", marginBottom: 10 },
  filters: { paddingBottom: 12, paddingRight: 16 },
  loadingText: { color: colors.greenDark, fontWeight: "800", marginBottom: 8 },
  list: { gap: 12, paddingBottom: 24 },
  row: { justifyContent: "space-between", marginBottom: 12 },
  empty: { textAlign: "center", color: colors.muted, marginTop: 30, fontWeight: "800" },
  pagination: {
    marginTop: 6,
    paddingVertical: 14,
    paddingHorizontal: 8,
    borderRadius: 18,
    backgroundColor: colors.paper,
    borderWidth: 1,
    borderColor: colors.line,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10
  },
  pageButton: { flex: 1, minHeight: 46, paddingHorizontal: 10 },
  pageCounter: { flex: 1.15, alignItems: "center" },
  pageText: { color: colors.greenDark, fontWeight: "900" },
  pageSubtext: { color: colors.muted, fontSize: 12, marginTop: 2, textAlign: "center" }
});
