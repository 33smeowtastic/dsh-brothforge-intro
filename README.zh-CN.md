# 骨汤工坊 · 开场动画

[English](README.md)

`@brothforge/dsh-intro` · 适用于 DeepSeek Harness（DSH）的本地开源候选 v1.0.0。

长按二十面体，140 片碎片会聚成环并组装机械转盘。开场从视口中央起手，随后对齐实盘的位置、大小与可见卡片，最后一声锁止响起时恢复卡片配色。开场可跳过或重播。

开场小卡在最后一声锁定音效触发的同一帧反色；交接后，常驻转盘保留原配色。

## 构建与安装

```sh
npm ci
npm test
node <设置壳源码目录>/integration/stage-companion.mjs <设置壳.tgz> .
npm pack
```

在隔离 Profile 中，通过 DSH 原生插件管理器添加本地安装包。DSH 0.2.2-rc.5 安装第三方包时默认停用，安装后点击「立即启用」。功能启动后会由 DSH 自动安装并启用随包提供的共享设置壳，已有壳时直接复用。停用或卸载本插件后，左侧「骨汤工坊」仍可用；插件启用期间也可从 DSH 原生配置进入。

## 许可

源码采用 MIT。名称、标识与品牌视觉素材另有权利边界，请见 [LICENSE](LICENSE)。随包提供工坊转盘矢量、生成矿石图和 [Manrope 字体许可](licenses/Manrope-OFL.txt)。音效在本地实时合成。

内置图片、盘面、标识及音频不属于 MIT 授权范围。适用条款及字体例外见[内置素材说明](NOTICE.md)。
