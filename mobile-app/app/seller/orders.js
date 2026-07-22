import { useEffect, useState } from "react";
import { FlatList, RefreshControl, StyleSheet, Text, View } from "react-native";
import { Screen } from "../../components/Screen";
import { useToast } from "../../components/Toast";
import { sellerApi } from "../../services/seller";
import { colors } from "../../services/theme";

export default function SellerOrdersScreen() {
  const toast = useToast();
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  async function load() {
    setRefreshing(true);
    try {
      const result = await sellerApi.orders();
      setRows(result.items || result || []);
    } catch (error) {
      toast.show(error.message, "error");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }

  useEffect(() => { load(); }, []);

  return (
    <Screen loading={loading}>
      <FlatList
        data={rows}
        keyExtractor={(item) => String(item.id)}
        contentContainerStyle={styles.list}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={load} />}
        ListHeaderComponent={<Text style={styles.title}>Seller orders</Text>}
        renderItem={({ item }) => (
          <View style={styles.card}>
            <Text style={styles.cardTitle}>{item.public_reference || item.cart_code}</Text>
            {item.parent_public_reference ? <Text style={styles.meta}>Main: {item.parent_public_reference}</Text> : null}
            <Text style={styles.meta}>{item.buyer_name || "Customer"} | {item.buyer_phone || ""}</Text>
            <Text style={styles.meta}>{item.status} | {Number(item.total_etb || 0).toLocaleString()} ETB</Text>
          </View>
        )}
        ListEmptyComponent={<View style={styles.card}><Text style={styles.meta}>No orders found.</Text></View>}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  list: { padding: 16, gap: 12 },
  title: { color: colors.ink, fontSize: 26, fontWeight: "900", marginBottom: 10 },
  card: { padding: 14, borderRadius: 16, backgroundColor: colors.white, borderWidth: 1, borderColor: colors.line, gap: 6 },
  cardTitle: { color: colors.ink, fontSize: 17, fontWeight: "900" },
  meta: { color: colors.muted, fontWeight: "700" }
});
