import { router } from "expo-router";
import { useEffect } from "react";
import { ActivityIndicator, StyleSheet, Text, View } from "react-native";
import { getSellerSession, sellerDestination } from "../../services/seller";
import { colors } from "../../services/theme";

export default function SellerEntryScreen() {
  useEffect(() => {
    getSellerSession().then((result) => {
      router.replace(result.authenticated ? sellerDestination(result.seller) : "/seller/login");
    }).catch(() => router.replace("/seller/login"));
  }, []);

  return (
    <View style={styles.wrap}>
      <ActivityIndicator color={colors.green} />
      <Text style={styles.text}>Opening seller center...</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, alignItems: "center", justifyContent: "center", gap: 10, backgroundColor: colors.soft },
  text: { color: colors.muted, fontWeight: "800" }
});
