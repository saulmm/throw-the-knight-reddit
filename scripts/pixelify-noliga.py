#!/usr/bin/env python3
"""
Removes the ligature features (liga, dlig, clig, rlig) from the Pixelify Sans files the game ships, in place.

Pixelify's "fi" and "fl" ligature glyphs read as one capital A ("first" read "Arst", "flair" "Alair"). CSS
`font-variant-ligatures: none` covers only DOM text that no `font:` shorthand resets; canvas text (Phaser Text,
2D fillText) has no way to turn ligatures off. With the features gone from the font, every renderer draws
"f", "i" and "l" as separate letters. The fi/fl glyphs stay in the file, unreachable.

SIL OFL 1.1, no reserved font name: a modified copy may keep the name. Idempotent.
Needs fonttools (pip install fonttools). Run: python3 scripts/pixelify-noliga.py
"""
from pathlib import Path
from fontTools.ttLib import TTFont

ROOT = Path(__file__).resolve().parent.parent
FILES = [ROOT / 'assets/fonts/PixelifySans-wght.ttf', ROOT / 'src/client/splash/pixelify.woff']
DROP = {'liga', 'dlig', 'clig', 'rlig'}

for path in FILES:
    font = TTFont(path)
    gsub = font['GSUB'].table if 'GSUB' in font else None
    removed = 0
    if gsub and gsub.FeatureList:
        keep = [i for i, r in enumerate(gsub.FeatureList.FeatureRecord) if r.FeatureTag not in DROP]
        remap = {old: new for new, old in enumerate(keep)}
        removed = len(gsub.FeatureList.FeatureRecord) - len(keep)
        gsub.FeatureList.FeatureRecord = [gsub.FeatureList.FeatureRecord[i] for i in keep]
        gsub.FeatureList.FeatureCount = len(keep)
        for s in gsub.ScriptList.ScriptRecord:
            systems = [s.Script.DefaultLangSys] + [l.LangSys for l in s.Script.LangSysRecord]
            for ls in systems:
                if ls is None:
                    continue
                ls.FeatureIndex = [remap[i] for i in ls.FeatureIndex if i in remap]
                ls.FeatureCount = len(ls.FeatureIndex)
                if ls.ReqFeatureIndex != 0xFFFF:
                    ls.ReqFeatureIndex = remap.get(ls.ReqFeatureIndex, 0xFFFF)
    if gsub is not None and getattr(gsub, 'FeatureVariations', None):
        raise SystemExit(f'{path.name}: FeatureVariations present, not handled')
    if removed:
        font.save(path)
    print(path.relative_to(ROOT), 'features removed:', removed)
