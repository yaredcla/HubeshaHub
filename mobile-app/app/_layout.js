import { Stack, useSegments } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useEffect } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { CartProvider } from "../hooks/useCart";
import { NotificationProvider } from "../components/NotificationProvider";
import { ToastProvider } from "../components/Toast";
import { useNotifications } from "../hooks/useNotifications";
import { colors } from "../services/theme";
import { logApiConfiguration } from "../services/api";

export default function RootLayout() {
  useEffect(() => {
    logApiConfiguration();
  }, []);

  return (
    <ToastProvider>
      <CartProvider>
        <NotificationProvider>
          <AppStack />
        </NotificationProvider>
      </CartProvider>
    </ToastProvider>
  );
}

function AppStack() {
  const notifications = useNotifications();
  const segments = useSegments();
  const inSellerArea = segments[0] === "seller" || segments[0] === "notifications";

  return (
    <>
      <StatusBar style="light" />
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: colors.greenDark },
          headerTintColor: "#fff",
          headerTitleStyle: { fontWeight: "900" },
          contentStyle: { backgroundColor: colors.soft },
          headerRight: () => notifications.session && inSellerArea ? <NotificationBell /> : null
        }}
      >
        <Stack.Screen name="index" options={{ title: "Habesha Hub" }} />
        <Stack.Screen name="categories" options={{ title: "Categories" }} />
        <Stack.Screen name="products" options={{ title: "Products" }} />
        <Stack.Screen name="product/[id]" options={{ title: "Product Detail" }} />
        <Stack.Screen name="marketplace" options={{ title: "Marketplace" }} />
        <Stack.Screen name="marketplace/[id]" options={{ title: "Marketplace Listing" }} />
        <Stack.Screen name="cart" options={{ title: "Cart" }} />
        <Stack.Screen name="contact" options={{ title: "Contact" }} />
        <Stack.Screen name="notifications" options={{ title: "Notifications" }} />
        <Stack.Screen name="seller/index" options={{ title: "Sell" }} />
        <Stack.Screen name="seller/login" options={{ title: "Sell on Habesha Hub", headerRight: () => null }} />
        <Stack.Screen name="seller/onboarding" options={{ title: "Seller Profile" }} />
        <Stack.Screen name="seller/status" options={{ title: "Seller Status" }} />
        <Stack.Screen name="seller/dashboard" options={{ title: "Seller Dashboard" }} />
        <Stack.Screen name="seller/listings" options={{ title: "My Listings" }} />
        <Stack.Screen name="seller/listing-form" options={{ title: "Create Listing" }} />
        <Stack.Screen name="seller/orders" options={{ title: "Seller Orders" }} />
        <Stack.Screen name="seller/payment-result" options={{ title: "Payment Status" }} />
      </Stack>
    </>
  );
}

function NotificationBell() {
  const { unreadCount, openNotifications } = useNotifications();
  return (
    <Pressable accessibilityLabel="Open notifications" onPress={openNotifications} style={styles.bell} hitSlop={10}>
      <Text style={styles.bellIcon}>!</Text>
      {unreadCount > 0 ? (
        <View style={styles.badge}>
          <Text style={styles.badgeText}>{unreadCount > 99 ? "99+" : unreadCount}</Text>
        </View>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  bell: {
    minWidth: 44,
    minHeight: 44,
    alignItems: "center",
    justifyContent: "center",
    marginRight: 4
  },
  bellIcon: {
    color: colors.white,
    fontSize: 18,
    fontWeight: "900"
  },
  badge: {
    position: "absolute",
    right: 3,
    top: 6,
    minWidth: 18,
    height: 18,
    paddingHorizontal: 4,
    borderRadius: 999,
    backgroundColor: colors.red,
    alignItems: "center",
    justifyContent: "center"
  },
  badgeText: {
    color: colors.white,
    fontSize: 10,
    fontWeight: "900"
  }
});
