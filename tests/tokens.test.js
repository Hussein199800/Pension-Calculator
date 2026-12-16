"use strict";
// The two palette blocks also ship in the standalone document.
const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");
const read = file => fs.readFileSync(path.resolve(__dirname, "..", file), "utf8");
const sources = ["index.html","icon.svg"];
for (const dir of ["css","js"]) {
  for (const file of fs.readdirSync(path.resolve(__dirname,"..",dir),{recursive:true})) {
    if (/\.(?:js|css)$/.test(file)) sources.push(dir + "/" + file);
  }
}
const literal = /(?:#|%23)(?:[a-f\d]{3,4}|[a-f\d]{6}|[a-f\d]{8})(?![\w-])|\b(?:rgba?|hsla?|hwb|oklch|oklab|lab|lch|color)\s*\(|\b(?:color|background(?:-color)?|stroke|fill|border-color|fillStyle)\s*[:=]\s*["']?(?!(?:var|inherit|initial|unset|currentColor|none|Canvas|revert|getComputedStyle)\b)[a-z]+\b|\b(?:font-size|fontSize|font)\s*[:=]\s*['"]?\s*[-.\d]|\b(?:transparent|white|black|red|blue|green|gray|purple|pink|navy|teal|olive|ivory)\b(?!-)/i;
const errors = [];
for (const file of sources) {
  let text = read(file);
  if (file==="css/tokens.js") text = text.replace(/:root(?:\[data-theme="dark"\])?\s*\{[^{}]+\}/g,"");
  text.split("\n").forEach((line,i)=>{
    const match = literal.exec(line);
    if (match) errors.push(file+":"+(i+1)+" "+match[0]);
  });
}
assert.equal(errors.join("\n"),"");
console.log("Token rules passed for",sources.length,"files");
