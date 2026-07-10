import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useEffect } from "react";
import { CartProvider } from "../hooks/useCart";
import { ToastProvider } from "../components/Toast";
import { colors } from "../services/theme";
import { logApiConfiguration } from "../services/api";

export default function RootLayout() {
  useEffect(() => {
    logApiConfiguration();
  }, []);

  return (
    <ToastProvider>
      <CartProvider>
        <StatusBar style="light" />
        <Stack
          screenOptions={{
            headerStyle: { backgroundColor: colors.greenDark },
            headerTintColor: "#fff",
            headerTitleStyle: { fontWeight: "900" },
            contentStyle: { backgroundColor: colors.soft }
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
        </Stack>
      </CartProvider>
    </ToastProvider>
  );
}
