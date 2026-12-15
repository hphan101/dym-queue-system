import type { SupportedLanguage } from '../../../locales/index';

// The server answers in Vietnamese; other languages map its error codes here.
const localizedRegistrationErrors: Partial<Record<SupportedLanguage, Record<string, string>>> = {
  en: {
    REGISTRATION_SESSION_INVALID: 'Please scan the QR code at reception again.',
    REGISTRATION_SESSION_EXPIRED: 'Your registration time has expired. Please scan the QR code at reception again.',
    RATE_LIMITED: 'Please wait a moment and try again.',
    PAYLOAD_TOO_LARGE: 'Your entries are too long. Please shorten the text fields and try again.',
  },
  ja: {
    REGISTRATION_SESSION_INVALID: '受付のQRコードを読み取り直してください。',
    REGISTRATION_SESSION_EXPIRED: '登録の有効時間が過ぎました。受付のQRコードを読み取り直してください。',
    IDENTITY_DOCUMENT_COOLDOWN: '同じ身分証明書またはパスポートで登録済みです。前回の登録から1時間経過してからお試しください。',
    RATE_LIMITED: '少し時間をおいてから、もう一度お試しください。',
    PAYLOAD_TOO_LARGE: '入力内容が長すぎます。記述欄の内容を短くしてから、もう一度お試しください。',
  },
};

export function registrationErrorMessage(lang: SupportedLanguage, code = '', serverMessage?: string): string | undefined {
  // The server already words the cooldown in English, with the minutes left.
  if (lang === 'vi' || (lang === 'en' && code === 'IDENTITY_DOCUMENT_COOLDOWN')) return serverMessage;
  return localizedRegistrationErrors[lang]?.[code];
}
