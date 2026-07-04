import { useEffect, useRef, useState } from "react";
import { FlatList, Image, Modal, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { colors } from "../services/theme";

export function ImagePreview({ visible, images = [], initialIndex = 0, title = "Product images", onClose }) {
  const listRef = useRef(null);
  const { width, height } = useWindowDimensions();
  const [index, setIndex] = useState(initialIndex);
  const [zoom, setZoom] = useState(1);
  const safeInitialIndex = Math.min(Math.max(initialIndex, 0), Math.max(images.length - 1, 0));

  useEffect(() => {
    if (!visible) return;
    setIndex(safeInitialIndex);
    setZoom(1);
    requestAnimationFrame(() => {
      if (images.length) listRef.current?.scrollToIndex?.({ index: safeInitialIndex, animated: false });
    });
  }, [visible, safeInitialIndex, images.length]);

  const data = images.length ? images : [];

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.topBar}>
          <Text style={styles.title} numberOfLines={1}>{title}</Text>
          <Pressable style={styles.closeButton} onPress={onClose}>
            <Text style={styles.closeText}>Close</Text>
          </Pressable>
        </View>

        {data.length ? (
          <FlatList
            ref={listRef}
            horizontal
            pagingEnabled
            data={data}
            keyExtractor={(item) => String(item.id || item.url)}
            showsHorizontalScrollIndicator={false}
            getItemLayout={(_, itemIndex) => ({ length: width, offset: width * itemIndex, index: itemIndex })}
            onMomentumScrollEnd={(event) => {
              const nextIndex = Math.round(event.nativeEvent.contentOffset.x / width);
              setIndex(nextIndex);
              setZoom(1);
            }}
            renderItem={({ item }) => (
              <PreviewSlide item={item} width={width} height={height} zoom={zoom} />
            )}
          />
        ) : (
          <View style={styles.empty}>
            <Text style={styles.emptyText}>Image is not available.</Text>
          </View>
        )}

        <View style={styles.bottomBar}>
          <Pressable style={styles.zoomButton} onPress={() => setZoom((value) => Math.max(1, Number((value - 0.25).toFixed(2))))}>
            <Text style={styles.zoomText}>-</Text>
          </Pressable>
          <Text style={styles.counter}>{data.length ? `${index + 1} / ${data.length}` : "0 / 0"}</Text>
          <Pressable style={styles.zoomButton} onPress={() => setZoom((value) => Math.min(3, Number((value + 0.25).toFixed(2))))}>
            <Text style={styles.zoomText}>+</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(10, 12, 10, 0.96)"
  },
  topBar: {
    position: "absolute",
    top: 42,
    left: 16,
    right: 16,
    zIndex: 10,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12
  },
  title: {
    flex: 1,
    color: "#fff",
    fontWeight: "900"
  },
  closeButton: {
    minHeight: 40,
    paddingHorizontal: 14,
    borderRadius: 999,
    backgroundColor: colors.green
  },
  closeText: {
    color: "#fff",
    fontWeight: "900",
    lineHeight: 40
  },
  slide: {
    alignItems: "center",
    justifyContent: "center"
  },
  zoomContent: {
    flexGrow: 1,
    alignItems: "center",
    justifyContent: "center"
  },
  image: {
    backgroundColor: "transparent"
  },
  previewFallback: {
    width: "86%",
    minHeight: 220,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(255, 255, 255, 0.1)",
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.22)"
  },
  empty: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: 24
  },
  emptyText: {
    color: "#fff",
    fontWeight: "900"
  },
  bottomBar: {
    position: "absolute",
    left: 16,
    right: 16,
    bottom: 34,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 18
  },
  zoomButton: {
    width: 46,
    height: 46,
    borderRadius: 23,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.gold
  },
  zoomText: {
    color: colors.ink,
    fontSize: 24,
    fontWeight: "900"
  },
  counter: {
    color: "#fff",
    fontWeight: "900"
  }
});

function PreviewSlide({ item, width, height, zoom }) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [item.url]);

  return (
    <View style={[styles.slide, { width, height }]}>
      {failed ? (
        <View style={styles.previewFallback}>
          <Text style={styles.emptyText}>Image could not be loaded.</Text>
        </View>
      ) : (
        <ScrollView
          maximumZoomScale={4}
          minimumZoomScale={1}
          centerContent
          contentContainerStyle={styles.zoomContent}
          showsVerticalScrollIndicator={false}
          showsHorizontalScrollIndicator={false}
        >
          <Image
            source={{ uri: item.url }}
            style={[styles.image, { width: width * 0.94, height: height * 0.68, transform: [{ scale: zoom }] }]}
            resizeMode="contain"
            onError={() => setFailed(true)}
          />
        </ScrollView>
      )}
    </View>
  );
}
