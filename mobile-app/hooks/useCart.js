import AsyncStorage from "@react-native-async-storage/async-storage";
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { variantLabel, variantPrice } from "../services/format";

const CART_KEY = "habesha-hub-cart";
const CartContext = createContext(null);

export function CartProvider({ children }) {
  const [items, setItems] = useState([]);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    AsyncStorage.getItem(CART_KEY)
      .then((stored) => {
        if (stored) setItems(JSON.parse(stored));
      })
      .finally(() => setReady(true));
  }, []);

  useEffect(() => {
    if (ready) AsyncStorage.setItem(CART_KEY, JSON.stringify(items));
  }, [items, ready]);

  const addItem = useCallback((product, variant = null) => {
    setItems((current) => {
      const key = `${product.id}:${variant?.id || ""}`;
      const existing = current.find((item) => item.key === key);
      if (existing) {
        return current.map((item) => item.key === key ? { ...item, quantity: item.quantity + 1 } : item);
      }
      return [
        ...current,
        {
          key,
          source: "habesha_hub",
          productId: product.id,
          variantId: variant?.id || null,
          name: product.name,
          variantLabel: variantLabel(variant),
          price: variantPrice(product, variant),
          image: product.images?.[0]?.url || "",
          quantity: 1
        }
      ];
    });
  }, []);

  const addMarketplaceItem = useCallback((listing, variant = null) => {
    setItems((current) => {
      const key = `marketplace:${listing.id}:${variant?.id || ""}`;
      const existing = current.find((item) => item.key === key);
      if (existing) {
        return current.map((item) => item.key === key ? { ...item, quantity: item.quantity + 1 } : item);
      }
      const image = listing.images?.[0]?.url || listing.main_image_url || "";
      const price = Math.max(Number(listing.price_etb || 0) + Number(variant?.price_adjustment_etb || 0), 0);
      const variantLabelText = [variant?.label, variant?.sku ? `SKU: ${variant.sku}` : ""].filter(Boolean).join(" | ");
      return [
        ...current,
        {
          key,
          source: "marketplace",
          listingId: listing.id,
          variantId: variant?.id || null,
          name: listing.title,
          variantLabel: variantLabelText,
          price,
          image,
          sellerName: listing.seller_name || listing.business_name || "Marketplace seller",
          sellerPhone: listing.seller_phone || listing.phone_number || "",
          quantity: 1
        }
      ];
    });
  }, []);

  const updateQuantity = useCallback((key, quantity) => {
    setItems((current) => current.map((item) => item.key === key ? { ...item, quantity: Math.max(quantity, 1) } : item));
  }, []);

  const removeItem = useCallback((key) => {
    setItems((current) => current.filter((item) => item.key !== key));
  }, []);

  const clearCart = useCallback(() => setItems([]), []);

  const value = useMemo(() => ({
    items,
    count: items.reduce((sum, item) => sum + item.quantity, 0),
    total: items.reduce((sum, item) => sum + Number(item.price) * item.quantity, 0),
    addItem,
    addMarketplaceItem,
    updateQuantity,
    removeItem,
    clearCart
  }), [items, addItem, addMarketplaceItem, updateQuantity, removeItem, clearCart]);

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function useCart() {
  const context = useContext(CartContext);
  if (!context) throw new Error("useCart must be used inside CartProvider");
  return context;
}
