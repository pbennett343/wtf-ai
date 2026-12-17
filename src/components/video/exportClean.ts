"use client";
// Clean MP4 export (GM, Dec 13): builds the video FRAME BY FRAME from the exact same composition as the preview
// (Remotion client-side renderer, WebCodecs). No screen recording: nothing can freeze or drop, and the file
// matches the preview. Needs Chrome 94+ or Safari 26+. Takes ~1-3x the video length; keep the tab open.
import { renderMediaOnWeb } from "@remotion/web-renderer";
import { WtfVideo, type WtfVideoProps } from "./WtfVideo";

export async function exportMp4Clean(props: WtfVideoProps, durationInFrames: number, onProgress?: (p: number) => void): Promise<{ blob: Blob; ext: string }> {
    // iPhones/older Safari can't build MP4s in the browser yet: say so instead of crashing
    if (typeof (window as any).VideoEncoder === "undefined" || typeof (window as any).AudioEncoder === "undefined") {
        throw new Error("This browser can't build the MP4 yet. Your work is saved: open WTF.AI on your computer in Chrome and export there.");
    }
    const opts: any = {
        composition: { id: "wtf-video", component: WtfVideo, durationInFrames: Math.max(30, durationInFrames), fps: 30, width: 1080, height: 1920 },
        inputProps: { ...props, forExport: true },
        container: "mp4",
        videoCodec: "h264",
        onProgress: (p: any) => onProgress?.(typeof p === "number" ? p : Number(p?.progress) || 0),
    };
    const res: any = await (renderMediaOnWeb as any)(opts);
    const blob: Blob = typeof res?.getBlob === "function" ? await res.getBlob() : res;
    if (!(blob instanceof Blob) || !blob.size) throw new Error("The renderer returned an empty file");
    return { blob, ext: "mp4" };
}
