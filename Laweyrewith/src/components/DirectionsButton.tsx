import { Navigation, Copy, Check, MapPin, ChevronDown } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useState, useCallback, useRef, useEffect } from 'react';
import { cn } from '@/lib/utils';

interface DirectionsButtonProps {
  lat: number;
  lng: number;
  label: string;
  address: string;
  className?: string;
  size?: 'sm' | 'default' | 'lg';
  showCopy?: boolean;
}

function isMobile(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent);
}

function isIOS(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /iPhone|iPad|iPod/i.test(navigator.userAgent);
}

function isAndroid(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /Android/i.test(navigator.userAgent);
}

function getGoogleMapsUrl(lat: number, lng: number, label: string): string {
  const destination = `${lat},${lng}`;
  const encodedLabel = encodeURIComponent(label);
  if (isAndroid()) {
    return `google.navigation:q=${destination}&mode=d`;
  }
  if (isIOS()) {
    return `comgooglemaps://?daddr=${destination}&directionsmode=driving&q=${encodedLabel}`;
  }
  return `https://www.google.com/maps/dir/?api=1&destination=${destination}&travelmode=driving`;
}

function getGoogleMapsFallbackUrl(lat: number, lng: number): string {
  return `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}&travelmode=driving`;
}

function getWazeUrl(lat: number, lng: number): string {
  if (isMobile()) {
    return `waze://?ll=${lat},${lng}&navigate=yes`;
  }
  return `https://www.waze.com/ul?ll=${lat},${lng}&navigate=yes`;
}

function getWazeFallbackUrl(lat: number, lng: number): string {
  return `https://www.waze.com/ul?ll=${lat},${lng}&navigate=yes`;
}

const DirectionsButton = ({ lat, lng, label, address, className, size = 'sm', showCopy = true }: DirectionsButtonProps) => {
  const [copied, setCopied] = useState(false);
  const [showMenu, setShowMenu] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setShowMenu(false);
      }
    };
    if (showMenu) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [showMenu]);

  const handleGoogleMaps = useCallback(() => {
    const url = getGoogleMapsUrl(lat, lng, label);
    if (isMobile()) {
      const fallback = getGoogleMapsFallbackUrl(lat, lng);
      window.location.href = url;
      setTimeout(() => {
        window.open(fallback, '_blank', 'noopener,noreferrer');
      }, 500);
    } else {
      window.open(url, '_blank', 'noopener,noreferrer');
    }
    setShowMenu(false);
  }, [lat, lng, label]);

  const handleWaze = useCallback(() => {
    const url = getWazeUrl(lat, lng);
    if (isMobile()) {
      const fallback = getWazeFallbackUrl(lat, lng);
      window.location.href = url;
      setTimeout(() => {
        window.open(fallback, '_blank', 'noopener,noreferrer');
      }, 500);
    } else {
      window.open(url, '_blank', 'noopener,noreferrer');
    }
    setShowMenu(false);
  }, [lat, lng]);

  const handleCopy = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(address);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      const textArea = document.createElement('textarea');
      textArea.value = address;
      document.body.appendChild(textArea);
      textArea.select();
      document.execCommand('copy');
      document.body.removeChild(textArea);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  }, [address]);

  return (
    <div className={cn('flex items-center gap-2', className)}>
      <div className="relative" ref={menuRef}>
        <Button
          size={size}
          variant="default"
          className="gap-1.5 rounded-full"
          onClick={() => setShowMenu(!showMenu)}
        >
          <Navigation className="h-3.5 w-3.5" />
          Itinéraire
          <ChevronDown className={cn("h-3 w-3 transition-transform", showMenu && "rotate-180")} />
        </Button>
        {showMenu && (
          <div className="absolute top-full mt-1 left-0 z-50 min-w-[180px] bg-popover border border-border rounded-xl shadow-lg overflow-hidden animate-in fade-in-0 zoom-in-95 duration-150">
            <button
              onClick={handleGoogleMaps}
              className="w-full flex items-center gap-2.5 px-4 py-2.5 text-sm text-foreground hover:bg-accent transition-colors"
            >
              <MapPin className="h-4 w-4 text-red-500" />
              Google Maps
            </button>
            <div className="h-px bg-border" />
            <button
              onClick={handleWaze}
              className="w-full flex items-center gap-2.5 px-4 py-2.5 text-sm text-foreground hover:bg-accent transition-colors"
            >
              <Navigation className="h-4 w-4 text-blue-500" />
              Waze
            </button>
          </div>
        )}
      </div>
      {showCopy && (
        <Button
          size={size}
          variant="outline"
          className="gap-1.5 rounded-full"
          onClick={handleCopy}
        >
          {copied ? <Check className="h-3.5 w-3.5 text-green-500" /> : <Copy className="h-3.5 w-3.5" />}
          {copied ? 'Copié' : "Copier l'adresse"}
        </Button>
      )}
    </div>
  );
};

export default DirectionsButton;
