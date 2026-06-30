import { useState } from "react";
import { FlatList, Image, StyleSheet, Text, TextInput, View } from "react-native";
import { Button } from "../components/Button";
import { Screen } from "../components/Screen";
import { useToast } from "../components/Toast";
import { useCart } from "../hooks/useCart";
import { api } from "../services/api";
import { money } from "../services/format";
import { colors, shadow } from "../services/theme";

export default function CartScreen() {
  const { items, total, updateQuantity, removeItem, clearCart } = useCart();
  const [customerName, setCustomerName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [note, setNote] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState(null);
  const toast = useToast();

  async function submit() {
    if (!items.length) {
      toast.show("Add products before submitting.", "error");
      return;
    }
    setSubmitting(true);
    try {
      const response = await api.submitCart({
        customerName,
        customerPhone,
        note,
        items: items.map((item) => ({
          productId: item.productId,
          variantId: item.variantId || null,
          quantity: item.quantity
        }))
      });
      clearCart();
      setCustomerName("");
      setCustomerPhone("");
      setNote("");
      setResult(response);
      toast.show("Cart submitted successfully.");
    } catch (err) {
      toast.show(err.message, "error");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Screen>
      <FlatList
        data={items}
        keyExtractor={(item) => item.key}
        contentContainerStyle={styles.content}
        ListHeaderComponent={(
          <View style={styles.header}>
            <Text style={styles.title}>Your Cart</Text>
            <Text style={styles.total}>Total: {money(total)}</Text>
            {result ? (
              <View style={styles.success}>
                <Text style={styles.cartId}>{result.cart.cart_code}</Text>
                <Text style={styles.successText}>{result.message}</Text>
              </View>
            ) : null}
          </View>
        )}
        ListEmptyComponent={<Text style={styles.empty}>Your cart is empty.</Text>}
        renderItem={({ item }) => (
          <View style={styles.item}>
            <Image source={{ uri: item.image }} style={styles.image} />
            <View style={styles.itemBody}>
              <Text style={styles.itemTitle}>{item.name}</Text>
              {item.variantLabel ? <Text style={styles.muted}>{item.variantLabel}</Text> : null}
              <Text style={styles.price}>{money(item.price)}</Text>
              <View style={styles.qtyRow}>
                <Button title="-" variant="secondary" onPress={() => updateQuantity(item.key, item.quantity - 1)} />
                <Text style={styles.qty}>{item.quantity}</Text>
                <Button title="+" variant="secondary" onPress={() => updateQuantity(item.key, item.quantity + 1)} />
                <Button title="Remove" variant="danger" onPress={() => removeItem(item.key)} />
              </View>
            </View>
          </View>
        )}
        ListFooterComponent={(
          <View style={styles.form}>
            <Text style={styles.formTitle}>Submit request</Text>
            <TextInput value={customerName} onChangeText={setCustomerName} placeholder="Customer name" style={styles.input} />
            <TextInput value={customerPhone} onChangeText={setCustomerPhone} placeholder="Phone number" keyboardType="phone-pad" style={styles.input} />
            <TextInput value={note} onChangeText={setNote} placeholder="Notes" multiline style={[styles.input, styles.note]} />
            <Button title="Submit Cart" loading={submitting} disabled={!items.length} onPress={submit} />
            <Text style={styles.help}>After submitting, call the admin using Ethio Telecom or Safaricom and provide your Cart ID.</Text>
          </View>
        )}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, gap: 12, paddingBottom: 30 },
  header: { gap: 8 },
  title: { fontSize: 28, fontWeight: "900", color: colors.ink },
  total: { color: colors.green, fontSize: 18, fontWeight: "900" },
  success: { padding: 14, borderRadius: 12, backgroundColor: "#e7f4df", borderColor: colors.green, borderWidth: 1 },
  cartId: { color: colors.greenDark, fontSize: 20, fontWeight: "900" },
  successText: { color: colors.ink, marginTop: 4 },
  empty: { textAlign: "center", color: colors.muted, fontWeight: "800", marginVertical: 20 },
  item: { flexDirection: "row", gap: 12, padding: 12, borderRadius: 14, backgroundColor: colors.paper, borderWidth: 1, borderColor: colors.line, ...shadow },
  image: { width: 88, height: 88, borderRadius: 12, backgroundColor: colors.line },
  itemBody: { flex: 1, gap: 4 },
  itemTitle: { color: colors.ink, fontWeight: "900" },
  muted: { color: colors.muted },
  price: { color: colors.green, fontWeight: "900" },
  qtyRow: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 8, flexWrap: "wrap" },
  qty: { minWidth: 28, textAlign: "center", fontWeight: "900", color: colors.ink },
  form: { gap: 10, marginTop: 12 },
  formTitle: { color: colors.ink, fontSize: 20, fontWeight: "900" },
  input: { minHeight: 48, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.paper, borderRadius: 12, paddingHorizontal: 14 },
  note: { minHeight: 86, paddingTop: 12, textAlignVertical: "top" },
  help: { color: colors.muted, lineHeight: 20 }
});
