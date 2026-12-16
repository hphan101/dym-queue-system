import { useEffect, useState } from 'react';
import { Camera, Clock, Headphones, RefreshCw, ScanLine, ShieldCheck } from 'lucide-react';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import dymLogo from '../../../assets/dym-logo-dark.png';
import dymLogoOnDark from '../../../assets/dym-logo.png';
import type { RegistrationAccessState } from './useRegistrationAccess';
import type { SupportedLanguage } from '../../../locales/types';

export function RegistrationAccessNotice({ state, assisted, lang = 'vi', onRetry }: {
  state: RegistrationAccessState;
  assisted: boolean;
  lang?: SupportedLanguage;
  onRetry: () => void;
}) {
  const text = (vi: string, ja: string, en: string) => lang === 'ja' ? ja : lang === 'en' ? en : vi;
  const expiresAt = state.status === 'ready' && !state.assisted ? state.session.expiresAt : 0;
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (!expiresAt) return;
    const timer = window.setInterval(() => setNow(Date.now()), 15_000);
    return () => window.clearInterval(timer);
  }, [expiresAt]);
  if (state.status === 'ready' && state.assisted) return null;
  if (state.status === 'checking') return (
    <div className="flex flex-col items-center gap-5 py-10" role="status">
      <img src={dymLogo} alt="DYM Medical Center" className="h-auto w-36" />
      <Skeleton className="h-24 w-full" />
      <p className="text-sm text-muted-foreground">{assisted ? text('Đang mở phiên đăng ký…', '登録画面を開いています…', 'Opening the registration session…') : text('Đang kiểm tra mã QR…', 'QRコードを確認しています…', 'Checking the QR code…')}</p>
    </div>
  );
  const minutesLeft = Math.max(1, Math.ceil((expiresAt - now) / 60_000));
  if (state.status === 'ready' && minutesLeft <= 3) return (
    <Alert variant="warning" className="sticky top-2 z-20 mb-5 shadow-md" role="status">
      <Clock className="size-4" aria-hidden="true" />
      <AlertTitle>{text(`Còn khoảng ${minutesLeft} phút để hoàn tất`, `残り約${minutesLeft}分です`, `About ${minutesLeft} min left to finish`)}</AlertTitle>
      <AlertDescription>{text('Vui lòng gửi đăng ký sớm. Khi hết giờ, bạn cần quét lại mã QR tại quầy lễ tân.', 'お早めに送信してください。時間を過ぎた場合は、受付のQRコードをもう一度読み取ってください。', 'Please submit soon. When time runs out, scan the QR code at reception again.')}</AlertDescription>
    </Alert>
  );
  if (state.status === 'ready') return (
    <Alert className="mb-5" role="status">
      <ShieldCheck className="size-4" aria-hidden="true" />
      <AlertTitle>{text('Mã QR hợp lệ', 'QRコードを確認しました', 'QR code accepted')}</AlertTitle>
      <AlertDescription>{text('Bạn có 20 phút để hoàn tất. Mã QR trên màn hình thay đổi không ảnh hưởng đến lượt đăng ký này.', '20分以内に登録を完了してください。受付のQRコードが更新されても、この登録には影響ありません。', 'You have 20 minutes to finish. A new QR code on the reception screen does not affect this registration.')}</AlertDescription>
    </Alert>
  );
  const assistedExpired = assisted && state.status === 'session-expired';
  const title = state.status === 'qr-expired' ? text('Mã QR đã hết hạn', 'QRコードの有効期限が切れました', 'This QR code has expired')
    : state.status === 'session-expired' ? text('Phiên đăng ký đã hết hạn', '登録の有効時間が過ぎました', 'Your registration session has expired')
    : state.status === 'error' ? text('Chưa mở được trang đăng ký', '登録画面を開けませんでした', 'Unable to open registration')
    : text('Quét mã QR để đăng ký', 'QRコードを読み取って登録', 'Scan the QR code to register');
  return (
    <section className="registration-entry" aria-labelledby="registration-entry-title">
      <header className="registration-entry-brand">
        <picture>
          <source media="(prefers-color-scheme: dark)" srcSet={dymLogoOnDark} />
          <img src={dymLogo} alt="DYM Medical Center Vietnam" width="144" height="52" />
        </picture>
      </header>
      <div className="registration-entry-body">
        <h1 id="registration-entry-title">{title}</h1>
        {assistedExpired ? (
          <p className="registration-entry-intro" role="status">{text('Mở lại phiên để tiếp tục đăng ký cho khách.', '登録画面を開き直してください。', 'Reopen the session to continue registering the customer.')}</p>
        ) : (
          <Alert variant={state.status === 'error' ? 'destructive' : state.status === 'required' ? 'default' : 'warning'} className="mt-4">
            <AlertDescription>{(lang === 'vi' ? state.message : undefined) ?? (state.status === 'error'
              ? text('Vui lòng kiểm tra kết nối mạng rồi thử lại.', 'インターネット接続を確認して、もう一度お試しください。', 'Please check your internet connection and try again.')
              : state.status === 'required'
                ? text('Sử dụng mã QR đang hiển thị tại quầy lễ tân để bắt đầu.', '受付に表示されているQRコードを読み取ってください。', 'Scan the QR code shown at reception to start.')
                : text('Vui lòng quét mã QR mới tại quầy lễ tân để bắt đầu lại.', '受付の新しいQRコードを読み取り、登録をやり直してください。', 'Please scan the new QR code at reception to start again.'))}</AlertDescription>
          </Alert>
        )}
        {assistedExpired || state.status === 'error' ? (
          <Button type="button" onClick={onRetry} className="mt-5 min-h-11 w-full sm:w-auto">
            <RefreshCw data-icon="inline-start" aria-hidden="true" />
            {assistedExpired ? text('Mở lại phiên đăng ký', '登録画面を開き直す', 'Reopen registration session') : text('Thử lại', '再試行', 'Try again')}
          </Button>
        ) : (
          <ol className="registration-entry-steps" aria-label={text('Cách bắt đầu đăng ký', '登録方法', 'How to start registering')}>
            <li><Camera aria-hidden="true" /><div><strong>{text('Mở camera điện thoại', 'スマートフォンのカメラを開く', 'Open your phone camera')}</strong><p>{text('Hướng camera vào mã QR tại quầy.', 'カメラを受付のQRコードに向けます。', 'Point the camera at the QR code at reception.')}</p></div></li>
            <li><ScanLine aria-hidden="true" /><div><strong>{text('Chạm vào liên kết hiện ra', '表示されたリンクを開く', 'Tap the link that appears')}</strong><p>{text('Điền thông tin để nhận số thứ tự.', '情報を入力して受付番号を取得してください。', 'Fill in your details to get a queue number.')}</p></div></li>
          </ol>
        )}
        {!assisted && lang === 'vi' && <p className="registration-entry-english" lang="en">{state.status === 'error'
          ? 'Unable to open registration. Please try again.'
          : 'Open your phone camera and scan the current QR code at reception to register.'}</p>}
        {!assisted && lang === 'vi' && state.status !== 'error' && <p className="registration-entry-english" lang="ja">受付に表示されているQRコードを読み取って登録してください。</p>}
      </div>
      <footer className="registration-entry-help">
        <Headphones aria-hidden="true" />
        <p><strong>{text('Cần hỗ trợ?', 'お困りの場合', 'Need help?')}</strong><span>{assisted ? text('Liên hệ quản trị viên nếu sự cố tiếp diễn.', '問題が続く場合は管理者にお問い合わせください。', 'Contact an administrator if the problem continues.') : text('Vui lòng liên hệ nhân viên lễ tân.', '受付スタッフにお声がけください。', 'Please ask the reception staff.')}</span></p>
      </footer>
    </section>
  );
}
