import { NextResponse } from "next/server";
import { writeScript } from "@/lib/scriptWriter";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// Backup only: the Video Maker now calls writeScript() from the browser (no 60s limit). Same prompt + rules.
export async function POST(req: Request) {
    try {
        const r = await writeScript(await req.json(), process.env.NEXT_PUBLIC_GEMINI_API_KEY || "");
        return NextResponse.json(r.script ? { script: r.script } : { error: r.error, rawText: r.rawText }, { status: r.script ? 200 : r.status || 500 });
    } catch (err: any) {
        console.error("Script writer error:", err);
        return NextResponse.json({ error: err.message || "Script generation failed" }, { status: 500 });
    }
}
