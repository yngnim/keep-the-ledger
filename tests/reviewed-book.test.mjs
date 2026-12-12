import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import test from "node:test";

const base = new URL("../",import.meta.url);
const bytes = relative => readFile(new URL(relative,base));
test("every page and chapter in the revised player book is shipped at both addresses",async()=>{
  const {pageCount,sections}=JSON.parse(await bytes("app/player-book-index.json"));
  assert.ok(pageCount>35);
  assert.equal(sections[0].page,36);
  assert.ok(sections.some(x=>x.title.includes("클랜 선택과 졸개")));
  assert.ok(sections.some(x=>x.title.includes("조립과 장치")));
  assert.ok(sections.some(x=>x.title.includes("지하시장")));
  assert.ok(sections.every((x,i)=>x.page<=pageCount && (i===0 || x.page>sections[i-1].page)));
  for(const root of ["out","dist/client"]){
    const loc=root+"/assets/rulebook-pages/";
    const expected=Array.from({length:pageCount},(_,i)=>"page-"+String(i+1).padStart(2,"0")+".webp");
    const files=await readdir(new URL(loc,base));
    assert.deepEqual(files.filter(f=>/^page-\d+\.webp$/.test(f)).sort(),expected);
    for(const name of expected){
      const image=await bytes(loc+name);
      assert.equal(image.toString("ascii",8,12),"WEBP",name);
    }
    assert.deepEqual(await bytes(root+"/rulebooks/player-rulebook.pdf"),await bytes("public/rulebooks/player-rulebook.pdf"));
    assert.deepEqual(await bytes(root+"/rulebooks/below-guide.pdf"),await bytes("public/rulebooks/below-guide.pdf"));
    const all=await readdir(new URL(root+"/",base),{recursive:true});
    assert.ok(!all.some(p=>/\.(ktlrefs|ktlbook)$|개인판\.json$/i.test(p)),"personal artwork must not be published");
  }
});
