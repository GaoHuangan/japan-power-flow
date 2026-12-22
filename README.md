<div align="center">

# Japan Power Flow

**日本电力流向地图 · 9 个电力区域 · 10 组跨区潮流**

[![Checks](https://github.com/GaoHuangan/japan-power-flow/actions/workflows/checks.yml/badge.svg)](https://github.com/GaoHuangan/japan-power-flow/actions/workflows/checks.yml)
![Python](https://img.shields.io/badge/Python-3.11%2B-3776ab)
![Frontend](https://img.shields.io/badge/Frontend-SVG%20%2B%20JavaScript-087f78)

[快速启动](#快速启动) · [地图操作](#地图操作) · [数据说明](docs/data.md) · [参与贡献](CONTRIBUTING.md)

</div>

在同一张地图上查看日本九个区域的日前电价、用电负荷和备用率。沿箭头追踪跨区送电方向，切换到剩余容量模式，比较同一条连系线还能向两端分别送出多少电力。

![日本九区电力流向地图，右侧为线路列表和选中线路的历史曲线](docs/flow.png)

> 预览使用离线演示数据。运行后从各发布方获取公开数据，首次加载时线路逐条出现。

## 区域分析与语言

在右上角切换中文、日本語或 English。浏览器会记住选择。语言包位于 `locales.js`，以中文原文为键，区域标识与数据接口保持不变。

选择区域后，在面板中查看同刻净受电、负荷占比和各线路双向空容量。净受电为负表示向外送电。占比按净交换功率绝对值除以同刻实测负荷计算。空容量不超过 150 MW 时显示本站提示，官方市场分断以 JEPX 公开分区为准。

点击任一同步走势可回看对应时刻。每一行独立缩放，可切换空容量线路。日前价按区域展示，时间前均价为全国值。申报曲线使用分区出清价位的累计量，分区改变时断开。

## 快速启动

需要 Python 3.11 或更高版本、现代浏览器和网络连接。无需数据库或前端构建工具。

**Windows** 下载或克隆项目后，双击 [start.cmd](start.cmd)，在浏览器打开 [本地地图](http://127.0.0.1:8765/)。首次运行会创建虚拟环境并安装依赖。

**macOS / Linux**

```bash
git clone https://github.com/GaoHuangan/japan-power-flow.git
cd japan-power-flow
python3 -m venv .venv
.venv/bin/python -m pip install -r requirements.txt
.venv/bin/python server.py
```

打开 [http://127.0.0.1:8765/](http://127.0.0.1:8765/)。保持终端运行，按 Ctrl+C 停止。服务仅监听本机地址。

## 地图操作

| 想了解什么 | 在哪里看 |
| --- | --- |
| 电从哪边流向哪边 | 同一对区域的往返弧线同色。粗线与流动箭头表示实际净潮流，右侧色点对应同一组线路。 |
| 反方向还能送多少电 | 切换到 **剩余容量**，分别查看 A → B 和 B → A 的官方空容量。 |
| 何时发生流向反转 | 点击线路，拖动时间轴或播放历史。曲线以标题标出的方向为正，反向为负。 |
| 怎么查某一时刻的精确值 | 点击区域或线路，打开 **详细数据**，选中一行跳转到该时刻。 |
| 怎么回到最新观测 | 点击 **实时**。虚线表示线路延迟或缺报，橙色负荷时间表示该区数据延迟。 |

<details>
<summary>展开查看双向剩余容量示例</summary>

![同一条线路的两条同色弧线分别标出两个方向的剩余容量](docs/cap.png)

</details>

## 数据与时效

| 指标 | 来源 | 时间口径 |
| --- | --- | --- |
| 实际净潮流、双向剩余容量 | [OCCTO 系統情報サービス](https://www.occto.or.jp/institution/keitoujouhou/) | 5 分钟区间，MW |
| 区域电价 | [JEPX 日前市场](https://www.jepx.jp/electricpower/market-data/spot/) | 当日 48 个半小时交割时段，日元/kWh |
| 全国时间前均价 | [JEPX 時間前市場](https://www.jepx.jp/electricpower/market-data/intraday/) | 同一交割半小时的全国平均成交价，日元/kWh。无成交或未公布时显示 —。 |
| 用电负荷 | [各区域输配电公司](https://www.occto.or.jp/institution/keitoujouhou/) | 通常为 5 分钟实测，部分历史仅有小时值 |
| 区域备用率 | [OCCTO 広域予備率](https://web-kohyo.occto.or.jp/kks-web-public/) | 当前半小时区域预测，% |

时间均为日本标准时间（JST）。后台目标采集周期为 5 分钟，页面每 15 秒同步本地缓存。各发布方可能延迟或修订数据，请查看每项观测的时间。中部、北陆、关西采用环网合计值。

## OCCTO 电网与采购来源分析

打开侧栏的 **OCCTO · 电网**，选择受渡日和半小时，查看双向计划、运行容量、空容量、裕度、广域调整枠、制约原因、扩大量、送电 NG、供需预测、广域备用率和频率。方向以行内箭头为准。实测值对应所选时刻，计划值对应交割半小时。最新公告中有当日作业计划与近半年故障列表，未存档的历史日期不回填当前公告。

**采购来源分析** 接受已成交买单的成交时间、受渡日、受渡时段、区域、日元/kWh 与 MW。成交记录存入当前浏览器的本地存储，可按两个时间维度排序和重放。清除网站数据会删除记录。只向本机服务查询受渡日及成交时点，价格和数量留在浏览器。

公开快照在 `history/observations.sqlite3` 中按受渡日、来源及采集时间追加。按来源查询成交前最新版本，绝不以事后补采替代。系统运行时目标每 5 分钟采集，翌日计划从日本时间 17 时起尝试获取，检修和故障每小时更新。未启动服务期间不会采集。按单路径瓶颈比较整笔 MW，不叠加并行路径，遇环网停止。距成交超过 15 分钟则标记资料不足。此阈值为本站约定。即使余量足够，也不能确认成交对手、订单分拆或实际交易路径。尚未接入 JEPX 会员盘口。

机组实绩采用 [OCCTO 机组公开系统](https://hatsuden-kokai.occto.or.jp/hks-web-public/home) 的初步数据，经换算为 MWh，发布有延迟。新安装需先阅读并同意该站条款，在本机建立 `history/hks-consent` 文件才会启用该项下载。九州 [风光合计与 BG 计划](https://www.kyuden.co.jp/td_power_usages/download_imbalance.html) 以半小时电量折算为平均 MW，另列 [月度电源结构与限发](https://www.kyuden.co.jp/td_area_jukyu/jukyu.html)。机组与公告的原文保留日文。

## 历史回放

运行期间按日期保存最新版本。选择时间轴左侧的日期即可回放。补采某个过去日期时，在虚拟环境内运行以下命令。

```bash
python backfill.py 2026-05-20
```

可用日期取决于各站的保留范围。回放可能包含事后修订，缺测值显示为 `—`。更多细节见 [数据与回放说明](docs/data.md)。

## 来源与致谢

地图基于 [Natural Earth](https://www.naturalearthdata.com/) 简化绘制。项目独立整理并可视化 OCCTO、JEPX 及各地输配电公司发布的数据。节点和线路仅作示意。使用或再分发原始数据时请遵守各发布方的使用条件。
