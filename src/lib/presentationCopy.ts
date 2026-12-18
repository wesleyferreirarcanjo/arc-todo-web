// Interface words for the outside presentation page (/p/:token). The visitor
// has no Arc Todo account, so the language follows the browser: pt* gets
// Portuguese, everything else English.

export interface PresentationCopy {
  lang: string;
  title: string;
  enterPassword: string;
  password: string;
  open: string;
  wrongPassword: string;
  locked: string;
  notAvailable: string;
  loadFailed: string;
  previous: string;
  next: string;
  downloadPdf: string;
  slideOf: (n: number, total: number) => string;
  sessionEnded: string;
}

const EN: PresentationCopy = {
  lang: 'en',
  title: 'Presentation',
  enterPassword: 'Enter the password',
  password: 'Password',
  open: 'Open presentation',
  wrongPassword: 'That password is not right.',
  locked: 'Too many attempts. Try again in 15 minutes.',
  notAvailable: 'This presentation is not available.',
  loadFailed: 'Could not load this slide. Check your connection and try again.',
  previous: 'Previous',
  next: 'Next',
  downloadPdf: 'Download PDF',
  slideOf: (n, total) => `Slide ${n} of ${total}`,
  sessionEnded: 'Your session ended. Enter the password again.',
};

const PT: PresentationCopy = {
  lang: 'pt-BR',
  title: 'Apresentação',
  enterPassword: 'Digite a senha',
  password: 'Senha',
  open: 'Abrir apresentação',
  wrongPassword: 'Essa senha não está certa.',
  locked: 'Muitas tentativas. Tente de novo em 15 minutos.',
  notAvailable: 'Esta apresentação não está disponível.',
  loadFailed: 'Não foi possível carregar este slide. Confira sua conexão e tente de novo.',
  previous: 'Anterior',
  next: 'Próximo',
  downloadPdf: 'Baixar PDF',
  slideOf: (n, total) => `Slide ${n} de ${total}`,
  sessionEnded: 'Sua sessão terminou. Digite a senha de novo.',
};

export function copyFor(lang: string | undefined | null): PresentationCopy {
  const tag = (lang ?? '').toLowerCase();
  return tag === 'pt' || tag.startsWith('pt-') ? PT : EN;
}
