import * as WebBrowser from "expo-web-browser";
import { router } from "expo-router";
import { useEffect, useState } from "react";
import { FlatList, RefreshControl, StyleSheet, Text, View } from "react-native";
import { Button } from "../../components/Button";
import { Screen } from "../../components/Screen";
import { useToast } from "../../components/Toast";
import { sellerApi } from "../../services/seller";
import { colors } from "../../services/theme";

function listingStatusLabel(item = {}) {
  if (item.payment_status === "pending") return "Payment Processing";
  const labels = {
    draft: "Draft",
    pending_review: "Pending Review",
    approved_for_payment: "Awaiting Payment",
    published: "Published",
    rejected: "Rejected",
    expired: "Expired",
    paused: "Paused",
    sold: "Sold"
  };
  return labels[item.status] || String(item.status || "Draft").replaceAll("_", " ");
}

function statusColors(item = {}) {
  if (item.payment_status === "pending") return { bg: "#e7f0ff", fg: "#174a8b", border: "#a9c9ff" };
  if (item.status === "approved_for_payment") return { bg: colors.goldSoft, fg: "#5e4308", border: "#f0d783" };
  if (item.status === "published" || item.status === "sold") return { bg: "#e7f4df", fg: colors.greenDark, border: "#add79d" };
  if (item.status === "rejected" || item.status === "expired") return { bg: colors.redSoft, fg: colors.danger, border: "#f1b9b2" };
  if (item.status === "pending_review") return { bg: "#e8f1ff", fg: "#1d4f91", border: "#bfd7ff" };
  return { bg: "#eef3ee", fg: colors.muted, border: "#d8e1da" };
}

function progressStep(item = {}) {
  if (item.status === "published" || item.payment_status === "paid") return 4;
  if (item.payment_status === "pending" || item.status === "approved_for_payment") return 3;
  if (item.status === "pending_review") return 2;
  return 1;
}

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
    if (!plan) return toast.show("No active listing fee is available.", "error");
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
            <View style={[styles.statusBadge, { backgroundColor: statusColors(item).bg, borderColor: statusColors(item).border }]}>
              <Text style={[styles.statusText, { color: statusColors(item).fg }]}>{listingStatusLabel(item)}</Text>
            </View>
            <View style={styles.progressRow}>
              {["Draft", "Review", "Payment", "Published"].map((label, index) => (
                <View key={label} style={[styles.progressPill, index + 1 <= progressStep(item) && styles.progressPillActive]}>
                  <Text style={[styles.progressText, index + 1 <= progressStep(item) && styles.progressTextActive]}>{label}</Text>
                </View>
              ))}
            </View>
            <Text style={styles.meta}>{Number(item.price_etb || 0).toLocaleString()} ETB</Text>
            {item.rejection_reason ? <Text style={styles.error}>{item.rejection_reason}</Text> : null}
            <View style={styles.actions}>
              {["draft", "rejected"].includes(item.status) ? <Button title="Submit review" variant="secondary" onPress={() => submit(item.id)} /> : null}
              {item.payment_status !== "paid" && item.status === "approved_for_payment" ? <Button title="Pay with Chapa" loading={paying === item.id} onPress={() => payForListing(item.id)} /> : null}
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
  statusBadge: { alignSelf: "flex-start", borderWidth: 1, borderRadius: 999, paddingHorizontal: 10, minHeight: 28, justifyContent: "center" },
  statusText: { fontWeight: "900" },
  progressRow: { flexDirection: "row", gap: 5, flexWrap: "wrap" },
  progressPill: { minHeight: 24, paddingHorizontal: 8, borderRadius: 999, backgroundColor: "#eef3ee", justifyContent: "center" },
  progressPillActive: { backgroundColor: colors.green },
  progressText: { color: colors.muted, fontSize: 11, fontWeight: "900" },
  progressTextActive: { color: colors.white },
  meta: { color: colors.muted, fontWeight: "700" },
  error: { color: colors.danger, fontWeight: "800" },
  actions: { gap: 8 }
});
