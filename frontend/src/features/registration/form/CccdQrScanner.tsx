import { useEffect, useRef, useState } from 'react';
import { ScanLine } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import type { SupportedLanguage } from '../../../locales/types';
import { parseCccdQr, type CccdQrFields } from './cccdQr';

const copy = {
  vi: {
    title: 'Quét QR trên CCCD', aim: 'Đưa mã QR trên thẻ vào khung hình.', opening: 'Đang mở camera…',
    unavailable: 'Không mở được camera. Kiểm tra quyền camera hoặc nhập tay.',
    insecure: 'Camera cần trang HTTPS hoặc localhost. Bạn vẫn có thể nhập tay.',
    invalid: 'Đã nhận mã QR nhưng chưa đọc được thông tin trên thẻ. Thử quét lại hoặc nhập tay.',
    link: 'Đây là mã mở liên kết. Hãy đưa mã QR in trên thẻ căn cước vào khung.',
    notFound: 'Chưa nhận thấy mã QR. Giữ thẻ thẳng, đủ sáng và tránh lóa.',
    review: 'Kiểm tra thông tin đọc từ thẻ trước khi điền.',
    replace: 'Thông tin từ thẻ sẽ thay thế nội dung bạn đã nhập ở các trường bên dưới.',
    fields: ['Họ và tên', 'Số CCCD', 'Ngày sinh', 'Giới tính'], gender: ['Nam', 'Nữ'],
    cancel: 'Hủy', apply: 'Điền vào form',
  },
  en: {
    title: 'Scan citizen ID QR', aim: 'Place the QR code on your card inside the frame.', opening: 'Opening camera…',
    unavailable: 'Could not open the camera. Check camera permissions or enter your details manually.',
    insecure: 'Camera access requires HTTPS or localhost. You can still enter your details manually.',
    invalid: 'A QR code was detected, but the card details could not be read. Try again or enter them manually.',
    link: 'This QR code opens a link. Scan the QR code printed on your citizen ID card.',
    notFound: 'No QR code detected yet. Hold the card flat in good light and avoid glare.',
    review: 'Review the details from your card before filling the form.',
    replace: 'The details from your card will replace any information you entered in the fields below.',
    fields: ['Full name', 'Citizen ID', 'Date of birth', 'Gender'], gender: ['Male', 'Female'],
    cancel: 'Cancel', apply: 'Fill in form',
  },
  ja: {
    title: '身分証明書のQRコードを読み取る', aim: 'カードのQRコードを枠内に合わせてください。', opening: 'カメラを起動しています…',
    unavailable: 'カメラを起動できません。カメラの権限を確認するか、手入力してください。',
    insecure: 'カメラの使用にはHTTPSまたはlocalhostが必要です。手入力もできます。',
    invalid: 'QRコードを検出しましたが、カードの情報を読み取れませんでした。再度読み取るか、手入力してください。',
    link: 'このQRコードはリンクです。身分証明書カードに印刷されたQRコードを読み取ってください。',
    notFound: 'QRコードが見つかりません。明るい場所で、反射を避けてカードをまっすぐに持ってください。',
    review: '入力する前に、カードから読み取った情報を確認してください。',
    replace: '以下の項目に入力済みの情報は、カードの情報で上書きされます。',
    fields: ['氏名', '身分証明書番号', '生年月日', '性別'], gender: ['男性', '女性'],
    cancel: 'キャンセル', apply: 'フォームに入力する',
  },
};

interface CameraProps {
  labels: typeof copy.vi;
  onRead: (fields: CccdQrFields) => void;
}

function CccdQrCamera({ labels, onRead }: CameraProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [status, setStatus] = useState<'opening' | 'scanning' | 'insecure' | 'unavailable' | 'invalid' | 'link' | 'notFound'>('opening');

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    let stopped = false;
    let stream: MediaStream | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const stop = () => {
      stopped = true;
      clearTimeout(timer);
      stream?.getTracks().forEach((track) => track.stop());
      video.srcObject = null;
    };

    async function start(video: HTMLVideoElement) {
      if (!window.isSecureContext) {
        setStatus('insecure');
        return;
      }
      const { default: decode } = await import('jsqr');
      if (stopped) return;
      const camera = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } },
      });
      if (stopped) {
        camera.getTracks().forEach((track) => track.stop());
        return;
      }

      stream = camera;
      const canvas = document.createElement('canvas');
      const context = canvas.getContext('2d', { willReadFrequently: true });
      if (!context) throw new Error('Camera frames unavailable');
      video.srcObject = stream;
      await video.play();
      if (stopped) return;
      setStatus('scanning');
      const scanStartedAt = performance.now();
      const utf8 = new TextDecoder();

      function scan(context: CanvasRenderingContext2D) {
        if (video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA && video.videoWidth && video.videoHeight) {
          const scale = Math.min(1, 1280 / Math.max(video.videoWidth, video.videoHeight));
          const width = Math.max(1, Math.round(video.videoWidth * scale));
          const height = Math.max(1, Math.round(video.videoHeight * scale));
          if (canvas.width !== width || canvas.height !== height) {
            canvas.width = width;
            canvas.height = height;
          }
          context.drawImage(video, 0, 0, width, height);
          const code = decode(context.getImageData(0, 0, width, height).data, width, height, { inversionAttempts: 'dontInvert' });
          if (code) {
            // A multibyte character can straddle two byte segments in the QR.
            const fields = parseCccdQr(code.data) ?? parseCccdQr(utf8.decode(Uint8Array.from(code.binaryData)));
            if (fields) {
              stop();
              onRead(fields);
              return;
            }
            setStatus(/^https?:\/\//i.test(code.data.trim()) ? 'link' : 'invalid');
          } else if (performance.now() - scanStartedAt > 6500) {
            setStatus((previous) => previous === 'scanning' ? 'notFound' : previous);
          }
        }
        timer = setTimeout(() => scan(context), 220);
      }
      scan(context);
    }

    void start(video).catch(() => {
      if (stopped) return;
      stop();
      setStatus('unavailable');
    });
    return stop;
  }, [onRead]);

  return (
    <>
      <video
        ref={videoRef}
        className="aspect-[4/3] max-h-[45dvh] w-full rounded-md bg-slate-950 object-contain"
        hidden={status === 'unavailable' || status === 'insecure'}
        muted
        playsInline
        aria-hidden="true"
      />
      {status !== 'scanning' && <p role="status" className="text-sm text-muted-foreground">{labels[status]}</p>}
    </>
  );
}

interface ScannerProps {
  lang: SupportedLanguage;
  hasEnteredDetails: boolean;
  onApply: (fields: CccdQrFields) => void;
}

export function CccdQrScanner({ lang, hasEnteredDetails, onApply }: ScannerProps) {
  const labels = copy[lang];
  const [open, setOpen] = useState(false);
  const [result, setResult] = useState<CccdQrFields | null>(null);
  const setDialogOpen = (nextOpen: boolean) => {
    setOpen(nextOpen);
    setResult(null);
  };

  return (
    <Dialog open={open} onOpenChange={setDialogOpen}>
      <DialogTrigger asChild>
        <Button type="button" variant="outline" size="sm" className="w-fit">
          <ScanLine aria-hidden="true" />{labels.title}
        </Button>
      </DialogTrigger>
      <DialogContent hideCloseButton className="w-[calc(100%-2rem)] max-w-md">
        <DialogHeader>
          <DialogTitle>{labels.title}</DialogTitle>
          <DialogDescription>
            {result ? (hasEnteredDetails ? labels.replace : labels.review) : labels.aim}
          </DialogDescription>
        </DialogHeader>
        {open && !result && <CccdQrCamera labels={labels} onRead={setResult} />}
        {result && (
          <dl className="grid grid-cols-2 gap-3 rounded-md bg-muted p-3 text-sm">
            {[
              result.fullName,
              result.cccd,
              result.birthDate.split('-').reverse().join('/'),
              labels.gender[result.gender === 'Nam' ? 0 : 1],
            ].map((value, index) => (
              <div key={labels.fields[index]} className="min-w-0">
                <dt className="text-xs text-muted-foreground">{labels.fields[index]}</dt>
                <dd className="break-words font-medium">{value}</dd>
              </div>
            ))}
          </dl>
        )}
        <DialogFooter>
          <DialogClose asChild><Button type="button" variant="outline">{labels.cancel}</Button></DialogClose>
          {result && <Button type="button" onClick={() => {
            onApply(result);
            setDialogOpen(false);
          }}>{labels.apply}</Button>}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
