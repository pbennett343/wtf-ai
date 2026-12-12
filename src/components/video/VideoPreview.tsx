"use client";

import React from "react";
import { Player } from "@remotion/player";
import { WtfVideo, WtfVideoProps } from "./WtfVideo";

export default function VideoPreview({ props, durationInFrames }: { props: WtfVideoProps; durationInFrames: number }) {
    return (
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
    );
}
