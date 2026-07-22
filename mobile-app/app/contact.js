import { useEffect, useState } from "react";
import { Linking, RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import { Button } from "../components/Button";
import { Screen } from "../components/Screen";
import { useToast } from "../components/Toast";
import { useRefreshOnFocus } from "../hooks/useRefreshOnFocus";
import { api } from "../services/api";
import { colors, shadow } from "../services/theme";

export default function ContactScreen() {
  const [site, setSite] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const toast = useToast();

  async function load({ showFull = false } = {}) {
    if (showFull) setLoading(true);
    setRefreshing(true);
    setError("");
    try {
      setSite(await api.getSite());
    } catch (err) {
      setError(err.message);
      toast.show(err.message, "error");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }

  useEffect(() => {
    load({ showFull: true });
  }, []);
  useRefreshOnFocus(() => load());

  const s = site?.settings || {};
  const phoneNumbers = site?.phoneNumbers?.length ? site.phoneNumbers : [
    { label: "Ethio Telecom", phone_number: s.ethio_telecom, type: "ethio" },
    { label: "Safaricom", phone_number: s.safaricom, type: "safaricom" }
  ].filter((phone) => phone.phone_number);
  const socialLinks = [
    ["Telegram", s.telegram_url],
    ["WhatsApp", s.whatsapp_url],
    ["Instagram", s.instagram_url],
    ["TikTok", s.tiktok_url],
    ...(site?.socialLinks || []).map((item) => [item.label, item.url])
  ].filter((item) => item[1]);

  return (
    <Screen loading={loading} error={error} onRetry={() => load({ showFull: true })}>
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={refreshing && !loading} onRefresh={() => load()} tintColor={colors.green} />}
      >
        <Text style={styles.title}>Contact Us</Text>
        <Text style={styles.subtitle}>Call us to confirm your order reference, availability, and pickup details.</Text>

        <View style={styles.card}>
          {phoneNumbers.map((phone) => (
            <Info key={phone.id || phone.label} label={phone.label} value={phone.phone_number} link={phone.phone_number ? `tel:${phone.phone_number}` : ""} />
          ))}
          <Info label="Email" value={s.email} link={s.email ? `mailto:${s.email}` : ""} />
          <Info label="Address" value={s.physical_address} />
          {s.google_maps_link ? <Button title="Open Google Maps" variant="secondary" onPress={() => Linking.openURL(s.google_maps_link)} /> : null}
        </View>

        {socialLinks.length ? (
          <View style={styles.card}>
            <Text style={styles.sectionTitle}>Social links</Text>
            {socialLinks.map(([label, url], index) => (
              <Button key={`${label}-${index}`} title={label} variant="secondary" onPress={() => Linking.openURL(url)} />
            ))}
          </View>
        ) : null}

        {site?.tutorialVideo?.is_visible && site.tutorialVideo.url ? (
          <View style={styles.card}>
            <Text style={styles.sectionTitle}>{site.tutorialVideo.title || "How to use Habesha Hub"}</Text>
            <Text style={styles.body}>{site.tutorialVideo.description || "Watch a quick guide before submitting your cart."}</Text>
            <Button title={site.tutorialVideo.button_text || site.tutorial_button_text || "Press here for tutorial on how to use Habesha Hub"} onPress={() => Linking.openURL(site.tutorialVideo.url)} />
          </View>
        ) : null}

        <View style={styles.card}>
          <Text style={styles.sectionTitle}>{s.about_title || "About Habesha Hub"}</Text>
          <Text style={styles.body}>{s.about_description || "Quality imported products for Ethiopian customers."}</Text>
        </View>
      </ScrollView>
    </Screen>
  );
}

function Info({ label, value, link }) {
  if (!value) return null;
  return (
    <View style={styles.info}>
      <Text style={styles.label}>{label}</Text>
      <Text style={styles.value} onPress={link ? () => Linking.openURL(link) : undefined}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, gap: 14, paddingBottom: 30 },
  title: { color: colors.ink, fontSize: 28, fontWeight: "900" },
  subtitle: { color: colors.muted, lineHeight: 21 },
  card: { gap: 12, padding: 16, borderRadius: 18, backgroundColor: colors.white, borderWidth: 1, borderColor: "#eadfca", ...shadow },
  info: { gap: 2 },
  label: { color: colors.greenDark, fontWeight: "900" },
  value: { color: colors.ink, fontSize: 16, fontWeight: "700" },
  sectionTitle: { color: colors.ink, fontSize: 20, fontWeight: "900" },
  body: { color: colors.muted, lineHeight: 22 }
});
