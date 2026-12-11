// QR code detection: native BarcodeDetector where available, jsQR (vendored) otherwise.

let jsQRPromise;

/**
 * Load the vendored jsQR bundle in an isolated scope. A plain <script> tag breaks when the page
 * defines an AMD `define` (the UMD wrapper then registers there instead of setting window.jsQR).
 */
function loadJsQR() {
  jsQRPromise ??= (async () => {
    const response = await fetch(new URL("./vendor/jsQR.js", import.meta.url));
    if (!response.ok) throw new Error(`jsQR could not be loaded (HTTP ${response.status})`);
    const module = { exports: {} };
    new Function("module", "exports", await response.text())(module, module.exports);
    if (typeof module.exports !== "function") throw new Error("jsQR missing");
    return module.exports;
  })().catch((err) => {
    jsQRPromise = undefined;
    throw err;
  });
  return jsQRPromise;
}

/** Diagnostics shown under the camera view. */
export const scanInfo = { engine: "-", frames: 0 };

let detectorPromise;

/** Return a native BarcodeDetector for QR codes, or null if unsupported. */
function nativeDetector() {
  detectorPromise ??= (async () => {
    if (!("BarcodeDetector" in window)) return null;
    try {
      const formats = await window.BarcodeDetector.getSupportedFormats();
      return formats.includes("qr_code") ? new window.BarcodeDetector({ formats: ["qr_code"] }) : null;
    } catch {
      return null;
    }
  })();
  return detectorPromise;
}

const canvas = document.createElement("canvas");
const ctx = canvas.getContext("2d", { willReadFrequently: true });

async function decodeWithJsQR(source, width, height, maxSide) {
  const jsQR = await loadJsQR();
  const scale = Math.min(1, maxSide / Math.max(width, height));
  canvas.width = Math.round(width * scale);
  canvas.height = Math.round(height * scale);
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
  const image = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const result = jsQR(image.data, image.width, image.height, { inversionAttempts: "attemptBoth" });
  return result?.data || null;
}

/** Decode all QR codes found in an image/video/bitmap source. Returns an array of strings. */
async function decodeSource(source, width, height, sizes) {
  const detector = await nativeDetector();
  scanInfo.engine = detector ? "native+jsQR" : "jsQR";
  if (detector) {
    try {
      const codes = await detector.detect(source);
      if (codes.length) return codes.map((c) => c.rawValue);
    } catch {
      // fall through to jsQR
    }
  }
  for (const maxSide of sizes) {
    const value = await decodeWithJsQR(source, width, height, maxSide);
    if (value) return [value];
  }
  return [];
}

/** Decode QR codes from an image file (photo upload). */
export async function decodeImageFile(file) {
  const bitmap = await createImageBitmap(file);
  try {
    // Photos are large: try a fast downscaled pass first, then a detailed one.
    return await decodeSource(bitmap, bitmap.width, bitmap.height, [1024, 2048, 3200]);
  } finally {
    bitmap.close?.();
  }
}

export function cameraSupported() {
  return Boolean(window.isSecureContext && navigator.mediaDevices?.getUserMedia);
}

/** Continuous camera scanning. Calls onCode(value) for every detected QR string. */
export class CameraScanner {
  constructor(video, onCode, onError, onStatus) {
    this.onStatus = onStatus;
    this.video = video;
    this.onCode = onCode;
    this.onError = onError;
    this.stream = null;
    this.running = false;
    this.failures = 0;
  }

  async start() {
    this.stopped = false;
    let stream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 } },
        audio: false,
      });
      // stop() may have been called while the permission prompt / camera start was pending:
      // release the stream right away, otherwise the camera stays busy and later scans fail.
      if (this.stopped) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      this.stream = stream;
      this.video.srcObject = stream;
      this.video.setAttribute("playsinline", "");
      this.video.muted = true;
      await this.video.play();
    } catch (err) {
      stream?.getTracks().forEach((track) => track.stop());
      this.stream = null;
      if (this.video) this.video.srcObject = null;
      if (this.stopped) return; // aborted by stop(): not an error
      throw err;
    }
    if (this.stopped) return;
    this.running = true;
    this._loop();
  }

  async _loop() {
    while (this.running) {
      const { videoWidth: w, videoHeight: h } = this.video;
      if (w && h) {
        try {
          const values = await decodeSource(this.video, w, h, [(this.frame = (this.frame ?? 0) + 1) % 2 ? 800 : 1280]);
          for (const value of values) {
            if (!this.running) return;
            await this.onCode(value);
          }
          this.failures = 0;
          scanInfo.frames++;
          this.onStatus?.(`${scanInfo.engine} · ${w}×${h} · ${scanInfo.frames}`);
        } catch (err) {
          // Single-frame errors are harmless, but a persistent failure must not stay silent.
          if (++this.failures === 5) this.onError?.(err);
          this.onStatus?.(`error: ${err?.message || err}`);
        }
      }
      await new Promise((resolve) => setTimeout(resolve, 150));
    }
  }

  stop() {
    this.stopped = true;
    this.running = false;
    this.stream?.getTracks().forEach((track) => track.stop());
    this.stream = null;
    if (this.video) this.video.srcObject = null;
  }
}
