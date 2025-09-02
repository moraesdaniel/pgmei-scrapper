// runner.js
const { chromium } = require('playwright');

function onlyDigits(str) {
  return (str || '').replace(/\D+/g, '');
}

(async () => {
  const rawArg = process.argv[2] || '';
  const cnpj = onlyDigits(rawArg);

  if (cnpj.length !== 14) {
    console.error('CNPJ inválido. Use 14 dígitos (ex.: 12345678000195).');
    process.exit(2);
  }

  const URL = 'https://www8.receita.fazenda.gov.br/SimplesNacional/Aplicacoes/ATSPO/pgmei.app/Identificacao';

  // Ajuste globais de timeout
  const BROWSER_TIMEOUT = 40_000;

  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({
    acceptDownloads: true,
    locale: 'pt-BR',
    timezoneId: 'America/Sao_Paulo',
  });
  const page = await context.newPage();
  page.setDefaultTimeout(BROWSER_TIMEOUT);

  try {
    console.log('>> Acessando:', URL);
    await page.goto(URL, { waitUntil: 'domcontentloaded' });
    await page.waitForLoadState('networkidle');

    // Espera o input de CNPJ
    const cnpjInput = page.locator('#cnpj');
    await cnpjInput.waitFor({ state: 'visible' });

    // Tenta preencher normalmente
    try {
      await cnpjInput.fill(''); // limpa
      await cnpjInput.type(cnpj, { delay: 20 }); // digita com pequeno delay (máscaras gostam disso)
    } catch {
      // Fallback: seta o valor via JS (em caso de máscara muito intrusiva)
      await page.evaluate((value) => {
        const el = document.querySelector('#cnpj');
        if (el) {
          el.value = value;
          el.dispatchEvent(new Event('input', { bubbles: true }));
          el.dispatchEvent(new Event('change', { bubbles: true }));
        }
      }, cnpj);
    }

    // Verifica se preencheu mesmo
    const currentValue = await cnpjInput.inputValue().catch(() => '');
    if (!currentValue || currentValue.replace(/\D+/g, '').length !== 14) {
      throw new Error('Não foi possível preencher o CNPJ no campo #cnpj.');
    }

    // Clica no botão Continuar e aguarda navegação/idle
    console.log('>> Clicando em #continuar …');
    await Promise.all([
      page.waitForLoadState('networkidle'),
      // alguns fluxos não trocam de URL; o networkidle cobre bem a POC
      page.locator('#continuar').click()
    ]);

    // Salva um screenshot de verificação
    await page.waitForTimeout(1000);
    const outDir = process.env.ARTIFACTS_DIR || '/app/artifacts';
    const path = `${outDir}/pgmei-pos-click-${Date.now()}.png`;

    // Garante diretório (melhor criar no Docker com volume, mas tentamos aqui também)
    await page.evaluate((dirPath) => {
      // no Playwright não tem fs; apenas usamos do Node abaixo
    }, outDir).catch(() => {});

    // Node: cria pasta se não existir
    const fs = require('fs');
    try { fs.mkdirSync(outDir, { recursive: true }); } catch {}

    await page.screenshot({ path, fullPage: true });

    console.log(JSON.stringify({
      ok: true,
      message: 'Clique em #continuar realizado.',
      url: page.url(),
      screenshot: path
    }));

    await browser.close();
    process.exit(0);
  } catch (err) {
    console.error(JSON.stringify({
      ok: false,
      error: err?.message || String(err),
      url: page.url()
    }));
    await browser.close();
    process.exit(1);
  }
})();
