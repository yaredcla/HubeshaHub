import * as Google from "expo-auth-session/providers/google";
import * as WebBrowser from "expo-web-browser";
import { router } from "expo-router";
import { useEffect, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { Button } from "../../components/Button";
import { Screen } from "../../components/Screen";
import { useToast } from "../../components/Toast";
import { loginSellerWithGoogle, sellerDestination } from "../../services/seller";
import { colors } from "../../services/theme";

WebBrowser.maybeCompleteAuthSession();

export default function SellerLoginScreen() {
  const toast = useToast();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [request, response, promptAsync] = Google.useAuthRequest({
    webClientId: process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID,
    androidClientId: process.env.EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID,
    iosClientId: process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID,
    scopes: ["openid", "email", "profile"]
  });

  useEffect(() => {
    async function finishLogin() {
      if (!response) return;
      if (response.type === "dismiss" || response.type === "cancel") {
        setError("Google login was cancelled.");
        return;
      }
      if (response.type !== "success") {
        setError("Google login could not be completed.");
        return;
      }
      const idToken = response.authentication?.idToken || response.params?.id_token;
      if (!idToken) {
        setError("Google did not return an ID token. Check your Expo Google OAuth client IDs.");
        return;
      }
      setLoading(true);
      setError("");
      try {
        const result = await loginSellerWithGoogle(idToken);
        toast.show("Seller login successful.");
        router.replace(sellerDestination(result.seller));
      } catch (err) {
        setError(err.message);
        toast.show(err.message, "error");
      } finally {
        setLoading(false);
      }
    }
    finishLogin();
  }, [response]);

  return (
    <Screen>
      <View style={styles.wrap}>
        <Text style={styles.title}>Sell on Habesha Hub</Text>
        <Text style={styles.copy}>Create your seller profile, post products, and manage your listings from your phone.</Text>
        {error ? <Text style={styles.error}>{error}</Text> : null}
        <Button title="Continue with Google" loading={loading} disabled={!request || loading} onPress={() => promptAsync()} />
        <Button title="Back to shopping" variant="secondary" onPress={() => router.replace("/")} />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, justifyContent: "center", padding: 22, gap: 14 },
  title: { color: colors.ink, fontSize: 30, fontWeight: "900" },
  copy: { color: colors.muted, lineHeight: 22, fontWeight: "700" },
  error: { color: colors.danger, fontWeight: "800" }
});
