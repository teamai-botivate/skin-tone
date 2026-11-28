'use client';

import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  X,
  RefreshCw,
  Timer,
  Upload,
  Sun,
  User,
  Sparkles,
  Maximize2,
  Shirt,
} from 'lucide-react';

interface InstructionTip {
  title: string;
  detail: string;
  icon: 'sun' | 'user' | 'sparkles' | 'maximize' | 'shirt';
}

const INSTRUCTIONS: Record<
  'face' | 'body',
  {
    title: string;
    tips: InstructionTip[];
  }
> = {
  face: {
    title: 'How to take your face selfie',
    tips: [
      {
        title: 'Full, natural front light',
        detail: 'Face a window or soft front light so your skin tone is illuminated evenly without harsh shadows.',
        icon: 'sun',
      },
      {
        title: 'Full face in focus',
        detail: 'Look directly into the camera lens with your entire face clearly visible from forehead to chin.',
        icon: 'user',
      },
      {
        title: 'Clear facial features',
        detail: 'Keep hair tucked behind ears or off forehead; remove sunglasses, hats, or heavy beauty filters.',
        icon: 'sparkles',
      },
      {
        title: 'Eye-level portrait',
        detail: 'Hold phone at arm’s length at eye level for a natural, shoulders-up portrait.',
        icon: 'maximize',
      },
    ],
  },
  body: {
    title: 'How to take your full body selfie',
    tips: [
      {
        title: 'Full, natural light',
        detail: 'Stand in a bright room facing the light. Avoid standing with bright windows directly behind you.',
        icon: 'sun',
      },
      {
        title: 'Head-to-toe in frame',
        detail: 'Ensure your entire body — from the top of your head down to your shoes/feet — is visible.',
        icon: 'maximize',
      },
      {
        title: 'Position 6–8 ft away',
        detail: 'Prop phone upright at waist/chest height, use the built-in timer, and step back into frame.',
        icon: 'user',
      },
      {
        title: 'Natural posture & attire',
        detail: 'Stand upright with arms relaxed by your sides. Everyday fitted clothing works best.',
        icon: 'shirt',
      },
    ],
  },
};

function renderTipIcon(icon: InstructionTip['icon'], className = 'size-4 shrink-0') {
  switch (icon) {
    case 'sun':
      return <Sun className={className} />;
    case 'user':
      return <User className={className} />;
    case 'sparkles':
      return <Sparkles className={className} />;
    case 'maximize':
      return <Maximize2 className={className} />;
    case 'shirt':
      return <Shirt className={className} />;
  }
}

export function CameraCapture({
  onCapture,
  onClose,
  mode = 'face',
}: {
  onCapture: (dataUrl: string) => void;
  onClose: () => void;
  mode?: 'face' | 'body';
}) {
  const [mounted, setMounted] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const [isLandscape, setIsLandscape] = useState(false);
  const [facingMode, setFacingMode] = useState<'user' | 'environment'>('user');
  const [timerSeconds, setTimerSeconds] = useState<0 | 3 | 5>(mode === 'body' ? 3 : 0);
  const [countdown, setCountdown] = useState<number | null>(null);

  // Live selfie instruction states
  const [activeTipIndex, setActiveTipIndex] = useState(0);
  const [showGuideModal, setShowGuideModal] = useState(false);

  const currentGuide = INSTRUCTIONS[mode];
  const activeTip = currentGuide.tips[activeTipIndex] || currentGuide.tips[0];

  useEffect(() => {
    setMounted(true);
  }, []);

  // Lock body scroll while camera is open so nothing scrolls behind it
  useEffect(() => {
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, []);

  // Auto-cycle through the 4 live tips every 4.5s so user reads each while framing/posing
  useEffect(() => {
    if (!ready || countdown !== null) return;
    const interval = window.setInterval(() => {
      setActiveTipIndex((prev) => (prev + 1) % currentGuide.tips.length);
    }, 4500);
    return () => window.clearInterval(interval);
  }, [ready, countdown, currentGuide.tips.length]);

  useEffect(() => {
    let cancelled = false;
    setReady(false);
    setError(null);

    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }

    if (!navigator.mediaDevices?.getUserMedia) {
      setError('Camera access isn’t available in this browser. Please enable camera access in your browser settings.');
      return;
    }

    navigator.mediaDevices
      .getUserMedia({
        video: {
          facingMode: { ideal: facingMode },
          width: { ideal: 1920 },
          height: { ideal: 1080 },
        },
        audio: false,
      })
      .then((stream) => {
        if (cancelled) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.onloadedmetadata = () => {
            setReady(true);
            if (videoRef.current) {
              setIsLandscape(videoRef.current.videoWidth > videoRef.current.videoHeight);
            }
          };
        }
      })
      .catch(() => {
        if (!cancelled) {
          setError(
            'We couldn’t access your camera. Please check your browser’s camera permission and ensure no other app is using the webcam.',
          );
        }
      });

    return () => {
      cancelled = true;
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((track) => track.stop());
        streamRef.current = null;
      }
    };
  }, [facingMode]);

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (event) => {
      const raw = event.target?.result as string;
      if (!raw) return;
      const img = new Image();
      img.onload = () => {
        const maxDim = 1600;
        let { width, height } = img;
        if (width > maxDim || height > maxDim) {
          if (width > height) {
            height = Math.round((height * maxDim) / width);
            width = maxDim;
          } else {
            width = Math.round((width * maxDim) / height);
            height = maxDim;
          }
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.drawImage(img, 0, 0, width, height);
          onCapture(canvas.toDataURL('image/jpeg', 0.92));
        } else {
          onCapture(raw);
        }
      };
      img.onerror = () => onCapture(raw);
      img.src = raw;
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const executeCapture = () => {
    const video = videoRef.current;
    if (!video || !ready) return;
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    if (facingMode === 'user') {
      // Mirror horizontally for front-facing camera
      ctx.translate(canvas.width, 0);
      ctx.scale(-1, 1);
    }
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    onCapture(canvas.toDataURL('image/jpeg', 0.92));
  };

  const handleCaptureClick = () => {
    if (countdown !== null) return;
    if (timerSeconds === 0) {
      executeCapture();
      return;
    }

    setCountdown(timerSeconds);
    let current = timerSeconds;
    const interval = window.setInterval(() => {
      current -= 1;
      if (current <= 0) {
        window.clearInterval(interval);
        setCountdown(null);
        executeCapture();
      } else {
        setCountdown(current);
      }
    }, 1000);
  };

  const toggleCamera = () => {
    setFacingMode((prev) => (prev === 'user' ? 'environment' : 'user'));
  };

  const cycleTimer = () => {
    setTimerSeconds((prev) => (prev === 0 ? 3 : prev === 3 ? 5 : 0));
  };

  if (!mounted || typeof document === 'undefined') {
    return null;
  }

  return createPortal(
    <div
      className="fixed inset-0 z-[99999] flex flex-col justify-between bg-black text-white h-[100dvh] w-full overflow-hidden select-none touch-none"
      role="dialog"
      aria-modal="true"
      aria-label={mode === 'body' ? 'Take full body selfie' : 'Take a selfie'}
    >
      {/* Top action bar: Mode title & Upload + Close buttons */}
      <header className="h-14 sm:h-16 shrink-0 w-full px-4 flex items-center justify-between z-20">
        <div className="flex items-center gap-2">
          <span className="rounded-full bg-white/15 px-3.5 py-1 text-xs font-semibold tracking-wide text-white backdrop-blur-md border border-white/10">
            {mode === 'body' ? 'Full Body Selfie' : 'Face Selfie'}
          </span>

          {/* Quick Guide Trigger for Mobile & Small Screens */}
          <button
            type="button"
            onClick={() => setShowGuideModal(true)}
            data-testid="button-camera-guide-toggle"
            aria-label="Open selfie guidance tips"
            className="focus-ring inline-flex items-center gap-1.5 rounded-full bg-white/10 hover:bg-white/20 px-3 py-1 text-xs font-semibold text-white/90 backdrop-blur-md border border-white/10 transition active:scale-95"
          >
            <Sparkles size={12} className="text-[#D9BC96]" />
            <span className="hidden xs:inline">Selfie</span> Guide
          </button>
        </div>

        <div className="flex items-center gap-2">
          {/* Upload photo button inside camera view */}
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            data-testid="button-camera-upload"
            aria-label="Upload photo from device"
            className="focus-ring inline-flex items-center gap-1.5 rounded-full bg-white/20 px-3 py-1.5 text-xs font-bold text-white hover:bg-white/30 transition backdrop-blur-md border border-white/15 active:scale-95 shadow-xs"
          >
            <Upload size={13} />
            <span className="hidden sm:inline">Upload Photo</span>
            <span className="sm:hidden">Upload</span>
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={handleFileUpload}
          />

          <button
            type="button"
            onClick={onClose}
            data-testid="button-camera-close"
            aria-label="Close camera"
            className="focus-ring grid size-9 place-items-center rounded-full bg-white/15 text-white hover:bg-white/25 transition backdrop-blur-md border border-white/10 active:scale-95"
          >
            <X size={17} />
          </button>
        </div>
      </header>

      {/* Main Viewport: Viewfinder centered with live sidebar guidance on desktop */}
      <main className="flex-1 min-h-0 w-full flex items-center justify-center px-3 sm:px-6 py-1 overflow-hidden">
        {error ? (
          <div className="max-w-sm rounded-2xl bg-[#1c1c1c] p-6 text-center text-white border border-white/10 shadow-2xl">
            <p className="font-semibold text-base text-white">Camera unavailable</p>
            <p className="mt-2 text-sm leading-relaxed text-white/70">{error}</p>
            <div className="mt-5 flex items-center justify-center gap-3">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                data-testid="button-camera-error-upload"
                className="focus-ring inline-flex items-center gap-2 rounded-full bg-[#D9BC96] px-5 py-2.5 text-sm font-bold text-[#194A49] shadow-md hover:bg-[#cfaf86]"
              >
                <Upload size={15} />
                <span>Upload Photo Instead</span>
              </button>
              <button
                type="button"
                onClick={onClose}
                data-testid="button-camera-dismiss"
                className="focus-ring rounded-full border border-white/20 px-4 py-2.5 text-sm font-bold text-white hover:bg-white/10"
              >
                Close
              </button>
            </div>
          </div>
        ) : (
          <div className="flex items-center justify-center gap-5 lg:gap-8 h-full max-h-full max-w-6xl w-full">
            {/* Camera Viewfinder Frame: adapts dynamically to remaining height without overflowing */}
            <div
              className={`relative overflow-hidden rounded-[1.6rem] sm:rounded-[2rem] border-2 border-white/20 bg-black shadow-2xl flex items-center justify-center h-full max-h-full w-auto max-w-full ${
                isLandscape
                  ? 'aspect-[4/3] sm:aspect-video'
                  : mode === 'body'
                  ? 'aspect-[3/4] sm:aspect-[9/16]'
                  : 'aspect-[3/4]'
              }`}
            >
              <video
                ref={videoRef}
                autoPlay
                playsInline
                muted
                className={`size-full object-cover ${facingMode === 'user' ? 'scale-x-[-1]' : ''}`}
                data-testid="video-camera-preview"
              />

              {!ready && (
                <div className="absolute inset-0 grid place-items-center text-sm text-white/70 bg-black/80">
                  <div className="flex flex-col items-center gap-2">
                    <RefreshCw className="animate-spin text-[#D9BC96]" size={24} />
                    <span>Connecting camera…</span>
                  </div>
                </div>
              )}

              {/* Countdown Overlay */}
              {countdown !== null && (
                <div className="absolute inset-0 grid place-items-center bg-black/50 backdrop-blur-[2px]">
                  <span className="font-serif text-8xl font-bold text-white drop-shadow-[0_4px_16px_rgba(0,0,0,0.8)] animate-pulse">
                    {countdown}
                  </span>
                </div>
              )}

              {/* Live In-Viewfinder Guidance Overlays (Visible during selfie taking) */}
              {ready && countdown === null && (
                <div className="pointer-events-none absolute inset-0 flex flex-col justify-between p-3 sm:p-4">
                  {/* Top Pill: Active instruction title & step indicator */}
                  <div className="mx-auto flex items-center gap-2 rounded-full bg-black/75 px-3.5 py-1 text-[11px] sm:text-xs font-semibold text-white/95 backdrop-blur-md border border-white/20 shadow-md">
                    <span className="text-[#D9BC96]">{renderTipIcon(activeTip.icon, 'size-3.5')}</span>
                    <span>
                      Tip {activeTipIndex + 1}/4 · {activeTip.title}
                    </span>
                  </div>

                  {/* Framing Silhouette Guide */}
                  {mode === 'body' ? (
                    <div className="mx-auto my-auto w-3/5 sm:w-1/2 h-4/5 rounded-3xl border-2 border-dashed border-white/35" />
                  ) : (
                    <div className="mx-auto my-auto aspect-[3/4] h-3/5 rounded-full border-2 border-dashed border-white/35" />
                  )}

                  {/* Bottom Card: Live actionable instruction detail & step dots */}
                  <div className="pointer-events-auto mx-auto w-full max-w-sm px-1">
                    <div className="rounded-xl bg-black/80 backdrop-blur-md px-3.5 py-2 text-center border border-white/20 shadow-xl transition-all duration-300">
                      <p className="text-[11px] sm:text-xs text-white/95 leading-relaxed font-medium">
                        {activeTip.detail}
                      </p>
                      {/* Interactive Step Dots */}
                      <div className="mt-1.5 flex items-center justify-center gap-1.5">
                        {currentGuide.tips.map((_, i) => (
                          <button
                            key={i}
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setActiveTipIndex(i);
                            }}
                            className={`h-1.5 rounded-full transition-all ${
                              activeTipIndex === i
                                ? 'w-4 bg-[#D9BC96]'
                                : 'w-1.5 bg-white/35 hover:bg-white/70'
                            }`}
                            aria-label={`Jump to tip ${i + 1}`}
                          />
                        ))}
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Desktop Side Guide Panel: Appears right next to viewfinder during selfie taking */}
            <aside
              className="hidden lg:flex flex-col justify-between w-80 xl:w-88 max-h-[85vh] shrink-0 rounded-2xl bg-[#141414]/90 backdrop-blur-xl border border-white/15 p-5 text-white shadow-2xl"
              aria-label="Selfie instructions"
            >
              <div>
                <div className="flex items-center gap-2 text-[#D9BC96] text-[11px] font-bold uppercase tracking-wider">
                  <Sparkles size={14} />
                  <span>{currentGuide.title}</span>
                </div>
                <p className="mt-1 text-xs text-white/65 leading-relaxed">
                  Real-time tips while you pose in front of the camera:
                </p>

                <div className="mt-4 space-y-2.5">
                  {currentGuide.tips.map((tip, idx) => {
                    const isActive = activeTipIndex === idx;
                    return (
                      <button
                        key={tip.title}
                        type="button"
                        onClick={() => setActiveTipIndex(idx)}
                        className={`w-full text-left rounded-xl p-3 transition border ${
                          isActive
                            ? 'bg-white/15 border-[#D9BC96]/60 shadow-md ring-1 ring-[#D9BC96]/40'
                            : 'bg-white/5 border-white/10 hover:bg-white/10'
                        }`}
                      >
                        <div className="flex items-start gap-2.5">
                          <div
                            className={`grid size-7 place-items-center rounded-lg shrink-0 transition ${
                              isActive ? 'bg-[#D9BC96] text-[#194A49]' : 'bg-white/10 text-white/70'
                            }`}
                          >
                            {renderTipIcon(tip.icon, 'size-3.5')}
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center justify-between">
                              <span
                                className={`text-xs font-bold leading-snug ${
                                  isActive ? 'text-[#D9BC96]' : 'text-white'
                                }`}
                              >
                                {tip.title}
                              </span>
                              {isActive && (
                                <span className="text-[10px] font-bold text-[#D9BC96] bg-[#D9BC96]/20 px-1.5 py-0.2 rounded">
                                  Now
                                </span>
                              )}
                            </div>
                            <p className="mt-1 text-[11px] leading-relaxed text-white/75">
                              {tip.detail}
                            </p>
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="mt-4 pt-3 border-t border-white/10 flex items-center justify-between text-[11px] text-white/50">
                <span>Tips cycle while posing</span>
                <span className="text-[#D9BC96] font-semibold">4 tips</span>
              </div>
            </aside>
          </div>
        )}
      </main>

      {/* Shutter Button & Controls: Fixed at bottom with safe padding, NEVER cut off */}
      {!error && (
        <footer className="shrink-0 w-full max-w-md mx-auto flex flex-col items-center justify-center pt-1.5 pb-4 sm:pb-6 px-4 z-20">
          <div className="flex items-center justify-center gap-6 sm:gap-8 w-full">
            {/* Timer button (Side of click button) */}
            <button
              type="button"
              onClick={cycleTimer}
              disabled={countdown !== null}
              data-testid="button-camera-timer"
              aria-label="Toggle camera timer"
              className={`focus-ring flex flex-col items-center justify-center size-11 sm:size-12 rounded-full transition active:scale-95 border ${
                timerSeconds > 0
                  ? 'bg-[#D9BC96] text-[#194A49] border-[#D9BC96] shadow-md shadow-[#D9BC96]/20'
                  : 'bg-white/20 text-white border-white/25 hover:bg-white/30'
              }`}
              title="Camera timer"
            >
              <Timer size={16} />
              <span className="text-[9px] sm:text-[9.5px] font-bold mt-0.5 leading-none">
                {timerSeconds === 0 ? 'Off' : `${timerSeconds}s`}
              </span>
            </button>

            {/* Shutter Click Button (Center) */}
            <button
              type="button"
              onClick={handleCaptureClick}
              disabled={!ready || countdown !== null}
              data-testid="button-camera-capture"
              aria-label="Capture photo"
              className="focus-ring grid size-16 sm:size-18 place-items-center rounded-full border-4 border-white bg-white/20 transition-transform hover:scale-105 active:scale-95 disabled:opacity-40 shadow-xl"
            >
              <span className="size-12 sm:size-14 rounded-full bg-white shadow-lg" />
            </button>

            {/* Flip / Switch camera button (Side of click button) */}
            <button
              type="button"
              onClick={toggleCamera}
              disabled={countdown !== null}
              data-testid="button-camera-flip"
              aria-label="Switch camera"
              className="focus-ring flex flex-col items-center justify-center size-11 sm:size-12 rounded-full border border-white/25 bg-white/20 text-white hover:bg-white/30 transition active:scale-95"
              title="Switch camera"
            >
              <RefreshCw size={15} />
              <span className="text-[9px] sm:text-[9.5px] font-bold mt-0.5 leading-none">
                {facingMode === 'user' ? 'Front' : 'Rear'}
              </span>
            </button>
          </div>

          <p className="mt-1.5 text-[11px] sm:text-xs text-white/75 text-center">
            {countdown !== null
              ? 'Get into position!'
              : timerSeconds > 0
              ? `Tapping capture starts a ${timerSeconds}s countdown`
              : 'Tap to capture your selfie'}
          </p>
        </footer>
      )}

      {/* Mobile / Full Guide Sheet Modal (opened via header button) */}
      {showGuideModal && (
        <div
          className="fixed inset-0 z-[100000] flex items-end sm:items-center justify-center bg-black/70 backdrop-blur-sm p-3"
          onClick={() => setShowGuideModal(false)}
        >
          <div
            className="w-full max-w-md rounded-2xl bg-[#1c1c1c] border border-white/15 p-5 text-white shadow-2xl animate-in fade-in slide-in-from-bottom duration-200"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <div className="flex items-center gap-2 text-[#D9BC96] text-xs font-bold uppercase tracking-wider">
                <Sparkles size={14} />
                <span>{currentGuide.title}</span>
              </div>
              <button
                type="button"
                onClick={() => setShowGuideModal(false)}
                className="grid size-7 place-items-center rounded-full bg-white/10 text-white hover:bg-white/20 transition"
              >
                <X size={15} />
              </button>
            </div>

            <div className="mt-3.5 space-y-2.5 max-h-[60vh] overflow-y-auto">
              {currentGuide.tips.map((tip, idx) => (
                <div
                  key={tip.title}
                  onClick={() => {
                    setActiveTipIndex(idx);
                    setShowGuideModal(false);
                  }}
                  className="flex items-start gap-3 rounded-xl bg-white/5 p-3 border border-white/10 cursor-pointer hover:bg-white/10 transition"
                >
                  <div className="grid size-8 place-items-center rounded-lg bg-[#D9BC96]/20 text-[#D9BC96] shrink-0 mt-0.5">
                    {renderTipIcon(tip.icon, 'size-4')}
                  </div>
                  <div className="min-w-0 flex-1">
                    <span className="text-xs font-bold text-white block">{tip.title}</span>
                    <p className="mt-0.5 text-xs text-white/70 leading-relaxed">{tip.detail}</p>
                  </div>
                </div>
              ))}
            </div>

            <div className="mt-4 pt-3 border-t border-white/10">
              <button
                type="button"
                onClick={() => setShowGuideModal(false)}
                className="w-full rounded-full bg-[#D9BC96] py-2.5 text-xs font-bold text-[#194A49] shadow hover:bg-[#cfaf86] transition"
              >
                Got it · Ready to Pose
              </button>
            </div>
          </div>
        </div>
      )}
    </div>,
    document.body
  );
}
