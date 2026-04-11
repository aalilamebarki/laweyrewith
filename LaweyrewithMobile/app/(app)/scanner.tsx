import React, { useState, useRef, useCallback } from "react";
import {
  View, Text, TouchableOpacity, StyleSheet, Platform,
  Alert, Image, ScrollView, ActivityIndicator, Modal, FlatList,
  Linking,
} from "react-native";
import { CameraView, useCameraPermissions } from "expo-camera";
import * as ImageManipulator from "expo-image-manipulator";
import * as ImagePicker from "expo-image-picker";
import * as DocumentPicker from "expo-document-picker";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { router, useLocalSearchParams } from "expo-router";
import { useFocusEffect } from "@react-navigation/native";
import { useQuery } from "@tanstack/react-query";
import { useColors } from "@/hooks/useColors";
import { apiRequest, getToken, getServerUrl } from "@/lib/api";
import FilterBar, { FilterMode } from "@/components/FilterBar";
import { consumeCropResult } from "@/lib/cropStore";

interface CapturedPage {
  uri: string;
  originalUri: string;
  filter: FilterMode;
}

interface Case {
  id: string;
  title: string;
  case_number?: string;
  status: string;
}

async function applyFilter(uri: string, mode: FilterMode): Promise<string> {
  if (mode === "original") return uri;
  const width = mode === "shadow" ? 2200 : mode === "magic" ? 2000 : 1800;
  const compress = mode === "shadow" ? 0.98 : mode === "magic" ? 0.95 : 0.93;
  const result = await ImageManipulator.manipulateAsync(
    uri,
    [{ resize: { width } }],
    { compress, format: ImageManipulator.SaveFormat.JPEG }
  );
  return result.uri;
}

async function uploadPdfDirectly(
  fileUri: string, caseId: string, fileName: string
): Promise<void> {
  const [token, serverUrl] = await Promise.all([getToken(), getServerUrl()]);
  if (!serverUrl) throw new Error("لم يتم إعداد عنوان الخادم");
  const formData = new FormData();
  formData.append("file", { uri: fileUri, type: "application/pdf", name: fileName } as any);
  formData.append("case_id", caseId);
  formData.append("title", fileName.replace(/\.pdf$/i, "") || "مستند مستورد");
  const headers: Record<string, string> = {};
  if (token) headers["Authorization"] = `Bearer ${token}`;
  const res = await fetch(`${serverUrl}/api/mobile/upload-document`, {
    method: "POST", body: formData, headers,
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error((data as any)?.error || `خطأ ${res.status}`);
  }
}

export default function ScannerScreen() {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ case_id?: string; case_title?: string }>();
  const [permission, requestPermission] = useCameraPermissions();
  const cameraRef = useRef<CameraView>(null);

  const [pages, setPages] = useState<CapturedPage[]>([]);
  const [filter, setFilter] = useState<FilterMode>("magic");
  const [capturing, setCapturing] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [nativeScanning, setNativeScanning] = useState(false);
  const [showCasePicker, setShowCasePicker] = useState(false);
  const [selectedCase, setSelectedCase] = useState<{ id: string; title: string } | null>(
    params.case_id ? { id: params.case_id, title: params.case_title || "" } : null
  );
  const [uploadingPdf, setUploadingPdf] = useState(false);

  const topPad = Platform.OS === "web" ? 67 : insets.top;

  const { data: casesData } = useQuery({
    queryKey: ["/api/mobile/cases"],
    queryFn: () => apiRequest<{ cases: Case[] }>("/api/mobile/cases"),
    select: (d) => d.cases,
  });

  /* Consume crop result when returning from crop screen */
  useFocusEffect(
    useCallback(() => {
      const result = consumeCropResult();
      if (result) {
        setPages(prev => [...prev, {
          uri: result.uri,
          originalUri: result.originalUri,
          filter: result.filter as FilterMode,
        }]);
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      }
    }, [])
  );

  /* ── Native Document Scanner (Real-time edge detection + auto perspective correction) ── */
  const handleNativeScan = useCallback(async () => {
    if (Platform.OS === "web") {
      Alert.alert("تنبيه", "المسح الذكي متاح على الأجهزة المحمولة فقط");
      return;
    }
    setNativeScanning(true);
    try {
      const { default: DocumentScanner } = await import("react-native-document-scanner-plugin") as any;
      const { scannedImages, status } = await DocumentScanner.scanDocument({
        maxNumDocuments: 50,
        croppedImageQuality: 100,
      });

      if (status === "cancel" || !scannedImages?.length) return;

      setProcessing(true);
      await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);

      const newPages: CapturedPage[] = await Promise.all(
        scannedImages.map(async (uri: string) => {
          const processedUri = await applyFilter(uri, filter);
          return { uri: processedUri, originalUri: uri, filter };
        })
      );

      setPages(prev => [...prev, ...newPages]);
      await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch (err: any) {
      if (!err.message?.includes("cancel")) {
        Alert.alert("خطأ", "فشل تشغيل الماسح: " + err.message);
      }
    } finally {
      setNativeScanning(false);
      setProcessing(false);
    }
  }, [filter]);

  /* ── Manual Camera Capture (fallback with crop screen) ── */
  const capturePhoto = useCallback(async () => {
    if (!cameraRef.current || capturing) return;
    setCapturing(true);
    try {
      await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
      const photo = await cameraRef.current.takePictureAsync({ quality: 0.95, skipProcessing: false });
      if (!photo) return;

      setProcessing(true);
      const processedUri = await applyFilter(photo.uri, filter);
      setProcessing(false);
      setCapturing(false);

      router.push({
        pathname: "/(app)/crop",
        params: {
          uri: processedUri,
          originalUri: photo.uri,
          filter,
          imgW: String(photo.width || 1080),
          imgH: String(photo.height || 1440),
        },
      });
    } catch (err: any) {
      Alert.alert("خطأ", "فشل التقاط الصورة: " + err.message);
      setCapturing(false);
      setProcessing(false);
    }
  }, [capturing, filter]);

  const pickFromGallery = useCallback(async () => {
    const { granted } = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!granted) { Alert.alert("تنبيه", "لم يتم منح إذن الوصول للصور"); return; }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      allowsMultipleSelection: true,
      quality: 0.95,
    });
    if (result.canceled || result.assets.length === 0) return;
    setProcessing(true);
    try {
      const newPages: CapturedPage[] = await Promise.all(
        result.assets.map(async (asset) => {
          const processedUri = await applyFilter(asset.uri, filter);
          return { uri: processedUri, originalUri: asset.uri, filter };
        })
      );
      setPages(prev => [...prev, ...newPages]);
    } finally {
      setProcessing(false);
    }
  }, [filter]);

  const pickPdfDocument = useCallback(async () => {
    if (!selectedCase) {
      Alert.alert("تنبيه", "يرجى تحديد الملف القضائي أولاً", [
        { text: "تحديد ملف", onPress: () => setShowCasePicker(true) },
        { text: "إلغاء", style: "cancel" },
      ]);
      return;
    }
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: "application/pdf",
        copyToCacheDirectory: true,
        multiple: false,
      });
      if (result.canceled || !result.assets?.length) return;
      const asset = result.assets[0];
      Alert.alert("رفع مباشر", `رفع "${asset.name}" للملف القضائي؟`, [
        { text: "إلغاء", style: "cancel" },
        {
          text: "رفع",
          onPress: async () => {
            setUploadingPdf(true);
            try {
              await uploadPdfDirectly(asset.uri, selectedCase.id, asset.name || "document.pdf");
              await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
              Alert.alert("تم", "تم رفع ملف PDF بنجاح", [{ text: "حسناً", onPress: () => router.back() }]);
            } catch (err: any) {
              Alert.alert("خطأ في الرفع", err.message);
            } finally {
              setUploadingPdf(false);
            }
          },
        },
      ]);
    } catch (err: any) {
      Alert.alert("خطأ", "فشل اختيار الملف: " + err.message);
    }
  }, [selectedCase]);

  const removePage = useCallback((idx: number) => {
    Alert.alert("حذف الصفحة", "هل تريد حذف هذه الصفحة؟", [
      { text: "إلغاء", style: "cancel" },
      { text: "حذف", style: "destructive", onPress: () => setPages(p => p.filter((_, i) => i !== idx)) },
    ]);
  }, []);

  const movePage = useCallback((from: number, to: number) => {
    setPages(prev => {
      const arr = [...prev];
      const [item] = arr.splice(from, 1);
      arr.splice(to, 0, item);
      return arr;
    });
  }, []);

  const goToReview = useCallback(() => {
    if (pages.length === 0) { Alert.alert("تنبيه", "يرجى مسح صفحة واحدة على الأقل"); return; }
    if (!selectedCase) {
      Alert.alert("تنبيه", "يرجى تحديد الملف القضائي أولاً", [
        { text: "تحديد ملف", onPress: () => setShowCasePicker(true) },
        { text: "إلغاء", style: "cancel" },
      ]);
      return;
    }
    router.push({
      pathname: "/(app)/review",
      params: {
        case_id: selectedCase.id,
        case_title: selectedCase.title,
        pages: JSON.stringify(pages.map(p => p.uri)),
      },
    });
  }, [pages, selectedCase]);

  if (!permission) {
    return <View style={[styles.center, { backgroundColor: c.background }]}><ActivityIndicator color={c.primary} /></View>;
  }

  if (!permission.granted) {
    const handlePermission = async () => {
      if (permission.canAskAgain) {
        await requestPermission();
      } else {
        Linking.openSettings();
      }
    };

    return (
      <View style={[styles.center, { backgroundColor: c.background, padding: 32 }]}>
        <View style={[styles.iconCircle, { borderColor: c.border }]}>
          <Ionicons name="camera-outline" size={36} color={c.textMuted} />
        </View>
        <Text style={[styles.permTitle, { color: c.textPrimary }]}>مطلوب إذن الكاميرا</Text>
        <Text style={[styles.permDesc, { color: c.textSecondary }]}>
          لمسح المستندات القانونية ضوئياً يجب منح إذن الكاميرا
        </Text>
        <TouchableOpacity style={[styles.permBtn, { backgroundColor: c.white }]} onPress={handlePermission}>
          <Ionicons name={permission.canAskAgain ? "camera" : "settings-outline"} size={18} color="#000" />
          <Text style={[styles.permBtnText, { color: c.black }]}>
            {permission.canAskAgain ? "منح الإذن" : "فتح الإعدادات"}
          </Text>
        </TouchableOpacity>
        {!permission.canAskAgain && (
          <Text style={[styles.permHint, { color: c.textMuted }]}>
            فعّل إذن الكاميرا من إعدادات التطبيق
          </Text>
        )}
      </View>
    );
  }

  const isLoading = capturing || processing || nativeScanning;

  return (
    <View style={[styles.container, { backgroundColor: c.background }]}>
      {/* Case Picker Modal */}
      <Modal visible={showCasePicker} animationType="slide" transparent onRequestClose={() => setShowCasePicker(false)}>
        <View style={styles.modalOverlay}>
          <View style={[styles.modalSheet, { backgroundColor: c.surface }]}>
            <View style={[styles.modalHandle, { backgroundColor: c.border }]} />
            <View style={[styles.modalHeader, { borderBottomColor: c.border }]}>
              <Text style={[styles.modalTitle, { color: c.textPrimary }]}>اختر الملف القضائي</Text>
              <TouchableOpacity onPress={() => setShowCasePicker(false)} style={[styles.modalClose, { backgroundColor: c.surfaceElevated }]}>
                <Ionicons name="close" size={18} color={c.textMuted} />
              </TouchableOpacity>
            </View>
            <FlatList
              data={casesData ?? []}
              keyExtractor={(item) => item.id}
              style={{ maxHeight: 440 }}
              renderItem={({ item }) => {
                const isSelected = selectedCase?.id === item.id;
                return (
                  <TouchableOpacity
                    style={[
                      styles.caseItem, { borderBottomColor: c.border },
                      isSelected && { backgroundColor: c.white + "08" },
                    ]}
                    onPress={() => { setSelectedCase({ id: item.id, title: item.title }); setShowCasePicker(false); }}
                  >
                    <View style={[styles.caseDot, { backgroundColor: isSelected ? c.white : c.border }]} />
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.caseTitle, { color: isSelected ? c.white : c.textPrimary }]} numberOfLines={1}>
                        {item.title}
                      </Text>
                      {item.case_number ? (
                        <Text style={[styles.caseSub, { color: c.textMuted }]}>{item.case_number}</Text>
                      ) : null}
                    </View>
                    {isSelected && <Ionicons name="checkmark" size={16} color={c.white} />}
                  </TouchableOpacity>
                );
              }}
              ListEmptyComponent={
                <View style={{ padding: 32, alignItems: "center" }}>
                  <Text style={{ color: c.textMuted }}>لا توجد ملفات</Text>
                </View>
              }
            />
          </View>
        </View>
      </Modal>

      {/* Camera View */}
      <View style={styles.cameraWrap}>
        {Platform.OS !== "web" ? (
          <CameraView ref={cameraRef} style={StyleSheet.absoluteFillObject} facing="back" />
        ) : (
          <View style={[StyleSheet.absoluteFillObject, { backgroundColor: "#0a0a0a", alignItems: "center", justifyContent: "center" }]}>
            <Ionicons name="camera-outline" size={56} color="#333" />
            <Text style={{ color: "#444", marginTop: 12, fontSize: 13 }}>الكاميرا متاحة على الجهاز المحمول</Text>
          </View>
        )}

        {/* Document frame */}
        <View style={StyleSheet.absoluteFillObject} pointerEvents="none">
          <View style={styles.overlayTop} />
          <View style={styles.overlayRow}>
            <View style={styles.overlaySide} />
            <View style={styles.frameArea}>
              <View style={[styles.corner, styles.cTL]} />
              <View style={[styles.corner, styles.cTR]} />
              <View style={[styles.corner, styles.cBL]} />
              <View style={[styles.corner, styles.cBR]} />
              <View style={styles.centerDot} />
            </View>
            <View style={styles.overlaySide} />
          </View>
          <View style={styles.overlayBottom} />
        </View>

        {/* Top bar */}
        <View style={[styles.topBar, { paddingTop: topPad + 8 }]}>
          <TouchableOpacity onPress={() => router.back()} style={styles.topIconBtn}>
            <Ionicons name="arrow-forward" size={20} color="#fff" />
          </TouchableOpacity>

          <TouchableOpacity
            style={[
              styles.caseSelector,
              {
                backgroundColor: selectedCase ? "rgba(255,255,255,0.2)" : "rgba(0,0,0,0.55)",
                borderColor: selectedCase ? "rgba(255,255,255,0.4)" : "rgba(255,255,255,0.12)",
              },
            ]}
            onPress={() => setShowCasePicker(true)}
          >
            <Ionicons name="briefcase-outline" size={12} color="rgba(255,255,255,0.85)" />
            <Text style={styles.caseSelectorText} numberOfLines={1}>
              {selectedCase ? selectedCase.title : "اختر الملف القضائي..."}
            </Text>
            <Ionicons name="chevron-down" size={12} color="rgba(255,255,255,0.5)" />
          </TouchableOpacity>

          {pages.length > 0 && (
            <TouchableOpacity
              style={[styles.pageCounter, { backgroundColor: "rgba(255,255,255,0.2)", borderColor: "rgba(255,255,255,0.3)" }]}
              onPress={goToReview}
            >
              <Text style={styles.pageCounterText}>{pages.length}</Text>
            </TouchableOpacity>
          )}
        </View>

        {/* Guide */}
        <View style={styles.guideWrap} pointerEvents="none">
          <Text style={styles.guideText}>
            {nativeScanning
              ? "جاري فتح الماسح الذكي..."
              : pages.length > 0
                ? `${pages.length} صفحة — اضغط ✓ للمراجعة`
                : "ضع المستند داخل الإطار"}
          </Text>
        </View>

        {/* Processing overlay */}
        {isLoading && (
          <View style={styles.processingOverlay}>
            <ActivityIndicator color="#fff" size="large" />
            <Text style={styles.processingText}>
              {nativeScanning
                ? "الماسح الذكي يعمل..."
                : capturing
                  ? "جاري الالتقاط..."
                  : "جاري معالجة الصور..."}
            </Text>
            {processing && pages.length === 0 && (
              <Text style={styles.processingSubText}>تطبيق الفلاتر وتحسين الجودة</Text>
            )}
          </View>
        )}
      </View>

      {/* Bottom panel */}
      <View style={[styles.bottomPanel, { backgroundColor: c.background, borderTopColor: c.border, paddingBottom: Platform.OS === "web" ? 24 : insets.bottom + 8 }]}>

        <FilterBar selected={filter} onSelect={setFilter} />

        {/* Page thumbnails */}
        {pages.length > 0 && (
          <ScrollView
            horizontal showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.thumbRow}
            style={{ marginHorizontal: 16, marginBottom: 4 }}
          >
            {pages.map((page, idx) => (
              <View key={idx} style={styles.thumbWrap}>
                <TouchableOpacity onLongPress={() => removePage(idx)} activeOpacity={0.85}>
                  <Image source={{ uri: page.uri }} style={[styles.thumb, { borderColor: c.border }]} />
                </TouchableOpacity>
                <View style={[styles.thumbBadge, { backgroundColor: c.white }]}>
                  <Text style={[styles.thumbBadgeText, { color: c.black }]}>{idx + 1}</Text>
                </View>
                {/* Reorder arrows */}
                <View style={styles.thumbArrows}>
                  {idx > 0 && (
                    <TouchableOpacity onPress={() => movePage(idx, idx - 1)} style={styles.thumbArrowBtn}>
                      <Ionicons name="chevron-back" size={10} color={c.textMuted} />
                    </TouchableOpacity>
                  )}
                  {idx < pages.length - 1 && (
                    <TouchableOpacity onPress={() => movePage(idx, idx + 1)} style={styles.thumbArrowBtn}>
                      <Ionicons name="chevron-forward" size={10} color={c.textMuted} />
                    </TouchableOpacity>
                  )}
                </View>
              </View>
            ))}
            <View style={[styles.thumbPlaceholder, { borderColor: c.border }]}>
              <Ionicons name="add" size={22} color={c.textMuted} />
            </View>
          </ScrollView>
        )}

        {/* Action row */}
        <View style={styles.actionRow}>
          {/* Left: Gallery */}
          <TouchableOpacity
            style={[styles.roundBtn, { borderColor: c.border, backgroundColor: c.surface }]}
            onPress={pickFromGallery}
          >
            <Ionicons name="images-outline" size={22} color={c.textSecondary} />
          </TouchableOpacity>

          {/* Center: Smart Scan (native) or Manual Capture (web) */}
          {Platform.OS !== "web" ? (
            <TouchableOpacity
              style={[styles.smartScanBtn, { borderColor: c.white, opacity: isLoading ? 0.5 : 1 }]}
              onPress={handleNativeScan}
              disabled={isLoading}
              activeOpacity={0.8}
            >
              <View style={styles.smartScanInner}>
                <Ionicons name="scan" size={28} color={c.black} />
              </View>
              <View style={[styles.smartScanBadge, { backgroundColor: c.black }]}>
                <Text style={[styles.smartScanBadgeText, { color: c.white }]}>AI</Text>
              </View>
            </TouchableOpacity>
          ) : (
            <TouchableOpacity
              style={[styles.captureBtn, { borderColor: c.white, opacity: isLoading ? 0.5 : 1 }]}
              onPress={capturePhoto}
              disabled={isLoading}
              activeOpacity={0.8}
            >
              <View style={[styles.captureBtnInner, { backgroundColor: c.white }]} />
            </TouchableOpacity>
          )}

          {/* Right: Done or PDF import */}
          {pages.length > 0 ? (
            <TouchableOpacity
              style={[styles.roundBtn, { borderColor: c.white, backgroundColor: c.white }]}
              onPress={goToReview}
            >
              <Ionicons name="checkmark" size={22} color={c.black} />
            </TouchableOpacity>
          ) : (
            <TouchableOpacity
              style={[styles.roundBtn, { borderColor: c.border, backgroundColor: c.surface }]}
              onPress={pickPdfDocument}
              disabled={uploadingPdf}
            >
              {uploadingPdf ? (
                <ActivityIndicator size="small" color={c.textSecondary} />
              ) : (
                <Ionicons name="document-outline" size={22} color={c.textSecondary} />
              )}
            </TouchableOpacity>
          )}
        </View>

        {/* Manual capture on native (secondary button) */}
        {Platform.OS !== "web" && (
          <TouchableOpacity
            style={[styles.manualCaptureBtn, { borderColor: c.border }]}
            onPress={capturePhoto}
            disabled={isLoading}
          >
            <Ionicons name="camera-outline" size={15} color={c.textMuted} />
            <Text style={[styles.manualCaptureText, { color: c.textMuted }]}>التقاط يدوي + ضبط الحواف</Text>
          </TouchableOpacity>
        )}

        <Text style={[styles.hint, { color: c.textMuted }]}>
          {pages.length > 0
            ? "اضغط مطوّلاً للحذف — اسحب السهم لإعادة الترتيب — ✓ للمراجعة"
            : Platform.OS !== "web"
              ? "زر AI: كشف تلقائي للحواف — حد أقصى 50 صفحة"
              : "استخدم زر PDF لرفع مستند موجود"}
        </Text>
      </View>
    </View>
  );
}

const OVERLAY = "rgba(0,0,0,0.60)";

const styles = StyleSheet.create({
  container: { flex: 1 },
  center: { flex: 1, alignItems: "center", justifyContent: "center", gap: 20 },
  iconCircle: { width: 80, height: 80, borderRadius: 40, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  permTitle: { fontSize: 20, fontWeight: "700", textAlign: "center" },
  permDesc: { fontSize: 14, textAlign: "center", lineHeight: 22, maxWidth: 280 },
  permBtn: { flexDirection: "row-reverse", alignItems: "center", gap: 8, paddingHorizontal: 36, paddingVertical: 14, borderRadius: 12, marginTop: 8 },
  permBtnText: { fontSize: 15, fontWeight: "700" },
  permHint: { fontSize: 12, textAlign: "center", marginTop: -8 },

  cameraWrap: { flex: 1, position: "relative" },

  overlayTop: { height: "12%", backgroundColor: OVERLAY },
  overlayRow: { height: "72%", flexDirection: "row" },
  overlaySide: { flex: 1, backgroundColor: OVERLAY },
  frameArea: { flex: 5, position: "relative", justifyContent: "center", alignItems: "center" },
  overlayBottom: { flex: 1, backgroundColor: OVERLAY },

  corner: { position: "absolute", width: 24, height: 24, borderColor: "#fff", borderWidth: 0 },
  cTL: { top: 0, left: 0, borderTopWidth: 2.5, borderLeftWidth: 2.5 },
  cTR: { top: 0, right: 0, borderTopWidth: 2.5, borderRightWidth: 2.5 },
  cBL: { bottom: 0, left: 0, borderBottomWidth: 2.5, borderLeftWidth: 2.5 },
  cBR: { bottom: 0, right: 0, borderBottomWidth: 2.5, borderRightWidth: 2.5 },
  centerDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: "rgba(255,255,255,0.4)" },

  topBar: {
    position: "absolute", top: 0, left: 0, right: 0,
    flexDirection: "row-reverse", alignItems: "center",
    paddingHorizontal: 14, paddingBottom: 12, gap: 8,
  },
  topIconBtn: {
    width: 36, height: 36, borderRadius: 18,
    alignItems: "center", justifyContent: "center",
    backgroundColor: "rgba(0,0,0,0.4)",
  },
  caseSelector: {
    flex: 1, flexDirection: "row-reverse", alignItems: "center",
    paddingHorizontal: 12, paddingVertical: 8, borderRadius: 20, borderWidth: 1, gap: 6,
  },
  caseSelectorText: { color: "#fff", fontWeight: "600", fontSize: 12, flex: 1, textAlign: "right" },
  pageCounter: {
    width: 36, height: 36, borderRadius: 18,
    alignItems: "center", justifyContent: "center", borderWidth: 1,
  },
  pageCounterText: { color: "#fff", fontWeight: "800", fontSize: 14 },

  guideWrap: { position: "absolute", bottom: "18%", left: 0, right: 0, alignItems: "center" },
  guideText: {
    color: "rgba(255,255,255,0.88)", fontSize: 12,
    backgroundColor: "rgba(0,0,0,0.52)",
    paddingHorizontal: 14, paddingVertical: 5, borderRadius: 20,
  },

  processingOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "rgba(0,0,0,0.65)",
    alignItems: "center", justifyContent: "center", gap: 14,
  },
  processingText: { color: "#fff", fontSize: 15, fontWeight: "700" },
  processingSubText: { color: "rgba(255,255,255,0.6)", fontSize: 12 },

  bottomPanel: { borderTopWidth: 1, paddingTop: 6 },

  thumbRow: { gap: 8, paddingVertical: 8 },
  thumbWrap: { position: "relative" },
  thumb: { width: 52, height: 70, borderRadius: 6, borderWidth: 1 },
  thumbBadge: {
    position: "absolute", top: 4, right: 4,
    width: 16, height: 16, borderRadius: 8,
    alignItems: "center", justifyContent: "center",
  },
  thumbBadgeText: { fontSize: 9, fontWeight: "800" },
  thumbArrows: {
    position: "absolute", bottom: 2, left: 0, right: 0,
    flexDirection: "row", justifyContent: "space-around",
  },
  thumbArrowBtn: {
    backgroundColor: "rgba(0,0,0,0.5)", borderRadius: 8,
    width: 20, height: 16, alignItems: "center", justifyContent: "center",
  },
  thumbPlaceholder: {
    width: 52, height: 70, borderRadius: 6,
    borderWidth: 1, borderStyle: "dashed",
    alignItems: "center", justifyContent: "center",
  },

  actionRow: {
    flexDirection: "row", alignItems: "center", justifyContent: "center",
    gap: 24, paddingHorizontal: 24, paddingVertical: 6,
  },
  roundBtn: {
    width: 52, height: 52, borderRadius: 26, borderWidth: 1,
    alignItems: "center", justifyContent: "center",
  },
  captureBtn: {
    width: 72, height: 72, borderRadius: 36, borderWidth: 3,
    alignItems: "center", justifyContent: "center", padding: 4,
  },
  captureBtnInner: { flex: 1, width: "100%", borderRadius: 32 },

  smartScanBtn: {
    width: 76, height: 76, borderRadius: 38, borderWidth: 3,
    alignItems: "center", justifyContent: "center",
    backgroundColor: "#fff",
    shadowColor: "#fff",
    shadowOpacity: 0.3,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 0 },
    elevation: 8,
  },
  smartScanInner: { alignItems: "center", justifyContent: "center" },
  smartScanBadge: {
    position: "absolute", top: -2, right: -2,
    borderRadius: 8, paddingHorizontal: 5, paddingVertical: 2,
  },
  smartScanBadgeText: { fontSize: 8, fontWeight: "900" },

  manualCaptureBtn: {
    flexDirection: "row-reverse",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 6,
    marginHorizontal: 60,
    borderRadius: 8,
    borderWidth: 1,
    marginBottom: 2,
  },
  manualCaptureText: { fontSize: 11 },

  hint: { textAlign: "center", fontSize: 10, paddingHorizontal: 16, paddingBottom: 4 },

  modalOverlay: { flex: 1, backgroundColor: "rgba(0,0,0,0.7)", justifyContent: "flex-end" },
  modalSheet: { borderTopLeftRadius: 24, borderTopRightRadius: 24, paddingBottom: 36 },
  modalHandle: { width: 40, height: 4, borderRadius: 2, alignSelf: "center", marginTop: 10, marginBottom: 4 },
  modalHeader: {
    flexDirection: "row-reverse", alignItems: "center", justifyContent: "space-between",
    padding: 16, paddingBottom: 12, borderBottomWidth: 1,
  },
  modalTitle: { fontSize: 16, fontWeight: "700" },
  modalClose: { width: 30, height: 30, borderRadius: 15, alignItems: "center", justifyContent: "center" },
  caseItem: { flexDirection: "row-reverse", alignItems: "center", padding: 14, gap: 12, borderBottomWidth: 1 },
  caseDot: { width: 8, height: 8, borderRadius: 4 },
  caseTitle: { fontSize: 14, fontWeight: "600", textAlign: "right" },
  caseSub: { fontSize: 11, textAlign: "right", marginTop: 2 },
});
