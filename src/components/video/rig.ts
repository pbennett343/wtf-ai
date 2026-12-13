// AUTO-GENERATED from public/mascot/rig/rig.json by make_rig_v2.py — Willy T expression & motion poses + mouth sprites.
export type RigPose = { file: string; cx: number; cy: number; scale: number };
export type Rig = { frameW: number; frameH: number; poses: Record<string, RigPose[]>; sprites: Record<string, { file: string; w: number; h: number }> };
export const MOODS = ["neutral", "shocked", "skeptical", "smug", "sideeye", "explain", "count", "notes", "leanin", "point", "laugh", "mindblown"] as const;
// mouth level -> sprite: 0 closed, 1 small, 2 mid, 3 wide, 4 o
export const MOUTH_SPRITES = ["closed", "small", "mid", "wide", "o"];
export const RIG: Rig = {
    "frameW": 720,
    "frameH": 1280,
    "poses": {
        "neutral": [
            {
                "file": "/mascot/rig/p_neutral_0.jpg",
                "cx": 362.9,
                "cy": 573.8,
                "scale": 1.0
            },
            {
                "file": "/mascot/rig/p_neutral_1.jpg",
                "cx": 362.2,
                "cy": 573.6,
                "scale": 1.0
            }
        ],
        "shocked": [
            {
                "file": "/mascot/rig/p_shocked_0.jpg",
                "cx": 360.0,
                "cy": 586.5,
                "scale": 1.0
            },
            {
                "file": "/mascot/rig/p_shocked_1.jpg",
                "cx": 358.0,
                "cy": 564.7,
                "scale": 1.0
            }
        ],
        "skeptical": [
            {
                "file": "/mascot/rig/p_skeptical_0.jpg",
                "cx": 358.3,
                "cy": 575.0,
                "scale": 1.0
            },
            {
                "file": "/mascot/rig/p_skeptical_1.jpg",
                "cx": 340.5,
                "cy": 569.7,
                "scale": 1.0
            }
        ],
        "smug": [
            {
                "file": "/mascot/rig/p_smug_0.jpg",
                "cx": 362.8,
                "cy": 579.7,
                "scale": 1.0
            },
            {
                "file": "/mascot/rig/p_smug_1.jpg",
                "cx": 362.2,
                "cy": 574.5,
                "scale": 1.0
            }
        ],
        "sideeye": [
            {
                "file": "/mascot/rig/p_sideeye_0.jpg",
                "cx": 358.2,
                "cy": 573.5,
                "scale": 1.04
            },
            {
                "file": "/mascot/rig/p_sideeye_1.jpg",
                "cx": 353.8,
                "cy": 586.5,
                "scale": 0.97
            }
        ],
        "explain": [
            {
                "file": "/mascot/rig/p_explain_0.jpg",
                "cx": 353.8,
                "cy": 575.8,
                "scale": 1.0
            },
            {
                "file": "/mascot/rig/p_explain_1.jpg",
                "cx": 371.1,
                "cy": 570.7,
                "scale": 1.0
            },
            {
                "file": "/mascot/rig/p_explain_2.jpg",
                "cx": 333.8,
                "cy": 571.0,
                "scale": 1.0
            }
        ],
        "count": [
            {
                "file": "/mascot/rig/p_count_0.jpg",
                "cx": 374.0,
                "cy": 565.0,
                "scale": 1.0
            },
            {
                "file": "/mascot/rig/p_count_1.jpg",
                "cx": 373.8,
                "cy": 575.7,
                "scale": 1.0
            },
            {
                "file": "/mascot/rig/p_count_2.jpg",
                "cx": 373.4,
                "cy": 575.7,
                "scale": 1.0
            }
        ],
        "notes": [
            {
                "file": "/mascot/rig/p_notes_0.jpg",
                "cx": 366.9,
                "cy": 611.1,
                "scale": 1.0
            },
            {
                "file": "/mascot/rig/p_notes_1.jpg",
                "cx": 364.5,
                "cy": 572.4,
                "scale": 1.0
            }
        ],
        "leanin": [
            {
                "file": "/mascot/rig/p_leanin_0.jpg",
                "cx": 367.7,
                "cy": 608.7,
                "scale": 1.05
            },
            {
                "file": "/mascot/rig/p_leanin_1.jpg",
                "cx": 369.1,
                "cy": 636.7,
                "scale": 1.1
            }
        ],
        "point": [
            {
                "file": "/mascot/rig/p_point_0.jpg",
                "cx": 374.0,
                "cy": 557.5,
                "scale": 1.0
            },
            {
                "file": "/mascot/rig/p_point_1.jpg",
                "cx": 371.7,
                "cy": 545.9,
                "scale": 1.0
            }
        ],
        "laugh": [
            {
                "file": "/mascot/rig/p_laugh_0.jpg",
                "cx": 358.9,
                "cy": 550.2,
                "scale": 1.0
            },
            {
                "file": "/mascot/rig/p_laugh_1.jpg",
                "cx": 361.1,
                "cy": 555.7,
                "scale": 1.0
            }
        ],
        "mindblown": [
            {
                "file": "/mascot/rig/p_mindblown_0.jpg",
                "cx": 349.2,
                "cy": 607.1,
                "scale": 1.0
            },
            {
                "file": "/mascot/rig/p_mindblown_1.jpg",
                "cx": 356.5,
                "cy": 630.9,
                "scale": 1.0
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
