import { useCallback, useEffect, useState } from "react";
import { FlatList, Pressable, RefreshControl, StyleSheet, Text, View } from "react-native";
import { Button } from "../components/Button";
import { Screen } from "../components/Screen";
import { useToast } from "../components/Toast";
import { useNotifications } from "../hooks/useNotifications";
import { listNotifications, markAllRead, markRead, openNotificationTarget } from "../services/notifications";
import { colors, shadow } from "../services/theme";

function relativeTime(value) {
  const diff = Date.now() - new Date(value).getTime();
  const minutes = Math.max(Math.floor(diff / 60000), 0);
  if (minutes < 1) return "Just now";
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  return `${Math.floor(hours / 24)}d ago`;
}

export default function NotificationsScreen() {
  const { session, refreshSession, refreshNotifications, stopForSession } = useNotifications();
  const toast = useToast();
  const [items, setItems] = useState([]);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");

  const handleError = useCallback((err) => {
    if (err.sessionExpired) stopForSession();
    setError(err.message || "Notifications could not be loaded.");
    toast.show(err.message || "Notifications could not be loaded.", "error");
  }, [stopForSession, toast]);

  const load = useCallback(async ({ nextPage = 1, append = false, showFull = false } = {}) => {
    const activeSession = session || await refreshSession();
    if (!activeSession) {
      setLoading(false);
      setRefreshing(false);
      setError("");
      setItems([]);
      return;
    }
    if (showFull) setLoading(true);
    setRefreshing(true);
    setError("");
    try {
      const result = await listNotifications(activeSession, { page: nextPage, limit: 12, status: "all" });
      const rows = Array.isArray(result.items) ? result.items : [];
      setItems((current) => append ? [...current, ...rows] : rows);
      setPage(Number(result.page || nextPage));
      setTotalPages(Number(result.totalPages || 1));
      setUnreadCount(rows.filter((item) => !item.is_read).length);
    } catch (err) {
      handleError(err);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [handleError, refreshSession, session]);

  useEffect(() => {
    load({ showFull: true });
  }, [load]);

  async function markOne(item, open = false) {
    if (!session) return;
    try {
      if (!item.is_read) await markRead(session, item.id);
      setItems((current) => current.map((row) => row.id === item.id ? { ...row, is_read: true } : row));
      if (open && item.link_url) await openNotificationTarget(item.link_url, session.role);
      await refreshNotifications();
    } catch (err) {
      handleError(err);
    }
  }

  async function readAll() {
    if (!session) return;
    try {
      await markAllRead(session);
      setItems((current) => current.map((row) => ({ ...row, is_read: true })));
      setUnreadCount(0);
      await refreshNotifications();
      toast.show("Notifications marked as read.");
    } catch (err) {
      handleError(err);
    }
  }

  if (!session && !loading) {
    return (
      <Screen>
        <View style={styles.empty}>
          <Text style={styles.title}>Notifications</Text>
          <Text style={styles.muted}>Seller notifications appear here after signing in with your seller account.</Text>
          <Button title="Try again" variant="secondary" onPress={() => load({ showFull: true })} />
        </View>
      </Screen>
    );
  }

  return (
    <Screen loading={loading} error={error && !items.length ? error : ""} onRetry={() => load({ showFull: true })}>
      <FlatList
        data={items}
        keyExtractor={(item) => String(item.id)}
        contentContainerStyle={styles.list}
        refreshControl={<RefreshControl refreshing={refreshing && !loading} onRefresh={() => load()} tintColor={colors.green} />}
        ListHeaderComponent={(
          <View style={styles.header}>
            <View>
              <Text style={styles.title}>Notifications</Text>
              <Text style={styles.muted}>{unreadCount > 0 ? `${unreadCount} unread on this page` : "All caught up"}</Text>
            </View>
            <Button title="Mark all read" variant="secondary" onPress={readAll} />
          </View>
        )}
        renderItem={({ item }) => (
          <Pressable style={[styles.card, !item.is_read && styles.unread]} onPress={() => markOne(item, false)}>
            <View style={styles.cardHead}>
              <Text style={styles.cardTitle}>{item.title || "Notification"}</Text>
              <Text style={styles.time}>{item.created_at ? relativeTime(item.created_at) : ""}</Text>
            </View>
            {item.message ? <Text style={styles.message}>{item.message}</Text> : null}
            <View style={styles.cardFoot}>
              <Text style={[styles.priority, item.priority === "urgent" && styles.urgent]}>{item.priority || "normal"}</Text>
              {item.link_url ? <Button title="Open" variant="secondary" onPress={() => markOne(item, true)} /> : null}
            </View>
          </Pressable>
        )}
        ItemSeparatorComponent={() => <View style={{ height: 10 }} />}
        ListEmptyComponent={!loading ? <View style={styles.emptyCard}><Text style={styles.muted}>No notifications found.</Text></View> : null}
        ListFooterComponent={page < totalPages ? <Button title="Load more" variant="secondary" onPress={() => load({ nextPage: page + 1, append: true })} /> : null}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  list: {
    padding: 16,
    gap: 12
  },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 12,
    marginBottom: 4
  },
  title: {
    color: colors.ink,
    fontSize: 24,
    fontWeight: "900"
  },
  muted: {
    color: colors.muted,
    lineHeight: 20
  },
  card: {
    padding: 14,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.paper,
    gap: 8,
    ...shadow
  },
  unread: {
    borderColor: colors.gold,
    backgroundColor: colors.goldSoft
  },
  cardHead: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    gap: 10
  },
  cardTitle: {
    flex: 1,
    color: colors.ink,
    fontWeight: "900",
    fontSize: 16
  },
  time: {
    color: colors.greenDark,
    fontWeight: "800",
    fontSize: 12
  },
  message: {
    color: colors.muted,
    lineHeight: 20
  },
  cardFoot: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 10
  },
  priority: {
    color: colors.greenDark,
    fontWeight: "900",
    textTransform: "capitalize"
  },
  urgent: {
    color: colors.red
  },
  empty: {
    flex: 1,
    justifyContent: "center",
    padding: 24,
    gap: 12
  },
  emptyCard: {
    padding: 18,
    borderRadius: 16,
    backgroundColor: colors.paper,
    borderWidth: 1,
    borderColor: colors.line
  }
});
