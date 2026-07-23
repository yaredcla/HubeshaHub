import * as WebBrowser from "expo-web-browser";
import { router } from "expo-router";
import { useEffect, useState } from "react";
import { FlatList, RefreshControl, StyleSheet, Text, View } from "react-native";
import { Button } from "../../components/Button";
import { Screen } from "../../components/Screen";
import { useToast } from "../../components/Toast";
import { sellerApi } from "../../services/seller";
import { colors } from "../../services/theme";

export default function SellerListingsScreen() {
  const toast = useToast();
  const [rows, setRows] = useState([]);
  const [plans, setPlans] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [paying, setPaying] = useState("");

  async function load() {
    setRefreshing(true);
    try {
      const [listings, feePlans] = await Promise.all([sellerApi.listings(), sellerApi.feePlans()]);
      setRows(listings.items || listings || []);
      setPlans(feePlans || []);
    } catch (error) {
      toast.show(error.message, "error");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }

  useEffect(() => { load(); }, []);

  async function submit(id) {
    try {
      await sellerApi.submitListing(id);
      toast.show("Listing submitted for review.");
      await load();
    } catch (error) {
      toast.show(error.message, "error");
    }
  }

  async function payForListing(id) {
    const plan = plans[0];
    if (!plan) return toast.show("No active fee plan is available.", "error");
    setPaying(id);
    try {
      const result = await sellerApi.initializeListingPayment([id]);
      if (!result.checkout_url) throw new Error("Payment checkout URL was not returned.");
      await WebBrowser.openBrowserAsync(result.checkout_url);
      router.push(`/seller/payment-result?reference=${encodeURIComponent(result.transaction_reference)}`);
    } catch (error) {
      toast.show(error.message, "error");
    } finally {
      setPaying("");
    }
  }

  return (
    <Screen loading={loading}>
      <FlatList
        data={rows}
        keyExtractor={(item) => String(item.id)}
        contentContainerStyle={styles.list}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={load} />}
        ListHeaderComponent={<><Text style={styles.title}>My listings</Text><Button title="Create listing" onPress={() => router.push("/seller/listing-form")} /></>}
        renderItem={({ item }) => (
          <View style={styles.card}>
            <Text style={styles.cardTitle}>{item.title}</Text>
            <Text style={styles.meta}>{item.status} | {Number(item.price_etb || 0).toLocaleString()} ETB</Text>
            {item.rejection_reason ? <Text style={styles.error}>{item.rejection_reason}</Text> : null}
            <View style={styles.actions}>
              {item.payment_status === "paid" && ["ready_for_submission", "rejected"].includes(item.status) ? <Button title="Submit review" variant="secondary" onPress={() => submit(item.id)} /> : null}
              {item.payment_status !== "paid" && ["draft", "rejected", "ready_for_submission", "approved_for_payment", "expired"].includes(item.status) ? <Button title="Pay with Chapa" loading={paying === item.id} onPress={() => payForListing(item.id)} /> : null}
            </View>
          </View>
        )}
        ListEmptyComponent={<View style={styles.card}><Text style={styles.meta}>No listings found.</Text></View>}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  list: { padding: 16, gap: 12 },
  title: { color: colors.ink, fontSize: 26, fontWeight: "900", marginBottom: 10 },
  card: { padding: 14, borderRadius: 16, backgroundColor: colors.white, borderWidth: 1, borderColor: colors.line, gap: 8 },
  cardTitle: { color: colors.ink, fontSize: 17, fontWeight: "900" },
  meta: { color: colors.muted, fontWeight: "700" },
  error: { color: colors.danger, fontWeight: "800" },
  actions: { gap: 8 }
});
