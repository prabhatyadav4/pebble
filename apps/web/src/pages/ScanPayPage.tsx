import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { SketchButton } from '../design-system/SketchButton';
import { SketchCard } from '../design-system/SketchCard';
import { SketchInput } from '../design-system/SketchInput';
import { SketchTag } from '../design-system/SketchTag';

function getPublicId(value: string): string | null {
  const trimmed = value.trim();
  if (/^[A-Za-z0-9_-]{12,24}$/.test(trimmed)) {
    return trimmed;
  }
  try {
    const url = new URL(trimmed);
    if (
      url.protocol !== 'https:' &&
      !(url.protocol === 'http:' && url.hostname === 'localhost')
    ) {
      return null;
    }
    const match = url.pathname.match(/^\/pay\/([A-Za-z0-9_-]{12,24})\/?$/);
    return match?.[1] ?? null;
  } catch {
    return null;
  }
}

export function ScanPayPage() {
  const navigate = useNavigate();
  const videoRef = useRef<HTMLVideoElement>(null);
  const [cameraEnabled, setCameraEnabled] = useState(false);
  const [manualCode, setManualCode] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!cameraEnabled || !videoRef.current) {
      return;
    }

    let active = true;
    let stopScanner: (() => void) | undefined;
    const startScanner = async () => {
      try {
        const { BrowserQRCodeReader } = await import('@zxing/browser');
        if (!active || !videoRef.current) {
          return;
        }
        const reader = new BrowserQRCodeReader();
        const controls = await reader.decodeFromVideoDevice(
          undefined,
          videoRef.current,
          (result, _decodeError, scannerControls) => {
            if (!result || !active) {
              return;
            }
            scannerControls.stop();
            const publicId = getPublicId(result.getText());
            if (!publicId) {
              setError(
                'That QR code is not a Pebble payment link. Try another code or enter a Pebble ID.',
              );
              setCameraEnabled(false);
              return;
            }
            setCameraEnabled(false);
            navigate(`/pay/${encodeURIComponent(publicId)}`);
          },
        );
        if (active) {
          stopScanner = controls.stop;
        } else {
          controls.stop();
        }
      } catch (cameraError: unknown) {
        if (active) {
          const denied =
            cameraError instanceof DOMException &&
            (cameraError.name === 'NotAllowedError' ||
              cameraError.name === 'SecurityError');
          setError(
            denied
              ? 'Camera access was denied. Allow camera access in your browser settings, or enter a Pebble ID below.'
              : 'We could not start the camera. Enter a Pebble ID below instead.',
          );
          setCameraEnabled(false);
        }
      }
    };
    void startScanner();

    return () => {
      active = false;
      stopScanner?.();
    };
  }, [cameraEnabled, navigate]);

  function submitManualCode(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const publicId = getPublicId(manualCode);
    if (!publicId) {
      setError('Enter a Pebble public ID or a link ending in /pay/<publicId>.');
      return;
    }
    setError(null);
    navigate(`/pay/${encodeURIComponent(publicId)}`);
  }

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <section className="grid items-center gap-5 sm:grid-cols-[1fr_0.8fr]">
        <div className="space-y-3">
          <SketchTag>Scan & Pay</SketchTag>
          <h1 className="font-heading text-4xl font-semibold">Find a Pebble</h1>
          <p className="text-pencil">
            Scan a receive code or type the public ID. Camera access is
            optional.
          </p>
        </div>
        <img
          alt="A buyer scans a Pebble QR code while the escrow keeps the exchange protected."
          className="mx-auto block h-auto w-full max-w-sm"
          height={1530}
          loading="lazy"
          src="/pebble-scan-pay.webp"
          width={2720}
        />
      </section>
      {error && (
        <p className="rounded-xl bg-shade p-4 text-ink" role="alert">
          {error}
        </p>
      )}
      <SketchCard className="space-y-4">
        <video
          aria-label="Camera preview for scanning a payment QR code"
          className={`max-h-96 w-full rounded-xl bg-ink object-cover ${
            cameraEnabled ? 'block' : 'hidden'
          }`}
          muted
          playsInline
          ref={videoRef}
        />
        <SketchButton
          className="w-full"
          onClick={() => {
            setError(null);
            setCameraEnabled((enabled) => !enabled);
          }}
          variant={cameraEnabled ? 'secondary' : 'primary'}
        >
          {cameraEnabled ? 'Stop camera' : 'Use camera'}
        </SketchButton>
      </SketchCard>
      <SketchCard>
        <form className="space-y-4" onSubmit={submitManualCode}>
          <SketchInput
            autoComplete="off"
            label="Pebble public ID or payment link"
            onChange={(event) => setManualCode(event.target.value)}
            placeholder="e.g. abc123… or https://app.example/pay/…"
            value={manualCode}
          />
          <SketchButton className="w-full" type="submit">
            Continue to send
          </SketchButton>
        </form>
      </SketchCard>
    </div>
  );
}
