/* القيم البصرية المشتركة. نضمّن النص نفسه في ملف التقرير المستقل. */
(function (root) {
  const tokens = `
:root {
  color-scheme: light;
  --renew:#5d4385; --renew-soft:#eee8fa; --annual:#804263; --annual-soft:#f9e6ef;
  --canvas:#f1f4f6; --surface:#fbfcfd; --subtle:#e8eef3; --field:#ffffff;
  --text:#192d3a; --muted:#455966; --line:#687986; --divider:#d1dbe1;
  --primary:#285777; --primary-hover:#1d415d; --on-primary:#f8fbff;
  --focus:#114c8c; --scrim:#0a203a66; --shadow-color:#12324812;
  --fees:#285777; --fees-soft:#e2ecf5; --pension:#1d6058; --pension-soft:#dfefea;
  --central:#304e79; --central-soft:#e5ecf9; --branch:#165e56; --branch-soft:#dff1eb;
  --accent:#7a4b16; --accent-soft:#f9eedc; --info:#295672; --info-soft:#e3eef5;
  --success:#21613f; --success-soft:#dfefe4; --warning:#794213; --warning-soft:#fff0d8;
  --danger:#91363c; --danger-soft:#fae7e6; --exempt:#654779; --exempt-soft:#f2e9f8;
  --cancel:#505363; --cancel-soft:#e9eaf0; --identity:#33496a; --identity-text:#f3f7ff;
  --balance:#164d48; --balance-text:#f2faf4; --total:#ffe3aa;
  --notice:#1c3040; --notice-text:#f4f7fa;
  --paper:#ffffff; --print-text:#172633; --print-line:#737e84; --print-shade:#edf1f4;
  --print-central:#284b75; --print-branch:#154f44; --print-paid:#245537; --print-exempt:#57376a;
  --print-note:#643811; --print-memo:#fff1d8; --print-ex-soft:#f3ecf8; --print-due:#e3f2ec;
  --print-identity:#eef0f8; --print-danger:#7b3034;
  --font:"Readex Pro",Tahoma,Arial,sans-serif; --digits:ui-monospace,Consolas,"Liberation Mono",monospace;
  --base:100%; --small-base:93.75%; --large-base:112.5%;
  --sm:max(14px,.875rem); --md:max(16px,1rem); --lg:1.125rem; --xl:1.375rem;
  --title:clamp(1.375rem,2.1vw,1.75rem); --amount:clamp(1.625rem,3.2vw,2.25rem); --icon:1.25rem;
  --paper-size:max(14px,.9375rem); --paper-small:var(--sm); --paper-large:1.0625rem;
  --print-size:.8125rem; --print-small:.71875rem; --print-large:.9375rem;
  --print-label:max(14px,.95em); --paper-label:.95em; --print-heading:1.18em; --print-value:1.55em;
  --s1:.25rem; --s2:.5rem; --s3:.75rem; --s4:1rem; --s6:1.5rem; --s8:2rem;
  --gap:var(--s4); --pad:var(--s6); --radius:16px; --round:10px; --pill:999px;
  --shadow:0 4px 16px var(--shadow-color); --hit:44px; --nav-width:16.5rem;
}
:root[data-theme="dark"] {
  color-scheme:dark;
  --renew:#d6c1f6; --renew-soft:#382e53; --annual:#f6bed8; --annual-soft:#4c2b40;
  --canvas:#111b23; --surface:#1b2833; --subtle:#253643; --field:#14212c;
  --text:#e3ebef; --muted:#b2c3d0; --line:#8a9ca9; --divider:#384a58;
  --primary:#a8cbea; --primary-hover:#c3def3; --on-primary:#142e44;
  --focus:#f6cf90; --scrim:#060e19a6; --shadow-color:#020e2036;
  --fees:#accfed; --fees-soft:#243f58; --pension:#9ed5c7; --pension-soft:#1c403f;
  --central:#b8d3f6; --central-soft:#253d56; --branch:#a4dacc; --branch-soft:#1a403d;
  --accent:#f0ce96; --accent-soft:#463923; --info:#b8d5eb; --info-soft:#243c52;
  --success:#acdcbb; --success-soft:#223f33; --warning:#f2ca8d; --warning-soft:#49351e;
  --danger:#f5b9b3; --danger-soft:#4b2b32; --exempt:#dfc3ef; --exempt-soft:#3f324c;
  --cancel:#c4cbd7; --cancel-soft:#333947; --identity:#293d58; --identity-text:#e6edf8;
  --balance:#19443f; --balance-text:#deefe9; --total:#f4d89e;
  --notice:#dbe9f2; --notice-text:#1b3040;
}`;
  root.DesignTokens = tokens;
  if (typeof document !== "undefined") {
    const style = document.createElement("style");
    style.textContent = tokens;
    document.head.append(style);
  }
})(globalThis);
