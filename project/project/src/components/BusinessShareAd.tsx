import { useRef, useState } from 'react';
import { QRCodeCanvas } from 'qrcode.react';

export default function BusinessShareAd({ name, location, url }: { name: string; location?: string; url: string }) {
  const qr = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(false);

  function download() {
    setFailed(false);
    try {
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 1080;
      const ctx = canvas.getContext('2d');
      const code = qr.current?.querySelector('canvas');
      if (!ctx || !code) throw new Error('Ad unavailable');

      ctx.fillStyle = '#101820';
      ctx.fillRect(0, 0, 1080, 1080);
      ctx.fillStyle = '#ffcb05';
      ctx.fillRect(0, 0, 1080, 22);
      ctx.textAlign = 'center';
      ctx.font = 'bold 44px system-ui';
      ctx.fillText('BEEZIO', 540, 126);

      ctx.fillStyle = '#ffffff';
      const title = name.trim().replace(/\s+/g, ' ');
      const midpoint = Math.floor(title.length / 2);
      const split = title.indexOf(' ', midpoint);
      const lines = title.length > 36 && split !== -1
        ? [title.slice(0, split), title.slice(split + 1)]
        : [title];
      lines.forEach((line, index) => {
        ctx.font = 'bold 88px system-ui';
        ctx.fillText(line, 540, 265 + index * 95, 920);
      });
      if (location) {
        ctx.font = '38px system-ui';
        ctx.fillText(location, 540, 433, 920);
      }
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(code, 360, 480, 360, 360);
      ctx.font = 'bold 46px system-ui';
      ctx.fillText('Scan to visit on Beezio', 540, 935, 920);
      ctx.fillStyle = '#ffcb05';
      ctx.font = '32px system-ui';
      ctx.fillText('beezio.co', 540, 995);

      const link = document.createElement('a');
      link.href = canvas.toDataURL('image/png');
      link.download = 'beezio-' + (name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'business') + '.png';
      link.click();
    } catch {
      setFailed(true);
    }
  }

  return <div>
    <div ref={qr} hidden><QRCodeCanvas value={url} size={360} marginSize={4} /></div>
    <button type="button" onClick={download} className="rounded-full border border-slate-300 bg-white px-5 py-3 text-sm font-bold text-slate-900">
      Download business ad
    </button>
    {failed && <p role="alert" className="mt-2 text-sm text-red-700">Couldn’t create the ad. Try again.</p>}
  </div>;
}
