import React, { useState, useRef, useCallback } from "react";
import {
  View, Text, TouchableOpacity, StyleSheet, Platform,
  Alert, Image, ScrollView, ActivityIndicator, Modal, FlatList,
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

async function uploadPdfDirectly(fileUri: string, caseId: string, fileName: string): Promise<void> {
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

  /* Consume crop result when we return from crop screen */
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
      Alert.alert("رفع مباشر", `هل تريد رفع "${asset.name}" للملف القضائي؟`, [
        { text: "إلغاء", style: "cancel" },
        {
          text: "رفع",
          onPress: async () => {
            setUploadingPdf(true);
            try {
              await uploadPdfDirectly(asset.uri, selectedCase.id, asset.name || "document.pdf");
              await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
              Alert.alert("تم", "تم رفع ملف PDF بنجاح", [
                { text: "حسناً", onPress: () => router.back() },
              ]);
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

  const goToReview = useCallback(() => {
    if (pages.length === 0) { Alert.alert("تنبيه", "يرجى التقاط صفحة واحدة على الأقل"); return; }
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
    return (
      <View style={[styles.center, { backgroundColor: c.background }]}>
        <ActivityIndicator color={c.primary} />
      </View>
    );
  }

  if (!permission.granted) {
    return (
      <View style={[styles.center, { backgroundColor: c.background, padding: 32 }]}>
        <View style={[styles.iconCircle, { borderColor: c.border }]}>
          <Ionicons name="camera-outline" size={36} color={c.textMuted} />
        </View>
        <Text style={[styles.permTitle, { color: c.textPrimary }]}>مطلوب إذن الكاميرا</Text>
        <Text style={[styles.permDesc, { color: c.textSecondary }]}>
          لمسح المستندات القانونية ضوئياً يجب منح إذن الكاميرا
        </Text>
        <TouchableOpacity style={[styles.permBtn, { backgroundColor: c.white }]} onPress={requestPermission}>
          <Text style={[styles.permBtnText, { color: c.black }]}>منح الإذن</Text>
        </TouchableOpacity>
      </View>
    );
  }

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
                      styles.casePickerItem,
                      { borderBottomColor: c.border },
                      isSelected && { backgroundColor: c.white + "08" },
                    ]}
                    onPress={() => { setSelectedCase({ id: item.id, title: item.title }); setShowCasePicker(false); }}
                  >
                    <View style={[styles.casePickerDot, { backgroundColor: isSelected ? c.white : c.border }]} />
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.casePickerTitle, { color: isSelected ? c.white : c.textPrimary }]} numberOfLines={1}>
                        {item.title}
                      </Text>
                      {item.case_number ? (
                        <Text style={[styles.casePickerSub, { color: c.textMuted }]}>{item.case_number}</Text>
                      ) : null}
                    </View>
                    {isSelected && <Ionicons name="checkmark" size={16} color={c.white} />}
                  </TouchableOpacity>
                );
              }}
              ListEmptyComponent={
                <View style={styles.emptyWrap}>
                  <Text style={[styles.casePickerEmpty, { color: c.textMuted }]}>لا توجد ملفات</Text>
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

        {/* Document frame overlay */}
        <View style={StyleSheet.absoluteFillObject} pointerEvents="none">
          <View style={styles.overlayTop} />
          <View style={styles.overlayRow}>
            <View style={styles.overlaySide} />
            <View style={styles.frameArea}>
              <View style={[styles.corner, styles.cornerTL]} />
              <View style={[styles.corner, styles.cornerTR]} />
              <View style={[styles.corner, styles.cornerBL]} />
              <View style={[styles.corner, styles.cornerBR]} />
              {/* Crosshair center dot */}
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
                backgroundColor: selectedCase ? "rgba(255,255,255,0.2)" : "rgba(0,0,0,0.5)",
                borderColor: selectedCase ? "rgba(255,255,255,0.4)" : "rgba(255,255,255,0.1)",
              },
            ]}
            onPress={() => setShowCasePicker(true)}
          >
            <Ionicons name="briefcase-outline" size={12} color="rgba(255,255,255,0.8)" />
            <Text style={styles.caseSelectorText} numberOfLines={1}>
              {selectedCase ? selectedCase.title : "اختر الملف القضائي..."}
            </Text>
            <Ionicons name="chevron-down" size={12} color="rgba(255,255,255,0.5)" />
          </TouchableOpacity>

          {pages.length > 0 && (
            <View style={[styles.pageCounter, { backgroundColor: "rgba(255,255,255,0.2)", borderColor: "rgba(255,255,255,0.3)" }]}>
              <Text style={styles.pageCounterText}>{pages.length}</Text>
            </View>
          )}
        </View>

        {/* Guide text */}
        <View style={styles.guideWrap} pointerEvents="none">
          <Text style={styles.guideText}>
            {pages.length > 0
              ? `${pages.length} صفحة — التقط المزيد أو اضغط ✓`
              : "ضع المستند داخل الإطار ثم التقط"}
          </Text>
        </View>

        {/* Processing overlay */}
        {(capturing || processing) && (
          <View style={styles.processingOverlay}>
            <ActivityIndicator color="#fff" size="large" />
            <Text style={styles.processingText}>{capturing ? "جاري الالتقاط..." : "جاري المعالجة..."}</Text>
          </View>
        )}
      </View>

      {/* Bottom panel */}
      <View style={[styles.bottomPanel, { backgroundColor: c.background, borderTopColor: c.border, paddingBottom: Platform.OS === "web" ? 24 : insets.bottom + 8 }]}>

        {/* Filter bar */}
        <FilterBar selected={filter} onSelect={setFilter} />

        {/* Page thumbnails */}
        {pages.length > 0 && (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.thumbRow}
            style={{ marginHorizontal: 16, marginBottom: 4 }}
          >
            {pages.map((page, idx) => (
              <TouchableOpacity key={idx} onLongPress={() => removePage(idx)} activeOpacity={0.85}>
                <Image source={{ uri: page.uri }} style={[styles.thumb, { borderColor: c.border }]} />
                <View style={[styles.thumbBadge, { backgroundColor: c.white }]}>
                  <Text style={[styles.thumbBadgeText, { color: c.black }]}>{idx + 1}</Text>
                </View>
              </TouchableOpacity>
            ))}
            <View style={[styles.thumbPlaceholder, { borderColor: c.border }]}>
              <Ionicons name="add" size={22} color={c.textMuted} />
            </View>
          </ScrollView>
        )}

        {/* Action row */}
        <View style={styles.actionRow}>
          <TouchableOpacity
            style={[styles.roundBtn, { borderColor: c.border, backgroundColor: c.surface }]}
            onPress={pickFromGallery}
          >
            <Ionicons name="images-outline" size={22} color={c.textSecondary} />
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.captureBtn, { borderColor: c.white, opacity: (capturing || processing) ? 0.5 : 1 }]}
            onPress={capturePhoto}
            disabled={capturing || processing}
            activeOpacity={0.8}
          >
            <View style={[styles.captureBtnInner, { backgroundColor: c.white }]} />
          </TouchableOpacity>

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

        <Text style={[styles.hint, { color: c.textMuted }]}>
          {pages.length > 0
            ? "اضغط مطوّلاً على الصورة للحذف — زر ✓ للمراجعة"
            : "زر الكاميرا: يفتح ضبط الحواف — زر PDF: رفع مباشر"}
        </Text>
      </View>
    </View>
  );
}

const OVERLAY_DARK = "rgba(0,0,0,0.60)";

const styles = StyleSheet.create({
  container: { flex: 1 },
  center: { flex: 1, alignItems: "center", justifyContent: "center", gap: 20 },
  iconCircle: { width: 80, height: 80, borderRadius: 40, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  permTitle: { fontSize: 20, fontWeight: "700", textAlign: "center" },
  permDesc: { fontSize: 14, textAlign: "center", lineHeight: 22, maxWidth: 280 },
  permBtn: { paddingHorizontal: 36, paddingVertical: 14, borderRadius: 12, marginTop: 8 },
  permBtnText: { fontSize: 15, fontWeight: "700" },

  cameraWrap: { flex: 1, position: "relative" },

  overlayTop: { height: "12%", backgroundColor: OVERLAY_DARK },
  overlayRow: { height: "72%", flexDirection: "row" },
  overlaySide: { flex: 1, backgroundColor: OVERLAY_DARK },
  frameArea: { flex: 5, position: "relative", justifyContent: "center", alignItems: "center" },
  overlayBottom: { flex: 1, backgroundColor: OVERLAY_DARK },

  corner: { position: "absolute", width: 24, height: 24, borderColor: "#fff", borderWidth: 0 },
  cornerTL: { top: 0, left: 0, borderTopWidth: 2.5, borderLeftWidth: 2.5 },
  cornerTR: { top: 0, right: 0, borderTopWidth: 2.5, borderRightWidth: 2.5 },
  cornerBL: { bottom: 0, left: 0, borderBottomWidth: 2.5, borderLeftWidth: 2.5 },
  cornerBR: { bottom: 0, right: 0, borderBottomWidth: 2.5, borderRightWidth: 2.5 },
  centerDot: {
    width: 6, height: 6, borderRadius: 3,
    backgroundColor: "rgba(255,255,255,0.4)",
  },

  topBar: {
    position: "absolute",
    top: 0, left: 0, right: 0,
    flexDirection: "row-reverse",
    alignItems: "center",
    paddingHorizontal: 14,
    paddingBottom: 12,
    gap: 8,
  },
  topIconBtn: {
    width: 36, height: 36, borderRadius: 18,
    alignItems: "center", justifyContent: "center",
    backgroundColor: "rgba(0,0,0,0.4)",
  },
  caseSelector: {
    flex: 1, flexDirection: "row-reverse",
    alignItems: "center",
    paddingHorizontal: 12, paddingVertical: 8,
    borderRadius: 20, borderWidth: 1, gap: 6,
  },
  caseSelectorText: { color: "#fff", fontWeight: "600", fontSize: 12, flex: 1, textAlign: "right" },
  pageCounter: {
    width: 32, height: 32, borderRadius: 16,
    alignItems: "center", justifyContent: "center", borderWidth: 1,
  },
  pageCounterText: { color: "#fff", fontWeight: "800", fontSize: 13 },

  guideWrap: { position: "absolute", bottom: "18%", left: 0, right: 0, alignItems: "center" },
  guideText: {
    color: "rgba(255,255,255,0.85)",
    fontSize: 12,
    backgroundColor: "rgba(0,0,0,0.5)",
    paddingHorizontal: 14, paddingVertical: 5,
    borderRadius: 20,
  },

  processingOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "rgba(0,0,0,0.6)",
    alignItems: "center", justifyContent: "center", gap: 12,
  },
  processingText: { color: "#fff", fontSize: 14, fontWeight: "600" },

  bottomPanel: { borderTopWidth: 1, paddingTop: 6 },

  thumbRow: { gap: 8, paddingVertical: 8 },
  thumb: { width: 52, height: 70, borderRadius: 6, borderWidth: 1 },
  thumbBadge: {
    position: "absolute", top: 4, right: 4,
    width: 16, height: 16, borderRadius: 8,
    alignItems: "center", justifyContent: "center",
  },
  thumbBadgeText: { fontSize: 9, fontWeight: "800" },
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

  hint: { textAlign: "center", fontSize: 11, paddingBottom: 6, paddingTop: 2, paddingHorizontal: 16 },

  modalOverlay: { flex: 1, backgroundColor: "rgba(0,0,0,0.7)", justifyContent: "flex-end" },
  modalSheet: { borderTopLeftRadius: 24, borderTopRightRadius: 24, paddingBottom: 36 },
  modalHandle: { width: 40, height: 4, borderRadius: 2, alignSelf: "center", marginTop: 10, marginBottom: 4 },
  modalHeader: {
    flexDirection: "row-reverse", alignItems: "center", justifyContent: "space-between",
    padding: 16, paddingBottom: 12, borderBottomWidth: 1,
  },
  modalTitle: { fontSize: 16, fontWeight: "700" },
  modalClose: { width: 30, height: 30, borderRadius: 15, alignItems: "center", justifyContent: "center" },
  casePickerItem: {
    flexDirection: "row-reverse", alignItems: "center", padding: 14, gap: 12, borderBottomWidth: 1,
  },
  casePickerDot: { width: 8, height: 8, borderRadius: 4 },
  casePickerTitle: { fontSize: 14, fontWeight: "600", textAlign: "right" },
  casePickerSub: { fontSize: 11, textAlign: "right", marginTop: 2 },
  emptyWrap: { padding: 32, alignItems: "center" },
  casePickerEmpty: { fontSize: 14 },
});
