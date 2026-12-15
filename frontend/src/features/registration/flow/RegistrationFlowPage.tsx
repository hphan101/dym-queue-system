import { Alert, AlertDescription } from '@/components/ui/alert';
import { useEffect, useState } from 'react';
import { AlertCircle, Clock, Mail, MapPin, Phone } from 'lucide-react';
import dymLogo from '../../../assets/dym-logo.png';
import dymLogoDark from '../../../assets/dym-logo-dark.png';
import { BRANCH_NAMES, isBranchCode } from '../../../config/branches';
import { formatQueueNumber } from '../../../lib/queueNumber';
import { getTodayInVietnam } from '../../../lib/date';
import { translations, type SupportedLanguage } from '../../../locales/index';
import type { BranchCode } from '../../../types/domain';
import { CheckupReasonScreen } from './CheckupReasonScreen';
import { ConsentScreen } from './ConsentScreen';
import { SuccessView } from './SuccessView';
import { TT25RegistrationForm } from '../form/TT25RegistrationForm';
import type { RegistrationResponse, TT25RegistrationData } from '../types';
import { CONSENT_FORM_VERSION } from '../tt25Types';
import { WelcomeScreen } from './WelcomeScreen';
import { registrationErrorMessage } from './registrationErrors';
import { clearRegistrationDraft, readRegistrationDraft, storeRegistrationDraft } from './registrationDraft';
import { clearRegistrationReceipt, readRegistrationReceipt, storeRegistrationReceipt } from './registrationReceipt';
import { readCustomerEditSession, REGISTRATION_EDIT_WINDOW_MS, storeCustomerEditSession } from './customerRegistrationEdit';
import { useRegistrationAccess } from '../access/useRegistrationAccess';
import { RegistrationAccessNotice } from '../access/RegistrationAccessNotice';
import '../access/registration-access.css';

function getBranchFromUrl(): BranchCode | null {
  const branch = new URLSearchParams(window.location.search)
    .get('branch')
    ?.toLowerCase();
  return isBranchCode(branch) ? branch : null;
}

interface FlowDraft {
  step: 'reason' | 'consent' | 'form';
  selectedReason: string;
  consentAgreed: boolean;
  advertisingConsentAgreed?: boolean;
}

function readFlowDraft(branch: BranchCode | null, assisted: boolean): Partial<FlowDraft> | null {
  // Staff at reception register customers back to back, so their device keeps no draft.
  return assisted ? null : readRegistrationDraft<FlowDraft>(branch, 'flow');
}

function draftStep(draft: Partial<FlowDraft> | null): FlowDraft['step'] | 'welcome' {
  return draft?.step === 'reason' || draft?.step === 'consent' || draft?.step === 'form' ? draft.step : 'welcome';
}

export function RegistrationFlowPage() {
  const branch = getBranchFromUrl();
  const assisted = new URLSearchParams(window.location.search).get('staff') === '1';
  const access = useRegistrationAccess(branch, assisted);
  const accessReady = access.state.status === 'ready' && access.state.session.branch === branch;
  const [editSession, setEditSession] = useState(() => assisted ? null : readCustomerEditSession(branch));
  const [receipt, setReceipt] = useState(() => assisted ? null : editSession?.receipt ?? readRegistrationReceipt(branch));
  const [flowDraft] = useState(() => readFlowDraft(branch, assisted));
  const [lang, setLang] = useState<SupportedLanguage>(() => {
    const saved = localStorage.getItem('dym_registration_lang');
    return saved === 'en' || saved === 'ja' ? saved : 'vi';
  });

  const [step, setStep] = useState<
    'welcome' | 'reason' | 'consent' | 'form' | 'success'
  >(() => receipt ? 'success' : draftStep(flowDraft));
  const [selectedReason, setSelectedReason] = useState<string>(flowDraft?.selectedReason ?? '');
  const [consentAgreed, setConsentAgreed] = useState<boolean>(flowDraft?.consentAgreed ?? true);
  const [advertisingConsentAgreed, setAdvertisingConsentAgreed] = useState<boolean | undefined>(flowDraft?.advertisingConsentAgreed);
  const [isLoading, setIsLoading] = useState(false);
  const [showPageLoader, setShowPageLoader] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [registeredData, setRegisteredData] =
    useState<TT25RegistrationData | null>(null);
  const [queueNumber, setQueueNumber] = useState<string>(() => receipt?.queueNumber ?? '');

  useEffect(() => {
    const savedEdit = assisted ? null : readCustomerEditSession(branch);
    const saved = assisted ? null : savedEdit?.receipt ?? readRegistrationReceipt(branch);
    setEditSession(savedEdit);
    setReceipt(saved);
    setQueueNumber(saved?.queueNumber ?? '');
    setRegisteredData(null);
    setStep(saved ? 'success' : draftStep(readFlowDraft(branch, assisted)));
  }, [branch, assisted]);

  useEffect(() => {
    if (!receipt) return;
    const expireReceipt = () => {
      if (receipt.branch === branch && (receipt.queueDate === getTodayInVietnam() ||
        (editSession && editSession.expiresAt > Date.now()))) return;
      setReceipt(null);
      setQueueNumber('');
      setRegisteredData(null);
      setStep('welcome');
    };
    const timer = window.setInterval(expireReceipt, 30_000);
    document.addEventListener('visibilitychange', expireReceipt);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', expireReceipt);
    };
  }, [receipt, branch, editSession]);

  useEffect(() => {
    if (assisted || !branch || step === 'welcome' || step === 'success') return;
    storeRegistrationDraft(branch, 'flow', { step, selectedReason, consentAgreed, advertisingConsentAgreed });
  }, [assisted, branch, step, selectedReason, consentAgreed, advertisingConsentAgreed]);

  const registrationApiUrl = import.meta.env.VITE_REGISTRATION_API_URL;

  // Remove PII saved by versions released before the Supabase migration.
  useEffect(() => {
    localStorage.removeItem('dym_registration_data');
    localStorage.removeItem('dym_tt25_customer_extras_v1');
  }, []);

  const handleSelectLanguage = (newLang: SupportedLanguage) => {
    setLang(newLang);
    localStorage.setItem('dym_registration_lang', newLang);
    setError(null);
    setStep('reason');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSelectReason = (reason: string) => {
    setSelectedReason(reason);
    setError(null);
    setStep('consent');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSelectConsent = (agreed: boolean, advertisingAgreed: boolean) => {
    setConsentAgreed(agreed);
    setAdvertisingConsentAgreed(advertisingAgreed);
    setError(null);
    setStep('form');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleFormSubmit = async (formData: TT25RegistrationData) => {
    if (access.state.status !== 'ready' || access.state.session.branch !== formData.branch ||
      access.state.session.expiresAt <= Date.now()) {
      access.invalidate();
      return;
    }
    setIsLoading(true);
    setShowPageLoader(false);
    setError(null);
    const loaderTimer = window.setTimeout(() => setShowPageLoader(true), 500);
    const finishLoading = () => {
      window.clearTimeout(loaderTimer);
      setShowPageLoader(false);
      setIsLoading(false);
    };

    if (!registrationApiUrl) {
      setError(translations[lang].errorUrl);
      finishLoading();
      return;
    }

    const requestController = new AbortController();
    const requestTimeout = window.setTimeout(
      () => requestController.abort(),
      15_000,
    );

    const registrationData = {
      ...formData,
      consentAgreed,
      advertisingConsentAgreed,
      consentFormVersion: CONSENT_FORM_VERSION,
      language: lang,
    };
    const payload = {
      ...registrationData,
      companyName: formData.workplace || '',
      registrationSession: access.state.session.token,
    };

    try {
      const response = await fetch(registrationApiUrl, {
        method: 'POST',
        mode: 'cors',
        signal: requestController.signal,
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
      });

      const result = (await response
        .json()
        .catch(() => null)) as RegistrationResponse | null;

      if (response.ok && result?.success && result.queueNumber) {
        const formattedQueueNumber = formatQueueNumber(result.queueNumber);
        setQueueNumber(formattedQueueNumber);
        setRegisteredData({
          ...registrationData,
          queueNumber: formattedQueueNumber,
        });
        setStep('success');
        clearRegistrationDraft();

        // Patient details remain in memory; only the queue receipt persists.
        const nextReceipt = {
          branch: formData.branch,
          queueDate: result.queueDate ?? getTodayInVietnam(),
          queueNumber: formattedQueueNumber,
        };
        setReceipt(nextReceipt);
        if (!assisted) {
          if (result.queueDate) {
            const session = { receipt: nextReceipt, token: payload.registrationSession, expiresAt: Date.now() + REGISTRATION_EDIT_WINDOW_MS };
            setEditSession(session);
            storeCustomerEditSession(session);
          }
          storeRegistrationReceipt(nextReceipt);
        }
        access.complete();
        try {
          if (!assisted) localStorage.setItem('dym_last_registration_time', Date.now().toString());
        } catch { /* Registration is already saved on the server. */ }
      } else {
        if (result?.code === 'REGISTRATION_SESSION_INVALID' || result?.code === 'REGISTRATION_SESSION_EXPIRED') access.invalidate();
        if (result?.code === 'INVALID_DATA') {
          return result;
        }
        const message = registrationErrorMessage(lang, result?.code, result?.error);
        throw new Error(message || translations[lang].saveError);
      }
    } catch (err: unknown) {
      console.error('Lỗi khi gửi đăng ký:', err);
      setError(
        err instanceof DOMException && err.name === 'AbortError'
          ? translations[lang].requestTimeout
          : lang === 'ja' && err instanceof TypeError
            ? translations.ja.networkError
            : err instanceof Error
            ? err.message
            : translations[lang].networkError,
      );
      window.scrollTo({ top: 0, behavior: 'auto' });
    } finally {
      window.clearTimeout(requestTimeout);
      finishLoading();
    }
  };

  const handleReset = () => {
    setStep('welcome');
    setSelectedReason('');
    setConsentAgreed(true);
    setAdvertisingConsentAgreed(undefined);
    setRegisteredData(null);
    setQueueNumber('');
    setReceipt(null);
    setEditSession(null);
    if (!assisted) {
      clearRegistrationReceipt();
      storeCustomerEditSession(null);
    }
    access.invalidate();
    clearRegistrationDraft();
    setError(null);

    localStorage.removeItem('dym_registration_step');
    localStorage.removeItem('dym_registration_data');
    localStorage.removeItem('dym_registration_queue');
    localStorage.removeItem('dym_tt25_customer_extras_v1');
  };

  const showAccessGate = step !== 'success' && !accessReady;
  const showEntryCard = showAccessGate && access.state.status !== 'checking';

  return (
    <div lang={lang} className={`registration-access-surface min-h-[100dvh] flex flex-col justify-between pt-6${showEntryCard ? ' registration-entry-page' : ''}`}>
      {showPageLoader && (
        <div className="page-loader animate-fade-in">
          <img
            src={dymLogoDark}
            alt="DYM Medical Center"
            className="page-loader-logo object-contain"
          />
          <div className="page-loader-dots"></div>
        </div>
      )}

      <main className="flex-grow max-w-md md:max-w-xl lg:max-w-2xl w-full mx-auto px-4 py-6 flex flex-col justify-center">
        <div className={showEntryCard
          ? 'registration-entry-card'
          : 'bg-white rounded-lg border border-slate-200/80 p-5 sm:p-8 shadow-sm'}>
          {assisted && accessReady && <a className="mb-4 inline-block text-sm font-medium underline underline-offset-4" href={`/?page=admin&branch=${branch}`}>{lang === 'ja' ? '受付画面に戻る' : 'Về tiếp nhận'}</a>}
          {step !== 'success' && <RegistrationAccessNotice state={access.state} assisted={assisted} lang={lang} onRetry={access.retry} />}
          <div hidden={showAccessGate}>
          {branch && step === 'form' && (
            <div className="mb-6 text-center">
              <span className="mb-2 inline-block rounded bg-muted px-3 py-1 text-xs font-medium text-muted-foreground">
                {lang === 'ja' ? 'ベトナム保健省通達第25/2026/TT-BYT号（様式03）' : lang === 'vi'
                  ? 'Thông tư 25/2026/TT-BYT (Mẫu 03)'
                  : 'Circular 25/2026/TT-BYT (Form 03)'}
              </span>
              <h1 className="text-xl font-semibold text-foreground">
                {lang === 'vi'
                  ? 'Hồ Sơ Khám Sức Khỏe'
                  : translations[lang].title}
              </h1>
              <p className="mt-1 text-xs text-muted-foreground">
                {lang === 'ja' ? '健診票の作成に必要な基本情報12項目と問診内容を入力してください。' : lang === 'vi'
                  ? 'Vui lòng hoàn tất 12 mục hành chính và tiền sử y tế để in phiếu khám'
                  : 'Please complete the 12 administrative items and medical history to print your checkup form'}
              </p>
              <p className="mt-2 inline-flex rounded border border-dym-blue-100 bg-dym-blue-50 px-3.5 py-1 text-xs font-semibold text-dym-blue-800">
                {BRANCH_NAMES[branch]}
              </p>
            </div>
          )}

          {error && (
            <Alert variant="destructive" className="mb-5"><AlertDescription className="flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold">
                  {translations[lang].failedTitle}
                </p>
                <p className="mt-0.5 leading-relaxed">{error}</p>
              </div>
            </AlertDescription></Alert>
          )}

          {!branch && step !== 'success' ? (
            <div className="py-4 text-center space-y-5">
              <img
                src={dymLogoDark}
                alt="DYM Medical Center Vietnam"
                className="h-12 sm:h-14 w-auto object-contain mx-auto"
              />
              <Alert variant="destructive"><AlertDescription>
                {translations[lang].noBranchError}
              </AlertDescription></Alert>
            </div>
          ) : step === 'welcome' ? (
            <WelcomeScreen
              branch={branch}
              onSelectLanguage={handleSelectLanguage}
            />
          ) : step === 'reason' ? (
            <CheckupReasonScreen
              branch={branch}
              lang={lang}
              onSelectReason={handleSelectReason}
              onBack={() => setStep('welcome')}
            />
          ) : step === 'consent' ? (
            <ConsentScreen
              branch={branch}
              lang={lang}
              onSelectConsent={handleSelectConsent}
              onBack={() => setStep('reason')}
            />
          ) : step === 'form' ? (
            <TT25RegistrationForm
              onSubmit={handleFormSubmit}
              isLoading={isLoading}
              branch={branch!}
              lang={lang}
              initialCheckupReason={selectedReason}
              saveDraft={!assisted}
            />
          ) : (
            <SuccessView
              assisted={assisted && access.state.status === 'ready' && access.state.assisted === true}
              queueNumber={queueNumber}
              receipt={assisted ? null : receipt}
              data={registeredData}
              editSession={editSession}
              onEdited={(details) => setRegisteredData((current) => current ? { ...current, ...details } : null)}
              onReset={handleReset}
              lang={lang}
            />
          )}
          </div>
        </div>
      </main>

      <footer className="mt-auto border-t border-slate-800/80 bg-[#111833] pb-[max(2rem,env(safe-area-inset-bottom,0px))] pt-10 text-xs text-slate-300">
        <div className="mx-auto max-w-5xl px-6">
          <h2 className="sr-only">
            {lang === 'ja' ? 'クリニックの所在地とお問い合わせ先' : lang === 'vi'
              ? 'Hệ thống cơ sở phòng khám và thông tin liên hệ'
              : 'Clinic branch locations and contact information'}
          </h2>
          <div className="grid grid-cols-1 gap-8 text-left md:grid-cols-3">
            <div className="flex flex-col gap-4">
              <img
                src={dymLogo}
                alt="DYM Medical Center Vietnam"
                className="h-9 w-auto self-start object-contain"
              />
              <div className="flex flex-col gap-2.5 text-slate-300">
                <div className="flex items-start gap-2.5">
                  <Phone className="mt-0.5 size-4 shrink-0 text-slate-400" />
                  <p>
                    <span className="font-semibold text-white">Hotline:</span>{' '}
                    <a
                      href="tel:1900292937"
                      className="transition-colors hover:text-white"
                    >
                      1900 29 29 37
                    </a>
                  </p>
                </div>
                <div className="flex items-start gap-2.5">
                  <Mail className="mt-0.5 size-4 shrink-0 text-slate-400" />
                  <p>
                    <span className="font-semibold text-white">Email:</span>{' '}
                    <a
                      href="mailto:info@dymmedicalcenter.com.vn"
                      className="transition-colors hover:text-white"
                    >
                      info@dymmedicalcenter.com.vn
                    </a>
                  </p>
                </div>
                <div className="flex items-start gap-2.5">
                  <Clock className="mt-0.5 size-4 shrink-0 text-slate-400" />
                  <p>
                    <span className="font-semibold text-white">
                      {lang === 'ja' ? '診療時間' : 'Thời gian hoạt động:'}
                    </span>{' '}
                    8:00 - 18:00
                  </p>
                </div>
              </div>
            </div>

            <div className="flex flex-col gap-3">
              <h3 className="border-b border-slate-800/80 pb-1.5 text-sm font-semibold uppercase tracking-wider text-white">
                {lang === 'ja' ? 'ホーチミン市のクリニック' : 'Cơ sở TP. Hồ Chí Minh'}
              </h3>
              <div className="flex flex-col gap-3">
                <div className="flex items-start gap-2.5">
                  <MapPin className="mt-0.5 size-4 shrink-0 text-slate-400" />
                  <a
                    href="https://www.google.com/maps/search/?api=1&query=DYM+Medical+Center+Sài+Gòn+mPlaza+Saigon"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="leading-relaxed transition-colors hover:text-white hover:underline"
                  >
                    <span className="font-semibold text-white">
                      DYM mPlaza Quận 1:
                    </span>{' '}
                    Phòng B101–B103, Tầng hầm 1, tòa nhà mPlaza Saigon, số 39 Lê
                    Duẩn, Phường Bến Nghé, Quận 1, TP Hồ Chí Minh.
                  </a>
                </div>
                <div className="flex items-start gap-2.5">
                  <MapPin className="mt-0.5 size-4 shrink-0 text-slate-400" />
                  <a
                    href="https://www.google.com/maps/search/?api=1&query=DYM+Medical+Center+Phú+Mỹ+Hưng+The+Grace"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="leading-relaxed transition-colors hover:text-white hover:underline"
                  >
                    <span className="font-semibold text-white">
                      DYM The Grace Quận 7:
                    </span>{' '}
                    Phòng 3A01, Tầng 3A, Tòa nhà The Grace, 71 Hoàng Văn Thái,
                    Phường Tân Phú, Quận 7, TP Hồ Chí Minh.
                  </a>
                </div>
              </div>
            </div>

            <div className="flex flex-col gap-3">
              <h3 className="border-b border-slate-800/80 pb-1.5 text-sm font-semibold uppercase tracking-wider text-white">
                {lang === 'ja' ? 'ハノイのクリニック' : 'Cơ sở Hà Nội'}
              </h3>
              <div className="flex flex-col gap-3">
                <div className="flex items-start gap-2.5">
                  <MapPin className="mt-0.5 size-4 shrink-0 text-slate-400" />
                  <a
                    href="https://maps.app.goo.gl/hrh2TypSzWQJGnyq9"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="leading-relaxed transition-colors hover:text-white hover:underline"
                  >
                    <span className="font-semibold text-white">
                      DYM Epic Tower Cầu Giấy:
                    </span>{' '}
                    Tầng Hầm B1, Toà Epic Tower, Ngõ 19 Duy Tân, Phường Cầu
                    Giấy, TP Hà Nội.
                  </a>
                </div>
              </div>
            </div>
          </div>

          <div className="mt-8 border-t border-slate-800/80 pt-4 text-center text-xs text-slate-300">
            <p>&copy; 2026 DYM Medical Center. All rights reserved.</p>
          </div>
        </div>
      </footer>
    </div>
  );
}

export default RegistrationFlowPage;
