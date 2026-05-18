export type UploadProgress = {
  loaded: number;
  total: number;
  percent: number;
};

export type UploadResult<T> = {
  status: number;
  body: T;
};

export function xhrUpload<T = unknown>(
  url: string,
  body: FormData,
  onProgress?: (p: UploadProgress) => void,
  signal?: AbortSignal,
): Promise<UploadResult<T>> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", url, true);
    xhr.responseType = "text";
    xhr.upload.onprogress = (e) => {
      if (!onProgress) return;
      const total = e.lengthComputable ? e.total : 0;
      const percent = total > 0 ? (e.loaded / total) * 100 : 0;
      onProgress({ loaded: e.loaded, total, percent });
    };
    xhr.onload = () => {
      let parsed: T;
      try {
        parsed = xhr.responseText ? (JSON.parse(xhr.responseText) as T) : (null as T);
      } catch {
        parsed = xhr.responseText as unknown as T;
      }
      if (xhr.status >= 200 && xhr.status < 300) {
        resolve({ status: xhr.status, body: parsed });
      } else {
        reject(
          new Error(
            typeof parsed === "string" && parsed
              ? parsed
              : `${xhr.status} ${xhr.statusText}`,
          ),
        );
      }
    };
    xhr.onerror = () => reject(new Error("network error"));
    xhr.onabort = () => reject(new Error("cancelled"));
    if (signal) {
      if (signal.aborted) {
        xhr.abort();
        return;
      }
      signal.addEventListener("abort", () => xhr.abort());
    }
    xhr.send(body);
  });
}
