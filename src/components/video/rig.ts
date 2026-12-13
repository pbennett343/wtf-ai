// AUTO-GENERATED from public/mascot/rig/rig.json by make_rig_v2.py — Willy T expression poses + mouth sprites.
export type RigPose = { file: string; cx: number; cy: number; scale: number };
export type Rig = { frameW: number; frameH: number; poses: Record<string, RigPose[]>; sprites: Record<string, { file: string; w: number; h: number }> };
export const MOODS = ["neutral", "shocked", "skeptical", "smug", "sideeye"] as const;
// mouth level -> sprite: 0 closed, 1 small, 2 mid, 3 wide, 4 o
export const MOUTH_SPRITES = ["closed", "small", "mid", "wide", "o"];
export const RIG: Rig = {
    "frameW": 720,
    "frameH": 1280,
    "poses": {
        "neutral": [
            {
                "file": "/mascot/rig/p_neutral_0.jpg",
                "cx": 363.0,
                "cy": 573.8,
                "scale": 1.0
            },
            {
                "file": "/mascot/rig/p_neutral_1.jpg",
                "cx": 363.1,
                "cy": 573.7,
                "scale": 1.0
            }
        ],
        "shocked": [
            {
                "file": "/mascot/rig/p_shocked_0.jpg",
                "cx": 360.9,
                "cy": 577.8,
                "scale": 1.0
            },
            {
                "file": "/mascot/rig/p_shocked_1.jpg",
                "cx": 363.0,
                "cy": 576.5,
                "scale": 1.0
            }
        ],
        "skeptical": [
            {
                "file": "/mascot/rig/p_skeptical_0.jpg",
                "cx": 353.6,
                "cy": 606.5,
                "scale": 1.25
            },
            {
                "file": "/mascot/rig/p_skeptical_1.jpg",
                "cx": 351.7,
                "cy": 609.2,
                "scale": 1.18
            }
        ],
        "smug": [
            {
                "file": "/mascot/rig/p_smug_0.jpg",
                "cx": 357.0,
                "cy": 580.0,
                "scale": 1.1
            },
            {
                "file": "/mascot/rig/p_smug_1.jpg",
                "cx": 353.7,
                "cy": 581.9,
                "scale": 0.97
            }
        ],
        "sideeye": [
            {
                "file": "/mascot/rig/p_sideeye_0.jpg",
                "cx": 358.5,
                "cy": 573.6,
                "scale": 1.04
            },
            {
                "file": "/mascot/rig/p_sideeye_1.jpg",
                "cx": 352.1,
                "cy": 587.5,
                "scale": 0.97
            }
        ]
    },
    "sprites": {
        "closed": {
            "file": "/mascot/rig/m_closed.png",
            "w": 130,
            "h": 90
        },
        "small": {
            "file": "/mascot/rig/m_small.png",
            "w": 130,
            "h": 90
        },
        "mid": {
            "file": "/mascot/rig/m_mid.png",
            "w": 130,
            "h": 90
        },
        "wide": {
            "file": "/mascot/rig/m_wide.png",
            "w": 130,
            "h": 90
        },
        "o": {
            "file": "/mascot/rig/m_o.png",
            "w": 130,
            "h": 90
        }
    }
};
