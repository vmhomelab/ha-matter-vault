// QR code detection: native BarcodeDetector where available, jsQR (vendored) otherwise.

let jsQRPromise;

function loadJsQR() {
  if (window.jsQR) return Promise.resolve(window.jsQR);
  jsQRPromise ??= new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = new URL("./vendor/jsQR.js", import.meta.url).href;
    script.onload = () => (window.jsQR ? resolve(window.jsQR) : reject(new Error("jsQR missing")));
    script.onerror = () => {
      jsQRPromise = undefined;
      reject(new Error("jsQR could not be loaded"));
    };
    document.head.appendChild(script);
  });
  return jsQRPromise;
}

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
  constructor(video, onCode) {
    this.video = video;
    this.onCode = onCode;
    this.stream = null;
    this.running = false;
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
          const values = await decodeSource(this.video, w, h, [800]);
          for (const value of values) {
            if (!this.running) return;
            await this.onCode(value);
          }
        } catch {
          // ignore single-frame errors and keep scanning
        }
      }
      await new Promise((resolve) => setTimeout(resolve, 250));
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
