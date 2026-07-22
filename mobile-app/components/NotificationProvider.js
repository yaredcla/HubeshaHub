import AsyncStorage from "@react-native-async-storage/async-storage";
import { useRouter } from "expo-router";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { AppState, Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { getMobileNotificationSession } from "../services/mobileSession";
import { colors, shadow } from "../services/theme";
import { getUnreadCount, getUnreadNotifications, markRead, notificationTone, openNotificationTarget } from "../services/notifications";

const NotificationContext = createContext(null);
const POLL_MS = 45000;
const HISTORY_LIMIT = 100;

function historyKey(session) {
  return `habesha-hub-notification-seen:${session.type}:${session.role}:${session.accountId}`;
}

function relativeTime(value) {
  const diff = Date.now() - new Date(value).getTime();
  const minutes = Math.max(Math.floor(diff / 60000), 0);
  if (minutes < 1) return "Just now";
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  return `${Math.floor(hours / 24)}d ago`;
}

export function NotificationProvider({ children }) {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const [session, setSession] = useState(null);
  const [unreadCount, setUnreadCount] = useState(0);
  const [disabled, setDisabled] = useState(false);
  const [popups, setPopups] = useState([]);
  const seenRef = useRef(new Set());
  const sessionKeyRef = useRef("");
  const intervalRef = useRef(null);
  const appStateRef = useRef(AppState.currentState);

  const stopForSession = useCallback(() => {
    setDisabled(true);
    setUnreadCount(0);
    if (intervalRef.current) clearInterval(intervalRef.current);
    intervalRef.current = null;
  }, []);

  const loadSeen = useCallback(async (nextSession) => {
    if (!nextSession) {
      seenRef.current = new Set();
      sessionKeyRef.current = "";
      return;
    }
    const key = historyKey(nextSession);
    if (key === sessionKeyRef.current) return;
    sessionKeyRef.current = key;
    const rows = JSON.parse((await AsyncStorage.getItem(key)) || "[]");
    seenRef.current = new Set(rows.map((row) => row.id));
  }, []);

  const rememberSeen = useCallback(async (nextSession, id) => {
    if (!nextSession || !id || seenRef.current.has(id)) return;
    seenRef.current.add(id);
    const key = historyKey(nextSession);
    const rows = JSON.parse((await AsyncStorage.getItem(key)) || "[]");
    const nextRows = [{ id, ts: Date.now() }, ...rows.filter((row) => row.id !== id)].slice(0, HISTORY_LIMIT);
    await AsyncStorage.setItem(key, JSON.stringify(nextRows));
  }, []);

  const refreshSession = useCallback(async () => {
    const nextSession = await getMobileNotificationSession();
    setSession(nextSession);
    setDisabled(false);
    await loadSeen(nextSession);
    if (!nextSession) {
      setUnreadCount(0);
    }
    return nextSession;
  }, [loadSeen]);

  const dismissPopup = useCallback(async (popup, shouldOpen = false) => {
    setPopups((items) => items.filter((item) => item.id !== popup.id));
    if (popup.notificationId && session) {
      markRead(session, popup.notificationId).catch((error) => {
        if (error.sessionExpired) stopForSession();
      });
    }
    if (shouldOpen && popup.linkUrl && session) {
      await openNotificationTarget(popup.linkUrl, session.role);
    }
  }, [session, stopForSession]);

  const showNotificationPopup = useCallback(async (nextSession, notification) => {
    if (!notification?.id || seenRef.current.has(notification.id)) return;
    await rememberSeen(nextSession, notification.id);
    const tone = notificationTone(notification);
    const sticky = notification.priority === "high" || notification.priority === "urgent" || tone === "warning" || tone === "error";
    const popup = {
      id: `notification:${notification.id}`,
      notificationId: notification.id,
      title: notification.title || "Notification",
      message: notification.message || "",
      time: notification.created_at ? relativeTime(notification.created_at) : "",
      linkUrl: notification.link_url || "",
      tone,
      sticky
    };
    setPopups((items) => [popup, ...items.filter((item) => item.id !== popup.id)].slice(0, 3));
    if (!sticky) {
      setTimeout(() => dismissPopup(popup), 8000);
    }
  }, [dismissPopup, rememberSeen]);

  const refreshNotifications = useCallback(async () => {
    if (disabled || appStateRef.current !== "active") return;
    const nextSession = session || await refreshSession();
    if (!nextSession) return;
    try {
      const [countResult, notifications] = await Promise.all([
        getUnreadCount(nextSession),
        getUnreadNotifications(nextSession, 6)
      ]);
      setUnreadCount(Number(countResult.count || 0));
      for (const notification of notifications.items || []) {
        if (!notification.is_read) await showNotificationPopup(nextSession, notification);
      }
    } catch (error) {
      if (error.sessionExpired) stopForSession();
      else if (__DEV__) console.log("Notification polling paused for this cycle:", error.message);
    }
  }, [disabled, refreshSession, session, showNotificationPopup, stopForSession]);

  useEffect(() => {
    refreshSession().then((nextSession) => {
      if (nextSession) refreshNotifications();
    }).catch(() => {});
  }, []);

  useEffect(() => {
    if (!session || disabled) return undefined;
    if (intervalRef.current) clearInterval(intervalRef.current);
    intervalRef.current = setInterval(refreshNotifications, POLL_MS);
    return () => {
      if (intervalRef.current) clearInterval(intervalRef.current);
      intervalRef.current = null;
    };
  }, [disabled, refreshNotifications, session]);

  useEffect(() => {
    const subscription = AppState.addEventListener("change", (state) => {
      appStateRef.current = state;
      if (state === "active") refreshNotifications();
    });
    return () => subscription.remove();
  }, [refreshNotifications]);

  const value = useMemo(() => ({
    session,
    unreadCount,
    disabled,
    refreshSession,
    refreshNotifications,
    stopForSession,
    openNotifications: () => router.push("/notifications")
  }), [disabled, refreshNotifications, refreshSession, router, session, stopForSession, unreadCount]);

  return (
    <NotificationContext.Provider value={value}>
      {children}
      <View pointerEvents="box-none" style={[styles.popupStack, { top: Math.max(insets.top + 8, 18) }]}>
        {popups.map((popup) => (
          <View key={popup.id} style={[styles.popup, styles[popup.tone] || styles.info]}>
            <View style={styles.popupBody}>
              <Text style={styles.popupTitle}>{popup.title}</Text>
              {popup.message ? <Text style={styles.popupMessage}>{popup.message}</Text> : null}
              {popup.time ? <Text style={styles.popupTime}>{popup.time}</Text> : null}
              <View style={styles.popupActions}>
                {popup.linkUrl ? <Pressable style={styles.actionButton} onPress={() => dismissPopup(popup, true)}><Text style={styles.actionText}>Open</Text></Pressable> : null}
                {popup.actions?.map((action) => (
                  <Pressable key={action.label} style={styles.actionButton} onPress={() => openNotificationTarget(action.href, session?.role).finally(() => dismissPopup(popup))}>
                    <Text style={styles.actionText}>{action.label}</Text>
                  </Pressable>
                ))}
              </View>
            </View>
            <Pressable accessibilityLabel="Dismiss notification" hitSlop={10} onPress={() => dismissPopup(popup)}>
              <Text style={styles.close}>x</Text>
            </Pressable>
          </View>
        ))}
      </View>
    </NotificationContext.Provider>
  );
}

export function useNotificationContext() {
  const context = useContext(NotificationContext);
  if (!context) throw new Error("useNotificationContext must be used inside NotificationProvider");
  return context;
}

const styles = StyleSheet.create({
  popupStack: {
    position: "absolute",
    left: 12,
    right: 12,
    zIndex: 50,
    gap: 10
  },
  popup: {
    flexDirection: "row",
    justifyContent: "space-between",
    gap: 10,
    padding: 14,
    borderRadius: 16,
    borderWidth: 1,
    backgroundColor: colors.paper,
    ...shadow
  },
  popupBody: {
    flex: 1,
    gap: 5
  },
  popupTitle: {
    color: colors.ink,
    fontWeight: "900",
    fontSize: 15
  },
  popupMessage: {
    color: colors.muted,
    lineHeight: 19
  },
  popupTime: {
    color: colors.greenDark,
    fontSize: 12,
    fontWeight: "800"
  },
  popupActions: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    marginTop: 5
  },
  actionButton: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: colors.greenDark
  },
  actionText: {
    color: colors.white,
    fontWeight: "900",
    fontSize: 12
  },
  close: {
    color: colors.muted,
    fontWeight: "900",
    fontSize: 18
  },
  info: {
    borderColor: colors.line
  },
  success: {
    borderColor: colors.green,
    backgroundColor: "#f2fbf5"
  },
  warning: {
    borderColor: colors.gold,
    backgroundColor: colors.goldSoft
  },
  error: {
    borderColor: colors.red,
    backgroundColor: colors.redSoft
  }
});
