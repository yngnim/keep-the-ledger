export type PersonalBook = {
  format: "keep-the-ledger:personal-book";
  version: 1;
  pages: string[];
  stories: Record<string, string>;
};

export function parseBook(raw: unknown): PersonalBook {
  const book = raw as Partial<PersonalBook> | null;
  if (book?.format !== "keep-the-ledger:personal-book" || book.version !== 1 ||
      !Array.isArray(book.pages) || book.pages.length !== 24 ||
      !book.pages.every(page=>typeof page === "string" && /^data:image\/webp;base64,UklGR[A-Za-z0-9+/]+=*$/.test(page)) ||
      !book.stories || typeof book.stories !== "object" || Array.isArray(book.stories) ||
      !["3","7","8","9","10","11","12","13","14","15","16","17","18"].every(p=>typeof book.stories?.[p] === "string")) {
    throw new Error("던전스 빌로우 개인판 파일을 확인해 주세요.");
  }
  return {format: book.format, version: 1, pages:book.pages, stories:book.stories};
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
