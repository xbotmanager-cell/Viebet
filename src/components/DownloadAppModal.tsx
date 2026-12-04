import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Check,
  CheckCircle2,
  Compass,
  Copy,
  Download,
  Globe,
  Info,
  Laptop,
  MoreVertical,
  PlusSquare,
  Smartphone,
  Tablet,
} from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface DownloadAppModalProps {
  open: boolean;
  onClose: () => void;
}

function IOSShareIcon({ className = 'h-4 w-4' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <path d="M12 3v12" />
      <path d="m8 7 4-4 4 4" />
      <path d="M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7" />
    </svg>
  );
}

const VIEBET_URL = 'https://play.viebet.gt.tc';

export const DownloadAppModal: React.FC<DownloadAppModalProps> = ({ open, onClose }) => {
  const {
    deviceType,
    isIOS,
    isIOSSafari,
    isAndroidChrome,
    isDesktopChromium,
    browserName,
    isInstalled,
    canPromptInstall,
    installOutcome,
    promptInstall,
  } = usePWAInstall();

  const [copiedUrl, setCopiedUrl] = useState(false);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const handleInstallClick = async () => {
    await promptInstall();
  };

  const handleCopyUrl = async () => {
    try {
      await navigator.clipboard.writeText(VIEBET_URL);
      setCopiedUrl(true);
      window.setTimeout(() => setCopiedUrl(false), 1800);
    } catch {
      // Clipboard access unavailable
    }
  };

  const deviceBadgeLabel =
    deviceType === 'android'
      ? 'Android Device Detected'
      : deviceType === 'iphone'
        ? 'iPhone Detected'
        : deviceType === 'ipad'
          ? 'iPad Detected'
          : 'Desktop Browser Detected';

  const DeviceIcon =
    deviceType === 'ipad' ? Tablet : deviceType === 'desktop' ? Laptop : Smartphone;

  const androidManualSteps = [
    {
      title: 'Open VieBet using Google Chrome.',
      detail: `Visit ${VIEBET_URL} in Chrome on your Android phone.`,
      icon: Globe,
    },
    {
      title: 'Tap the three-dot menu.',
      detail: 'Located at the top-right corner of the Chrome toolbar.',
      icon: MoreVertical,
    },
    {
      title: 'Select Install app or Add to Home screen.',
      detail: 'Wait a moment if prompted to verify app installation.',
      icon: Download,
    },
    {
      title: 'Confirm installation.',
      detail: 'Tap Install in the confirmation dialog.',
      icon: CheckCircle2,
    },
    {
      title: 'Open VieBet from the Android home screen.',
      detail: 'Launch VieBet directly like a native app without browser bars.',
      icon: Smartphone,
    },
  ];

  const iosManualSteps = [
    {
      title: `Open ${VIEBET_URL} using Safari.`,
      detail: 'iPhone and iPad home-screen apps install directly through Apple Safari.',
      icon: Compass,
    },
    {
      title: 'Tap the Share icon.',
      detail: 'Tap the square-with-arrow Share button in Safari’s bottom or top bar.',
      icon: IOSShareIcon,
    },
    {
      title: 'Scroll down and select Add to Home Screen.',
      detail: 'Look for the plus-square icon inside the Safari Share sheet.',
      icon: PlusSquare,
    },
    {
      title: 'Confirm by tapping Add.',
      detail: 'Keep the name as VieBet and tap Add in the top-right corner.',
      icon: CheckCircle2,
    },
    {
      title: 'Find VieBet on the home screen and open it.',
      detail: 'Tap the new VieBet icon on your home screen for full-screen access.',
      icon: Smartphone,
    },
  ];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="download-viebet-title"
      className="fixed inset-0 z-50 flex flex-col overflow-y-auto bg-[#F4F5F0] text-zinc-900 dark:bg-[#14171A] dark:text-white"
    >
      {/* Top Sticky Header */}
      <div className="sticky top-0 z-10 border-b border-zinc-200 bg-white/95 px-4 py-3 backdrop-blur dark:border-white/10 dark:bg-[#1E2326]/95">
        <div className="mx-auto flex max-w-xl items-center justify-between">
          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center gap-2 rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-1.5 text-xs font-bold text-zinc-800 hover:bg-zinc-100 dark:border-white/10 dark:bg-[#252A2D] dark:text-white dark:hover:bg-[#2E3438] cursor-pointer transition-colors"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>Back</span>
          </button>

          <span className="inline-flex items-center gap-1.5 rounded-md bg-zinc-100 px-2.5 py-1 text-[11px] font-bold text-zinc-600 dark:bg-[#252A2D] dark:text-zinc-300">
            <DeviceIcon className="h-3.5 w-3.5 text-[#497B00] dark:text-[#9CE800]" />
            <span>{deviceBadgeLabel}</span>
          </span>
        </div>
      </div>

      {/* Main Content */}
      <div className="mx-auto w-full max-w-xl flex-1 px-4 py-6 space-y-5">
        {/* Hero App Identity Card */}
        <section className="rounded-2xl border border-zinc-200 bg-white p-6 text-center shadow-sm dark:border-white/10 dark:bg-[#1E2326]">
          <div className="mx-auto flex h-20 w-20 items-center justify-center overflow-hidden rounded-2xl border border-zinc-200 bg-[#181B1E] shadow-md dark:border-white/15">
            <img
              src="/pwa-192x192.png"
              alt="VieBet App Icon"
              className="h-full w-full object-cover"
            />
          </div>

          <h1
            id="download-viebet-title"
            className="mt-4 text-2xl font-black tracking-tight text-zinc-900 dark:text-white"
          >
            DOWNLOAD VIEBET APP
          </h1>
          <p className="mt-1 text-sm font-semibold text-[#497B00] dark:text-[#9CE800]">
            Your Game. Your Moment.
          </p>
          <p className="mx-auto mt-2 max-w-md text-xs leading-relaxed text-zinc-500 dark:text-zinc-400">
            Install the official VieBet web app directly on your device for instant full-screen
            access, fast loading, and home-screen launch.
          </p>
        </section>

        {/* Installed State */}
        {isInstalled && (
          <section className="rounded-2xl border border-[#9CE800]/60 bg-[#9CE800]/10 p-5 dark:border-[#9CE800]/40 dark:bg-[#9CE800]/10">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#9CE800] text-[#1B2023]">
                <CheckCircle2 className="h-5 w-5" />
              </div>
              <div className="min-w-0 flex-1">
                <h2 className="text-sm font-black text-zinc-900 dark:text-white">
                  VieBet is Already Installed
                </h2>
                <p className="mt-1 text-xs leading-relaxed text-zinc-600 dark:text-zinc-300">
                  {installOutcome === 'accepted'
                    ? 'Installation completed! You can now open VieBet directly from your home screen or app drawer.'
                    : 'You are currently running VieBet as an installed app, or it is already installed on this device.'}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="mt-4 w-full rounded-xl bg-[#252A2D] py-3 text-xs font-black text-white hover:bg-[#32383C] dark:bg-[#9CE800] dark:text-[#1B2023] dark:hover:brightness-105 cursor-pointer transition"
            >
              Return to My Account
            </button>
          </section>
        )}

        {/* ANDROID FLOW */}
        {!isInstalled && deviceType === 'android' && (
          <section className="rounded-2xl border border-zinc-200 bg-white p-5 shadow-sm dark:border-white/10 dark:bg-[#1E2326] space-y-4">
            {canPromptInstall ? (
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-black text-zinc-900 dark:text-white">
                    One-Tap Android Installation
                  </h2>
                  <span className="rounded bg-[#9CE800]/20 px-2 py-0.5 text-[10px] font-extrabold text-[#497B00] dark:text-[#9CE800]">
                    READY
                  </span>
                </div>
                <p className="text-xs text-zinc-500 dark:text-zinc-400">
                  Your Android browser supports direct VieBet installation. Tap below to add VieBet
                  to your home screen and app drawer.
                </p>
                <button
                  type="button"
                  onClick={() => void handleInstallClick()}
                  disabled={installOutcome === 'prompting'}
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#9CE800] py-3.5 text-sm font-black text-[#1B2023] shadow-sm hover:brightness-105 disabled:opacity-60 cursor-pointer transition"
                >
                  <Download className="h-4 w-4" />
                  <span>
                    {installOutcome === 'prompting' ? 'OPENING INSTALLER...' : 'INSTALL VIEBET'}
                  </span>
                </button>
              </div>
            ) : (
              <div className="space-y-4">
                <div>
                  <h2 className="text-sm font-black text-zinc-900 dark:text-white">
                    Install VieBet on Android
                  </h2>
                  <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
                    {installOutcome === 'dismissed'
                      ? 'The native prompt was dismissed. Follow the steps below whenever you are ready to install:'
                      : 'Follow these steps to install VieBet directly from Google Chrome:'}
                  </p>
                </div>

                {!isAndroidChrome && (
                  <div className="flex items-start gap-2.5 rounded-xl border border-amber-300/70 bg-amber-50 p-3 text-xs text-amber-900 dark:border-amber-500/30 dark:bg-amber-950/30 dark:text-amber-200">
                    <Info className="mt-0.5 h-4 w-4 shrink-0" />
                    <span>
                      You appear to be using <strong>{browserName}</strong>. For full Android app
                      installation support, open <strong>{VIEBET_URL}</strong> in{' '}
                      <strong>Google Chrome</strong>.
                    </span>
                  </div>
                )}

                <ol className="space-y-2.5">
                  {androidManualSteps.map((step, index) => {
                    const StepIcon = step.icon;
                    return (
                      <li
                        key={step.title}
                        className="flex items-start gap-3 rounded-xl border border-zinc-200 bg-zinc-50 p-3 dark:border-white/10 dark:bg-[#161A1D]"
                      >
                        <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#9CE800] text-xs font-black text-[#1B2023]">
                          {index + 1}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5 text-xs font-bold text-zinc-900 dark:text-white">
                            <StepIcon className="h-3.5 w-3.5 shrink-0 text-[#497B00] dark:text-[#9CE800]" />
                            <span>{step.title}</span>
                          </div>
                          <p className="mt-0.5 text-[11px] text-zinc-500 dark:text-zinc-400">
                            {step.detail}
                          </p>
                        </div>
                      </li>
                    );
                  })}
                </ol>
              </div>
            )}
          </section>
        )}

        {/* IPHONE / IPAD (iOS) FLOW */}
        {!isInstalled && isIOS && (
          <section className="rounded-2xl border border-zinc-200 bg-white p-5 shadow-sm dark:border-white/10 dark:bg-[#1E2326] space-y-4">
            <div>
              <h2 className="text-sm font-black text-zinc-900 dark:text-white">
                {deviceType === 'ipad'
                  ? 'Install VieBet on iPad'
                  : 'Install VieBet on iPhone'}
              </h2>
              <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
                Add VieBet to your Home Screen in Safari to run it full-screen like a native app.
              </p>
            </div>

            {!isIOSSafari && (
              <div className="space-y-2 rounded-xl border border-amber-300/70 bg-amber-50 p-3 text-xs text-amber-900 dark:border-amber-500/30 dark:bg-amber-950/30 dark:text-amber-200">
                <div className="flex items-start gap-2.5">
                  <Info className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>
                    You are browsing with <strong>{browserName}</strong>. Apple only allows home
                    screen web app installation from <strong>Safari</strong>. Copy the link below
                    and open it in Safari:
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2 rounded-lg bg-white/80 px-2.5 py-1.5 font-mono text-[11px] text-zinc-800 dark:bg-[#14171A] dark:text-zinc-200">
                  <span className="truncate">{VIEBET_URL}</span>
                  <button
                    type="button"
                    onClick={() => void handleCopyUrl()}
                    className="inline-flex shrink-0 items-center gap-1 rounded bg-[#252A2D] px-2 py-1 text-[10px] font-bold text-white hover:bg-[#353C40] dark:bg-[#9CE800] dark:text-[#1B2023] cursor-pointer"
                  >
                    {copiedUrl ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                    <span>{copiedUrl ? 'Copied' : 'Copy URL'}</span>
                  </button>
                </div>
              </div>
            )}

            <ol className="space-y-2.5">
              {iosManualSteps.map((step, index) => {
                const StepIcon = step.icon;
                return (
                  <li
                    key={step.title}
                    className="flex items-start gap-3 rounded-xl border border-zinc-200 bg-zinc-50 p-3 dark:border-white/10 dark:bg-[#161A1D]"
                  >
                    <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#9CE800] text-xs font-black text-[#1B2023]">
                      {index + 1}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 text-xs font-bold text-zinc-900 dark:text-white">
                        <StepIcon className="h-3.5 w-3.5 shrink-0 text-[#497B00] dark:text-[#9CE800]" />
                        <span>{step.title}</span>
                      </div>
                      <p className="mt-0.5 text-[11px] text-zinc-500 dark:text-zinc-400">
                        {step.detail}
                      </p>
                    </div>
                  </li>
                );
              })}
            </ol>
          </section>
        )}

        {/* DESKTOP FLOW */}
        {!isInstalled && deviceType === 'desktop' && (
          <section className="rounded-2xl border border-zinc-200 bg-white p-5 shadow-sm dark:border-white/10 dark:bg-[#1E2326] space-y-4">
            {canPromptInstall ? (
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-black text-zinc-900 dark:text-white">
                    Install VieBet Desktop App
                  </h2>
                  <span className="rounded bg-[#9CE800]/20 px-2 py-0.5 text-[10px] font-extrabold text-[#497B00] dark:text-[#9CE800]">
                    READY
                  </span>
                </div>
                <p className="text-xs text-zinc-500 dark:text-zinc-400">
                  Install VieBet directly to your desktop or dock for dedicated window mode and
                  one-click launch.
                </p>
                <button
                  type="button"
                  onClick={() => void handleInstallClick()}
                  disabled={installOutcome === 'prompting'}
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#9CE800] py-3.5 text-sm font-black text-[#1B2023] shadow-sm hover:brightness-105 disabled:opacity-60 cursor-pointer transition"
                >
                  <Download className="h-4 w-4" />
                  <span>
                    {installOutcome === 'prompting' ? 'OPENING INSTALLER...' : 'INSTALL VIEBET'}
                  </span>
                </button>
              </div>
            ) : (
              <div className="space-y-3">
                <h2 className="text-sm font-black text-zinc-900 dark:text-white">
                  Install VieBet on Desktop
                </h2>
                {isDesktopChromium ? (
                  <ol className="space-y-2.5">
                    {[
                      {
                        title: `Open ${VIEBET_URL} in Google Chrome or Microsoft Edge.`,
                        detail: 'Direct desktop app installation is supported in Chromium browsers.',
                      },
                      {
                        title: 'Click the Install icon in the address bar or browser menu.',
                        detail: 'Look on the right side of the URL bar or open Menu → Save and share → Install VieBet.',
                      },
                      {
                        title: 'Click Install to confirm.',
                        detail: 'VieBet will open in its own standalone window and appear in your apps.',
                      },
                    ].map((step, index) => (
                      <li
                        key={step.title}
                        className="flex items-start gap-3 rounded-xl border border-zinc-200 bg-zinc-50 p-3 dark:border-white/10 dark:bg-[#161A1D]"
                      >
                        <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#9CE800] text-xs font-black text-[#1B2023]">
                          {index + 1}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="text-xs font-bold text-zinc-900 dark:text-white">
                            {step.title}
                          </div>
                          <p className="mt-0.5 text-[11px] text-zinc-500 dark:text-zinc-400">
                            {step.detail}
                          </p>
                        </div>
                      </li>
                    ))}
                  </ol>
                ) : (
                  <div className="flex items-start gap-2.5 rounded-xl border border-amber-300/70 bg-amber-50 p-3.5 text-xs text-amber-900 dark:border-amber-500/30 dark:bg-amber-950/30 dark:text-amber-200">
                    <Info className="mt-0.5 h-4 w-4 shrink-0" />
                    <span>
                      Direct app installation is not supported in <strong>{browserName}</strong>.
                      To install VieBet, open <strong>{VIEBET_URL}</strong> using{' '}
                      <strong>Google Chrome</strong> or <strong>Microsoft Edge</strong> on desktop,{' '}
                      <strong>Chrome</strong> on Android, or <strong>Safari</strong> on iPhone /
                      iPad.
                    </span>
                  </div>
                )}
              </div>
            )}
          </section>
        )}

        {/* Bottom Back Button */}
        <button
          type="button"
          onClick={onClose}
          className="flex w-full items-center justify-center gap-2 rounded-xl border border-zinc-200 bg-white py-3 text-xs font-bold text-zinc-700 hover:bg-zinc-50 dark:border-white/10 dark:bg-[#1E2326] dark:text-zinc-200 dark:hover:bg-[#252B2F] cursor-pointer transition-colors"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>Back to My Account</span>
        </button>
      </div>
    </div>
  );
};
