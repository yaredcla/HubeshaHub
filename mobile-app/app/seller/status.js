import { router } from "expo-router";
import { useEffect, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { Button } from "../../components/Button";
import { Screen } from "../../components/Screen";
import { getSellerSession, sellerApi, sellerDestination } from "../../services/seller";
import { colors } from "../../services/theme";

export default function SellerStatusScreen() {
  const [seller, setSeller] = useState(null);
  const [loading, setLoading] = useState(true);

  async function load() {
    setLoading(true);
    const result = await getSellerSession();
    setSeller(result.seller);
    if (result.authenticated && result.seller?.seller_status === "active") router.replace(sellerDestination(result.seller));
    setLoading(false);
  }

  useEffect(() => { load(); }, []);

  async function logout() {
    await sellerApi.clearSession();
    router.replace("/");
  }

  const status = seller?.seller_status || "pending";
  const message = status === "rejected"
    ? seller?.status_admin_note || "Your seller application was rejected. Update your profile and resubmit."
    : status === "suspended"
      ? "Your seller account is suspended. Please contact Habesha Hub support."
      : "Your seller profile is pending admin review.";

  return (
    <Screen loading={loading}>
      <View style={styles.wrap}>
        <Text style={styles.title}>Seller account {status}</Text>
        <Text style={styles.copy}>{message}</Text>
        {status === "rejected" ? <Button title="Update seller profile" onPress={() => router.push("/seller/onboarding")} /> : null}
        <Button title="Refresh status" variant="secondary" onPress={load} />
        <Button title="Logout" variant="secondary" onPress={logout} />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, justifyContent: "center", padding: 22, gap: 14 },
  title: { color: colors.ink, fontSize: 26, fontWeight: "900", textTransform: "capitalize" },
  copy: { color: colors.muted, lineHeight: 22, fontWeight: "700" }
});
