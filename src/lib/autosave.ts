"use client";
// Video Maker autosave (GM, Dec 17): the whole project is saved in this browser (IndexedDB, survives crashes,
// reloads and closing the tab) so work is never lost. Photos and an uploaded voice are stored as-is.
const DB = "wtf-video-maker", STORE = "project", KEY = "current";

const open = () => new Promise<IDBDatabase>((res, rej) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE);
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
});

export type SavedProject = {
    savedAt: number;
    statsList: string;
    notes: string;
    images: string[];
    framing: any[];
    script: any;
    length: string;
    videoMode: "willy" | "classic";
    ownVoice?: { blob: Blob; duration: number; name: string } | null;
};

export async function saveProject(p: SavedProject) {
    try {
        const db = await open();
        await new Promise<void>((res) => { const t = db.transaction(STORE, "readwrite"); t.objectStore(STORE).put(p, KEY); t.oncomplete = () => res(); t.onerror = () => res(); });
    } catch { /* autosave is best-effort */ }
}

export async function loadProject(): Promise<SavedProject | null> {
    try {
        const db = await open();
        return await new Promise((res) => {
            const q = db.transaction(STORE).objectStore(STORE).get(KEY);
            q.onsuccess = () => res((q.result as SavedProject) || null);
            q.onerror = () => res(null);
        });
    } catch { return null; }
}

export async function clearProject() {
    try {
        const db = await open();
        await new Promise<void>((res) => { const t = db.transaction(STORE, "readwrite"); t.objectStore(STORE).delete(KEY); t.oncomplete = () => res(); t.onerror = () => res(); });
    } catch { /* ignore */ }
}
