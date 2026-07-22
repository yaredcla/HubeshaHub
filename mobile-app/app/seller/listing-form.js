import { router } from "expo-router";
import { useEffect, useState } from "react";
import { ScrollView, StyleSheet, Text, TextInput } from "react-native";
import { Button } from "../../components/Button";
import { Screen } from "../../components/Screen";
import { useToast } from "../../components/Toast";
import { sellerApi } from "../../services/seller";
import { colors } from "../../services/theme";

export default function SellerListingFormScreen() {
  const toast = useToast();
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({ title: "", description: "", category_id: "", condition: "new", price_etb: "", stock_quantity: "1", location: "", brand: "" });

  useEffect(() => {
    sellerApi.categories().then(setCategories).catch((error) => toast.show(error.message, "error")).finally(() => setLoading(false));
  }, []);

  function setValue(key, value) {
    setForm((current) => ({ ...current, [key]: value }));
  }

  async function save() {
    setSaving(true);
    try {
      await sellerApi.createListing(form);
      toast.show("Listing draft created.");
      router.replace("/seller/listings");
    } catch (error) {
      toast.show(error.message, "error");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Screen loading={loading}>
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.title}>Create listing</Text>
        {["title", "description", "price_etb", "stock_quantity", "location", "brand"].map((key) => (
          <TextInput
            key={key}
            style={[styles.input, key === "description" && styles.textarea]}
            multiline={key === "description"}
            placeholder={key.replaceAll("_", " ")}
            value={form[key]}
            keyboardType={["price_etb", "stock_quantity"].includes(key) ? "numeric" : "default"}
            onChangeText={(value) => setValue(key, value)}
          />
        ))}
        <Text style={styles.label}>Category</Text>
        {categories.map((category) => (
          <Button key={category.id} title={category.name} variant={form.category_id === category.id ? "primary" : "secondary"} onPress={() => setValue("category_id", category.id)} />
        ))}
        <Text style={styles.label}>Condition</Text>
        {["new", "used", "refurbished"].map((condition) => (
          <Button key={condition} title={condition} variant={form.condition === condition ? "primary" : "secondary"} onPress={() => setValue("condition", condition)} />
        ))}
        <Button title="Save draft" loading={saving} onPress={save} />
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, gap: 10 },
  title: { color: colors.ink, fontSize: 26, fontWeight: "900" },
  label: { color: colors.ink, fontWeight: "900", marginTop: 8 },
  input: { minHeight: 48, borderRadius: 14, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.white, padding: 12 },
  textarea: { minHeight: 130, textAlignVertical: "top" }
});
