import { useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import jsQR from 'jsqr';
import { Sheet } from './Sheet';
import { encodeSyncQr, decodeSyncQr } from '../lib/sync';
import { hapticSuccess } from '../lib/native';

export function SyncQrCode({ url, pin }: { url: string; pin: string }) {
  const [src, setSrc] = useState<string>('');

  useEffect(() => {
    let cancelled = false;
    const payload = encodeSyncQr(url, pin);
    QRCode.toDataURL(payload, {
      width: 192,
      margin: 2,
      color: { dark: '#141a2b', light: '#ffffff' },
    })
      .then((dataUrl) => {
        if (!cancelled) setSrc(dataUrl);
      })
      .catch(() => {
        if (!cancelled) setSrc('');
      });
    return () => { cancelled = true; };
  }, [url, pin]);

  if (!src) return null;

  return (
    <div
      style={{
        display: 'inline-flex',
        flexDirection: 'column',
        alignItems: 'center',
        gap: 6,
        background: '#ffffff',
        padding: 10,
        borderRadius: 'var(--r-sm)',
        boxShadow: 'var(--shadow-card)',
        flexShrink: 0,
      }}
    >
      <img
        src={src}
        alt="PC sync pairing QR code"
        width={152}
        height={152}
        style={{ display: 'block', borderRadius: 6 }}
      />
      <span style={{ fontSize: 11, fontWeight: 500, color: '#33405c' }}>
        Scan with phone
      </span>
    </div>
  );
}

export function QrScannerSheet({
  open,
  onClose,
  onScanned,
}: {
  open: boolean;
  onClose: () => void;
  onScanned: (pair: { url: string; pin: string }) => void;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const timerRef = useRef<number | null>(null);
  const onScannedRef = useRef(onScanned);
  const onCloseRef = useRef(onClose);
  onScannedRef.current = onScanned;
  onCloseRef.current = onClose;

  const [error, setError] = useState<string | null>(null);

  const stopCamera = () => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        try { track.stop(); } catch { /* ignore */ }
      }
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  };

  useEffect(() => {
    if (!open) {
      stopCamera();
      setError(null);
      return;
    }

    let cancelled = false;
    setError(null);

    if (!navigator.mediaDevices?.getUserMedia) {
      setError('Camera is unavailable here. You can enter the PC address and 6-digit PIN manually below.');
      return;
    }

    navigator.mediaDevices
      .getUserMedia({ video: { facingMode: 'environment' }, audio: false })
      .then((stream) => {
        if (cancelled) {
          for (const t of stream.getTracks()) t.stop();
          return;
        }
        streamRef.current = stream;
        const video = videoRef.current;
        if (!video) return;
        video.srcObject = stream;
        void video.play().catch(() => {});

        timerRef.current = window.setInterval(() => {
          const v = videoRef.current;
          const canvas = canvasRef.current;
          if (!v || !canvas || v.readyState < 2) return;
          const w = v.videoWidth;
          const h = v.videoHeight;
          if (!w || !h) return;
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d', { willReadFrequently: true });
          if (!ctx) return;
          ctx.drawImage(v, 0, 0, w, h);
          const img = ctx.getImageData(0, 0, w, h);
          const code = jsQR(img.data, w, h, { inversionAttempts: 'dontInvert' });
          if (code?.data) {
            const parsed = decodeSyncQr(code.data);
            if (parsed) {
              stopCamera();
              hapticSuccess();
              onScannedRef.current(parsed);
              onCloseRef.current();
            }
          }
        }, 160);
      })
      .catch(() => {
        if (!cancelled) {
          setError('Camera permission was denied or unavailable. Enter the PC address and 6-digit PIN manually instead.');
        }
      });

    return () => {
      cancelled = true;
      stopCamera();
    };
  }, [open]);

  return (
    <Sheet open={open} onClose={onClose} title="Scan PC QR code">
      {error ? (
        <div
          style={{
            background: 'var(--surface-tint)',
            borderRadius: 'var(--r-md)',
            padding: 16,
            fontSize: 14,
            lineHeight: 1.5,
            color: 'var(--text-secondary)',
            textAlign: 'center',
          }}
        >
          {error}
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 12 }}>
          <div
            style={{
              width: '100%',
              maxWidth: 320,
              aspectRatio: '1 / 1',
              borderRadius: 'var(--r-md)',
              overflow: 'hidden',
              background: '#0d101b',
              position: 'relative',
              border: '1px solid var(--line)',
            }}
          >
            <video
              ref={videoRef}
              playsInline
              muted
              style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
            />
            <div
              aria-hidden
              style={{
                position: 'absolute',
                inset: '18%',
                borderRadius: 'var(--r-md)',
                border: '2px solid rgba(244, 217, 181, 0.85)',
                boxShadow: '0 0 0 999px rgba(0, 0, 0, 0.32)',
                pointerEvents: 'none',
              }}
            />
          </div>
          <canvas ref={canvasRef} style={{ display: 'none' }} />
          <p style={{ fontSize: 12, color: 'var(--text-secondary)', textAlign: 'center', lineHeight: 1.5 }}>
            On Windows, open Settings → Local Wi-Fi sync → Start hosting, then point your camera at the QR code.
          </p>
        </div>
      )}
    </Sheet>
  );
}
