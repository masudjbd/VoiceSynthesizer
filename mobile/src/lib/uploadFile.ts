import { Platform } from "react-native";

/** Append a file to a FormData in a way that works on both web and native.
 *
 *  React Native's FormData accepts `{ uri, name, type }` and the bridge handles
 *  the file read. The browser doesn't — there you must append a real Blob/File.
 *  On web we fetch the local URI (blob:, data:, file:) and convert to a Blob.
 */
export async function appendFile(
  form: FormData,
  field: string,
  file: { uri: string; name: string; mime: string },
): Promise<void> {
  if (Platform.OS === "web") {
    if (!file.uri) {
      throw new Error(
        "empty local file URI — recording may have failed to capture audio",
      );
    }
    let r: Response;
    try {
      r = await fetch(file.uri);
    } catch (e) {
      throw new Error(
        `couldn't read local file (${e instanceof Error ? e.message : "?"}) at ${file.uri.slice(
          0,
          80,
        )}`,
      );
    }
    if (!r.ok) {
      throw new Error(
        `couldn't read local file (${r.status}) at ${file.uri.slice(0, 80)}`,
      );
    }
    const blob = await r.blob();
    if (blob.size === 0) {
      throw new Error("local file is empty (0 bytes) — recording produced no audio");
    }
    // Some blob: URLs come back without a useful type — fall back to the caller's mime.
    const typed =
      blob.type && blob.type !== "" ? blob : new Blob([blob], { type: file.mime });
    form.append(field, typed, file.name);
  } else {
    form.append(field, {
      uri: file.uri,
      name: file.name,
      type: file.mime,
    } as unknown as Blob);
  }
}
