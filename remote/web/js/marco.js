// GitHub Pages no permite la cabecera frame-ancestors: la página solo se muestra
// si no está dentro de un marco (protección contra clickjacking en el consentimiento).
"use strict";
if (window.top === window.self) {
  document.documentElement.classList.add("visible");
} else {
  try {
    window.top.location = window.self.location.href;
  } catch {
    /* el marco ajeno lo impide: la página sigue oculta */
  }
}
