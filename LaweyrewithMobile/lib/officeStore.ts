import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";

const OFFICE_KEY = "lw_office_name";
const LAWYER_KEY = "lw_lawyer_name";

async function secureRead(key: string): Promise<string | null> {
  if (Platform.OS === "web") {
    return typeof localStorage !== "undefined" ? localStorage.getItem(key) : null;
  }
  return SecureStore.getItemAsync(key);
}

async function secureWrite(key: string, value: string): Promise<void> {
  if (Platform.OS === "web") {
    if (typeof localStorage !== "undefined") localStorage.setItem(key, value);
    return;
  }
  return SecureStore.setItemAsync(key, value);
}

export async function getOfficeName(): Promise<string> {
  try {
    return (await secureRead(OFFICE_KEY)) ?? "مكتب المحاماة";
  } catch {
    return "مكتب المحاماة";
  }
}

export async function setOfficeName(name: string): Promise<void> {
  await secureWrite(OFFICE_KEY, name.trim() || "مكتب المحاماة");
}

export async function getLawyerName(): Promise<string> {
  try {
    return (await secureRead(LAWYER_KEY)) ?? "";
  } catch {
    return "";
  }
}

export async function setLawyerName(name: string): Promise<void> {
  await secureWrite(LAWYER_KEY, name.trim());
}
