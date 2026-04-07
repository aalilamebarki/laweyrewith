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
import { useQuery } from "@tanstack/react-query";
import { useColors } from "@/hooks/useColors";
import { apiRequest, getToken, getServerUrl } from "@/lib/api";
import FilterBar, { FilterMode } from "@/components/FilterBar";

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
  if (mode === "bw") {
    const grayscale = await ImageManipulator.manipulateAsync(
      uri,
      [{ resize: { width: 1800 } }],
      { compress: 0.9, format: ImageManipulator.SaveFormat.JPEG }
    );
    return grayscale.uri;
  }
  if (mode === "grayscale") {
    const result = await ImageManipulator.manipulateAsync(uri, [{ resize: { width: 1800 } }], { compress: 0.88, format: ImageManipulator.SaveFormat.JPEG });
    return result.uri;
  }
  if (mode === "magic") {
    const result = await ImageManipulator.manipulateAsync(uri, [{ resize: { width: 2000 } }], { compress: 0.92, format: ImageManipulator.SaveFormat.JPEG });
    return result.uri;
  }
  return uri;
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
    method: "POST",
    body: formData,
    headers,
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
  const [cameraFacing] = useState<"front" | "back">("back");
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

  const capturePhoto = useCallback(async () => {
    if (!cameraRef.current || capturing) return;
    setCapturing(true);
    try {
      await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
      const photo = await cameraRef.current.takePictureAsync({ quality: 0.9, skipProcessing: false });
      if (!photo) return;
      setProcessing(true);
      const processedUri = await applyFilter(photo.uri, filter);
      setPages(prev => [...prev, { uri: processedUri, originalUri: photo.uri, filter }]);
      await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch (err: any) {
      Alert.alert("خطأ", "فشل التقاط الصورة: " + err.message);
    } finally {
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
      quality: 0.9,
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
      const fileName = asset.name || "document.pdf";
      const fileUri = asset.uri;

      Alert.alert(
        "رفع مباشر",
        `هل تريد رفع "${fileName}" مباشرة للملف القضائي؟`,
        [
          { text: "إلغاء", style: "cancel" },
          {
            text: "رفع",
            onPress: async () => {
              setUploadingPdf(true);
              try {
                await uploadPdfDirectly(fileUri, selectedCase.id, fileName);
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
        ]
      );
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
        <Ionicons name="camera-outline" size={64} color={c.textMuted} />
        <Text style={[styles.permTitle, { color: c.textPrimary }]}>مطلوب إذن الكاميرا</Text>
        <Text style={[styles.permDesc, { color: c.textSecondary }]}>
          لمسح المستندات القانونية يجب منح إذن الكاميرا
        </Text>
        <TouchableOpacity style={[styles.permBtn, { backgroundColor: c.primary }]} onPress={requestPermission}>
          <Text style={{ color: "#fff", fontWeight: "700", fontSize: 15 }}>منح الإذن</Text>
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
            <View style={[styles.modalHeader, { borderBottomColor: c.border }]}>
              <Text style={[styles.modalTitle, { color: c.textPrimary }]}>اختر الملف القضائي</Text>
              <TouchableOpacity onPress={() => setShowCasePicker(false)}>
                <Ionicons name="close" size={22} color={c.textMuted} />
              </TouchableOpacity>
            </View>
            <FlatList
              data={casesData ?? []}
              keyExtractor={(item) => item.id}
              style={{ maxHeight: 420 }}
              renderItem={({ item }) => (
                <TouchableOpacity
                  style={[styles.casePickerItem, { borderBottomColor: c.border }, selectedCase?.id === item.id && { backgroundColor: c.primary + "15" }]}
                  onPress={() => { setSelectedCase({ id: item.id, title: item.title }); setShowCasePicker(false); }}
                >
                  <Ionicons name="briefcase-outline" size={16} color={selectedCase?.id === item.id ? c.primary : c.textMuted} />
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.casePickerTitle, { color: selectedCase?.id === item.id ? c.primary : c.textPrimary }]} numberOfLines={1}>{item.title}</Text>
                    {item.case_number ? <Text style={[styles.casePickerSub, { color: c.textMuted }]}>{item.case_number}</Text> : null}
                  </View>
                  {selectedCase?.id === item.id && <Ionicons name="checkmark" size={18} color={c.primary} />}
                </TouchableOpacity>
              )}
              ListEmptyComponent={<Text style={[styles.casePickerEmpty, { color: c.textMuted }]}>لا توجد ملفات</Text>}
            />
          </View>
        </View>
      </Modal>

      {/* Camera */}
      <View style={styles.cameraWrap}>
        {Platform.OS !== "web" ? (
          <CameraView ref={cameraRef} style={StyleSheet.absoluteFillObject} facing={cameraFacing} />
        ) : (
          <View style={[StyleSheet.absoluteFillObject, { backgroundColor: "#1a2a3a", alignItems: "center", justifyContent: "center" }]}>
            <Ionicons name="camera-outline" size={64} color={c.textMuted} />
            <Text style={{ color: c.textMuted, marginTop: 12 }}>الكاميرا متاحة على الجهاز المحمول</Text>
          </View>
        )}

        {/* Overlay frame */}
        <View style={styles.overlayTop} />
        <View style={styles.overlayMiddle}>
          <View style={styles.overlaySide} />
          <View style={[styles.docFrame, { borderColor: c.scanFrame }]}>
            <View style={[styles.corner, styles.cornerTL, { borderColor: c.scanFrameCorner }]} />
            <View style={[styles.corner, styles.cornerTR, { borderColor: c.scanFrameCorner }]} />
            <View style={[styles.corner, styles.cornerBL, { borderColor: c.scanFrameCorner }]} />
            <View style={[styles.corner, styles.cornerBR, { borderColor: c.scanFrameCorner }]} />
          </View>
          <View style={styles.overlaySide} />
        </View>
        <View style={styles.overlayBottom} />

        {/* Top bar */}
        <View style={[styles.topBar, { paddingTop: topPad + 8 }]}>
          <TouchableOpacity onPress={() => router.back()} style={styles.topBtn}>
            <Ionicons name="arrow-forward" size={22} color="#fff" />
          </TouchableOpacity>

          {/* Case selector button */}
          <TouchableOpacity
            style={[styles.caseSelector, { backgroundColor: selectedCase ? c.primary + "cc" : "rgba(0,0,0,0.5)" }]}
            onPress={() => setShowCasePicker(true)}
          >
            <Ionicons name="briefcase-outline" size={13} color="#fff" />
            <Text style={styles.caseSelectorText} numberOfLines={1}>
              {selectedCase ? selectedCase.title : "اختر الملف..."}
            </Text>
          </TouchableOpacity>

          <View style={[styles.pageCounter, { backgroundColor: c.primary }]}>
            <Text style={styles.pageCounterText}>{pages.length}</Text>
          </View>
        </View>

        {/* Hint */}
        <View style={styles.hintWrap}>
          <Text style={styles.hintText}>وجِّه الكاميرا نحو المستند وضعه داخل الإطار</Text>
        </View>
      </View>

      {/* Bottom controls */}
      <View style={[styles.controls, { backgroundColor: c.surface, borderTopColor: c.border, paddingBottom: Platform.OS === "web" ? 34 : insets.bottom + 12 }]}>
        <FilterBar selected={filter} onSelect={setFilter} />

        {pages.length > 0 && (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.pagesRow} style={{ marginHorizontal: 16 }}>
            {pages.map((page, idx) => (
              <TouchableOpacity key={idx} onLongPress={() => removePage(idx)} activeOpacity={0.8}>
                <Image source={{ uri: page.uri }} style={[styles.pageThumb, { borderColor: c.primary }]} />
                <View style={[styles.pageNum, { backgroundColor: c.primary }]}>
                  <Text style={styles.pageNumText}>{idx + 1}</Text>
                </View>
              </TouchableOpacity>
            ))}
            <View style={styles.pageThumbEmpty}>
              <Ionicons name="add" size={28} color={c.textMuted} />
            </View>
          </ScrollView>
        )}

        {/* Action buttons */}
        <View style={styles.actionRow}>
          {/* Gallery */}
          <TouchableOpacity style={[styles.sideBtn, { borderColor: c.border }]} onPress={pickFromGallery}>
            <Ionicons name="images-outline" size={22} color={c.textSecondary} />
          </TouchableOpacity>

          {/* Capture */}
          <TouchableOpacity
            style={[styles.captureBtn, { backgroundColor: capturing ? c.primaryDark : c.primary, opacity: capturing ? 0.7 : 1 }]}
            onPress={capturePhoto}
            disabled={capturing || processing}
          >
            {capturing || processing ? (
              <ActivityIndicator color="#fff" />
            ) : (
              <Ionicons name="camera" size={28} color="#fff" />
            )}
          </TouchableOpacity>

          {/* PDF Import OR Done */}
          {pages.length > 0 ? (
            <TouchableOpacity
              style={[styles.sideBtn, { borderColor: c.primary, backgroundColor: c.primary + "15" }]}
              onPress={goToReview}
            >
              <Ionicons name="checkmark-done" size={22} color={c.primary} />
            </TouchableOpacity>
          ) : (
            <TouchableOpacity
              style={[styles.sideBtn, { borderColor: c.border }]}
              onPress={pickPdfDocument}
              disabled={uploadingPdf}
            >
              {uploadingPdf ? (
                <ActivityIndicator size="small" color={c.primary} />
              ) : (
                <Ionicons name="document-outline" size={22} color={c.textSecondary} />
              )}
            </TouchableOpacity>
          )}
        </View>

        {/* PDF hint */}
        <Text style={[styles.pdfHint, { color: c.textMuted }]}>
          {pages.length > 0 ? "اضغط مطوّلاً على الصورة لحذفها" : "📄 الزر الأيسر لاستيراد PDF مباشرة"}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  center: { flex: 1, alignItems: "center", justifyContent: "center", gap: 16 },
  cameraWrap: { flex: 1, position: "relative" },
  overlayTop: { position: "absolute", top: 0, left: 0, right: 0, height: "12%", backgroundColor: "rgba(0,0,0,0.6)" },
  overlayMiddle: { position: "absolute", top: "12%", left: 0, right: 0, height: "72%", flexDirection: "row" },
  overlaySide: { flex: 1, backgroundColor: "rgba(0,0,0,0.6)" },
  docFrame: { flex: 5, borderWidth: 1.5, borderStyle: "dashed" },
  overlayBottom: { position: "absolute", bottom: 0, left: 0, right: 0, height: "16%", backgroundColor: "rgba(0,0,0,0.6)" },
  corner: { position: "absolute", width: 22, height: 22, borderColor: "#f59e0b" },
  cornerTL: { top: -1, left: -1, borderTopWidth: 3, borderLeftWidth: 3 },
  cornerTR: { top: -1, right: -1, borderTopWidth: 3, borderRightWidth: 3 },
  cornerBL: { bottom: -1, left: -1, borderBottomWidth: 3, borderLeftWidth: 3 },
  cornerBR: { bottom: -1, right: -1, borderBottomWidth: 3, borderRightWidth: 3 },
  topBar: {
    position: "absolute", top: 0, left: 0, right: 0,
    flexDirection: "row-reverse", alignItems: "center",
    justifyContent: "space-between", paddingHorizontal: 12, paddingBottom: 12,
    gap: 8,
  },
  topBtn: { width: 38, height: 38, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(0,0,0,0.4)", borderRadius: 19 },
  caseSelector: {
    flex: 1, flexDirection: "row-reverse", alignItems: "center", gap: 6,
    paddingHorizontal: 10, paddingVertical: 8, borderRadius: 20,
  },
  caseSelectorText: { color: "#fff", fontWeight: "600", fontSize: 12, flex: 1, textAlign: "right" },
  pageCounter: { width: 34, height: 34, borderRadius: 17, alignItems: "center", justifyContent: "center" },
  pageCounterText: { color: "#fff", fontWeight: "800", fontSize: 15 },
  hintWrap: { position: "absolute", bottom: "18%", left: 0, right: 0, alignItems: "center" },
  hintText: { color: "rgba(255,255,255,0.8)", fontSize: 12, backgroundColor: "rgba(0,0,0,0.4)", paddingHorizontal: 14, paddingVertical: 5, borderRadius: 20 },
  controls: { borderTopWidth: 1, paddingTop: 8 },
  pagesRow: { gap: 8, paddingVertical: 8 },
  pageThumb: { width: 56, height: 76, borderRadius: 6, borderWidth: 2 },
  pageNum: { position: "absolute", top: 4, right: 4, width: 18, height: 18, borderRadius: 9, alignItems: "center", justifyContent: "center" },
  pageNumText: { color: "#fff", fontSize: 10, fontWeight: "700" },
  pageThumbEmpty: { width: 56, height: 76, borderRadius: 6, borderWidth: 1.5, borderStyle: "dashed", borderColor: "#334155", alignItems: "center", justifyContent: "center" },
  actionRow: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 20, paddingHorizontal: 24, paddingTop: 8 },
  sideBtn: { width: 52, height: 52, borderRadius: 26, borderWidth: 1.5, alignItems: "center", justifyContent: "center" },
  captureBtn: { width: 70, height: 70, borderRadius: 35, alignItems: "center", justifyContent: "center", shadowColor: "#3b82f6", shadowOpacity: 0.5, shadowRadius: 10, elevation: 8 },
  pdfHint: { textAlign: "center", fontSize: 11, paddingBottom: 4, paddingTop: 4 },
  permTitle: { fontSize: 20, fontWeight: "700", textAlign: "center" },
  permDesc: { fontSize: 14, textAlign: "center", lineHeight: 22 },
  permBtn: { paddingHorizontal: 32, paddingVertical: 14, borderRadius: 14, marginTop: 8 },
  modalOverlay: { flex: 1, backgroundColor: "rgba(0,0,0,0.5)", justifyContent: "flex-end" },
  modalSheet: { borderTopLeftRadius: 20, borderTopRightRadius: 20, paddingBottom: 30 },
  modalHeader: { flexDirection: "row-reverse", alignItems: "center", justifyContent: "space-between", padding: 16, borderBottomWidth: 1 },
  modalTitle: { fontSize: 17, fontWeight: "700" },
  casePickerItem: { flexDirection: "row-reverse", alignItems: "center", gap: 10, padding: 14, borderBottomWidth: 1 },
  casePickerTitle: { fontSize: 14, fontWeight: "600", textAlign: "right" },
  casePickerSub: { fontSize: 12, textAlign: "right" },
  casePickerEmpty: { textAlign: "center", padding: 24 },
});
