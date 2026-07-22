import { useEffect, useState } from "react";
import { FlatList, Image, Linking, Modal, Pressable, RefreshControl, StyleSheet, Text, TextInput, View } from "react-native";
import { Button } from "../components/Button";
import { Screen } from "../components/Screen";
import { useToast } from "../components/Toast";
import { useCart } from "../hooks/useCart";
import { useRefreshOnFocus } from "../hooks/useRefreshOnFocus";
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
  const [phones, setPhones] = useState([]);
  const [phonesLoading, setPhonesLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [callOpen, setCallOpen] = useState(false);
  const toast = useToast();
  const submittedOrders = result?.orders || [];
  const mainOrderReference = result?.order_reference || result?.parent_public_reference || submittedOrders[0]?.parent_public_reference || "";

  async function loadPhones() {
    setPhonesLoading(true);
    setRefreshing(true);
    try {
      const site = await api.getSite();
      const settings = site.settings || {};
      const configured = site.phoneNumbers?.length ? site.phoneNumbers : [
        { label: "Ethio Telecom", phone_number: settings.ethio_telecom, type: "ethio" },
        { label: "Safaricom", phone_number: settings.safaricom, type: "safaricom" }
      ];
      const loadedPhones = configured.filter((phone) => phone.phone_number);
      console.log("Cart screen loaded phoneNumbers:", loadedPhones);
      setPhones(loadedPhones);
    } catch (error) {
      console.log("Cart screen failed to load phoneNumbers:", error.message);
      toast.show(error.message, "error");
    } finally {
      setPhonesLoading(false);
      setRefreshing(false);
    }
  }

  useEffect(() => {
    loadPhones();
  }, []);
  useRefreshOnFocus(loadPhones);

  async function submit() {
    if (!items.length) {
      toast.show("Add products before submitting.", "error");
      return;
    }
    setSubmitting(true);
    try {
      const response = await api.submitCart({
        buyer_name: customerName,
        buyer_phone: customerPhone,
        buyer_note: note,
        client_submission_id: `${Date.now()}-${Math.random()}`,
        items: items.map((item) => item.source === "marketplace" ? ({
          source: "marketplace",
          listing_id: item.listingId,
          variant_id: item.variantId || null,
          quantity: item.quantity
        }) : ({
          source: "habesha_hub",
          product_id: item.productId,
          variant_id: item.variantId || null,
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
      <View style={styles.screenWrap}>
        <FlatList
          data={items}
          keyExtractor={(item) => item.key}
          contentContainerStyle={styles.content}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={loadPhones} tintColor={colors.green} />}
          ListHeaderComponent={(
          <View style={styles.header}>
            <Text style={styles.title}>Your Cart</Text>
            <Text style={styles.total}>Total: {money(total)}</Text>
            {result ? (
              <View style={styles.success}>
                <Text style={styles.successText}>{result.message}</Text>
                {mainOrderReference ? <Text style={styles.cartId}>Main order reference: {mainOrderReference}</Text> : null}
                {submittedOrders.map((order) => {
                  const reference = order.public_reference || order.cart_code;
                  const sellerLabel = order.source === "marketplace" ? `Sold by ${order.seller_name || "Seller"}` : "Sold by Habesha Hub";
                  return <Text key={reference} style={styles.groupReference}>{reference} - {sellerLabel}</Text>;
                })}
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
            <Text style={styles.help}>After submitting, call the admin using Ethio Telecom or Safaricom and provide your order reference.</Text>
          </View>
          )}
        />
        <Pressable style={({ pressed }) => [styles.callButton, pressed && styles.callButtonPressed]} onPress={() => setCallOpen(true)}>
          <Text style={styles.callButtonText}>Call Us</Text>
        </Pressable>
        <Modal visible={callOpen} transparent animationType="fade" onRequestClose={() => setCallOpen(false)}>
          <Pressable style={styles.modalBackdrop} onPress={() => setCallOpen(false)}>
            <Pressable style={styles.callPanel} onPress={() => {}}>
              <Text style={styles.formTitle}>Call us with your order reference</Text>
              <Text style={styles.help}>{mainOrderReference ? `Your main order reference is ${mainOrderReference}.` : "Submit your cart first, then provide the generated order reference."}</Text>
              {phonesLoading ? <Text style={styles.help}>Loading phone numbers...</Text> : phones.length ? phones.map((phone) => (
                <Button key={phone.id || phone.label} title={`${phone.label}: ${phone.phone_number}`} variant="secondary" onPress={() => Linking.openURL(`tel:${phone.phone_number}`)} />
              )) : <Text style={styles.help}>Phone numbers are not available yet.</Text>}
              <Button title="Close" onPress={() => setCallOpen(false)} />
            </Pressable>
          </Pressable>
        </Modal>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  screenWrap: { flex: 1 },
  content: { padding: 16, gap: 12, paddingBottom: 120 },
  header: { gap: 8 },
  title: { fontSize: 28, fontWeight: "900", color: colors.ink },
  total: { color: colors.green, fontSize: 18, fontWeight: "900" },
  success: { padding: 14, borderRadius: 12, backgroundColor: "#e7f4df", borderColor: colors.green, borderWidth: 1 },
  cartId: { color: colors.greenDark, fontSize: 20, fontWeight: "900" },
  groupReference: { color: colors.ink, fontWeight: "800" },
  successText: { color: colors.ink, marginTop: 4 },
  empty: { textAlign: "center", color: colors.muted, fontWeight: "800", marginVertical: 20 },
  item: { flexDirection: "row", gap: 12, padding: 12, borderRadius: 18, backgroundColor: colors.white, borderWidth: 1, borderColor: "#eadfca", ...shadow },
  image: { width: 88, height: 88, borderRadius: 12, backgroundColor: colors.line },
  itemBody: { flex: 1, gap: 4 },
  itemTitle: { color: colors.ink, fontWeight: "900" },
  muted: { color: colors.muted },
  price: { color: colors.green, fontWeight: "900" },
  qtyRow: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 8, flexWrap: "wrap" },
  qty: { minWidth: 28, textAlign: "center", fontWeight: "900", color: colors.ink },
  form: { gap: 10, marginTop: 12 },
  formTitle: { color: colors.ink, fontSize: 20, fontWeight: "900" },
  input: { minHeight: 48, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.white, borderRadius: 14, paddingHorizontal: 14 },
  note: { minHeight: 86, paddingTop: 12, textAlignVertical: "top" },
  help: { color: colors.muted, lineHeight: 20 },
  callButton: {
    position: "absolute",
    left: 18,
    bottom: 24,
    minHeight: 50,
    paddingHorizontal: 18,
    borderRadius: 999,
    backgroundColor: colors.green,
    justifyContent: "center",
    alignItems: "center",
    zIndex: 50,
    shadowColor: "#000",
    shadowOpacity: 0.18,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 8 },
    elevation: 12
  },
  callButtonPressed: { opacity: 0.82 },
  callButtonText: { color: "#fff", fontWeight: "900" },
  modalBackdrop: {
    flex: 1,
    backgroundColor: "rgba(32, 27, 20, 0.42)",
    justifyContent: "flex-end",
    padding: 16
  },
  callPanel: {
    gap: 10,
    borderRadius: 16,
    padding: 16,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.line
  }
});
