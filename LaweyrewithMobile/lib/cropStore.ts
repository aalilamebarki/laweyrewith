export interface CropResult {
  uri: string;
  originalUri: string;
  filter: string;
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
