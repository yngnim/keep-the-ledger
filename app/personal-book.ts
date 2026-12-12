export type PersonalBook = {
  format: "keep-the-ledger:personal-book";
  version: 1;
  pages: string[];
  stories: Record<string, string>;
  originalPages?: Record<string, string>;
};

const webpImage = (value: unknown): value is string =>
  typeof value === "string" && /^data:image\/webp;base64,UklGR[A-Za-z0-9+/]+=*$/.test(value);

export function parseBook(raw: unknown): PersonalBook {
  const book = raw as Partial<PersonalBook> | null;
  if (book?.format !== "keep-the-ledger:personal-book" || book.version !== 1 ||
      !Array.isArray(book.pages) || book.pages.length !== 24 ||
      !book.pages.every(webpImage) ||
      !book.stories || typeof book.stories !== "object" || Array.isArray(book.stories) ||
      !["3","7","8","9","10","11","12","13","14","15","16","17","18"].every(p=>typeof book.stories?.[p] === "string")) {
    throw new Error("던전스 빌로우 개인판 파일을 확인해 주세요.");
  }
  const originals = book.originalPages;
  if (originals !== undefined) {
    const count = originals && typeof originals === "object" && !Array.isArray(originals) ? Object.keys(originals).length : 0;
    if ((count !== 12 && count !== 24) ||
        !Array.from({length:count},(_,i)=>i+(count===12?7:1)).every(n=>webpImage(originals[String(n)]))) {
      throw new Error("원문 전체 24쪽 또는 기존 시나리오 12쪽을 확인해 주세요.");
    }
  }
  return {format: book.format, version: 1, pages:book.pages, stories:book.stories,
          ...(originals ? {originalPages:originals} : {})};
}

function bookDatabase() {
  return new Promise<IDBDatabase>((resolve,reject)=>{
    const req = indexedDB.open("keep-the-ledger:books",1);
    req.onupgradeneeded = ()=>req.result.createObjectStore("books");
    req.onerror = ()=>reject(req.error);
    req.onsuccess = ()=>resolve(req.result);
  });
}
export async function storedBook(): Promise<PersonalBook | null> {
  const db = await bookDatabase();
  try {
    return await new Promise((resolve,reject)=>{
      const req = db.transaction("books").objectStore("books").get("below");
      req.onsuccess = ()=>resolve(req.result ?? null);
      req.onerror = ()=>reject(req.error);
    });
  } finally { db.close(); }
}
export async function storeBook(book: PersonalBook) {
  const db = await bookDatabase();
  try {
    await new Promise<void>((resolve,reject)=>{
      const tx = db.transaction("books","readwrite");
      tx.oncomplete = ()=>resolve();
      tx.onabort = tx.onerror = ()=>reject(tx.error);
      tx.objectStore("books").put(book,"below");
    });
  } finally { db.close(); }
}
