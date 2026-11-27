import { useEffect, useRef } from 'react';

/**
 * Listens for rapid USB/Bluetooth HID barcode scanner keystrokes ending in Enter.
 * Ignores normal slow human typing or focused inputs unless the scan buffer builds rapidly (<60ms/char).
 */
export function useBarcodeScanner(opts: {
  enabled: boolean;
  onScan: (barcode: string) => void;
}): void {
  const { enabled, onScan } = opts;
  const onScanRef = useRef(onScan);
  onScanRef.current = onScan;

  useEffect(() => {
    if (!enabled) return;

    let buffer = '';
    let lastKeyTime = 0;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.altKey || e.metaKey) return;
      const now = Date.now();
      const elapsed = now - lastKeyTime;

      const activeTag = (document.activeElement?.tagName || '').toLowerCase();
      const isBarcodeInput =
        (document.activeElement as HTMLElement | null)?.dataset?.barcodeInput === '1';

      if (e.key === 'Enter') {
        const clean = buffer.trim();
        buffer = '';
        if (clean.length >= 4 && (elapsed < 120 || isBarcodeInput)) {
          if (activeTag !== 'input' && activeTag !== 'textarea') {
            e.preventDefault();
          }
          onScanRef.current(clean);
        }
        return;
      }

      if (e.key.length === 1) {
        if (elapsed > 90 && !isBarcodeInput) {
          buffer = e.key;
        } else {
          buffer += e.key;
        }
        lastKeyTime = now;
      } else if (elapsed > 200) {
        buffer = '';
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [enabled]);
}

/**
 * Uses the native Web BarcodeDetector API when available in Chromium/Android browsers.
 */
export async function detectBarcodeFromVideoElement(
  video: HTMLVideoElement
): Promise<string | null> {
  const BarcodeDetectorCtor = (window as unknown as { BarcodeDetector?: any }).BarcodeDetector;
  if (!BarcodeDetectorCtor || video.readyState < 2) return null;
  try {
    const detector = new BarcodeDetectorCtor({
      formats: ['ean_13', 'ean_8', 'code_128', 'code_39', 'upc_a', 'upc_e', 'qr_code'],
    });
    const barcodes = await detector.detect(video);
    if (Array.isArray(barcodes) && barcodes.length > 0 && barcodes[0]?.rawValue) {
      return String(barcodes[0].rawValue).trim();
    }
  } catch {
    // fallback silently when BarcodeDetector is unsupported
  }
  return null;
}
