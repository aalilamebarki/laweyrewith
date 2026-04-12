/**
 * React Native extends the browser FormData API to accept a special
 * file-reference object `{ uri, type, name }` in place of a Blob/File.
 * This augmentation exposes that overload to TypeScript.
 *
 * Reference: https://reactnative.dev/docs/network#sending-requests
 */
interface FormData {
  append(name: string, value: { uri: string; type: string; name: string }): void;
}
