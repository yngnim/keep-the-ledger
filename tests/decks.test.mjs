// From webapp/: node --test tests/decks.test.mjs (no build, network or DOM required).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { runInThisContext } from "node:vm";
import ts from "typescript";

// Use the project's declared TypeScript dependency. Exercise the actual modules;
// the two file-local save/restore helpers are exported in memory for this test only.
const app = new URL("../app/", import.meta.url);
const require = createRequire(import.meta.url);
const overrides = new Map();
overrides.set("./source-library", { default: () => null });
overrides.set("./player-book-index.json", JSON.parse(readFileSync(new URL("player-book-index.json", app), "utf8")));
function load(file, testExports = "", readDependency = (id) => overrides.get(id) ?? require(id)) {
  const url = new URL(file, app);
  const filename = fileURLToPath(url);
  const { outputText } = ts.transpileModule(readFileSync(url, "utf8") + testExports, {
    fileName: filename,
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
  });
  const result = {};
  runInThisContext("(function(require,exports){" + outputText + "\n})", { filename })(readDependency, result);
  return result;
}
overrides.set("./below", load("below.ts"));
overrides.set("./personal-book", load("personal-book.ts"));
test("private scenario sheets accept legacy Korean-only books and only complete, safe sets of originals", () => {
  const {parseBook}=overrides.get("./personal-book");
  const pages=Array.from({length:24},()=>"data:image/webp;base64,UklGRg==");
  const scenarios=Array.from({length:12},(_,i)=>String(i+7));
  const stories=Object.fromEntries(["3",...scenarios].map(n=>[n,"이야기"]));
  const old={format:"keep-the-ledger:personal-book",version:1,pages,stories};
  const originals=Object.fromEntries(scenarios.map(n=>[n,pages[0]]));
  assert.deepEqual(parseBook(old),old);
  assert.deepEqual(parseBook({...old,originalPages:originals}).originalPages,originals);
  const complete = Object.fromEntries(pages.map((image,i)=>[String(i+1),image]));
  assert.deepEqual(parseBook({...old,originalPages:complete}).originalPages,complete);
  assert.throws(()=>parseBook({...old,originalPages:{...complete,"24":"https://example.com/unsafe.webp"}}));
  const {24:missing, ...incomplete}=complete;
  assert.throws(()=>parseBook({...old,originalPages:{...incomplete,"25":missing}}));
  assert.throws(()=>parseBook({...old,originalPages:{"7":pages[0]}}));
  assert.throws(()=>parseBook({...old,originalPages:{...originals,10:"https://example.com/page.webp"}}));
});
const data = load("data.ts");
overrides.set("./data", data);
const deck = load("decks.ts");
overrides.set("./decks", deck);
const { deckCards, eventSlots, readDeck, retainEvents, supportsWaveSelection } = deck;
const { chronologicalStages, bonusStages, stageById, chapters } = data;
const pageExports = "\nexport { migrateStoredState, backupStateFrom, nextChronicleStage, chapterRewardUnlocked };";
const page = load("page.tsx", pageExports);

// Drive the exact callbacks that the page passes to PlayScreen/HomeScreen.
// Child components and browser effects need not mount to exercise these reducers.
function openAt(saved) {
  const slots = [page.migrateStoredState(saved)];
  let slot = 0;
  const hooks = {
    useState(initial) {
      const i = slot++;
      if (!(i in slots)) slots[i] = initial;
      return [slots[i], (next) => { slots[i] = typeof next === "function" ? next(slots[i]) : next; }];
    },
    useEffect() {},
    useMemo: (fn) => fn(),
    useRef: (current) => ({current}),
  };
  const {default: Home} = load("page.tsx", "", (id) => id === "react" ? hooks : overrides.get(id) ?? require(id));
  return {
    get state() { return slots[0]; },
    screen(name) {
      slot = 0;
      const element = Home().props.children.flat().find(child => child?.type?.name === name);
      assert.ok(element, "The active page should render " + name);
      return element.props;
    },
  };
}

const base = [1,4,13,15, 2,6,11,18, 5,7,12,17, 8,10,14,16, 3,9,19,20];
const boss = [21,22,23,24,25,26,27,28,29,30];
const below = [34,35,36,37,38,39];
const completed = ids => Object.fromEntries(ids.map(id => [id, true]));
const hand = (id, opts = {}) => deckCards(id,readDeck(opts));
const counts = (...entries) => entries.map(([label,count]) => ({label,count}));
const toPairs = cards => cards.map(({label,count}) => [label,count]);
const withoutFaction = { minions:0, union:false };
const namedSpent = (cards,tokens) => eventSlots(cards).filter((_,i) => tokens[i] === false);
const waveChoiceIds = [21,24,25,27,29,30,35,36,37,38,39];
const play = game => game.screen("PlayScreen");
const goWave = (game,n) => play(game).onSelectWave(n);
const resetTokens = game => play(game).onResetTokens();
const tokensOf = ({heroTokens,noviceTokens,eventTokens}) => structuredClone({heroTokens,noviceTokens,eventTokens});
const spentOf = game => namedSpent(deckCards(game.state.stageId,game.state.deck),game.state.eventTokens);
const serialized = value => JSON.parse(JSON.stringify(value));

test("wave selection is offered only for the eleven scenarios with different or conditional decks", () => {
  assert.deepEqual(Object.values(stageById).filter(stage=>supportsWaveSelection(stage.id)).map(s=>s.id),waveChoiceIds);
});

// Fixtures spell out both waves independently of the live deck tables.
const audited = [
  [21,[["트롤 조립",2]],[]],
  [22,[["팬클럽",4]],[["팬클럽",4]]],
  [23,[["죄수",3]],[["죄수",3]]],
  [24,[["침입자",3]],[["배신자",4]]],
  [25,[["초짜 꼬맹이",2],["썰어버리자고",2]],[]],
  [26,[["마법 솥단지",2]],[["마법 솥단지",2]]],
  [27,[["국왕 브루스 2세",1],["슬라임 관료",4]],[["슬라임 관료",4]]],
  [28,[["감염",4]],[["감염",4]]],
  [29,[["리고르 모티스",2],["해골",4]],[["해골",4]]],
  [30,[["영원한 왕",5]],[]],
  [31,[["사서",2]],[["사서",2]]],
  [32,[["강아지",4]],[["강아지",4]]],
  [33,[["사서",2]],[["사서",2]]],
  [34,[["침입자",4]],[["침입자",4]]],
  [35,[["불청객",4],["해골 순찰",2]],[["해골 순찰",2]]],
  [36,[["요리사",2]],[["요리사",2]]],
  [37,[["저주받은 세금",2]],[]],
  [38,[["해골 순찰",2],["최종 면접",2]],[["해골",4]]],
];
for (const [id,first,second] of audited) {
  test((stageById[id].code ?? id) + " — initial deck, correct second deck, and explicit full-token reset", () => {
    assert.deepEqual(toPairs(hand(id,withoutFaction)), first);
    const oldHero = {sword:false, eye:false, bone:false, hat:false};
    const spent = first.flatMap(([,n]) => Array(n).fill(false));
    const actual = openAt({screen:"play", stageId:id, deck:withoutFaction, eventTokens:spent,
      heroTokens:Object.fromEntries(["warrior","archer","rogue","mage"].map(h=>[h,oldHero])),
      noviceTokenCounts:{sword:0,eye:2,bone:1,hat:0}, noviceTokens:[false,false,false], notes:"keep me"});
    if (waveChoiceIds.includes(id)) goWave(actual,2);
    resetTokens(actual);
    const after = deckCards(id,actual.state.deck);
    assert.equal(actual.state.deck.rebuilt,waveChoiceIds.includes(id));
    assert.deepEqual(toPairs(after),second);
    assert.deepEqual(actual.state.eventTokens,second.flatMap(([,n]) => Array(n).fill(true)));
    assert.ok(Object.values(actual.state.heroTokens).flatMap(Object.values).every(v=>v === true));
    assert.deepEqual(actual.state.noviceTokens,[true,true,true]);
    assert.equal(actual.state.notes,"keep me");
  });
}

test("BB25 keeps precisely the two types bought at reshuffle, not two guessed cards", () => {
  for (let a=0;a<=2;a++) for (let b=0;b<=2;b++) {
    const expected = [["초짜 꼬맹이",a],["썰어버리자고",b]].filter(([,n])=>n);
    assert.deepEqual(toPairs(hand(25,{rebuilt:true,keptImps:[a,b]})),expected);
  }
});

test("DB01–05: the faction cards are additional, never a replacement for scenario cards", () => {
  for (const id of below.slice(0,5)) {
    for (const rebuilt of [false,true]) {
      const basic = toPairs(hand(id,{...withoutFaction,rebuilt}));
      assert.deepEqual(toPairs(hand(id,{minions:2,union:true,rebuilt})),[...basic,["수확",4],["조합비",2]]);
      assert.deepEqual(toPairs(hand(id,{minions:1,union:false,rebuilt})),[...basic,["수확",2]]);
    }
  }
});

test("DB03 removes the chef only once the cauldron is destroyed in wave two", () => {
  for (const [rebuilt,chefGone,hasChef] of [[false,false,true],[false,true,true],[true,false,true],[true,true,false]]) {
    const labels = hand(36,{rebuilt,chefGone,union:true});
    assert.equal(labels.some(c=>c.label==="요리사"),hasChef);
    assert.ok(labels.some(c=>c.label==="조합비" && c.count===2));
  }
});

test("DB06: applicants are outside the deck; forced union, never Reap; unresolved is not failure", () => {
  for (const rebuilt of [false,true]) for (const sealsBroken of [null,true,false]) {
    const cards = hand(39,{rebuilt,sealsBroken,minions:4,union:false});
    const expected = rebuilt && sealsBroken===false ? [["전설 발키리",4],["조합비",2]] : [["조합비",2]];
    assert.deepEqual(toPairs(cards),expected);
  }
  assert.equal(readDeck().sealsBroken,null);
  assert.equal(readDeck({rebuilt:true,sealsBroken:"not decided"}).sealsBroken,null);
});

test("DB06: only actual hires enter; the number of bureaucrats in the sealed pack is not a rule", () => {
  for (const hires of [[0,0],[1,0],[4,0],[4,1],[4,7]]) {
    const saved = readDeck({hires});
    assert.deepEqual(saved.hires,hires);
    for (const rebuilt of [false,true]) {
      const cards = hand(39,{hires,rebuilt,sealsBroken:true});
      assert.deepEqual(toPairs(cards),[["조합비",2],["유급 인턴",hires[0]],["슬라임 관료",hires[1]]].filter(([,n])=>n));
    }
  }
  // Only the four starting interns have a printed finite supply.
  assert.equal(readDeck({hires:[10,0]}).hires[0],4);
});

test("slot identity survives removing the preceding group, growing a group and reordering it", () => {
  const before = counts(["낡은 카드",2],["남는 카드",2],["고용",1]);
  const after = counts(["고용",2],["신규",1],["남는 카드",2]);
  const used = retainEvents(before,after,[false,true,true,false,false]);
  assert.deepEqual(used,[false,true,true,true,false]);
  assert.deepEqual(namedSpent(after,used),["고용/0","남는 카드/1"]);
});

test("DB06: first switch refills hired cards, adding hires keeps spent slots, backup retains unresolved branch", () => {
  const game = openAt({stageId:39,screen:"play",deck:{hires:[2,1]},eventTokens:[false,false,false,false,false],notes:"in play"});
  goWave(game,2);
  assert.equal(game.state.deck.sealsBroken,null);
  assert.deepEqual(game.state.eventTokens,[true,true,true,true,true]);
  game.screen("PlayScreen").onEventToken(3); // second intern
  game.screen("PlayScreen").onEventToken(4); // first bureaucrat
  game.screen("PlayScreen").onDeck({hires:[3,2]});
  const spent = () => namedSpent(deckCards(39,game.state.deck),game.state.eventTokens);
  assert.deepEqual(spent(),["유급 인턴/1","슬라임 관료/0"]);
  const restored = page.backupStateFrom({format:"keep-the-ledger-backup",version:1,state:JSON.parse(JSON.stringify(game.state))});
  assert.equal(restored.deck.sealsBroken,null);
  assert.deepEqual(restored.eventTokens,game.state.eventTokens);
  for (const choice of [false,true,null]) {
    game.screen("PlayScreen").onDeck({sealsBroken:choice});
    assert.deepEqual(spent(),["유급 인턴/1","슬라임 관료/0"]);
    assert.equal(eventSlots(deckCards(39,game.state.deck)).filter(k=>k.startsWith("전설 발키리/")).length,choice===false?4:0);
  }
});

test("wave visits keep independent hero, novice and event checkmarks; revisiting current tab is a no-op", () => {
  const game = openAt({stageId:24,screen:"play",difficulty:"expert",novicesEnabled:true,
    noviceTokenCounts:{sword:0,eye:2,bone:1,hat:0},deck:{},notes:"판을 바꿔도 유지"});
  play(game).onHeroToken("mage","sword");
  play(game).onNoviceToken(1);
  play(game).onEventToken(2);
  const one = tokensOf(game.state);
  const previousOne = game.state;
  goWave(game,1);
  assert.equal(game.state,previousOne);
  assert.deepEqual(tokensOf(game.state),one);
  assert.deepEqual(spentOf(game),["침입자/2"]);

  goWave(game,2);
  assert.deepEqual(game.state.eventTokens,[true,true,true,true]);
  assert.deepEqual(game.state.noviceTokens,[true,true,true]);
  assert.equal(game.state.heroTokens.mage.sword,true);
  play(game).onHeroToken("warrior","bone");
  play(game).onNoviceToken(0);
  play(game).onEventToken(1);
  const two = tokensOf(game.state);
  const previousTwo = game.state;
  goWave(game,2);
  assert.equal(game.state,previousTwo);
  assert.deepEqual(tokensOf(game.state),two);
  assert.deepEqual(spentOf(game),["배신자/1"]);

  goWave(game,1);
  assert.deepEqual(tokensOf(game.state),one);
  goWave(game,2);
  assert.deepEqual(tokensOf(game.state),two);
  assert.equal(game.state.notes,"판을 바꿔도 유지");

  // Exercise a real envelope (and the normal local-save reload path), not a reference copy.
  const restored = openAt(page.backupStateFrom(serialized({format:"keep-the-ledger-backup",version:1,state:game.state})));
  assert.equal(restored.state.deck.rebuilt,true);
  assert.deepEqual(tokensOf(restored.state),two);
  goWave(restored,1);
  assert.deepEqual(tokensOf(restored.state),one);
  goWave(restored,2);
  assert.deepEqual(tokensOf(restored.state),two);
});

test("resetting wave 2 refills its current deck without touching wave 1; resetting wave 1 starts a new attempt", () => {
  const counts = {sword:2,eye:0,bone:1,hat:0};
  const progress = completed([...base,...boss]);
  const game = openAt({stageId:39,screen:"play",difficulty:"challenger",novicesEnabled:true,
    noviceTokenCounts:counts,deck:{hires:[4,3]},completions:progress,checklist:{39:[true,false]},notes:"남겨 둘 메모"});
  play(game).onEventToken(7); // union x2, intern x4, bureaucrat index 1
  play(game).onHeroToken("mage","eye");
  play(game).onNoviceToken(2);
  const first = tokensOf(game.state);
  goWave(game,2);
  play(game).onDeck({sealsBroken:false});
  assert.deepEqual(toPairs(deckCards(39,game.state.deck)),[["전설 발키리",4],["조합비",2],["유급 인턴",4],["슬라임 관료",3]]);
  play(game).onEventToken(2);
  play(game).onHeroToken("archer","hat");
  play(game).onNoviceToken(0);
  resetTokens(game);
  assert.equal(game.state.deck.rebuilt,true);
  assert.equal(game.state.deck.sealsBroken,false);
  assert.deepEqual(game.state.deck.hires,[4,3]);
  assert.deepEqual(game.state.eventTokens,Array(13).fill(true));
  assert.equal(game.state.heroTokens.archer.hat,true);
  assert.deepEqual(game.state.noviceTokens,Array(3).fill(true));

  // Leave a distinct W2 mark. It must not come back in the next attempt.
  play(game).onEventToken(5);
  goWave(game,1);
  assert.deepEqual(tokensOf(game.state),first);
  resetTokens(game);
  assert.equal(game.state.deck.rebuilt,false);
  assert.deepEqual(game.state.deck.hires,[0,0]);
  assert.equal(game.state.deck.sealsBroken,null);
  assert.deepEqual(game.state.eventTokens,[true,true]); // union dues only
  assert.equal(game.state.heroTokens.mage.eye,true);
  assert.deepEqual(game.state.noviceTokens,Array(3).fill(true));
  assert.deepEqual(game.state.completions,progress);
  assert.deepEqual(game.state.checklist,{39:[true,false]});
  assert.equal(game.state.notes,"남겨 둘 메모");
  assert.equal(game.state.difficulty,"challenger");
  assert.equal(game.state.novicesEnabled,true);
  assert.deepEqual(game.state.noviceTokenCounts,counts);
  goWave(game,2);
  assert.equal(game.state.deck.sealsBroken,null);
  assert.deepEqual(game.state.deck.hires,[0,0]);
  assert.deepEqual(game.state.eventTokens,[true,true]);
});

for (const [id,branch,afterReset,firstCards,secondCards] of [
  [25,{keptImps:[2,1]},{keptImps:[0,0]},[["초짜 꼬맹이",2],["썰어버리자고",2]],[]],
  [36,{chefGone:true},{chefGone:false},[["요리사",2],["수확",4]],[["요리사",2],["수확",4]]],
]) {
  test("new W1 attempt clears the previous W2 condition for " + id + " but preserves the original setup", () => {
    const game = openAt({stageId:id,screen:"play",novicesEnabled:false,notes:"기존 메모",deck:{minions:2,union:false}});
    goWave(game,2);
    play(game).onDeck(branch);
    resetTokens(game);
    for (const [key,val] of Object.entries(branch)) assert.deepEqual(game.state.deck[key],val);
    goWave(game,1);
    resetTokens(game);
    assert.equal(game.state.deck.rebuilt,false);
    assert.equal(game.state.deck.minions,2);
    assert.equal(game.state.deck.union,false);
    assert.equal(game.state.novicesEnabled,false);
    assert.deepEqual(game.state.noviceTokens,[]);
    assert.equal(game.state.notes,"기존 메모");
    assert.deepEqual(toPairs(deckCards(id,game.state.deck)),firstCards);
    goWave(game,2);
    for (const [key,val] of Object.entries(afterReset)) assert.deepEqual(game.state.deck[key],val);
    assert.deepEqual(toPairs(deckCards(id,game.state.deck)),secondCards);
    assert.ok(game.state.eventTokens.every(Boolean));
  });
}

test("an existing play record with rebuilt=true but no wave snapshots keeps its W2 checkmarks", () => {
  const old = {stageId:27,screen:"play",deck:{rebuilt:true},eventTokens:[false,true,false,true],
    novicesEnabled:true,noviceTokenCounts:{sword:1,eye:1,bone:0,hat:0},noviceTokens:[false,true],
    completions:{21:true},notes:"스냅샷 없는 예전 백업"};
  const game = openAt(page.backupStateFrom(old));
  assert.equal(game.state.deck.rebuilt,true);
  assert.deepEqual(spentOf(game),["슬라임 관료/0","슬라임 관료/2"]);
  const previous = tokensOf(game.state);
  goWave(game,1);
  assert.deepEqual(game.state.eventTokens,Array(5).fill(true));
  goWave(game,2);
  assert.deepEqual(tokensOf(game.state),previous);
  assert.equal(game.state.notes,old.notes);
  assert.deepEqual(game.state.completions,{21:true});
});

test("legacy result map imports only wins, preserves explicit edits/notes, and advances into Boss Battles", () => {
  const old = {screen:"start",currentStageId:21,difficulty:"challenger",
    results:{...Object.fromEntries(base.map(id=>[id,"win"])),21:"loss",22:null}, notes:"오래된 기록",checklist:{21:[true,false]}};
  const migrated = page.backupStateFrom(old);
  assert.equal(migrated.screen,"setup");
  assert.deepEqual(migrated.completions,completed(base));
  assert.deepEqual(migrated.checklist,old.checklist);
  assert.equal(migrated.notes,old.notes);
  assert.equal(migrated.stageId,21);
  assert.equal(page.nextChronicleStage(migrated.completions).id,21);
  assert.equal(page.backupStateFrom({...old,completions:{4:false}}).completions[4],false);
  assert.equal(page.backupStateFrom({format:"keep-the-ledger-backup",version:1,state:old}).notes,old.notes);
});

test("legacy boss tracker corrects audited counts by card type, keeping spent slots with their original card", () => {
  for (const [id,old,now] of [
    [23,[true,false],[true,false,true]], [24,[false,true],[false,true,true]],
    [27,[false,true,false,true,false,true],[false,false,true,false,true]],
    [28,[false,false],[false,false,true,true]],
  ]) {
    const migrated = page.migrateStoredState({screen:"play",stageId:id,completions:completed(base),eventTokens:old});
    assert.deepEqual(migrated.eventTokens,now,"legacy stage "+id);
    const again = page.migrateStoredState(JSON.parse(JSON.stringify(migrated)));
    assert.deepEqual(again.eventTokens,now,"second migration must be idempotent");
    assert.deepEqual(again.completions,completed(base));
  }
});

test("chronicle order: base → Boss Battles → Dungeons Below; holiday IDs and their reward stay independent", () => {
  const order = [...base,...boss,...below];
  assert.deepEqual(chronologicalStages.map(x=>x.id),order);
  assert.deepEqual(bonusStages.map(x=>[x.id,x.code]),[[31,"H1"],[32,"H2"],[33,"H3"]]);
  for (const [i,id] of order.entries()) {
    assert.equal(page.nextChronicleStage(completed([...order.slice(0,i),31,32,33])).id,id);
  }
  const state = completed([...base,...boss]);
  const track = openAt({screen:"home",completions:state,stageId:30});
  track.screen("HomeScreen").onToggleStage(32);
  assert.deepEqual(order.filter(x=>track.state.completions[x]),[...base,...boss]);
  assert.deepEqual(bonusStages.filter(s=>track.state.completions[s.id]).map(s=>s.id),[31,32]);
  track.screen("HomeScreen").onToggleStage(35);
  assert.deepEqual(bonusStages.filter(s=>track.state.completions[s.id]).map(s=>s.id),[31,32]);
  assert.deepEqual(order.filter(id=>track.state.completions[id]),[...base,...boss,34,35]);
  for (const [series,winId] of [["bonus",33],["below",36],["below",39]]) {
    const chapter = chapters.find(c=>c.series===series && c.stageIds.includes(winId));
    assert.equal(page.chapterRewardUnlocked(chapter,state),false);
    assert.equal(page.chapterRewardUnlocked(chapter,{...state,[winId]:true}),true);
  }
});
