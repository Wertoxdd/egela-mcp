document.querySelectorAll<HTMLButtonElement>("[data-copiar]").forEach((b) => {
  const original = b.textContent;
  b.addEventListener("click", async () => {
    await navigator.clipboard.writeText(document.getElementById(b.dataset.copiar!)?.textContent?.trim() ?? "");
    b.textContent = "Copiado";
    setTimeout(() => (b.textContent = original), 2000);
  });
});
