# fe2 · 圣火徽章外传

**简体中文** · [English](README.en.md) · [日本語](README.ja.md)

这是一次纯靠向 Codex 许愿、不到一天捣鼓出来的个人实验。我负责提想法、试玩和反馈，Codex 负责写代码。最初只是想在手机上舒服地玩一局，后来又加了战术、倍速和稀有掉率。

开发时参考了 [minirop/fe2](https://github.com/minirop/fe2) 的日版逆向工程，感谢作者和贡献者。汉化资源取自宣云、张晓波制作的《圣火徽章外传》简体中文版（2002）。向两位及所有参与汉化的朋友致敬！

## 第一次运行

下载 [fe2-v2.1.zip](https://github.com/sakuraxp/fe2/releases/download/v2.1/fe2-v2.1.zip) 并解压。双语包已包含 zh-CN.json，GitHub 自动生成的源码包默认生成日文版。

1. 将自己有权使用的日版 ROM 放在解压目录，命名为 `fe2.nes`。
2. Windows 10 / 11 双击 `init.cmd`，完成后双击 `start.cmd`。直接双击 `start.cmd` 也会在缺少页面时自动初始化。
3. 也可用 Python 3.8+ 运行 `python init.py`，然后用浏览器打开 `game.html`。其他系统可用 `python3 init.py`。

两种方式任选其一。Windows 自带 PowerShell 5.1 即可，Python 版仅使用标准库。初始化与运行均可离线，无需 Node.js、Git 或下载逆向工程。也可以给 `init.ps1` 或 `init.py` 传入 ROM 路径。脚本只读取原文件。

日版 SHA-1 为 `2153ae9a7b1c63e8d4d83a807f1c8c1f482f7293`。校验失败时不会覆盖已有页面。升级后请重新初始化，保留旧页面和存档，浏览器可能按文件路径区分存档。

## 手机竖屏 · スマホ縦画面

| 简体中文 | 日本語 |
| :---: | :---: |
| <img src="screenshots/dialogue-zh.png" width="300" alt="村庄对话"> | <img src="screenshots/dialogue-ja.png" width="300" alt="村での会話"> |
| <img src="screenshots/party-zh.png" width="300" alt="部队一览"> | <img src="screenshots/party-ja.png" width="300" alt="部隊一覧"> |
| <img src="screenshots/options-zh.png" width="300" alt="辅助功能"> | <img src="screenshots/options-ja.png" width="300" alt="補助機能"> |

## v2.1

两个入口共用 `PC/rules.json`。其中包含 16 个分区的指令区间、JavaScript 模板、优化位置和剧情索引。初始化时从本地 ROM 读取指令与资源，展开为独立函数，并从资源区移除已转换的指令。游戏时无需模拟器或初始化脚本。

- 辅助功能中可分别打开敌我单体范围。战场自由光标下按 START（Enter）切换全体敌军范围。蓝色是移动范围，橘红色是攻击外围，特殊行动可能超出预览。
- 村民自选职业使用游戏内菜单。用上下方向键选职业，按 A（Z）核对，再按一次确认。取消转职等级限制可单独开启。
- 强制撤退启用后，按 SELECT（Tab）选择撤退并确认。有时限的关卡按回合到期处理，无时限关卡仍按原规则执行。
- 章节跳转支持第一至第五章及 Normal / Easy。双收辅助需在沙漠选路和开箱前启用，详情见设置中的帮助与外传趣闻。


- 支持键盘、手机虚拟按键、横竖屏和全屏。浏览器拦截声音时，先按一次按键。
- 可选 1 至 4 倍速、血条、自动战术、章节跳转和升级辅助。特殊功能可能影响游戏体验和存档，建议单独留档。
- 稀有掉率按日版汇编门槛估算概率。第五章跳过随机掉落判定。
- 存档保存在当前浏览器。更换浏览器、文件路径或清除网站数据可能导致存档不可见。

v0.2 已验证中日文启动和章节跳转。v0.1 为 GitHub 初版。尚未验证全篇通关和全部音画时序。欢迎通过 Issues 反馈，附上章节、语言、浏览器、启用的辅助功能和复现步骤。请勿附带游戏文件。

非官方个人项目。仓库不提供 ROM、汉化程序、字体或游戏成品。生成的 HTML 和运行时包含提取的游戏资源，请仅在本地使用，不要提交到公开仓库。

