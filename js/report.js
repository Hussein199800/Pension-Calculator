/* توليد التقرير المفصل القابل للطباعة والحفظ في الإضبارة */
(function (root) {
  'use strict';
  var C = root.PensionCalc;

  const faces = [
    ["Cairo Report", "fonts/cairo-report.woff", "200 1000"],
    ["Noto Arabic Report", "fonts/noto-report.woff", "100 900"]
  ];
  function face([name, file, weights], source) {
    return '@font-face{font-family:"' + name + '";font-weight:' + weights +
      ';font-display:swap;src:url("' + (source || file) + '") format("woff")}';
  }
  const briefFaces = ["regular","medium","semibold","bold"].map((weight,i) =>
    ["IBM Plex Sans Arabic", "fonts/brief-" + weight + ".woff", 400 + i*100]);
  const isBrief = html => /class="rpt brief-sheet /.test(html);
  const localFace = faces.concat(briefFaces).map(item => face(item)).join("");
  // Keep one printed page: spacing follows the amount of content.
  const density = lines => lines <= 11 ? ' roomy' : lines <= 17 ? '' : lines <= 22 ? ' dense' : lines <= 29 ? ' dense packed' : ' dense packed full';
  // The downloaded brief carries BRIEF_CSS alone, so both layouts include the date rules.
  const DATES_CSS = `.brief-dates{flex-basis:100%;display:flex;flex-wrap:wrap;gap:.2em 1.1em;border-top:1px solid var(--print-card-line);padding-top:.3em}
.brief-sheet .brief-dates{justify-content:center;border:0;padding:0}
.brief-dates>span{display:inline;padding:0 .6em;border:0}
.age-join{font-weight:800}
.date-join{font-weight:700;border-bottom:2px solid currentColor}
.date-master{font-weight:700;border-bottom:2px dotted currentColor}
`;
  // The masthead, identity cells and amount card are the same in every report.
  const sheetTop = s => `
S .mast {display:grid;grid-template-columns:minmax(max-content,1fr) minmax(0,auto) minmax(max-content,1fr);align-items:center;gap:.8em;padding-bottom:.6em;border-bottom:3px solid var(--print-head);position:relative;break-inside:avoid;break-after:avoid}
S .mast::after {content:"";position:absolute;inset-inline-start:0;bottom:-3px;width:22%;border-bottom:3px solid var(--print-accent)}
S .mast:not(:has(.lh)) {display:block}
S .mast .lh {display:contents}
S .lh-text {display:grid;max-width:17em;justify-self:start;text-align:center;line-height:1.5}
S .lh-text b {font-size:var(--rp-org);font-weight:700;color:var(--ink)}
S .lh-logo {order:2;justify-self:end;width:5.4em;max-height:5.6em;object-fit:contain}
S .mast .doc-title {order:1;text-align:center;padding:0;margin:0;border:0}
S .mast .doc-title::after {content:none}
S .mast h1 {font-size:var(--rp-title);font-weight:800;line-height:1.35;color:var(--print-note);margin:0}
S .mast h1 small {display:block;font-size:var(--rp-sub);font-weight:700;color:var(--ink)}
S .mast .meta {display:flex;flex-wrap:wrap;justify-content:center;gap:0 1em;color:var(--print-muted);font-weight:500}
S .print-date {font-weight:700;color:var(--ink)}
S .lawyer-line {display:flex;flex-wrap:wrap;gap:0;align-items:stretch;padding:0;margin:.7em 0;background:var(--print-card);border:1px solid var(--print-card-line);border-radius:.5em;overflow:hidden}
S :is(.identity,.brief-dates) {display:flex;flex-wrap:wrap;gap:0;flex:1 0 100%;padding:0;margin:0;border:0}
S :is(.lawyer-line>span,.brief-dates>span,.identity>div) {flex:1 1 auto;padding:.32em .85em .42em;margin:-1px -1px 0 0;border:0;border-top:1px solid var(--print-rule);border-inline-start:1px solid var(--print-rule);color:var(--print-muted);font-size:var(--rp-label);line-height:1.5}
S :is(.lawyer-line>span strong,.brief-dates strong) {display:block;width:fit-content;color:var(--ink);font-size:var(--rp-cell);font-weight:700}
S .lawyer-line .person-name {flex-grow:2}
S .lawyer-line .person-name strong {font-size:var(--rp-name);font-weight:800}
S .identity :is(dt,dd) {display:block;margin:0}
S .identity dt {color:var(--print-muted);font-weight:500}
S .identity dd {color:var(--ink);font-size:var(--rp-cell);font-weight:700}
S .lawyer-line .report-ops {order:1;flex:1 0 100%;padding:.4em .85em;color:var(--ink);background:var(--print-op);border-top:1px solid var(--print-rule);font-weight:700}
S .report-ops .l {color:var(--print-muted);font-weight:500;margin-inline-end:.4em}
S .report-ops span+span::before {content:"  +  "}
S .report-ops .l+span::before {content:none}
S .lead {display:flex;flex-wrap:wrap;align-items:stretch;gap:.6em 1.2em;margin:.7em 0;padding:.75em 1em;text-align:start;color:var(--print-head-text);background:var(--print-hero);border:0;border-radius:.6em;break-inside:avoid}
S .lead>div:first-child {flex:1.2 1 15em}
S .lead .l {font-size:var(--rp-section);font-weight:600}
S .lead .v {color:inherit;font-size:var(--rp-hero);font-weight:800;line-height:1.3}
S .lead .w {color:var(--print-hero-soft);font-weight:500}
S .lead .fund-split {display:flex;flex-wrap:wrap;flex:1 1 17em;gap:.5em}
S .lead .fund-split>div {flex:1 1 8em;display:block;align-content:center;text-align:start;padding:.45em .8em;background:var(--paper);border-radius:.35em;border-inline-start:.4em solid currentColor;font-weight:700}
S .lead .fund-split>div::before {content:none}
S .fund-split bdi.n {display:block;text-align:right;font-size:var(--rp-share);font-weight:800;line-height:1.35}
S .lead .fund-split>div:only-child {flex:0 1 auto;margin-inline-start:auto;padding-inline:1.4em;align-self:center;font-size:var(--rp-section)}
S .lead .fund-central {color:var(--print-central)}
S .lead .fund-branch {color:var(--print-branch)}
S .op-summary {table-layout:fixed;width:100%;border-collapse:collapse}
S .op-summary :is(td,th):nth-child(n+2):nth-child(n+2) {width:20%;text-align:center;direction:rtl}
S .op-summary :is(td,th):last-child:last-child {width:25%}
S .op-summary:not(.split-summary) :is(td,th):last-child:last-child {width:34%}
S .op-summary thead tr th:nth-child(n) {background:var(--print-head);color:var(--print-head-text);border-color:var(--print-head)}
S .op-summary thead tr th.share-central:nth-child(n) {background:var(--print-central)}
S .op-summary thead tr th.share-branch:nth-child(n) {background:var(--print-branch)}
S .op-summary .op-total td:nth-child(n) {background:var(--paper);color:var(--ink);font-weight:700;border-top:0}
S .op-summary .op-total td.n:last-child {background:var(--print-sub);font-size:var(--rp-total);font-weight:800}
S .op-summary tr td.share-central:nth-child(n) {color:var(--print-central);background:var(--print-c-row);font-size:var(--rp-total);font-weight:700}
S .op-summary tr td.share-branch:nth-child(n) {color:var(--print-branch);background:var(--print-b-row);font-size:var(--rp-total);font-weight:700}
S .op-summary .grand-total td:nth-child(n) {font-size:var(--rp-section);font-weight:800;border-block:2.5px solid var(--print-head);background:var(--print-sum);color:var(--ink)}
S .op-summary .grand-total td.share-central:nth-child(n) {background:var(--print-central);color:var(--print-head-text)}
S .op-summary .grand-total td.share-branch:nth-child(n) {background:var(--print-branch);color:var(--print-head-text)}
S .op-summary .grand-total td.v:nth-child(n) {background:var(--print-hero);color:var(--print-head-text)}
S.economy .op-summary tr:nth-child(n) :is(td,th):nth-child(n):nth-child(n) {background:var(--paper);color:var(--ink);border-color:var(--ink)}
S.economy .lead {border:2px solid var(--ink)}
S.economy .lead :is(.l,.v,.w) {color:var(--ink)}
S.economy .fund-split>div {border:1px solid var(--ink)}
@media screen and (max-width:40rem) {
 S .mast {grid-template-columns:1fr auto}
 S .mast .lh-logo {order:1;width:3.8em}
 S .mast .doc-title {order:2;grid-column:1/-1}
 S .mast h1 {font-size:var(--print-value);text-wrap:balance}
 S .lead .v {font-size:var(--rp-title)}
}
@media screen and (max-width:640px) {
 S .split-summary,S .split-summary tbody {display:block}
 S .split-summary thead {position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}
 S .split-summary tr {display:grid;grid-template-columns:repeat(2,minmax(0,1fr));margin-top:.6em}
 S .split-summary tr td:nth-child(n):nth-child(n):nth-child(n) {display:block;width:auto;padding:.32em;text-align:center}
 S .split-summary tr td:first-child:first-child:first-child {grid-column:1/-1;text-align:right}
 S .split-summary [data-fund]::before {content:attr(data-fund);display:block}
 S .split-summary tr td:last-child:last-child:last-child {grid-column:1/-1;display:flex;justify-content:space-between;flex-wrap:wrap}
 S .split-summary tr td:last-child::before {content:"المجموع"}
}
`.replace(/^( ?)S(?=[ .])|,S(?= )/gm, (m, gap) => (m[0] === "," ? "," : gap) + s);
  var REPORT_CSS = `
.rpt {
 --ink:var(--print-text);--bar:var(--print-central);--wash:var(--print-c-row);
 --font:var(--report-font);--digits:var(--report-font);
 color-scheme:light;direction:rtl;color:var(--ink);background:var(--paper);
 font:var(--paper-size)/1.65 var(--report-font);font-variant-numeric:tabular-nums;
 text-align:right;overflow-wrap:anywhere;box-sizing:border-box;
 margin:auto;max-width:56rem;padding:clamp(var(--s3),4vw,3rem)
}
.rpt.fs-s {font-size:var(--paper-small)}
.rpt.fs-l {font-size:var(--paper-large)}
.rpt * {box-sizing:border-box;min-width:0}
.rpt :is(h1,h2,h3,p,ol,ul,dl,dd) {margin:0}
.rpt :is(h1,h2,h3,.person-name strong,.lh-text b:nth-child(2)) {font-family:var(--report-display)}
.rpt :is(b,strong,h1,h2,h3) {font-weight:750}
.rpt :is(small,.brief,.foot,.meta,.w) {font-size:inherit;color:inherit}
.rpt :is(.n,.v,bdi,[dir=ltr]) {font-family:inherit;font-variant-numeric:tabular-nums;unicode-bidi:isolate;font-weight:700}
.rpt .n {direction:ltr;text-align:left}
.rpt th.n {direction:rtl}
.rpt :is(.lh,.doc-title,.lawyer-line,.lead,.final,.box,.sign,tr) {break-inside:avoid}
.rpt :is(h1,h2,h3,dt,.brief,.grp,.operation-row,.lh,.doc-title,.lawyer-line,thead) {break-after:avoid}
.rpt :is(.total,.op-total,.waiver-row,.foot) {break-before:avoid}
.rpt .lh {display:flex;justify-content:space-between;align-items:center;gap:1em;padding-bottom:.5em;border-bottom:3px double var(--print-card-line)}
.rpt .lh-text {display:grid;line-height:1.45;text-align:center}
.rpt .lh-text b {font-weight:600}
.rpt .lh-text b:nth-child(2) {font-size:var(--print-heading);font-weight:800;color:var(--bar)}
.rpt .lh-logo {width:4.7em;max-height:5em;object-fit:contain}
.rpt .doc-title {text-align:center;padding:.6em 0;border-bottom:2px solid var(--print-head);margin-bottom:.55em;position:relative}
.rpt .doc-title::after {content:"";position:absolute;inset-inline-start:0;bottom:-2px;width:18%;border-bottom:2px solid var(--print-card-line)}
.rpt h1 {font-size:var(--print-title);font-weight:800;color:var(--print-note);line-height:1.4}
.rpt .meta {display:flex;flex-wrap:wrap;justify-content:center;gap:0 1em;color:var(--print-muted)}
.rpt .office {font-weight:700;color:var(--print-central)}
.rpt .lawyer-line {background:var(--print-card);border-inline-start:.29em solid var(--print-card-line);display:flex;align-items:baseline;gap:.25em 1.1em;flex-wrap:wrap;padding:.65em 1em}
.rpt .person-name strong {display:inline;font-size:var(--print-name);font-weight:800}
.rpt .report-ops {flex:auto;font-weight:700;color:var(--print-central)}
.rpt .report-ops span+span::before {content:"  /  "}
.rpt .identity {flex-basis:100%;display:flex;flex-wrap:wrap;gap:.15em 1em;border-top:1px solid var(--print-card-line);padding-top:.35em}
.rpt .identity>div {flex:1 1 15em}
.rpt .identity dt,.rpt .identity dd {display:inline}
${DATES_CSS}.rpt .identity dt {color:var(--print-muted)}
.rpt .identity dd {margin-inline-start:.45em;font-weight:650}
.rpt :is(.reg-badge,.to-central,.to-branch) {background:none;color:inherit;font:inherit;padding:0}
.rpt .lead,.rpt .sum {display:flex;flex-wrap:wrap;gap:.45em;margin:.65em 0}
.rpt .lead,.rpt .box {text-align:center;align-items:center;padding:.6em .85em;border:1px solid var(--print-branch);border-radius:.45em;background:var(--print-due)}
.rpt .lead>*,.rpt .box {flex:1 1 11em}
.rpt .lead>div:first-child {flex-grow:1.5}
.rpt .l {font-weight:700}
.rpt .v {color:var(--print-final);font-size:var(--print-value);font-weight:850;line-height:1.35}
.rpt .gold {background:var(--print-card);border-color:var(--print-card-line)}
.rpt .gold .v {color:var(--print-note)}
.rpt .fund-split {display:flex;gap:.5em;flex-wrap:wrap;flex-basis:55%}
.rpt .fund-split>div {flex:1 1 7em}
.rpt .fund-split bdi.n {display:block;text-align:center;font-size:var(--print-heading)}
.rpt .fund-split .fund-central,.rpt .fund-split .fund-branch {font-weight:750;text-align:center;color:var(--print-central)}
.rpt .fund-split .fund-branch {color:var(--print-branch)}
.rpt .fund-central::before,.rpt .fund-branch::before {content:"";display:inline-block;width:.5em;height:.5em;box-sizing:border-box;border:.25em solid currentColor;margin-inline-end:.3em}
.rpt .fund-branch::before {border-radius:50%;border-width:.11em}
.rpt :is(.sec-b,.tb,.payout,.branch-list) {--bar:var(--print-branch);--wash:var(--print-b-row)}
.rpt :is(.sec-y,.basis,.waivers) {--bar:var(--print-year);--wash:var(--print-y-row)}
.rpt :is(.sec-t,.tt) {--bar:var(--print-head);--wash:var(--print-sum)}
.rpt .advisory {--bar:var(--print-note);--wash:var(--print-note-bg)}
.rpt h2 {font-size:var(--print-heading);line-height:1.45;color:var(--bar);background:var(--wash);border-inline-start:.28em solid currentColor;padding:.35em .65em;margin:1em 0 .45em}
.rpt h3 {font-size:inherit;color:var(--bar);margin:.8em 0 .35em}
.rpt :is(p,ol,dl) {orphans:2;widows:2}
.rpt :is(ol,ul) {padding-inline-start:1.65em}
.rpt li {margin-block:.18em}
.rpt li::marker {color:var(--bar);font-weight:750}
.rpt .gl dt {font-weight:750;color:var(--bar);margin-top:.5em}
.rpt .gl dd {padding-inline-start:1em}
.rpt table {border-collapse:collapse;width:100%;max-width:100%;margin:.4em 0 .65em;font:inherit;line-height:1.5;text-align:right}
.rpt thead {display:table-header-group}
.rpt :is(th,td) {padding:.35em .6em;vertical-align:middle;text-align:right;border:0;border-bottom:1px solid var(--print-line);background:var(--print-row);color:var(--ink)}
.rpt tbody tr:nth-child(even) td {background:var(--print-row-alt)}
.rpt table thead th,.rpt table thead th.n {background:var(--bar);color:var(--print-head-text);font-weight:700;border-block:1px solid var(--bar)}
.rpt .fund-detail {--row-wash:var(--print-c-row);--row-ink:var(--print-central)}
.rpt .branch-list {--row-wash:var(--print-b-row);--row-ink:var(--print-branch)}
.rpt .fund-detail tr.item td {background:var(--row-wash)}
.rpt .fund-detail tr.item:nth-child(even) td {background:var(--paper)}
.rpt .fund-detail tr.item td:first-child {border-inline-start:.21em solid var(--row-ink)}
.rpt .fund-detail tr.item td.n {color:var(--row-ink)}
.rpt .fund-detail td.n {width:25%;min-width:fit-content;overflow-wrap:normal}
.rpt .fund-detail .st {margin-inline-start:.6em;font-weight:600}
.rpt .fund-detail th:first-child {text-align:right;font-family:var(--report-display);font-size:var(--print-heading)}
.rpt .fund-detail tr.year-title td {color:var(--print-year);background:var(--print-y-row);font-weight:700}
.rpt .waivers {margin-block:.5em;break-inside:avoid}
.rpt .waiver-row {background:var(--print-ex-soft);border-inline-start:3px solid var(--print-exempt);color:var(--print-exempt);padding:.25em .65em;break-inside:avoid}
.rpt .waivers h2 {margin-bottom:0}
.rpt table .op-total td:first-child {text-align:left}
.rpt table .op-total td.n {text-align:right}
.rpt :is(.operation-row,.grp) td {background:var(--print-op);font-weight:750;border-inline-start:.24em solid var(--bar)}
.rpt tr.op-total td {background:var(--print-sub);color:var(--print-sub-ink);font-weight:750;border-top:1px solid currentColor}
.rpt .fund-detail .fund-total td {font-weight:800;background:var(--row-wash);color:var(--row-ink);border-block:3px double currentColor;break-before:avoid}
.rpt .fund-detail .part-total td {font-weight:750;color:var(--print-sub-ink);border-top:1px dashed currentColor}
.rpt tr.total td {background:var(--print-sum);font-weight:800;border-block:2px solid var(--bar)}
.rpt .section-balance {display:flex;flex-wrap:wrap;justify-content:space-between;column-gap:1em}
.rpt .section-balance span {font-weight:500;color:var(--print-muted)}
.rpt .section-balance bdi {display:inline-block;max-width:100%;margin-inline-start:.35em}
.rpt .status-paid .st,.rpt .yes,.rpt .paid-note {color:var(--print-paid);font-weight:700}
.rpt .status-cancel .st,.rpt .no,.rpt .cancel-note {color:var(--print-danger);font-weight:700}
.rpt .grp span {font-weight:500}
.rpt .status-exempt .st {color:var(--print-exempt)}
.rpt .off s {text-decoration-thickness:.09em}
.rpt :is(.formula,.note,.warn,.final) {margin:.7em 0;padding:.65em .85em;background:var(--print-shade);border-inline-start:.25em solid var(--print-line);orphans:3;widows:3}
.rpt .note {background:var(--print-note-bg);color:var(--print-note)}
.rpt .general-note {white-space:pre-wrap}
.rpt .warn {color:var(--print-danger)}
.rpt .final {display:flex;align-items:center;justify-content:space-between;gap:.5em;flex-wrap:wrap;background:var(--print-final);color:var(--print-head-text);border:2px solid var(--print-final);border-radius:.45em}
.rpt .final .v {color:inherit}
.rpt .sign {display:grid;grid-template-columns:repeat(var(--sign-count),minmax(0,1fr));gap:1em;text-align:center;margin:2em 0 .75em}
.rpt .sign>div {border-top:1px solid var(--ink);padding-top:.35em;min-height:3.1em}
.rpt .foot {padding-top:.5em;border-top:1px solid var(--print-line);color:var(--print-muted)}
.rpt.economy .lh-logo {filter:grayscale(1)}
.rpt.economy,.rpt.economy * {--print-accent:var(--ink);--bar:var(--ink);--wash:var(--paper);--print-muted:var(--ink);--print-card-line:var(--ink);--print-note:var(--ink);--print-year:var(--ink);--print-central:var(--ink);--print-branch:var(--ink);--print-danger:var(--ink);--print-paid:var(--ink);--print-exempt:var(--ink);--print-final:var(--ink);--print-sub-ink:var(--ink);--print-row-alt:var(--paper);--print-sub:var(--paper);--print-sum:var(--paper);--print-op:var(--paper);--print-ex-soft:var(--paper);--print-y-row:var(--paper);--print-c-row:var(--paper);--print-b-row:var(--paper);--print-head:var(--ink)}
.rpt.economy table thead th {color:var(--ink);background:var(--paper)}
.rpt.economy :is(.lh,.lead,.box,.final,h2,td,th,.note,.warn,.formula,.lawyer-line,.identity,.foot,.sign>div) {background:var(--paper);color:var(--ink);border-color:var(--ink)}
.rpt.economy .final .v {color:var(--ink)}
.rpt.economy tr:is(.op-total,.total) td {border-top:2px solid var(--ink)}
${sheetTop(".rpt")}
.rpt h2 {background:var(--bar);color:var(--print-head-text);border:0;border-radius:.3em;padding:.3em .75em}
.rpt table thead th,.rpt table thead th.n {background:var(--wash);color:var(--bar);font-weight:800;border-block:2px solid var(--bar) }
.rpt table.tt thead :is(th,th.n) {background:var(--print-head);color:var(--print-head-text);border-color:var(--print-head)}
.rpt .tt th:first-child {font-size:var(--print-heading)}
.rpt .fund-detail thead th,.rpt .fund-detail thead th.n {background:var(--bar);color:var(--print-head-text);border-color:var(--bar)}
.rpt .fund-detail thead th:first-child::before {border-color:currentColor}
.rpt :is(th,td) {border-bottom-color:var(--print-rule)}
.rpt .sum .box {border:1px solid var(--print-card-line);border-top:.3em solid var(--print-accent);background:var(--print-card)}
.rpt .sum .box:first-child {background:var(--print-hero);color:var(--print-head-text);border-color:var(--print-hero)}
.rpt .sum .box:first-child .v {color:inherit}
.rpt .sum .box .v {font-size:var(--rp-title)}
.rpt :is(.note,.formula,.warn) {border-radius:.3em;border-inline-start-width:.35em;border-inline-start-color:currentColor}
.rpt .note {color:var(--ink);border-inline-start-color:var(--print-accent)}
.rpt .note>b:first-child,.rpt .general-note strong {color:var(--print-note)}
.rpt .fund-detail {counter-reset:fee}
.rpt .fund-detail .item td:first-child::before {counter-increment:fee;content:counter(fee);display:inline-block;min-width:1.9em;color:var(--print-muted);font-weight:500}
.rpt .fund-detail tr.item td.n {font-weight:800}
.rpt table .op-total td:first-child {text-align:right}
.rpt .fund-detail .op-total td:first-child {padding-inline-start:2.5em}
.rpt table .op-total td.n {text-align:left}
.rpt.economy :is(h2,.sum .box:first-child),.rpt.economy :is(.fund-detail,.tt) thead :is(th,th.n) {background:var(--paper);color:var(--ink);border:1px solid var(--ink)}
@media screen {
 .report-paper:has(.rpt) {background:var(--paper);width:100%;max-width:56rem;margin-inline:auto}
 .report-paper.reading:has(.rpt) {max-width:none}
}
@media screen and (max-width:48rem) {
 .rpt {padding:var(--s3)}
 .rpt .lh-logo {width:3.8em}
 .rpt .sign {gap:.5em}
 .rpt :is(th,td) {padding:.35em .25em}
 .rpt .lead .fund-split {flex-basis:100%}
 .rpt .ledger,.rpt .ledger tbody {display:block}
 .rpt .ledger thead {position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}
 .rpt .ledger tr {display:block;border:1px solid var(--print-line);margin-bottom:.6em}
 .rpt .ledger td {display:block;text-align:start;direction:rtl;padding:.4em .6em}
 .rpt .ledger td[data-key]::before {content:attr(data-key);display:inline-block;min-width:40%;padding-inline-end:.5em;color:var(--print-muted);font-weight:500}
 .rpt .ledger td.n {unicode-bidi:isolate}
 .rpt .ledger td:empty {display:none}
 .rpt .ledger tr.total td {border:none}
}
@media screen and (max-width:34rem) {
 .rpt .sign {grid-template-columns:repeat(auto-fit,minmax(min(100%,8em),1fr))}
 .rpt .sum .box {flex-basis:100%}
 .rpt .tt,.rpt .tt tbody {display:block}
 .rpt .tt thead {position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}
 .rpt .tt tr {display:grid;border:1px solid var(--print-line);margin-bottom:.4em}
 .rpt .tt td {display:block;border:0}
 .rpt .tt td:first-child {background:var(--print-sum);font-weight:700}
 .rpt .tt td.n {display:flex;justify-content:space-between;flex-wrap:wrap;direction:rtl}
 .rpt .tt td.n::before {content:attr(data-key);font-weight:500}
}
@media print {
 @page {size:A4;margin:14mm;@bottom-center {content:"صفحة " counter(page) " من " counter(pages);font-family:var(--report-font);font-size:var(--print-small);direction:rtl}}
 .rpt {max-width:none;padding:0;font-size:var(--print-size);line-height:1.48;print-color-adjust:exact;-webkit-print-color-adjust:exact}
 .rpt-official {font-size:var(--print-small)}
 .rpt-official.is-short {font-size:var(--bf-tight)}
 .rpt.fs-s {font-size:var(--bf-small)}
 .rpt.fs-l {font-size:var(--print-large)}
 .rpt table {line-height:1.38;margin:.25em 0 .4em}
 .rpt :is(td,th) {padding:.11em .42em;overflow-wrap:break-word}
 .rpt h2 {margin:.7em 0 .3em;padding:.22em .6em}
 .rpt :is(.formula,.warn,.note) {margin:.55em 0;padding:.45em .65em}
 .rpt .gl dt {margin-top:.28em}
 .rpt :is(.tt,.tb,.tc,.ty,.op-summary) {break-inside:avoid}
 .rpt tr.year-title {break-after:avoid}
 .rpt .payment-block:not(:has(.general-note)) {break-inside:avoid}
 .rpt .sign>div {min-height:2.6em}
 .rpt .lh-logo {width:4.2em}
 .rpt .endorsement {break-inside:avoid;break-before:avoid}
 .rpt .sign {break-before:avoid}
 .rpt .final {break-after:avoid}
 .rpt .gl {break-inside:auto}
 .rpt .gl dt {break-after:avoid}
 .rpt .schedule :is(th,td) {padding-inline:.24em}
 .rpt .formula {break-inside:avoid}
 .rpt .lh,.rpt .doc-title {padding-block:.25em}
 .rpt .totals {break-inside:avoid;break-after:avoid}
 .rpt-official .sign {margin-top:1.4em}
 .rpt-official .sign>div {min-height:2.1em}
 .rpt-official :is(.lead,.final) {margin-block:.42em;padding-block:.38em}
 .rpt-official .lawyer-line {padding-block:.4em}
 .rpt-official .foot {margin-top:.35em;padding-top:.32em}
 .rpt-official .due-list {line-height:1.34}
 .rpt .op-summary td {padding-block:.06em}
 .rpt-official .fund-detail {margin-block:.35em}
 .rpt .waiver-row {padding-block:.12em}
 .rpt.due-only .identity {gap:0 .8em}
 .rpt.due-only .lawyer-line {padding-block:.25em}
 .rpt.due-only .waivers h2 {margin-top:.25em}
 .rpt.due-only .op-summary {margin-block:.25em}
 .rpt.due-only .due-list {line-height:1.31}
 .rpt.due-only .due-list :is(td,th) {padding-block:.04em}
 .rpt .tt {margin-bottom:.2em}
 .rpt .fund-detail th:first-child {font-size:inherit}
 .rpt-official .due-list :is(td,th) {padding-block:.07em}
 .rpt.is-short {line-height:1.4}
 .rpt.is-short table {line-height:1.35}
 .rpt.is-short :is(td,th) {padding-block:.08em}
 .rpt.is-short :is(.lead,.final,.note,h2) {margin-block:.35em;padding-block:.3em}
 .rpt.is-short .sign {margin-top:1.3em}
}
`;
  const BRIEF_CSS = `
${DATES_CSS}.brief-sheet {
 --ink:var(--print-text);--font:var(--brief-font);--digits:var(--brief-font);--row:.3em;--bar:var(--print-head);--wash:var(--print-op);
 font:var(--paper-size)/1.5 var(--brief-font);font-variant-numeric:tabular-nums;
 color-scheme:light;color:var(--ink);background:var(--paper);direction:rtl;text-align:right;
 margin:auto;max-width:56rem;padding:clamp(12px,4vw,3rem);overflow-wrap:anywhere;box-sizing:border-box
}
.brief-sheet.fs-s {font-size:var(--paper-small)}
.brief-sheet.fs-l {font-size:var(--paper-large)}
.brief-sheet * {box-sizing:border-box;min-width:0}
.brief-sheet :is(h1,h2,p,table) {font:inherit;color:inherit;margin:0}
.brief-sheet bdi {unicode-bidi:isolate}
${sheetTop(".brief-sheet")}
.brief-sheet .brief {text-align:center;margin:.6em 0;padding:.35em;border:1.5px solid var(--print-branch);border-radius:.35em;color:var(--print-branch)}
.brief-sheet .tc {--bar:var(--print-central);--wash:var(--print-c-row)}
.brief-sheet .tb {--bar:var(--print-branch);--wash:var(--print-b-row)}
.brief-sheet .waivers {--bar:var(--print-exempt);--wash:var(--print-ex-soft)}
.brief-sheet table {width:100%;border-collapse:collapse;table-layout:fixed;margin-top:.8em}
.brief-sheet :is(td,th) {text-align:right;padding:var(--row) .75em;border:0;border-bottom:1px solid var(--print-rule);background:var(--paper);vertical-align:middle}
.brief-sheet thead th,.brief-sheet h2 {background:var(--bar);color:var(--print-head-text);font-weight:700;border-bottom:0;padding-block:.34em}
.brief-sheet .fund-detail th:first-child,.brief-sheet h2 {font-size:var(--rp-section)}
.brief-sheet .fund-detail {counter-reset:fee}
.brief-sheet .fund-detail :is(td,th):nth-child(2) {width:24%;text-align:center}
.brief-sheet td.n {direction:ltr;font-weight:700}
.brief-sheet .item td:first-child::before {counter-increment:fee;content:counter(fee);display:inline-block;min-width:1.9em;color:var(--print-muted);font-weight:500}
.brief-sheet .item:nth-child(even) td {background:var(--print-row-alt)}
.brief-sheet .item td.n {color:var(--bar);font-size:var(--rp-cell)}
.brief-sheet .operation-row td {font-weight:700;background:var(--print-op)}
.brief-sheet .part-total td {font-weight:700;background:var(--print-sub)}
.brief-sheet .part-total td:first-child {padding-inline-start:2.65em}
.brief-sheet .st {margin-inline-start:.6em;font-weight:500}
.brief-sheet .st::before {content:"· "}
.brief-sheet .fund-total td {background:var(--wash);color:var(--bar);font-size:var(--rp-total);font-weight:800;border-block:2px solid var(--bar)}
.brief-sheet .receipt-row td {border:0;color:var(--print-muted);padding-block:.4em 0}
.brief-sheet :is(.part-total,.balance,.receipt-row) {break-before:avoid}
.brief-sheet h2 {margin-top:.7em;padding-inline:.65em}
.brief-sheet .waiver-row {padding:var(--row) .75em;border-bottom:1px solid var(--print-rule);background:var(--print-ex-soft)}
.brief-sheet .waiver-row b {font-weight:700}
.brief-sheet .note {margin-top:.7em;padding:.5em .85em;white-space:pre-wrap;background:var(--print-note-bg);border-inline-start:.4em solid var(--print-accent);border-radius:.35em}
.brief-sheet .general-note strong {color:var(--print-note);font-size:var(--rp-section);font-weight:800}
.brief-sheet .sign {display:grid;grid-template-columns:repeat(var(--sign-count),1fr);text-align:center;font-weight:700;font-size:var(--rp-cell);gap:1.5em;margin-top:1.1em}
.brief-sheet .sign>div {border-bottom:1.5px solid var(--print-card-line);min-height:4.6em}
.brief-sheet .sign b {font-weight:500}
.brief-sheet .foot {text-align:center;margin-top:.6em;color:var(--print-muted)}
.brief-sheet.economy {--print-note:var(--ink);--print-muted:var(--ink);--print-accent:var(--ink)}
.brief-sheet.economy * {--bar:var(--ink);--wash:var(--paper);--print-central:var(--ink);--print-branch:var(--ink);--print-c-row:var(--paper);--print-b-row:var(--paper);background:var(--paper)}
.brief-sheet.economy td:is(.share-central,.share-branch,.v,.n),.brief-sheet.economy .report-ops {color:var(--ink);background:var(--paper)}
.brief-sheet.economy :is(td,th,h2) {color:var(--ink);background:var(--paper)}
.brief-sheet.economy :is(thead th,h2) {border-block:2px solid var(--ink)}
.brief-sheet.economy bdi {background:none}
.brief-sheet.economy img {filter:grayscale(1)}
@media screen and (max-width:640px) {
 .brief-sheet .fund-detail :is(td,th):nth-child(2) {width:34%}
 .brief-sheet :is(td,th) {padding:.45em .35em}
 .brief-sheet .sign {gap:.6em;grid-template-columns:repeat(auto-fit,minmax(min(7em,100%),1fr))}
}
@media print {
 @page statement {size:A4 portrait;margin:10mm 13mm;@bottom-center {content:"صفحة " counter(page) " من " counter(pages);font-family:var(--brief-font);font-size:var(--bf-small);direction:rtl}}
 .brief-sheet {page:statement;max-width:none;padding:0;line-height:1.42;font-size:var(--bf-body);print-color-adjust:exact;-webkit-print-color-adjust:exact}
 .brief-sheet.fs-s {font-size:var(--bf-small)}
 .brief-sheet.fs-l {font-size:var(--bf-large)}
 .brief-sheet :is(table,tr,.waivers,.note,.endorsement) {break-inside:avoid}
 .brief-sheet :is(thead,h2,.operation-row) {break-after:avoid}
 .brief-sheet.roomy {--row:.42em}
 .brief-sheet.dense {--row:.1em;line-height:1.34}
 .brief-sheet.dense :is(table,.lead,.lawyer-line,.note,h2) {margin-block:.42em 0}
 .brief-sheet.dense .lead {padding-block:.35em}
 .brief-sheet.dense :is(thead th,h2,.note) {padding-block:.16em}
 .brief-sheet.dense .mast {padding-bottom:.3em}
 .brief-sheet.dense .sign {margin-top:.6em}
 .brief-sheet.dense .sign>div {min-height:3.4em}
 .brief-sheet.packed {--row:.03em;font-size:var(--bf-tight);line-height:1.27}
 .brief-sheet.packed.fs-l {font-size:var(--bf-tight-large)}
 .brief-sheet.packed.fs-s {font-size:var(--bf-small)}
 .brief-sheet.full:is(.full,.fs-l) {--row:0em;font-size:var(--bf-full);line-height:1.25}
 .brief-sheet.full :is(table,.lead,.lawyer-line,.note,h2) {margin-block:.34em 0}
 .brief-sheet.full .sign>div {min-height:3em}
}
`;
  function esc(s) { return String(s === undefined || s === null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  var f = C.fmt, d = C.fmtDate;
  function money(n) { return '<span dir="ltr">' + f(n) + '</span> ل.س'; }
  function li(arr) { return '<ol class="steps">' + arr.map(function (s) { return '<li>' + esc(s) + '</li>'; }).join('') + '</ol>'; }
  function identity(rows) {
    const fields = rows.filter(r => r[1] !== '' && r[1] != null);
    return fields.length ? '<dl class="identity">' + fields.map(r =>
      '<div><dt>' + esc(r[0]) + '</dt><dd>' + (r[2] ? r[1] : esc(r[1])) + '</dd></div>').join('') + '</dl>' : '';
  }

  // Pension tables use the same headings for repeated print headers and narrow screens.
  function ledger(rows) {
    const end = rows.indexOf('</tr>') + 5;
    const head = rows.slice(0,end);
    const labels = Array.from(head.matchAll(/<th[^>]*>([^<]*)<\/th>/g), m => m[1]);
    const body = rows.slice(end).replace(/<tr>(.*?)<\/tr>/gs, (_,cells) => {
      let i = 0;
      return '<tr>' + cells.replace(/<td(?=[ >])/g, () => '<td data-key="' + esc(labels[i++]) + '"') + '</tr>';
    });
    return '<table class="ledger"><thead>' + head + '</thead><tbody>' + body + '</tbody></table>';
  }
  function box(label, value, words, cls) { return '<div class="box ' + (cls || '') + '"><div class="l">' + esc(label) + '</div><div class="v">' + f(value) + ' <small>ل.س</small></div><div class="w">' + esc(C.amountWords(value)) + ' فقط لا غير</div></div>'; }
  function ym(iso) { var p = C.parseDate(iso); return p ? p.m + '/' + p.y : ''; }
  function monthsTxt(n) { return n === 1 ? 'شهر واحد' : n === 2 ? 'شهران' : n <= 10 ? n + ' أشهر' : n + ' شهراً'; }

  var TYPE_LABEL = { ordinary: 'تقاعد عادي', health: 'تقاعد صحي', heirs: 'معاش الورثة' };

  function render(c, R, meta) {
    meta = meta || {};
    var S = R.settings, h = [];
    var heirs = c.heirs || [];
    var eligible = R.shares ? R.shares.list.filter(function (x) { return x.eligible; }) : [];

    h.push('<article class="rpt' + sizeClass(meta.fontSize) + '">');
    h.push('<div class="mast">' + (meta.letterhead || ''));
    // ---------- الرأس
    h.push('<header class="doc-title"><h1>تقرير حساب الراتب التقاعدي</h1>' +
      '<div class="meta">' + printDate() +
      (c.fileNo ? '<span>رقم الإضبارة ' + esc(c.fileNo) + '</span>' : '') +
      '<span class="office">' + esc(meta.org || 'خزانة تقاعد المحامين') + '</span></div></header></div>');
    h.push('<div class="lawyer-line"><span class="person-name">أولاً · بيانات المحامي' + (c.name ? ' <strong>' + esc(c.name) + '</strong>' : '') + '</span>' +
      (c.fatherName ? '<span class="father-name">اسم الأب <strong>' + esc(c.fatherName) + '</strong></span>' : '') +
      '<span class="report-ops">' + esc(R.label) + '</span>');
    var age = C.ageAt(c.birthDate, c.type === 'heirs' ? c.deathDate : c.retirementDate || c.medicalDate);
    h.push(identity([
      ['اسم الأم', c.motherName],
      ['تاريخ ومكان الميلاد', [c.birthDate ? d(c.birthDate) : '', c.birthPlace].filter(Boolean).join(' – ')],
      ['الرقم الوطني', c.nationalId], ['رقم العضوية', c.memberNo], ['الفرع', c.branch],
      ['الهاتف', c.phone], ['العنوان', c.address],
      ['تاريخ الانتساب للنقابة', c.joinDate ? d(c.joinDate) + (C.parseDate(c.joinDate) && c.joinDate < S.cutoffDate ? ' (قبل ' + d(S.cutoffDate) + ')' : ' (بعد ' + d(S.cutoffDate) + ')') : ''],
      ['تاريخ الإحالة على التقاعد', (c.type !== 'heirs' || c.status === 'retired') && c.retirementDate ? d(c.retirementDate) : ''],
      ['تاريخ الخبرة الطبية', c.type === 'health' ? d(c.medicalDate) : ''],
      ['تاريخ الوفاة', c.type === 'heirs' ? d(c.deathDate) : ''],
      [c.type === 'heirs' ? 'العمر عند الوفاة' : 'العمر عند الإحالة', age !== null ? age + ' سنة' : '']
    ]) + '</div>');

    // ---------- 2. الخلاصة
    h.push('<h2 class="payout">ثانياً: خلاصة النتيجة</h2>');
    h.push('<div class="sum">');
    if (c.type === 'heirs') {
      var monthlyHeirs = R.distNow ? Object.keys(R.distNow.perHeir).reduce(function (a, k) { return a + R.distNow.perHeir[k]; }, 0) : 0;
      h.push(box('مجموع المعاش الشهري للورثة المستحقين (بقيمة ' + ym(R.refDate) + ')', monthlyHeirs));
    } else {
      h.push(box('الراتب التقاعدي الشهري (بقيمة ' + ym(R.refDate) + ')', R.baseNow.amount));
    }
    if (R.schedule && R.schedule.periods.length) h.push(box('مجموع المستحقات من ' + d(R.startDate) + ' حتى ' + d(R.schedule.periods[R.schedule.periods.length - 1].to), R.schedule.total, null, 'gold'));
    if (R.retirementAid) h.push(box(R.retirementAid.full ? 'معونة التقاعد المصروفة الآن (نصف المعونة)' : 'معونة التقاعد المستحقة', R.retirementAid.amount, null, 'gold'));
    if (R.deathAid) h.push(box('معونة الوفاة المستحقة للورثة', R.deathAid.amount, null, 'gold'));
    h.push('</div>');
    var simple = [];
    var usesYears = c.type === 'ordinary' || (c.type === 'heirs' && c.status === 'retired' && c.originalType !== 'health');
    simple.push(usesYears ? 'سنوات الممارسة المعتمدة: ' + R.years.years + ' سنة (المدة الصافية ' + C.fmtYMD(R.service.net) + ').' : 'مدة الممارسة الصافية: ' + C.fmtYMD(R.service.net) + '.');
    simple.push('نوع المعاش: ' + R.baseNow.category + '.');
    simple.push('يبدأ صرف المعاش اعتباراً من: ' + d(R.startDate) + '.');
    h.push('<div class="note"><b>بكلمات بسيطة:</b> ' + esc(simple.join(' ')) + '</div>');

    // ---------- 3. مدة الممارسة
    h.push('<h2 class="basis">ثالثاً: كيف حُسبت مدة الممارسة</h2>');
    h.push('<p>مدة الممارسة هي عدد السنوات التي مارس فيها المحامي المهنة فعلياً وهو مسجل في جدول النقابة. لا تُحسب منها المدد التي كان فيها مشطوباً أو مرقّن القيد أو مستبعداً من الجدول لعدم دفع الرسوم أو ممنوعاً من مزاولة المهنة، ولا السنوات التي لم تُثبت ممارسته عنها.</p>');
    if (!R.service.manual) {
      var sv = c.service;
      var rows = '<tr><th>البند</th><th>من</th><th>إلى</th><th>المدة</th></tr>';
      rows += '<tr><td>المدة الإجمالية من حلف اليمين</td><td>' + d(sv.start) + '</td><td>' + d(sv.end) + '</td><td>' + esc(C.fmtYMD(R.service.gross)) + '</td></tr>';
      R.service.exclusions.forEach(function (x) { rows += '<tr><td>يُطرح: ' + esc(x.reason) + '</td><td>' + d(x.from) + '</td><td>' + d(x.to) + '</td><td>− ' + esc(C.fmtYMD(x.span)) + '</td></tr>'; });
      rows += '<tr class="total"><td colspan="3">مدة الممارسة الصافية</td><td>' + esc(C.fmtYMD(R.service.net)) + '</td></tr>';
      h.push(ledger(rows));
    }
    h.push(li(usesYears ? R.service.steps.concat([R.years.text]) : R.service.steps));
    var bracketNote = S.bracketBoundary === 'upper'
      ? 'في شرائح التقاعد الصحي ومعاش الورثة يُعتمد بلوغ الحد نفسه: من بلغ 5 أو 10 أو 15 سنة ينتقل إلى الشريحة الأعلى.'
      : 'في شرائح التقاعد الصحي ومعاش الورثة تُقارن المدة كاملة بالسنوات والأشهر والأيام بحدود الشرائح: الحد نفسه يبقى في الشريحة الأدنى، وأي زيادة عليه ولو بيوم تنقل إلى الشريحة الأعلى.';
    h.push('<p class="note">طريقة الحساب: تُحسب المدد بالتقويم الفعلي (سنوات وأشهر وأيام) من تاريخ حلف اليمين، ويُطرح طول كل مدة مستبعدة كما هو في التقويم. ' + esc(usesYears ? modeText(S.pensionYearMode, 'التقاعد العادي') : bracketNote) + ' (قسمة الراتب على 30 تخص الشهر الجزئي في الصرف فقط.)</p>');

    // ---------- 4. القاعدة والمعادلة
    h.push('<h2>رابعاً: القاعدة المطبقة وطريقة حساب الراتب</h2>');
    h.push(li(R.basis));
    h.push('<h3>الحساب بالقيمة الحالية للراتب الكامل (' + money(R.Pnow) + ' – نافذة في ' + ym(R.refDate) + ')</h3>');
    h.push('<div class="formula">' + li(R.baseNow.steps) + '</div>');
    if (R.Pstart !== R.Pnow) {
      h.push('<h3>الحساب بقيمة الراتب الكامل عند بدء الصرف (' + money(R.Pstart) + ')</h3>');
      h.push('<p>قيمة الراتب الكامل ليست ثابتة، فقد تغيرت خلال فترة الحساب، لذلك يُحسب كل شهر بالقيمة النافذة فيه:</p>');
      h.push('<div class="formula">' + li(R.baseStart.steps) + '</div>');
    }

    // ---------- 5. الورثة
    var sec = 5;
    if (c.type === 'heirs') {
      h.push('<h2 class="basis">' + ord(sec++) + ': الورثة المستحقون وتوزيع الحصص</h2>');
      h.push('<p>يُوزع المعاش بالحصص: <b>3 حصص</b> للزوجة أو الزوجات أو الزوج، <b>حصة واحدة</b> لكل ولد مستحق (ذكراً أو أنثى)، <b>حصة واحدة</b> للوالدين، <b>حصة واحدة</b> للأخوات مهما بلغ عددهن' + (S.treasuryShare ? '، و<b>حصة واحدة لخزانة التقاعد</b> دائماً مهما كان عدد الورثة' : '') + '.</p>');
      h.push('<p>تُقدَّر الأهلية عند بدء الصرف (' + d(R.startDate) + ')، ثم تُراجع في أول كل سنة عند تقديم الوثائق السنوية. من فقد أهليته (بلوغ الابن 18 سنة، أو 27 لمن يتابع دراسته، أو زواج البنت، أو حصولها على عمل…) <b>تتوقف حصته من أول السنة التالية وتعود لخزانة التقاعد</b>، ولا تُوزَّع على باقي الورثة، لأنها قد تُعاد له لاحقاً بطلب (مثل بنت تطلّقت أو ترمّلت وليس لها مورد).</p>');
      var t = '<tr><th>#</th><th>الاسم</th><th>الصلة</th><th>العمر عند بدء الصرف</th><th>يستحق؟</th><th>السبب</th><th>تتوقف حصته من</th></tr>';
      R.shares.list.forEach(function (x, i) {
        var a = C.ageAt(x.heir.birth, R.startDate);
        t += '<tr><td>' + (i + 1) + '</td><td>' + esc(x.heir.name || '—') + '</td><td>' + esc(C.REL[x.heir.relation] || '') + '</td><td>' + (a === null ? '—' : a) + '</td><td class="' + (x.eligible ? 'yes">نعم' : 'no">لا') + '</td><td>' + esc(x.reason) + '</td><td>' + (x.stopFrom ? d(x.stopFrom) + '<br><small>' + esc(x.stopReason) + '</small>' : (x.eligible ? 'مستمرة' : '—')) + '</td></tr>';
      });
      h.push(ledger(t));
      if (!R.shares.totalShares) h.push('<div class="warn">لا يوجد وارث مستحق لمعاش الورثة عند بدء الصرف، فلا يُوزَّع معاش ولا تُحسب حصص (ولا حصة للخزانة لأنها تُحسب مع حصص الورثة).</div>');
      if (R.shares.totalShares) {
        var D = R.distNow;
        h.push('<div class="formula"><ol class="steps">' +
          '<li>مجموع حصص الورثة = ' + R.shares.heirShares + (R.shares.treasury ? ' + حصة الخزانة 1 = ' + R.shares.totalShares : '') + ' ' + (R.shares.totalShares >= 3 && R.shares.totalShares <= 10 ? 'حصص' : 'حصة') + '.</li>' +
          '<li>قيمة الحصة الواحدة = المعاش ÷ عدد الحصص = ' + f(R.baseNow.amount) + ' ÷ ' + R.shares.totalShares + ' = ' + f(D.unit) + ' ل.س (يُهمل الكسر).</li>' +
          '<li>الجدول التالي بقيمة ' + d(R.refDate) + '.</li></ol></div>');
        var g = '<tr><th>الجهة</th><th class="n">عدد الحصص</th><th class="n">المبلغ الشهري</th><th>ملاحظة</th></tr>';
        D.perGroup.forEach(function (x) {
          var nt = [], active = x.count - (x.stopped || 0);
          if (x.stopped === x.count) nt.push('الحصة متوقفة وتعود للخزانة');
          else if (x.stopped) nt.push('يُصرف حالياً لـ ' + active + ' من ' + x.count + ': لكل واحد ' + f(x.each) + ' ل.س، وحصة ' + x.stopped + ' منهم (' + f(x.each * x.stopped) + ' ل.س) متوقفة وتعود للخزانة');
          else if (x.count > 1) nt.push('تقسم بالتساوي على ' + x.count + ': لكل واحد ' + f(x.each) + ' ل.س');
          g += '<tr><td>' + esc(x.label) + '</td><td class="n">' + x.shares + '</td><td class="n">' + f(x.amount) + '</td><td>' + nt.join('، ') + '</td></tr>';
        });
        if (R.shares.treasury) g += '<tr><td>خزانة التقاعد</td><td class="n">1</td><td class="n">' + f(D.treasury) + '</td><td>لا تُصرف للورثة' + (D.forfeit ? '، وتشمل ' + f(D.forfeit) + ' ل.س حصصاً متوقفة' : '') + '</td></tr>';
        h.push(ledger(g));
        var stopped = R.shares.list.filter(function (x) { return x.stopFrom; });
        if (stopped.length) h.push('<div class="note">' + stopped.map(function (x) { return 'حصة <b>' + esc(x.heir.name || C.REL[x.heir.relation]) + '</b> تتوقف اعتباراً من ' + d(x.stopFrom) + ' وتعود للخزانة.'; }).join('<br>') + ' الجدول أعلاه بقيمة ' + d(R.refDate) + ' بعد تطبيق ما توقف حتى ذلك التاريخ، وجدول المستحقات يطبّق التوقف شهراً بشهر.</div>');
      }
    }

    // ---------- 6. جدول المستحقات
    h.push('<h2 class="payout">' + ord(sec++) + ': جدول المستحقات الشهرية</h2>');
    h.push('<p>يبدأ الحساب من ' + d(R.startDate) + '. إذا لم يبدأ الصرف في أول الشهر يُحسب الشهر الأول جزئياً: <b>المبلغ الشهري × عدد الأيام المتبقية من الشهر ÷ 30</b>. وتُجمع الأشهر المتتالية ذات المبلغ نفسه في سطر واحد.</p>');
    if (R.schedule && R.schedule.periods.length) {
      var heirIdx = eligible.map(function (x) { return x.idx; });
      var st = '<tr><th>من</th><th>إلى</th><th>المدة</th><th class="n">الراتب الكامل النافذ</th><th class="n">المبلغ الشهري</th><th>طريقة الحساب</th><th class="n">المجموع</th></tr>';
      R.schedule.periods.forEach(function (p) {
        var how = p.partial ? f(p.monthly) + ' × ' + p.days + ' ÷ 30' : p.months + ' × ' + f(p.monthly);
        if (p.partial && p.monthlyHeirs) how = heirIdx.map(function (k) { return esc(heirs[k].name || C.REL[heirs[k].relation]) + ': ' + f(p.monthlyHeirs[k]) + ' × ' + p.days + ' ÷ 30 = ' + f(p.amountHeirs[k]); }).join('<br>');
        else if (p.monthlyHeirs) how = heirIdx.map(function (k) { return esc(heirs[k].name || C.REL[heirs[k].relation]) + ': ' + p.months + ' × ' + f(p.monthlyHeirs[k]) + ' = ' + f(p.totalHeirs[k]); }).join('<br>');
        st += '<tr><td>' + d(p.from) + '</td><td>' + d(p.to) + '</td><td>' + (p.partial ? p.days + ' يوماً (شهر جزئي)' : monthsTxt(p.months)) + '</td><td class="n">' + f(p.P) + '</td><td class="n">' + f(p.monthly) + '</td><td>' + how + '</td><td class="n">' + f(p.total) + '</td></tr>';
      });
      st += '<tr class="total"><td colspan="6">المجموع الكلي للمستحقات</td><td class="n">' + f(R.schedule.total) + '</td></tr>';
      h.push('<div class="schedule">' + ledger(st) + '</div>');
      h.push('<p>المجموع كتابةً: <b>' + esc(C.amountWords(R.schedule.total)) + ' فقط لا غير</b>.</p>');
      if (c.type === 'heirs' && heirIdx.length) {
        var pt = '<tr><th>الوارث</th><th>الصلة</th><th class="n">الحصة الشهرية الحالية</th><th class="n">مجموع مستحقاته</th></tr>', gt = 0;
        heirIdx.forEach(function (k) {
          var tot = R.schedule.periods.reduce(function (a, p) { return a + (p.totalHeirs ? p.totalHeirs[k] : 0); }, 0); gt += tot;
          pt += '<tr><td>' + esc(heirs[k].name || '—') + '</td><td>' + esc(C.REL[heirs[k].relation]) + '</td><td class="n">' + f(R.distNow.perHeir[k]) + '</td><td class="n">' + f(tot) + '</td></tr>';
        });
        pt += '<tr class="total"><td colspan="3">المجموع</td><td class="n">' + f(gt) + '</td></tr>';
        h.push('<h3>مستحقات كل وارث</h3>' + ledger(pt));
      }
    }

    // ---------- 7. المعونة
    if (R.retirementAid || R.deathAid) {
      var A = R.retirementAid || R.deathAid;
      h.push('<h2 class="advisory">' + ord(sec++) + ': ' + (R.retirementAid ? 'معونة التقاعد' : 'معونة الوفاة للورثة') + '</h2>');
      h.push(li(A.steps));
      if (A.distribution && A.distribution.length) {
        var at = '<tr><th>المستحق</th><th>الأسماء</th><th class="n">قيمة الحصة</th><th class="n">لكل فرد</th></tr>';
        A.distribution.forEach(function (x) { at += '<tr><td>' + esc(x.label) + '</td><td>' + esc(x.names.join('، ')) + '</td><td class="n">' + f(x.amount) + '</td><td class="n">' + f(x.each) + '</td></tr>'; });
        h.push(ledger(at));
      }
      h.push('<p>المبلغ كتابةً: <b>' + esc(C.amountWords(A.amount)) + ' فقط لا غير</b>.</p>');
    }

    // ---------- 8. ملاحظات
    var notes = (R.warnings || []).slice();
    if (c.type === 'heirs' && heirs.some(function (x) { return x.relation === 'son' && x.student; })) notes.push('يجب إرفاق وثيقة دوام دراسي سنوية للأبناء الذين تجاوزوا 18 سنة ويتابعون دراستهم.');
    h.push('<h2 class="advisory">' + ord(sec++) + ': ملاحظات وتنبيهات</h2>');
    if (notes.length) h.push(notes.map(function (n) { return '<div class="warn">' + esc(n) + '</div>'; }).join(''));
    h.push('<div class="note">جميع المبالغ بالليرة السورية الجديدة، وتُهمل الكسور (يُقرّب لأسفل) في كل خطوة كما في أمثلة التعميم. مقدار الراتب التقاعدي غير ثابت وقد تطرأ عليه زيادات لاحقة.</div>');
    if (c.notes) h.push('<div class="note general-note"><b>ملاحظات المنظم:</b> ' + esc(c.notes) + '</div>');

    // ---------- 9. الأساس القانوني
    h.push('<h2 class="basis">' + ord(sec++) + ': الأساس القانوني</h2><ol class="steps">' +
      '<li>قانون تنظيم مهنة المحاماة رقم 30 لعام 2010 – المادة 21: لا تُحسب مدة الاستبعاد من الجدول (لعدم دفع الرسوم) في حساب التقاعد.</li>' +
      '<li>المادة 86/ج من القانون نفسه: لا تدخل فترة المنع من مزاولة المهنة في حساب مدة التقاعد؛ والمادة 86/هـ: لا يترتب على الشطب النهائي المساس بالحقوق التقاعدية المكتسبة.</li>' +
      '<li>تعميم "التقاعد العادي": المعاش الكامل عن 30 سنة، والجزئي بنسبة السنوات، والعلاوة عن السنوات الزائدة بسقف ' + S.maxYears + ' سنة.</li>' +
      '<li>تعميم "التقاعد الصحي": شرائح الربع والنصف وثلاثة الأرباع والكامل، والصرف من تاريخ الخبرة الطبية.</li>' +
      '<li>تعميم "معاش تقاعدي للورثة": المستحقون وطريقة توزيع الحصص وبدء الصرف من اليوم التالي للوفاة.</li>' +
      '<li>تعميما "معونة التقاعد والوفاة" و"معونة وفاة للورثة": نصف المعونة للمنتسبين قبل ' + d(S.cutoffDate) + '، والمعونة النسبية للمنتسبين بعده، وجدول قيم المعونة عبر السنوات.</li>' +
      '<li>رأي المختص في نقابة المحامين (19/11/2026): رفع المعونة إلى 200,000 من 1/7/2026؛ عدّ أيام الشهر الأول من اليوم التالي للوفاة؛ إهمال كسر السنة في التقاعد العادي؛ دخول حد الشريحة في الشريحة الأدنى؛ نصف المعونة النسبية عند التقاعد ونصفها للورثة بقيمة سنة الوفاة؛ حساب الممارسة من حلف اليمين مع 3 سنوات تمرين كحد أقصى؛ حصة دائمة للخزانة؛ وقف حصة من فقد أهليته من أول السنة التالية وعودتها للخزانة؛ وبدء الصرف من اكتساب قرار الإحالة الدرجة القطعية.</li></ol>');

    // ---------- 10. مصطلحات
    h.push('<h2>' + ord(sec++) + ': شرح مبسط للمصطلحات</h2><dl class="gl">' +
      '<dt>الراتب الكامل</dt><dd>المعاش الذي يأخذه المحامي إذا مارس المهنة 30 سنة كاملة، وقيمته الحالية ' + money(R.Pnow) + '.</dd>' +
      '<dt>المعاش الجزئي</dt><dd>إذا مارس أقل من 30 سنة يأخذ جزءاً من الراتب الكامل بنسبة سنواته؛ مثلاً 20 سنة = 20 من 30 جزءاً.</dd>' +
      '<dt>العلاوة</dt><dd>مبلغ إضافي فوق الراتب الكامل لمن مارس أكثر من 30 سنة، عن كل سنة زائدة جزء من 30 جزءاً، حتى ' + S.maxYears + ' سنة كحد أقصى.</dd>' +
      '<dt>الخبرة الطبية</dt><dd>تقرير اللجنة الطبية الصادر عن الفرع أو النقابة المركزية الذي يثبت عدم القدرة على العمل، ومن تاريخه يبدأ صرف التقاعد الصحي.</dd>' +
      '<dt>الحصة</dt><dd>جزء متساوٍ من المعاش يُقسم على الورثة؛ الزوجة تأخذ 3 حصص وكل ولد حصة واحدة.</dd>' +
      '<dt>الشهر الجزئي</dt><dd>إذا بدأ الاستحقاق في منتصف الشهر يُدفع عن الأيام المتبقية فقط: المبلغ × عدد الأيام ÷ 30.</dd>' +
      '<dt>المعونة</dt><dd>مبلغ يُدفع مرة واحدة فقط (ليس شهرياً) عند التقاعد أو للورثة عند الوفاة.</dd>' +
      '<dt>حلف اليمين</dt><dd>اليمين التي يؤديها المحامي عند تسجيله أول مرة، ومن تاريخها تبدأ مدة الممارسة.</dd>' +
      '<dt>الدرجة القطعية</dt><dd>يصبح قرار الإحالة نهائياً بعد مشاهدة مراقب الخزانة له وانقضاء مدة الطعن (شهر)، أو فوراً إذا أُسقط حق الطعن، ومن تاريخها يبدأ صرف الراتب.</dd>' +
      '<dt>الشطب / ترقين القيد / المنع</dt><dd>حالات يتوقف فيها المحامي عن ممارسة المهنة رسمياً، ولا تُحسب مدتها من سنوات الممارسة.</dd></dl>');

    // ---------- التوقيع
    h.push(signBlock(meta.signs || PENSION_SIGNS, c));
    h.push('<div class="foot">' + (meta.footer ? esc(meta.footer).replace(/\n/g, '<br>') : 'أُعدّ هذا التقرير بواسطة حاسبة المحامي (قسم الراتب التقاعدي) بناءً على البيانات المدخلة والقيم المعتمدة في الإعدادات، ويُعتمد بعد تدقيق الوثائق الأصلية في إضبارة المحامي.') + '</div>');
    h.push('</article>');
    return h.join('\n');
  }

  function ord(n) { return ['', 'أولاً', 'ثانياً', 'ثالثاً', 'رابعاً', 'خامساً', 'سادساً', 'سابعاً', 'ثامناً', 'تاسعاً', 'عاشراً', 'حادي عشر', 'ثاني عشر'][n] || String(n); }
  function modeText(m, what) {
    if (m === 'ceil') return 'في ' + what + ' يُحسب جزء السنة سنة كاملة.';
    if (m === 'exact') return 'في ' + what + ' تُحسب كسور السنة نسبياً.';
    return 'في ' + what + ' تُعتمد السنوات الكاملة فقط ويُهمل كسر السنة.';
  }

  /* التوقيعات: قائمة {title, src, name}. src = preparer أو reviewer يأخذ الاسم من حقول الحاسبة،
     و fixed يكتب الاسم الثابت (أو يترك خطاً للكتابة باليد إن كان فارغاً). القيم الافتراضية تعطي الشكل السابق نفسه. */
  var PENSION_SIGNS = [{ title: 'منظم التقرير', src: 'preparer' }, { title: 'المدقق', src: 'reviewer' }, { title: 'يعتمد', src: 'fixed', name: 'رئيس الفرع / مدير الخزانة' }];
  function signBlock(signs, c) {
    signs = (signs || []).filter(function (x) { return x && (x.title || x.name || x.src !== 'fixed'); });
    if (!signs.length) return '';
    var cells = signs.map(function (x) {
      var nm = x.src === 'preparer' ? '<br><b>' + esc(c.preparer || '') + '</b>' : x.src === 'reviewer' ? '<br><b>' + esc(c.reviewer || '') + '</b>' : (x.name ? '<br>' + esc(x.name) : '');
      return '<div>' + esc(x.title || '') + nm + '</div>';
    }).join('');
    return '<div class="sign" style="--sign-count:' + Math.min(signs.length,4) + '">' + cells + '</div>';
  }
  function sizeClass(sz) { return sz === 's' ? ' fs-s' : sz === 'l' ? ' fs-l' : ''; }

  /* تاريخ الطباعة: يُكتب عند إنشاء التقرير، ويُحدَّث تلقائياً لحظة الطباعة (وفي الملف المنزَّل أيضاً) */
  function dayText() { var t = new Date(); return t.getDate() + '/' + (t.getMonth() + 1) + '/' + t.getFullYear(); }
  function printDate() { return '<span>تاريخ الطباعة <time class="print-date">' + dayText() + '</time></span>'; }
  function stampPrintDate(box) { box.querySelectorAll('.print-date').forEach(function (el) { el.textContent = dayText(); }); }
  var STAMP_SCRIPT = '<script>' + dayText + stampPrintDate + 'addEventListener("beforeprint",function(){stampPrintDate(document)})</script>';

  function standalone(html, title, font) {
    return '<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>' + esc(title) + '</title>' +
      '<style>' + root.DesignTokens + (font || localFace) + 'body{margin:0;background:var(--paper)}'  + (isBrief(html) ? BRIEF_CSS : REPORT_CSS) + '</style></head><body>' + html + STAMP_SCRIPT + '</body></html>';
  }

  async function portable(html, title) {
    const embedded = await Promise.all((isBrief(html) ? briefFaces : faces).map(async item => {
      try {
        const response = await fetch(item[1]);
        if (!response.ok) return "";
        const bytes = new Uint8Array(await response.arrayBuffer());
        const encoded = btoa(Array.from(bytes, x => String.fromCharCode(x)).join(""));
        return face(item, "data:font/woff;base64," + encoded);
      } catch (_) { return ""; }
    }));
    return standalone(html, title, embedded.join(""));
  }

  // Keep the shared paper container, but isolate the two document layouts in the app.
  const standardSheets = REPORT_CSS.replace(/\.rpt(?![\w)-])/g, ".rpt:where(:not(.brief-sheet))");
  root.PensionReport = { density: density, identity: identity, printDate: printDate, stampPrintDate: stampPrintDate, portable: portable, render: render, standalone: standalone, CSS: localFace + standardSheets + BRIEF_CSS, esc: esc, signBlock: signBlock, sizeClass: sizeClass, PENSION_SIGNS: PENSION_SIGNS };
})(typeof self !== 'undefined' ? self : this);
