"use client";

import React from "react";
import { Player } from "@remotion/player";
import { WtfVideo, WtfVideoProps } from "./WtfVideo";

// Safety net (GM, Dec 17): if the preview throws, show a message instead of crashing the whole app.
class PreviewBoundary extends React.Component<{ children: React.ReactNode }, { err: string | null }> {
    state = { err: null as string | null };
    static getDerivedStateFromError(e: any) { return { err: String(e?.message || e || "Unknown error") }; }
    componentDidCatch(e: any) { console.error("Video preview error:", e); }
    render() {
        if (this.state.err) {
            return (
                <div style={{ width: "100%", aspectRatio: "9 / 16", borderRadius: 12, background: "#1b1b36", color: "#fff", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", padding: 20, textAlign: "center", gap: 10 }}>
                    <div style={{ fontWeight: 900, fontSize: 14 }}>The preview hit an error</div>
                    <div style={{ fontSize: 11, opacity: 0.7 }}>Your work is saved. Close and try again, or open WTF.AI on your computer in Chrome.</div>
                    <div style={{ fontSize: 10, opacity: 0.5, wordBreak: "break-word" }}>{this.state.err}</div>
                </div>
            );
        }
        return this.props.children;
    }
}

export default function VideoPreview({ props, durationInFrames }: { props: WtfVideoProps; durationInFrames: number }) {
    return (
        <PreviewBoundary>
            <Player
                component={WtfVideo}
                inputProps={props}
                durationInFrames={Math.max(30, durationInFrames)}
                compositionWidth={1080}
                compositionHeight={1920}
                fps={30}
                controls
                clickToPlay
                style={{ width: "100%", aspectRatio: "9 / 16", borderRadius: 12, overflow: "hidden" }}
            />
        </PreviewBoundary>
    );
}
