import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { runInThisContext } from "node:vm";
import ts from "typescript";

const modules = new Map();
function load(name) {
  const file = new URL(`../app/${name}.ts`, import.meta.url);
  const {outputText} = ts.transpileModule(readFileSync(file, "utf8"), {
    compilerOptions: {target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS},
  });
  const exports = {};
  runInThisContext("(function(require,exports){" + outputText + "\n})", {filename: file.pathname})(
    (id) => { assert.ok(modules.has(id), id); return modules.get(id); }, exports);
  modules.set("./" + name, exports);
  return exports;
}
load("below");
const {stageById} = load("data");
const {deckCards, initialDeck, supportsWaveSelection, eventSlots} = load("decks");

// Independent transcription of the setup illustrations on Korean printed pp. 4–23.
const printed = [
  [["마녀",2]], [["처형인",4]], [["트롤",2]], [["황소개구리 왕",2]], [["사서",2]],
  [["늑대인간",2]], [["도둑질",2]], [["인어",2]], [["초짜 꼬맹이",2]], [["행진",2]],
  [["드래곤",2]], [["돌진",2]], [["부화",2]], [["보물찾기",2]],
  [["강령술사",2],["해골",4]], [["행진",2],["기타 솔로",2]],
  [["사서",2],["마녀 집회",4]], [["드래곤",2],["강아지",4]], [["슬라임 본사 직원",4]], [],
];
for (const [index, expected] of printed.entries()) {
  const id = index + 1;
  test(`본편 ${id}: 두 웨이브의 종류별 추적 슬롯과 책자 쪽수`, () => {
    assert.equal(stageById[id].page, id + 3);
    assert.equal(supportsWaveSelection(id), false);
    for (const rebuilt of [false, true]) {
      const cards = deckCards(id, {...initialDeck, rebuilt});
      assert.deepEqual(cards.map(({label,count}) => [label,count]), expected);
      const slots = eventSlots(cards);
      assert.equal(new Set(slots).size, expected.reduce((n,[,count]) => n + count, 0));
    }
  });
}
