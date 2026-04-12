import type { Point4 } from "./scanUtils";

export interface CropResult {
  uri: string;
  originalUri: string;
  filter: string;
  /** Auto-detected corners from the server (in display coordinates) */
  detectedCorners?: Point4 | null;
}

let _result: CropResult | null = null;

export function setCropResult(r: CropResult | null) {
  _result = r;
}

export function consumeCropResult(): CropResult | null {
  const r = _result;
  _result = null;
  return r;
}
