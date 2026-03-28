import { Navigation, Copy, Check } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useState, useCallback } from 'react';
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

function getDirectionsUrl(lat: number, lng: number, label: string): string {
  const destination = `${lat},${lng}`;
  const encodedLabel = encodeURIComponent(label);

  if (isMobile()) {
    return `https://www.google.com/maps/dir/?api=1&destination=${destination}&destination_place_id=&travelmode=driving&dir_action=navigate&query=${encodedLabel}`;
  }
  return `https://www.google.com/maps/dir/?api=1&destination=${destination}&travelmode=driving`;
}

const DirectionsButton = ({ lat, lng, label, address, className, size = 'sm', showCopy = true }: DirectionsButtonProps) => {
  const [copied, setCopied] = useState(false);

  const handleDirections = useCallback(() => {
    window.open(getDirectionsUrl(lat, lng, label), '_blank', 'noopener,noreferrer');
  }, [lat, lng, label]);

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
      <Button
        size={size}
        variant="default"
        className="gap-1.5 rounded-full"
        onClick={handleDirections}
      >
        <Navigation className="h-3.5 w-3.5" />
        الاتجاهات
      </Button>
      {showCopy && (
        <Button
          size={size}
          variant="outline"
          className="gap-1.5 rounded-full"
          onClick={handleCopy}
        >
          {copied ? <Check className="h-3.5 w-3.5 text-green-500" /> : <Copy className="h-3.5 w-3.5" />}
          {copied ? 'تم النسخ' : 'نسخ العنوان'}
        </Button>
      )}
    </div>
  );
};

export default DirectionsButton;
