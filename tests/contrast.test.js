"use strict";
const assert = require("node:assert/strict");
require("../css/tokens.js");
const blocks = [...globalThis.DesignTokens.matchAll(/:root(?:\[data-theme="dark"\])?\s*\{([^{}]+)\}/g)];
assert.equal(blocks.length,2);
const palette = {};
function luminance(name) {
  const value = palette[name];
  assert.match(value || "",/^#[0-9a-f]{6}$/i,name);
  return value.slice(1).match(/../g).reduce((sum,pair,i)=>{
    const c = parseInt(pair,16)/255;
    return sum + [0.2126,0.7152,0.0722][i]*(c<=0.04045?c/12.92:((c+0.055)/1.055)**2.4);
  },0);
}
for (const [,body] of blocks) {
  for (const [,key,value] of body.matchAll(/--([\w-]+):\s*(#[\da-f]+);/gi)) palette[key]=value;
  let n=0;
  function check(fg,bg,min=4.5) {
    const a = luminance(fg), b = luminance(bg);
    const ratio = (Math.max(a,b)+0.05)/(Math.min(a,b)+0.05);
    assert.ok(ratio>=min,fg+" on "+bg+" = "+ratio.toFixed(2));
    n++;
  }
  for (let i=1;i<=6;i++) check("stage-ink-"+i,"stage-"+i);
  for (const bg of ["canvas","surface","subtle","field"]) {
    for (const fg of ["text","muted","primary","danger"]) check(fg,bg);
    for (const fg of ["focus","line"]) check(fg,bg,3);
  }
  for (const role of ["fees","pension","central","branch","info","warning","accent","success","danger","exempt","cancel","renew","annual"]) {
    check(role,role+"-soft");
    check(role,"surface");
  }
  for (let i=1;i<=9;i++) { check("c"+i,"c"+i+"-soft"); check("on-primary","c"+i); }
  for (const role of ["central","branch"]) check("print-head-text","print-"+role);
  check("print-year","print-y-row");
  check("print-sub-ink","print-sub");
  check("print-muted","print-card");
  check("print-note","print-note-bg");
  check("print-head-text","print-head"); check("print-head-text","print-final");
  for (const bg of ["card","c-row","b-row","row","row-alt","sub","sum","op","note-bg"]) { check("print-text","print-"+bg); check("print-danger","print-"+bg); }
  for (const role of ["notice","balance","identity"]) check(role+"-text",role);
  check("total","balance");
  check("on-primary","primary");
  check("on-primary","primary-hover");
  for(const bg of ["paper","print-shade","print-identity","print-due","print-memo","print-ex-soft"]){
    for(const fg of ["text","central","branch","paid","exempt","note","danger"])check("print-"+fg,bg);
    check("print-line",bg,3);
  }
  console.log(body.includes("color-scheme:dark")?"Dark":"Light",n,"contrast checks passed");
}
