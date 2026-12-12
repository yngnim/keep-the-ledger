"use client";

import { useEffect, useRef, useState } from "react";

export const sourceBooks = [
  ["core", "기본 규칙서", "한국어", 16], ["dungeon", "기본 던전 책자", "한국어", 24],
  ["boss", "보스 배틀 전투 책자", "한국어", 36], ["guild", "길드 마스터의 복수", "영어", 8],
  ["market", "지하시장", "한국어", 2], ["ember", "불장난", "한국어", 4],
  ["unicorn", "반짝반짝 수호자", "한국어", 4], ["dreamer", "위대한 꿈꾸는 자", "우크라이나어", 4],
  ["below", "던전스 빌로우", "스페인어", 24],
] as const;
type Volume = typeof sourceBooks[number][0];
type Offset = [number, number];
type Index = Record<Volume, Offset[]>;
type Source = {file: Blob; start: number; index: Index};

const invalid = () => new Error("원본 자료집의 형식 또는 페이지가 올바르지 않습니다.");
const letters = (bytes: Uint8Array, start: number, length: number) =>
  String.fromCharCode(...bytes.subarray(start, start + length));

// The bundle is not a JSON/base64 book: index only the headers and read the selected image on demand.
export async function parseSourceLibrary(file: Blob): Promise<Source> {
  if (file.size < 12 || file.size > 250 * 1024 * 1024) throw invalid();
  const pre = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  if (letters(pre,0,8) !== "KTLREF01") throw invalid();
  const size = new DataView(pre.buffer).getUint32(8, true);
  const start = 12 + size;
  if (!size || size > 32768 || start >= file.size) throw invalid();
  const index: unknown = JSON.parse(new TextDecoder("utf-8", {fatal:true}).decode(await file.slice(12,start).arrayBuffer()));
  if (!index || typeof index !== "object" || Array.isArray(index) || Object.keys(index).length !== sourceBooks.length) throw invalid();
  const headers: Offset[] = [];
  let expect = 0;
  for (const [key,,, count] of sourceBooks) {
    const rows = (index as Record<string,unknown>)[key];
    if (!Array.isArray(rows) || rows.length !== count) throw invalid();
    for (const row of rows) {
      if (!Array.isArray(row) || row.length !== 2) throw invalid();
      const [offset, length] = row;
      if (offset !== expect || !Number.isSafeInteger(length) || length < 20 ||
          length > 12 * 1024 * 1024 || start + offset + length > file.size) throw invalid();
      expect += length; headers.push([start + offset, length]);
    }
  }
  if (start + expect !== file.size) throw invalid();
  // The extension's reported MIME varies between Safari/Files and desktop file pickers.
  // Inspect the actual type, RIFF length and image chunk, rather than trusting file.type.
  for (let batch = 0; batch < headers.length; batch += 8) {
    await Promise.all(headers.slice(batch, batch + 8).map(async ([offset, length]) => {
      const head = new Uint8Array(await file.slice(offset, offset + 16).arrayBuffer());
      if (letters(head,0,4) !== "RIFF" || letters(head,8,4) !== "WEBP" ||
          !["VP8 ", "VP8L", "VP8X"].includes(letters(head,12,4)) ||
          new DataView(head.buffer).getUint32(4,true) + 8 !== length) throw invalid();
    }));
  }
  return {file, start, index:index as Index};
}

async function savedFile(write?: Blob): Promise<Blob | null> {
  const db = await new Promise<IDBDatabase>((resolve,reject) => {
    const op = indexedDB.open("keep-the-ledger:source-library",1);
    op.onupgradeneeded = () => op.result.createObjectStore("source");
    op.onerror = () => reject(op.error);
    op.onsuccess = () => resolve(op.result);
  });
  try {
    return await new Promise<Blob | null>((resolve,reject) => {
      const tx = db.transaction("source", write ? "readwrite" : "readonly");
      const store = tx.objectStore("source");
      const req = write ? store.put(write,"bundle") : store.get("bundle");
      tx.oncomplete = () => resolve(!write && req.result instanceof Blob ? req.result : null);
      tx.onabort = tx.onerror = () => reject(tx.error);
    });
  } finally { db.close(); }
}

export default function SourceLibrary() {
  const [source,setSource] = useState<Source | null>(null);
  const [volume,setVolume] = useState<Volume>("core");
  const [page,setPage] = useState(1);
  const [message,setMessage] = useState("이 기기에 연결한 자료집을 확인하는 중입니다.");
  const [busy,setBusy] = useState(false);
  const [image,setImage] = useState<{source:Source; volume:Volume; page:number; url:string} | null>(null);
  const [failed,setFailed] = useState("");
  const seq = useRef(0);
  const chooser = useRef<HTMLInputElement>(null);
  const scroll = useRef<HTMLDivElement>(null);
  const [, title, language, count] = sourceBooks.find(([key]) => key === volume)!;
  useEffect(() => {
    const stamp = ++seq.current;
    (async () => {
      try {
        const blob = await savedFile();
        const result = blob ? await parseSourceLibrary(blob) : null;
        if (stamp !== seq.current) return;
        setSource(result);
        setMessage(result ? "" : "원본 자료집(.ktlrefs)을 한 번 연결하면 이 기기에서 다시 열 수 있습니다.");
      } catch {
        if (stamp === seq.current) setMessage("저장된 자료집을 열지 못했습니다. 파일을 다시 연결해 주세요.");
      }
    })();
    return () => { seq.current++; };
  }, []);
  useEffect(() => {
    if (!source) return;
    const [offset, length] = source.index[volume][page - 1];
    const url = URL.createObjectURL(source.file.slice(source.start + offset, source.start + offset + length, "image/webp"));
    setImage({source,volume,page,url});
    setFailed("");
    scroll.current?.scrollTo({top:0,left:0});
    return () => URL.revokeObjectURL(url);
  }, [source,volume,page]);
  async function connect(file?: File) {
    if (!file) return;
    const stamp = ++seq.current;
    setBusy(true); setMessage("원본 자료집의 122쪽을 확인하고 있습니다.");
    try {
      const result = await parseSourceLibrary(file);
      if (stamp !== seq.current) return;
      setSource(result);
      try {
        await savedFile(file);
        if (stamp === seq.current) setMessage("이 기기에 저장했습니다. 다음에는 다시 연결하지 않아도 됩니다.");
      } catch {
        if (stamp === seq.current) setMessage("자료집은 열었습니다. 저장 공간 부족 등으로 이 기기에 저장하지 못해 다음에는 다시 연결해야 합니다.");
      }
    } catch {
      if (stamp === seq.current) setMessage("파일을 열지 못했습니다. ‘규칙서_원본_자료집.ktlrefs’를 선택해 주세요.");
    } finally {
      if (stamp === seq.current) setBusy(false);
    }
  }
  const active = image?.source === source && image?.volume === volume && image?.page === page ? image.url : "";
  return <div className="rulebook-body source-library">
    <nav aria-label="원본 책자 선택">
      {sourceBooks.map(([key,label,lang,total]) => <button type="button" key={key}
        aria-pressed={volume === key} className={volume === key ? "active" : ""}
        onClick={()=>{setVolume(key);setPage(1);}}>
        <span><strong>{label}</strong><small>{lang} 원서</small></span><i>{total}쪽</i>
      </button>)}
    </nav>
    <div className="rulebook-viewer">
      <div className="rulebook-page-toolbar">
        <button type="button" disabled={!source || page===1} onClick={()=>setPage(n=>Math.max(1,n-1))}>← 이전</button>
        <select aria-label={title + " 원본 쪽 선택"} value={page} disabled={!source}
          onChange={e=>setPage(Number(e.target.value))}>
          {Array.from({length:count},(_,i)=><option value={i+1} key={i}>{i+1} / {count}쪽</option>)}
        </select>
        <button type="button" disabled={!source || page===count} onClick={()=>setPage(n=>Math.min(count,n+1))}>다음 →</button>
        <button type="button" disabled={busy} onClick={()=>chooser.current?.click()}>{source ? "자료집 교체" : "파일 연결"}</button>
      </div>
      <div className="rulebook-page-stage" ref={scroll}>
        {!source && <div className="book-import"><strong>{title} · {language} 원본</strong>
          <span>‘규칙서_원본_자료집.ktlrefs’를 선택하세요. 책자 파일은 업로드되지 않습니다.</span></div>}
        <input hidden type="file" ref={chooser} aria-label="원본 자료집 파일" onChange={e=>{
          const file=e.currentTarget.files?.[0]; e.currentTarget.value=""; void connect(file);
        }}/>
        <div role="status" className={message ? "book-import" : undefined}>{message}</div>
        {active && failed !== active && <img key={active} src={active} alt={title+" · "+language+" 원본 "+page+"쪽"}
          onError={()=>setFailed(active)} decoding="async"/>}
        {active && failed === active && <p role="alert" className="book-import">이 페이지 이미지를 표시하지 못했습니다. 자료집을 다시 연결해 주세요.</p>}
      </div>
    </div>
  </div>;
}
