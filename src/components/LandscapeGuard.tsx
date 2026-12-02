import React, { useEffect, useState } from 'react';
import { Maximize2, RotateCw } from 'lucide-react';

interface LandscapeGuardProps {
  children: React.ReactNode;
}

export const LandscapeGuard: React.FC<LandscapeGuardProps> = ({ children }) => {
  const [isPortrait, setIsPortrait] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return window.innerHeight > window.innerWidth;
  });
  const [lockNotice, setLockNotice] = useState<string | null>(null);

  useEffect(() => {
    const updateOrientation = () => {
      setIsPortrait(window.innerHeight > window.innerWidth);
    };

    updateOrientation();
    window.addEventListener('resize', updateOrientation);
    window.addEventListener('orientationchange', updateOrientation);
    return () => {
      window.removeEventListener('resize', updateOrientation);
      window.removeEventListener('orientationchange', updateOrientation);
    };
  }, []);

  const handleRequestLandscape = async () => {
    setLockNotice(null);
    try {
      if (document.documentElement.requestFullscreen && !document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
      }
      const orientation = screen.orientation as ScreenOrientation & {
        lock?: (orientation: string) => Promise<void>;
      };
      if (orientation && typeof orientation.lock === 'function') {
        await orientation.lock('landscape');
        return;
      }
      setLockNotice('Please rotate your device sideways into landscape mode.');
    } catch {
      setLockNotice('Rotate your device physically to landscape orientation to display the board.');
    }
  };

  if (isPortrait) {
    return (
      <div className="min-h-dvh w-full bg-[#16110E] text-[#F5EDE3] flex flex-col items-center justify-center p-6 text-center select-none">
        <div className="max-w-sm w-full rounded-2xl bg-[#1F1712] border border-amber-200/15 p-7 shadow-2xl">
          <div className="mx-auto w-16 h-11 rounded-lg wood-board border border-amber-200/25 flex items-center justify-center mb-5 relative">
            <div className="grid grid-cols-4 gap-1 px-2">
              {Array.from({ length: 8 }).map((_, i) => (
                <span key={i} className="w-2 h-2 rounded-full bg-[#241106] border border-amber-200/20" />
              ))}
            </div>
            <span className="absolute -top-2.5 -right-2.5 w-6 h-6 rounded-full bg-[#D98A2B] text-[#16110E] flex items-center justify-center shadow">
              <RotateCw className="w-3.5 h-3.5" />
            </span>
          </div>

          <h1 className="font-display text-2xl font-semibold text-[#F5EDE3] tracking-tight text-balance">
            Landscape View Required
          </h1>
          <p className="mt-2.5 text-sm leading-relaxed text-[#C7B8A5]">
            Omweso’s 4×8 carved hardwood board is displayed exclusively in landscape orientation so all 32 pits remain wide, legible, and comfortable to tap.
          </p>

          <button
            type="button"
            onClick={handleRequestLandscape}
            className="mt-6 w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-[#D98A2B] hover:bg-[#E59A3D] text-[#16110E] text-sm font-semibold whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300"
          >
            <Maximize2 className="w-4 h-4" />
            Switch to Landscape
          </button>

          {lockNotice && (
            <p className="mt-3 text-xs text-amber-200/80 leading-relaxed">
              {lockNotice}
            </p>
          )}
        </div>
      </div>
    );
  }

  return <>{children}</>;
};
