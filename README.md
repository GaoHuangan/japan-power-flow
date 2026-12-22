<div align="center">

# Japan Power Flow

**日本电力流向与市场分析 · 9 个区域 · 10 组跨区潮流**

中文 · 日本語 · English

[![Checks](https://github.com/GaoHuangan/japan-power-flow/actions/workflows/checks.yml/badge.svg)](https://github.com/GaoHuangan/japan-power-flow/actions/workflows/checks.yml)
![Python](https://img.shields.io/badge/Python-3.11%2B-3776ab)
![Frontend](https://img.shields.io/badge/Frontend-SVG%20%2B%20JavaScript-005899)

[快速启动](#快速启动) · [地图操作](#地图操作) · [采购来源分析](#采购来源分析) · [数据说明](docs/data.md) · [参与贡献](CONTRIBUTING.md)

</div>

Japan Power Flow 是一个在本机运行的日本电力市场看板。用一条时间轴对照 OCCTO 跨区潮流、JEPX 电价和各区域负荷，也可以按买单成交时刻回查当时已知的输电条件。

![日本电力流向地图，区域卡片显示日前价、负荷与备用率，右侧显示各线路净潮流](docs/flow.png)

> 截图使用离线模拟数据和虚构买单。实际运行时，各来源独立更新，首次采集需要一些时间。所有时间均为日本标准时间（JST）。

## 快速启动

需要 Python 3.11 或更高版本、现代浏览器和网络连接。Python 自带的 SQLite 用于保存快照，无需额外部署数据库或构建前端。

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

右上角可切换中文、日本語和 English。浏览器会记住语言偏好。地图左上角的九区日前价差取同一交割时段内最高与最低区域价之差。全国时间前均价按交割时段展示，无法代表单个区域的成交价。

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

## 区域分析

点击 **九州** 高亮关门连系线。示例中，九州在 13:30 净受电 1,748 MW，占同刻负荷的 18.84%。这个比例描述电网交换规模，不能用来认定某笔订单的来源。

![九州分析，突出中国地方至九州的净潮流、双向剩余容量和日前申报量](docs/region.png)

- **同步走势** 对照电价、备用率、负荷、净受电、双向空容量和日前分区买卖申报量。点击曲线可回看同一时刻。
- **净受电回溯** 仅使用直连线路都有记录的时刻。负数表示净送电。分区申报量按 JEPX 公开分区统计。
- **余量提示** 使用 150 MW 的本站阈值。市场分断依据 JEPX 公布的分区判断。

## 采购来源分析

在侧栏打开 **采购来源分析**，输入已成交买单的区域、成交时间、受渡日期、半小时时段、成交功率和价格。可以按成交时间或受渡日期排序，再选择记录回放。

例如，10:05 成交一笔九州买单，13:00–13:30 受渡，功率 10 MW，对应电量 5 MWh。系统查找 10:05 之前已保存、适用于 13:00–13:30 的快照，检查一条路径上最小的可用容量是否覆盖 10 MW。

<details>
<summary>查看模拟买单与候选区域</summary>

![模拟买单的成交时间、受渡时段、候选输电路径及直连线路容量](docs/purchase.png)

</details>

**判断边界**　距成交超过 15 分钟的电网快照标为资料不足。分析不合并并行路径，遇环网停止。当前未接入 JEPX 会员盘口，余量充足不能确认卖方或交易路径。

**本地存储**　订单保存在当前浏览器的本地存储。清除网站数据会删除订单。受渡日及成交时间用于查询本机服务，价格和数量留在浏览器。公开电网快照单独保存在 `history/observations.sqlite3`，按受渡日、数据源与实际采集时刻追加。

## OCCTO 电网

打开 **OCCTO · 电网**，选择区域、受渡日期和时段。半小时计划和所选时刻的实测值分列展示。服务从日本时间 17 时起尝试采集翌日连系线计划。

| 视图 | 内容 |
| --- | --- |
| 连系线 | 计划与实测潮流、双向空容量、运行容量、裕度、广域调整枠、容量限制原因和送电 NG |
| 供需 | 需求预测、供给能力、区域与广域备用率、50 Hz 与 60 Hz 系统频率 |
| 运行事件 | 检修计划与实绩、故障公告、时间前交易受理暂停记录 |
| 发电 | 机组实绩、九州光伏实测、风光合计预测、BG 计划与实绩偏差 |

机组数据来自 [OCCTO 机组公开系统](https://hatsuden-kokai.occto.or.jp/hks-web-public/home)，由本站换算为 MWh。新安装需先阅读并同意该站条款，再在本机建立 `history/hks-consent` 文件启用下载。初步数据存在延迟和缺失。九州 [风光合计与 BG 计划](https://www.kyuden.co.jp/td_power_usages/download_imbalance.html) 按半小时电量换算为平均 MW，另列 [月度电源结构与限发](https://www.kyuden.co.jp/td_area_jukyu/jukyu.html)。机组和公告保留日文原文。

## 历史回放

普通地图回放使用每日最新版本，采购分析按实际采集时间回查。服务停止期间无法生成快照，后续补采只会记录实际补采时间。选择时间轴左侧的日期即可回放。补采某个过去日期时，在虚拟环境内运行以下命令。

```bash
python backfill.py 2026-05-20
```

可用日期取决于各站的保留范围。回放可能包含事后修订，缺测值显示为 `—`。更多细节见 [数据与回放说明](docs/data.md)。

## 测试与截图

在已激活的 Python 虚拟环境中运行以下命令。浏览器测试使用已安装的 Google Chrome，模拟公开数据接口，不需要登录交易系统。

```bash
python -m pip install playwright
python -m unittest
python tests/check_map.py --screenshots
```

去掉 `--screenshots` 可只运行交互测试。截图输出到 [docs](docs/)。

## 来源与致谢

地图基于 [Natural Earth](https://www.naturalearthdata.com/) 简化绘制。项目独立整理并可视化 OCCTO、JEPX 及各地输配电公司发布的数据。节点和线路仅作示意。使用或再分发原始数据时请遵守各发布方的使用条件。
