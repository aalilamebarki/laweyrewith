import React, { useState, useRef, useCallback, useMemo } from "react";
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  Dimensions,
  PanResponder,
  Image,
  Platform,
  ActivityIndicator,
  Alert,
} from "react-native";
import * as ImageManipulator from "expo-image-manipulator";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { router, useLocalSearchParams } from "expo-router";
import { useColors } from "@/hooks/useColors";
import { setCropResult } from "@/lib/cropStore";
import { scaleServerCorners, type Point4 } from "@/lib/scanUtils";
import type { FilterMode } from "@/components/FilterBar";

const { width: SCREEN_W, height: SCREEN_H } = Dimensions.get("window");
const HANDLE_SIZE = 30;
const HALF = HANDLE_SIZE / 2;

interface Point { x: number; y: number }

function clamp(v: number, min: number, max: number) {
  return Math.min(max, Math.max(min, v));
}

function defaultCorners(w: number, h: number): [Point, Point, Point, Point] {
  const m = 28;
  return [
    { x: m, y: m },
    { x: w - m, y: m },
    { x: w - m, y: h - m },
    { x: m, y: h - m },
  ];
}

export default function CropScreen() {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{
    uri: string;
    originalUri: string;
    filter: string;
    imgW: string;
    imgH: string;
    /** JSON string of Point4 in original image coords — from server auto-detection */
    detectedCorners?: string;
    /** Confidence score 0-1 for the auto-detected corners */
    cornerConfidence?: string;
  }>();

  const filter = (params.filter || "magic") as FilterMode;
  const topPad = Platform.OS === "web" ? 67 : insets.top;
  const bottomPad = Platform.OS === "web" ? 24 : insets.bottom;
  const HEADER_H = 72 + topPad;
  const FOOTER_H = 72 + bottomPad;
  const HINT_H = 40;

  const availH = SCREEN_H - HEADER_H - FOOTER_H - HINT_H;
  const imgW = parseFloat(params.imgW || "1") || 1;
  const imgH = parseFloat(params.imgH || "1") || 1;

  const displayW = SCREEN_W;
  const displayH = Math.min(availH, (imgH / imgW) * SCREEN_W);

  // Initialize corners: prefer server auto-detected, fall back to default
  const initialCorners = useMemo<[Point, Point, Point, Point]>(() => {
    if (params.detectedCorners) {
      try {
        const serverCorners = JSON.parse(params.detectedCorners) as Point4;
        const confidence = parseFloat(params.cornerConfidence || "0");
        if (confidence >= 0.4 && serverCorners.length === 4) {
          return scaleServerCorners(serverCorners, imgW, imgH, displayW, displayH);
        }
      } catch {}
    }
    return defaultCorners(displayW, displayH);
  }, [params.detectedCorners, params.cornerConfidence, imgW, imgH, displayW, displayH]);

  const [processing, setProcessing] = useState(false);
  const [corners, setCorners] = useState<[Point, Point, Point, Point]>(initialCorners);
  const [activeHandle, setActiveHandle] = useState<number | null>(null);
  const cornersRef = useRef(corners);
  cornersRef.current = corners;

  const makePanResponder = useCallback(
    (idx: 0 | 1 | 2 | 3) =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderGrant: () => setActiveHandle(idx),
        onPanResponderRelease: () => setActiveHandle(null),
        onPanResponderTerminate: () => setActiveHandle(null),
        onPanResponderMove: (_, gs) => {
          setCorners(prev => {
            const next = [...prev] as [Point, Point, Point, Point];
            next[idx] = {
              x: clamp(prev[idx].x + gs.dx, 0, displayW),
              y: clamp(prev[idx].y + gs.dy, 0, displayH),
            };
            return next;
          });
        },
      }),
    [displayW, displayH]
  );

  const pan0 = useRef(makePanResponder(0)).current;
  const pan1 = useRef(makePanResponder(1)).current;
  const pan2 = useRef(makePanResponder(2)).current;
  const pan3 = useRef(makePanResponder(3)).current;
  const pans = [pan0, pan1, pan2, pan3];

  const lines = useMemo(() => {
    const [tl, tr, br, bl] = corners;
    return [
      { x1: tl.x, y1: tl.y, x2: tr.x, y2: tr.y },
      { x1: tr.x, y1: tr.y, x2: br.x, y2: br.y },
      { x1: br.x, y1: br.y, x2: bl.x, y2: bl.y },
      { x1: bl.x, y1: bl.y, x2: tl.x, y2: tl.y },
    ];
  }, [corners]);

  const handleConfirm = useCallback(async () => {
    setProcessing(true);
    try {
      const [tl, tr, br, bl] = cornersRef.current;
      const minX = Math.min(tl.x, tr.x, br.x, bl.x);
      const minY = Math.min(tl.y, tr.y, br.y, bl.y);
      const maxX = Math.max(tl.x, tr.x, br.x, bl.x);
      const maxY = Math.max(tl.y, tr.y, br.y, bl.y);

      const scaleX = imgW / displayW;
      const scaleY = imgH / displayH;

      const cropX = Math.max(0, Math.round(minX * scaleX));
      const cropY = Math.max(0, Math.round(minY * scaleY));
      const cropW = Math.min(Math.round((maxX - minX) * scaleX), imgW - cropX);
      const cropH = Math.min(Math.round((maxY - minY) * scaleY), imgH - cropY);

      let uri = params.originalUri;
      if (cropW > 20 && cropH > 20) {
        const cropped = await ImageManipulator.manipulateAsync(
          uri,
          [{ crop: { originX: cropX, originY: cropY, width: cropW, height: cropH } }],
          { compress: 0.97, format: ImageManipulator.SaveFormat.JPEG }
        );
        uri = cropped.uri;
      }

      const enhanced = await ImageManipulator.manipulateAsync(
        uri,
        [{ resize: { width: Math.min(2000, cropW > 20 ? cropW : imgW) } }],
        { compress: 0.96, format: ImageManipulator.SaveFormat.JPEG }
      );

      setCropResult({
        uri: enhanced.uri,
        originalUri: params.originalUri,
        filter,
        detectedCorners: null, // corners already applied
      });
      router.back();
    } catch (err: any) {
      Alert.alert("خطأ", "فشل الاقتصاص: " + err.message);
    } finally {
      setProcessing(false);
    }
  }, [params.originalUri, filter, imgW, imgH, displayW, displayH]);

  const handleSkip = useCallback(() => {
    setCropResult({ uri: params.uri, originalUri: params.originalUri, filter, detectedCorners: null });
    router.back();
  }, [params.uri, params.originalUri, filter]);

  const resetCorners = useCallback(() => {
    setCorners(defaultCorners(displayW, displayH));
  }, [displayW, displayH]);

  return (
    <View style={[styles.container, { backgroundColor: c.background }]}>
      {/* Header */}
      <View style={[styles.header, { paddingTop: topPad + 8, backgroundColor: c.surface, borderBottomColor: c.border }]}>
        <TouchableOpacity onPress={handleSkip} style={styles.headerIconBtn}>
          <Ionicons name="arrow-forward" size={20} color={c.textSecondary} />
        </TouchableOpacity>
        <View style={styles.headerCenter}>
          <Text style={[styles.headerTitle, { color: c.textPrimary }]}>ضبط الحواف</Text>
          <Text style={[styles.headerSub, { color: c.textMuted }]}>اسحب الزوايا لتحديد حدود الوثيقة</Text>
        </View>
        <TouchableOpacity style={[styles.skipBtn, { borderColor: c.border }]} onPress={handleSkip}>
          <Text style={[styles.skipText, { color: c.textMuted }]}>تخطي</Text>
        </TouchableOpacity>
      </View>

      {/* Image + handles */}
      <View style={[styles.imageContainer, { width: displayW, height: displayH }]}>
        <Image
          source={{ uri: params.uri }}
          style={{ width: displayW, height: displayH }}
          resizeMode="stretch"
        />

        {/* Dark overlay OUTSIDE the crop quad */}
        <View style={StyleSheet.absoluteFillObject} pointerEvents="box-none">
          {/* Grid lines inside the crop region */}
          {[0.33, 0.67].map(frac => {
            const [tl, tr, br, bl] = corners;
            // Vertical grid line
            const x1v = tl.x + (tr.x - tl.x) * frac;
            const y1v = tl.y + (tr.y - tl.y) * frac;
            const x2v = bl.x + (br.x - bl.x) * frac;
            const y2v = bl.y + (br.y - bl.y) * frac;
            const dxv = x2v - x1v, dyv = y2v - y1v;
            const lenV = Math.sqrt(dxv * dxv + dyv * dyv);
            const angV = Math.atan2(dyv, dxv) * (180 / Math.PI);

            // Horizontal grid line
            const x1h = tl.x + (bl.x - tl.x) * frac;
            const y1h = tl.y + (bl.y - tl.y) * frac;
            const x2h = tr.x + (br.x - tr.x) * frac;
            const y2h = tr.y + (br.y - tr.y) * frac;
            const dxh = x2h - x1h, dyh = y2h - y1h;
            const lenH = Math.sqrt(dxh * dxh + dyh * dyh);
            const angH = Math.atan2(dyh, dxh) * (180 / Math.PI);

            return (
              <>
                <View key={`v${frac}`} pointerEvents="none" style={[styles.gridLine, { width: lenV, left: x1v, top: y1v, transform: [{ rotate: `${angV}deg` }] }]} />
                <View key={`h${frac}`} pointerEvents="none" style={[styles.gridLine, { width: lenH, left: x1h, top: y1h, transform: [{ rotate: `${angH}deg` }] }]} />
              </>
            );
          })}

          {/* Border lines */}
          {lines.map((ln, i) => {
            const dx = ln.x2 - ln.x1;
            const dy = ln.y2 - ln.y1;
            const length = Math.sqrt(dx * dx + dy * dy);
            const angle = Math.atan2(dy, dx) * (180 / Math.PI);
            return (
              <View
                key={i}
                pointerEvents="none"
                style={[styles.line, {
                  width: length,
                  left: ln.x1,
                  top: ln.y1,
                  transform: [{ rotate: `${angle}deg` }],
                }]}
              />
            );
          })}

          {/* Semi-transparent overlay outside crop zone */}
          <View
            pointerEvents="none"
            style={[StyleSheet.absoluteFillObject, styles.polygonTint]}
          />

          {/* Corner handles */}
          {corners.map((pt, idx) => (
            <View
              key={idx}
              {...pans[idx].panHandlers}
              style={[styles.handle, {
                left: pt.x - HALF,
                top: pt.y - HALF,
                backgroundColor: activeHandle === idx ? "rgba(255,255,255,0.95)" : c.white,
                borderColor: activeHandle === idx ? "#00d4ff" : c.black,
                shadowColor: activeHandle === idx ? "#00d4ff" : "#000",
                transform: [{ scale: activeHandle === idx ? 1.3 : 1 }],
              }]}
            >
              <View style={[styles.handleDot, { backgroundColor: activeHandle === idx ? "#00d4ff" : c.black }]} />
            </View>
          ))}

          {/* Active handle magnifier label */}
          {activeHandle !== null && (
            <View
              pointerEvents="none"
              style={[
                styles.magnifierLabel,
                {
                  left: corners[activeHandle].x - 30,
                  top: Math.max(0, corners[activeHandle].y - 48),
                  backgroundColor: "rgba(0,212,255,0.92)",
                },
              ]}
            >
              <Text style={styles.magnifierText}>
                {["↖ أعلى يسار", "↗ أعلى يمين", "↘ أسفل يمين", "↙ أسفل يسار"][activeHandle]}
              </Text>
            </View>
          )}
        </View>
      </View>

      {/* Hint bar */}
      <View style={[styles.hintBar, { backgroundColor: c.surface, borderTopColor: c.border }]}>
        <Ionicons name="hand-left-outline" size={14} color={c.textMuted} />
        <Text style={[styles.hintText, { color: c.textMuted }]}>
          اسحب النقاط البيضاء لتطابق حواف الوثيقة بدقة
        </Text>
      </View>

      {/* Footer */}
      <View style={[styles.footer, { paddingBottom: bottomPad + 12, backgroundColor: c.surface, borderTopColor: c.border }]}>
        <TouchableOpacity style={[styles.secondaryBtn, { borderColor: c.border }]} onPress={resetCorners}>
          <Ionicons name="refresh-outline" size={18} color={c.textSecondary} />
          <Text style={[styles.secondaryBtnText, { color: c.textSecondary }]}>إعادة ضبط</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.primaryBtn, { backgroundColor: c.white, opacity: processing ? 0.65 : 1 }]}
          onPress={handleConfirm}
          disabled={processing}
          activeOpacity={0.85}
        >
          {processing ? (
            <ActivityIndicator color={c.black} size="small" />
          ) : (
            <>
              <Ionicons name="scan" size={18} color={c.black} />
              <Text style={[styles.primaryBtnText, { color: c.black }]}>اقتصاص وتحسين</Text>
            </>
          )}
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },

  header: {
    flexDirection: "row-reverse",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingBottom: 12,
    borderBottomWidth: 1,
  },
  headerIconBtn: { width: 36, height: 36, alignItems: "center", justifyContent: "center" },
  headerCenter: { flex: 1, alignItems: "center" },
  headerTitle: { fontSize: 15, fontWeight: "700" },
  headerSub: { fontSize: 11, marginTop: 1 },
  skipBtn: { borderRadius: 8, borderWidth: 1, paddingHorizontal: 12, paddingVertical: 6 },
  skipText: { fontSize: 12, fontWeight: "600" },

  imageContainer: { position: "relative", overflow: "hidden", alignSelf: "center" },

  polygonTint: {
    backgroundColor: "rgba(0,0,0,0.15)",
  },

  line: {
    position: "absolute",
    height: 2,
    backgroundColor: "rgba(255,255,255,0.85)",
    transformOrigin: "left center",
  },

  handle: {
    position: "absolute",
    width: HANDLE_SIZE,
    height: HANDLE_SIZE,
    borderRadius: HANDLE_SIZE / 2,
    borderWidth: 2,
    alignItems: "center",
    justifyContent: "center",
    shadowOpacity: 0.5,
    shadowRadius: 5,
    shadowOffset: { width: 0, height: 2 },
    elevation: 8,
  },
  handleDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },

  gridLine: {
    position: "absolute",
    height: 1,
    backgroundColor: "rgba(255,255,255,0.3)",
    transformOrigin: "left center",
  },

  magnifierLabel: {
    position: "absolute",
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
    minWidth: 60,
  },
  magnifierText: {
    fontSize: 11,
    color: "#fff",
    fontWeight: "700",
    textAlign: "center",
  },

  hintBar: {
    flexDirection: "row-reverse",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderTopWidth: 1,
  },
  hintText: { fontSize: 12, flex: 1, textAlign: "right" },

  footer: {
    flexDirection: "row-reverse",
    gap: 12,
    paddingHorizontal: 16,
    paddingTop: 14,
    borderTopWidth: 1,
  },
  secondaryBtn: {
    flexDirection: "row-reverse",
    alignItems: "center",
    gap: 6,
    borderRadius: 10,
    borderWidth: 1,
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  secondaryBtnText: { fontSize: 13, fontWeight: "600" },
  primaryBtn: {
    flex: 1,
    flexDirection: "row-reverse",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    borderRadius: 10,
    height: 52,
  },
  primaryBtnText: { fontSize: 15, fontWeight: "700" },
});
