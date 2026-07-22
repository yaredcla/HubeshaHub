import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { Button } from "../../components/Button";
import { Screen } from "../../components/Screen";
import { useToast } from "../../components/Toast";
import { sellerApi } from "../../services/seller";
import { colors } from "../../services/theme";

export default function SellerPaymentResultScreen() {
  const { reference = "" } = useLocalSearchParams();
  const toast = useToast();
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState(null);

  async function verify() {
    if (!reference) return toast.show("Missing payment reference.", "error");
    setLoading(true);
    try {
      const response = await sellerApi.verifyPayment(String(reference));
      setResult(response);
      toast.show(response.payment_status === "successful" ? "Payment verified." : "Payment is still pending.");
    } catch (error) {
      toast.show(error.message, "error");
      setResult({ payment_status: "pending", message: error.message });
    } finally {
      setLoading(false);
    }
  }

  const status = result?.payment_status || "pending";
  const title = status === "successful" ? "Payment successful" : status === "failed" ? "Payment failed" : "Payment is being confirmed";
  const message = status === "successful"
    ? "Your listing payment was confirmed and approved listings can be published by the backend."
    : "We have not yet received final payment confirmation. You can check again shortly.";

  return (
    <Screen>
      <View style={styles.wrap}>
        <Text style={styles.title}>{title}</Text>
        <Text style={styles.copy}>{message}</Text>
        <Text style={styles.ref}>Reference: {reference || "missing"}</Text>
        <Button title="Verify payment" loading={loading} onPress={verify} />
        <Button title="My listings" variant="secondary" onPress={() => router.replace("/seller/listings")} />
        <Button title="Continue shopping" variant="secondary" onPress={() => router.replace("/")} />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, justifyContent: "center", padding: 22, gap: 14 },
  title: { color: colors.ink, fontSize: 26, fontWeight: "900" },
  copy: { color: colors.muted, lineHeight: 22 },
  ref: { color: colors.greenDark, fontWeight: "900" }
});
