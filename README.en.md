# fe2 · Fire Emblem Gaiden

[简体中文](README.md) · **English** · [日本語](README.ja.md)

I wanted to play Fire Emblem Gaiden comfortably on my phone. I described what I wanted to Codex, played each build, and gave feedback. Codex wrote the code. The first version took less than a day. Since then, I've added tactical orders, speed controls, and a guide to rare item drops.

The game supports **Japanese and Simplified Chinese**. English is available for this guide only.

Thanks to the contributors to [minirop/fe2](https://github.com/minirop/fe2) for their disassembly of the Japanese release. The Chinese resources come from the 2002 Simplified Chinese edition by 宣云 and 张晓波. Many thanks to everyone who worked on the translation.

## Getting started

Download and extract [fe2-v2.1.zip](https://github.com/sakuraxp/fe2/releases/download/v2.1/fe2-v2.1.zip). It includes `zh-CN.json` for bilingual play. GitHub's automatic source archives build the Japanese version by default.

Place a Japanese ROM you have the right to use in the extracted folder and name it `fe2.nes`. Choose either method below.

- **Windows 10 or 11** — Double-click `start.cmd`. If `game.html` is missing, the launcher builds it first using Windows PowerShell 5.1. To rebuild an existing page, double-click `init.cmd`, then run `start.cmd`.
- **Python 3.8 or later** — Run `python init.py` or `python3 init.py` in the extracted folder, then open `game.html` in your browser. The script uses only the standard library.

Both setup and play work offline. You can pass a ROM path to `init.ps1` or `init.py`. Neither script modifies the ROM. You don't need Node.js, Git, or a copy of the disassembly.

The expected Japanese ROM SHA-1 is `2153ae9a7b1c63e8d4d83a807f1c8c1f482f7293`. A failed check leaves any existing page intact. When upgrading, keep the old page and your saves, then rebuild. Browser saves may depend on the file path.

## Mobile screenshots

| 简体中文 | 日本語 |
| :---: | :---: |
| <img src="screenshots/dialogue-zh.png" width="300" alt="村庄对话"> | <img src="screenshots/dialogue-ja.png" width="300" alt="村での会話"> |
| <img src="screenshots/party-zh.png" width="300" alt="部队一览"> | <img src="screenshots/party-ja.png" width="300" alt="部隊一覧"> |
| <img src="screenshots/options-zh.png" width="300" alt="辅助功能"> | <img src="screenshots/options-ja.png" width="300" alt="補助機能"> |

## Playing v2.1

- Use a keyboard or the on-screen controls. Portrait, landscape, and fullscreen modes are supported. If your browser blocks audio, press a button to enable it.
- Enable range previews separately for allies and enemies. With the battle cursor free, press START (Enter) to toggle the combined enemy range. Blue shows movement. Orange-red marks the additional attack area. Special actions can reach beyond the preview.
- With villager class selection enabled, use Up and Down in the game menu, press A (Z) to review, then press it again to confirm. You can disable level requirements separately.
- With forced retreat enabled, press SELECT (Tab), choose retreat, and confirm. Maps with turn limits use the timeout event. Other maps follow the original rules.
- Start any chapter from 1 through 5 on Normal or Easy. To get both mutually exclusive rewards, enable the option before choosing a desert route or opening a chest. See Help and Trivia in Settings.
- Optional features include 1–4× speed, HP bars, automated tactics, and level-up bonuses. Keep a separate save when experimenting.
- Rare drop estimates use the thresholds in the Japanese assembly code. Chapter 5 skips random drop checks.
- Saves stay in the current browser. Changing browsers, moving the page, or clearing site data can make saves unavailable.

## How it works

Both scripts use `PC/rules.json`, which records instruction ranges for 16 banks, JavaScript templates, optimization sites, and story indexes. During setup, the script reads instructions and assets from your ROM, generates standalone JavaScript functions, and removes the translated instructions from the resource data. The finished page runs without an external emulator or setup script.

## Feedback

v0.1 was the first GitHub release. Startup and chapter selection were checked in both languages in v0.2. A full playthrough and all audio and visual timings remain unverified. When opening an issue, include the chapter, language, browser, enabled options, and steps to reproduce the problem. Please leave game files out of reports.

This is an unofficial personal project. The repository includes no ROM, translation executable, font file, or playable build. Generated HTML and runtime files contain extracted game assets. Keep them local and out of public repositories.
