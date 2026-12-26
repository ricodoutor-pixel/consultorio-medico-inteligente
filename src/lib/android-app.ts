/**
 * O aplicativo Android é um só: abre a plataforma e mostra a tela do celular no computador (apps/espelho-android).
 * Ainda não está em loja; é baixado daqui. O atalho que o Chrome instala não consegue capturar a tela.
 */
export const ANDROID_APP = {
  url: "/app/planta-y-raiz.apk",
  /** A versão vai no nome do arquivo baixado, para ninguém abrir um APK antigo que ficou na pasta Downloads. */
  file: "planta-y-raiz-v2.apk",
};

/** Página curta que oferece o aplicativo certo para cada aparelho; é também o destino do QR Code de instalação. */
export const INSTALL_PAGE = "/download?instalar=1";

export const onAndroid = () => /Android/i.test(navigator.userAgent);
