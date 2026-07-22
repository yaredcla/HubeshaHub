import * as WebBrowser from "expo-web-browser";
import { router } from "expo-router";
import { useEffect, useState } from "react";
import { RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import { Button } from "../../components/Button";
import { Screen } from "../../components/Screen";
import { useToast } from "../../components/Toast";
import { sellerApi } from "../../services/seller";
import { colors } from "../../services/theme";

export default function SellerDashboardScreen() {
  const toast = useToast();
  const [summary, setSummary] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  async function load() {
    setRefreshing(true);
    try {
      setSummary(await sellerApi.dashboardSummary());
    } catch (error) {
      toast.show(error.message, "error");
      router.replace("/seller/login");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }

  useEffect(() => { load(); }, []);

  async function logout() {
    await sellerApi.clearSession();
    router.replace("/");
  }

  return (
    <Screen loading={loading}>
      <ScrollView contentContainerStyle={styles.content} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={load} />}>
        <Text style={styles.title}>{summary?.seller?.business_name || "Seller dashboard"}</Text>
        <Text style={styles.copy}>{summary?.seller?.email}</Text>
        <View style={styles.grid}>
          <Stat label="Listings" value={summary?.listing_count} />
          <Stat label="Pending" value={summary?.pending_listings_count} />
          <Stat label="Published" value={summary?.published_listings_count} />
          <Stat label="Orders" value={summary?.incoming_order_count} />
        </View>
        <Button title="My listings" onPress={() => router.push("/seller/listings")} />
        <Button title="Orders" variant="secondary" onPress={() => router.push("/seller/orders")} />
        <Button title="Notifications" variant="secondary" onPress={() => router.push("/notifications")} />
        <Button title="Logout" variant="secondary" onPress={logout} />
      </ScrollView>
    </Screen>
  );
}

function Stat({ label, value }) {
  return <View style={styles.stat}><Text style={styles.statValue}>{Number(value || 0)}</Text><Text style={styles.statLabel}>{label}</Text></View>;
}

export async function openChapaCheckout(checkoutUrl, reference) {
  await WebBrowser.openBrowserAsync(checkoutUrl);
  if (reference) router.push(`/seller/payment-result?reference=${encodeURIComponent(reference)}`);
}

const styles = StyleSheet.create({
  content: { padding: 16, gap: 14 },
  title: { color: colors.ink, fontSize: 26, fontWeight: "900" },
  copy: { color: colors.muted, fontWeight: "700" },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  stat: { flexBasis: "48%", padding: 16, borderRadius: 16, backgroundColor: colors.white, borderWidth: 1, borderColor: colors.line },
  statValue: { color: colors.greenDark, fontSize: 24, fontWeight: "900" },
  statLabel: { color: colors.muted, fontWeight: "800" }
});
