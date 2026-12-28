// Scan a book's barcode with the camera. Reading the barcode happens on the
// phone: the phone's own barcode reader when the system has one, otherwise a
// small reader built into the app. The camera picture never leaves the phone.
import { useEffect, useRef, useState } from 'react';
import { Button } from '../../ui/bits';
import { Field, Sheet, TextInput } from '../../ui/Sheet';
import { hapticSuccess } from '../../lib/native';
import { toIsbn13 } from './bookLogic';

export type Detect = (video: HTMLVideoElement, canvas: HTMLCanvasElement) => Promise<string | null>;

interface NativeDetector { detect: (src: CanvasImageSource) => Promise<{ rawValue: string }[]> }
interface NativeDetectorClass {
  new (opts: { formats: string[] }): NativeDetector;
  getSupportedFormats?: () => Promise<string[]>;
}

/** The fastest barcode reader this device has, for the given kinds of barcode. */
export async function makeDetector(formats: ('ean_13' | 'ean_8' | 'upc_a' | 'upc_e')[] = ['ean_13']): Promise<Detect> {
  const Native = (window as unknown as { BarcodeDetector?: NativeDetectorClass }).BarcodeDetector;
  if (Native) {
    try {
      const supported = (await Native.getSupportedFormats?.()) ?? [];
      const use = formats.filter((f) => supported.includes(f));
      if (use.length) {
        const d = new Native({ formats: use });
        return async (video) => {
          const found = await d.detect(video);
          return found[0]?.rawValue ?? null;
        };
      }
    } catch { /* fall through to the built-in reader */ }
  }
  // Built-in reader, loaded only when needed.
  const z = await import('@zxing/library');
  const reader = new z.MultiFormatReader();
  const hints = new Map();
  const map = { ean_13: z.BarcodeFormat.EAN_13, ean_8: z.BarcodeFormat.EAN_8, upc_a: z.BarcodeFormat.UPC_A, upc_e: z.BarcodeFormat.UPC_E };
  hints.set(z.DecodeHintType.POSSIBLE_FORMATS, formats.map((f) => map[f]));
  hints.set(z.DecodeHintType.TRY_HARDER, true);
  reader.setHints(hints);
  return async (video, canvas) => {
    const w = video.videoWidth; const h = video.videoHeight;
    if (!w || !h) return null;
    // Only the middle band, where the guide is: faster and fewer mistakes.
    const bandH = Math.round(h * 0.4);
    canvas.width = w; canvas.height = bandH;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return null;
    ctx.drawImage(video, 0, Math.round((h - bandH) / 2), w, bandH, 0, 0, w, bandH);
    try {
      const bmp = new z.BinaryBitmap(new z.HybridBinarizer(new z.HTMLCanvasElementLuminanceSource(canvas)));
      return reader.decodeWithState(bmp).getText();
    } catch {
      return null; // nothing found in this frame
    }
  };
}

export function ScanBookSheet({ open, onClose, onFound }: { open: boolean; onClose: () => void; onFound: (isbn: string) => void }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [notBook, setNotBook] = useState(false);
  const [typed, setTyped] = useState('');
  const foundRef = useRef(onFound);
  foundRef.current = onFound;

  useEffect(() => {
    if (!open) { setError(null); setNotBook(false); setTyped(''); return; }
    let stream: MediaStream | null = null;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | null = null;

    const stop = () => {
      stopped = true;
      if (timer) clearTimeout(timer);
      stream?.getTracks().forEach((t) => t.stop());
      if (videoRef.current) videoRef.current.srcObject = null;
    };

    (async () => {
      if (!navigator.mediaDevices?.getUserMedia) { setError('The camera isn’t available here. Type the number under the barcode instead.'); return; }
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 720 } },
          audio: false,
        });
      } catch {
        if (!stopped) setError('The app couldn’t use the camera. You can allow it in the phone’s settings, or type the number under the barcode.');
        return;
      }
      if (stopped) { stream.getTracks().forEach((t) => t.stop()); return; }
      const video = videoRef.current;
      if (!video) return;
      video.srcObject = stream;
      void video.play().catch(() => {});
      const detect = await makeDetector().catch(() => null);
      if (!detect) { setError('Barcode reading isn’t available on this device. Type the number under the barcode instead.'); return; }

      const loop = async () => {
        if (stopped) return;
        const v = videoRef.current; const c = canvasRef.current;
        if (v && c && v.readyState >= 2) {
          const raw = await detect(v, c).catch(() => null);
          if (stopped) return;
          if (raw) {
            const isbn = toIsbn13(raw);
            if (isbn) { stop(); hapticSuccess(); foundRef.current(isbn); return; }
            setNotBook(true); // a shop barcode, not a book's
          }
        }
        timer = setTimeout(() => { void loop(); }, 180);
      };
      void loop();
    })();

    return stop;
  }, [open]);

  const typedIsbn = toIsbn13(typed);

  return (
    <Sheet open={open} onClose={onClose} title="Scan the barcode">
      {error ? (
        <p style={{ background: 'var(--surface-tint)', borderRadius: 'var(--r-md)', padding: 14, fontSize: 13, lineHeight: 1.5, color: 'var(--text-secondary)', marginBottom: 14 }}>{error}</p>
      ) : (
        <>
          <div className="lr-scan-box">
            <video ref={videoRef} playsInline muted />
            <span className="lr-scan-guide" aria-hidden><span className="lr-scan-line" /></span>
          </div>
          <p style={{ fontSize: 12, color: notBook ? 'var(--bad)' : 'var(--text-secondary)', textAlign: 'center', margin: '10px 0 16px', lineHeight: 1.45 }}>
            {notBook ? 'That’s a shop barcode, not the book’s. Look for the one starting 978 or 979, usually on the back.' : 'Hold the barcode on the back of the book inside the box.'}
          </p>
        </>
      )}
      <canvas ref={canvasRef} style={{ display: 'none' }} />
      <Field label="Or type the number under the barcode">
        <div style={{ display: 'flex', gap: 8 }}>
          <TextInput inputMode="numeric" value={typed} placeholder="978…" onChange={(e) => setTyped(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter' && typedIsbn) onFound(typedIsbn); }} />
          <Button variant="ghost" disabled={!typedIsbn} onClick={() => { if (typedIsbn) onFound(typedIsbn); }}>Use it</Button>
        </div>
      </Field>
      {typed.replace(/\D/g, '').length >= 10 && !typedIsbn && (
        <p style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: -6 }}>That number doesn’t look like a book’s. Check the digits?</p>
      )}
    </Sheet>
  );
}
