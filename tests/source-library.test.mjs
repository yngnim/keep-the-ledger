import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { runInThisContext } from "node:vm";
import ts from "typescript";

const req = createRequire(import.meta.url);
const source = readFileSync(new URL("../app/source-library.tsx",import.meta.url), "utf8");
const {outputText} = ts.transpileModule(source, {fileName:"source-library.tsx",compilerOptions:{
  module:ts.ModuleKind.CommonJS, target:ts.ScriptTarget.ES2022, jsx:ts.JsxEmit.ReactJSX,
}});
const exports = {};
runInThisContext("(function(require,exports){"+outputText+"\n})")(req,exports);
const {sourceBooks,parseSourceLibrary} = exports;
const page = Buffer.from("UklGRiIAAABXRUJQVlA4IBYAAAAwAQCdASoBAAEADsD+JaQAA3AAAAAA","base64");
assert.equal(page.subarray(0,4).toString(),"RIFF");
// Trim the bookkeeping byte of base64 padding to RIFF's declared size.
const image = page.subarray(0,page.readUInt32LE(4)+8);
function makeFile(edit = ()=>{}) {
  let pos = 0; const index = {};
  for (const [key,,,count] of sourceBooks) index[key]=Array.from({length:count},()=>{const start=pos;pos+=image.length;return [start,image.length];});
  const body=Buffer.concat(Array.from({length:122},()=>image));
  edit(index,body);
  const json=Buffer.from(JSON.stringify(index),"utf8");
  const pre=Buffer.alloc(12);
  pre.write("KTLREF01");pre.writeUInt32LE(json.length,8);
  return new Blob([pre,json,body]);
}
test("all 122 pages are indexed by source and one page can be read independently",async()=>{
  const b=makeFile();const {file,start,index}=await parseSourceLibrary(b);
  assert.equal(file,b);assert.equal(Object.keys(index).length,9);
  const [offset,length]=index.below[23];
  assert.deepEqual(Buffer.from(await b.slice(start+offset,start+offset+length).arrayBuffer()),image);
});
test("rejects arbitrary files, partial volumes, overlaps, trailing bytes and corrupt last images",async()=>{
  await assert.rejects(parseSourceLibrary(new Blob(["not a library"])));
  await assert.rejects(parseSourceLibrary(makeFile(i=>{i.dungeon.pop();})));
  await assert.rejects(parseSourceLibrary(makeFile(i=>{i.guild[1][0]--;})));
  await assert.rejects(parseSourceLibrary(makeFile(i=>{i.below[23][1]--;})));
  await assert.rejects(parseSourceLibrary(makeFile((_,body)=>{body.write("HTML",body.length-image.length+8);})));
  await assert.rejects(parseSourceLibrary(makeFile((_,body)=>{body.writeUInt32LE(0,body.length-image.length+4);})));
});
