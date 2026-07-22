import { router } from "expo-router";
import { useState } from "react";
import { ScrollView, StyleSheet, Text, TextInput } from "react-native";
import { Button } from "../../components/Button";
import { Screen } from "../../components/Screen";
import { useToast } from "../../components/Toast";
import { sellerApi, sellerDestination } from "../../services/seller";
import { colors } from "../../services/theme";

export default function SellerOnboardingScreen() {
  const toast = useToast();
  const [loading, setLoading] = useState(false);
  const [form, setForm] = useState({ full_name: "", phone_number: "", telegram_number: "", business_name: "", business_description: "", location: "" });

  function setValue(key, value) {
    setForm((current) => ({ ...current, [key]: value }));
  }

  async function submit() {
    setLoading(true);
    try {
      const seller = await sellerApi.updateProfile({ ...form, terms_accepted: true });
      toast.show("Seller profile submitted.");
      router.replace(sellerDestination(seller));
    } catch (error) {
      toast.show(error.message, "error");
    } finally {
      setLoading(false);
    }
  }

  return (
    <Screen>
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.title}>Seller profile</Text>
        <Text style={styles.copy}>Complete your seller application. Habesha Hub admins will review it before listing creation is fully active.</Text>
        {Object.keys(form).map((key) => (
          <TextInput
            key={key}
            style={[styles.input, key === "business_description" && styles.textarea]}
            multiline={key === "business_description"}
            placeholder={key.replaceAll("_", " ")}
            value={form[key]}
            onChangeText={(value) => setValue(key, value)}
          />
        ))}
        <Button title="Submit seller profile" loading={loading} onPress={submit} />
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, gap: 12 },
  title: { color: colors.ink, fontSize: 26, fontWeight: "900" },
  copy: { color: colors.muted, lineHeight: 21 },
  input: { minHeight: 48, borderRadius: 14, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.white, padding: 12 },
  textarea: { minHeight: 110, textAlignVertical: "top" }
});
