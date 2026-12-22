# 数据来源与回放

## 数据

- [OCCTO 系統情報サービス](https://www.occto.or.jp/institution/keitoujouhou/) 的「連系線潮流実績」。使用公开页面的会话、查询及 CSV 保存流程，按名称匹配选项。网页表单或 CSV 变更可能影响采集。
- 每 5 分钟串行采集一轮，首次加载会逐项出现。浏览器每 15 秒读取本机 /api/flow，不增加上游请求。各行显示各自的实测时刻，顶部时间为当前日本时间。跨轮更新中不同线路可能不同时。
- snapshot.json 缓存各组最近一次有效的日本当日序列。时间使用 JST，24:00 转为次日零点。只用潮流実績，不用计划填空。超过十分钟的观测或本轮获取失败显示虚线。缺数据时保留旧值，详情可确认日期。
- [方向定义](https://www.occto.or.jp/assets/soukaihoka/rijikai/2024/files/rijikai_485_gian4.pdf#page=85) 按 route 顺序为正，单位 MW。中国指日本中国地方。
- [中部、北陆、关西环网](https://www.occto.or.jp/assets/iinkai/chousei_jukyu/114/chousei_114_02.pdf#page=7) 采用三个フェンス的合计实测值。环网是虚拟节点，不能据此推导三条单线流量。
- 本站对 OCCTO 数据进行整理和可视化。日本轮廓由 [Natural Earth](https://www.naturalearthdata.com/) 1:10m Japan 国界数据简化并旋转。节点与线路仅示意。

## 地图和回放

- 切换实际潮流与剩余容量。两条微弧线分别指向两个受电端。流动标记仅用于实际净流向。空容量按 OCCTO 的顺向、逆向字段分别取绝对值，单位 MW。地图显示取整值，详情表保留三位小数。容量按起始时刻查询下一条区间结束记录，实测按观测时刻取值。
- 点击区域或线路，再点击详细数据可打开表格。拖动时间轴、点击趋势图、播放或点击表格行均可选时。实时按钮恢复当前日本时间。回看不插值，小时值会单独标注。
- [JEPX](https://www.jepx.jp/electricpower/market-data/spot/) 日前价格按日本财政年度文件读取，缓存每日 48 个交割时段，日元/kWh。[OCCTO](https://web-kohyo.occto.or.jp/kks-web-public/) 区域备用率取半小时预测 areaRsvRate，区别于广域备用率。各区输配电公司实际负荷取各自的 5 分钟速報，万 kW 乘 10 换算成 MW。
- 服务运行时，市场与潮流各自每 5 分钟启动一轮，超时顺延。页面每 15 秒读取本机 API。数据可能缺报，注意卡片与线路标出的实测时刻。未运行服务期间不会采集。
- market.json 和 snapshot.json 为当前缓存。history/YYYY-MM-DD 下保存每天最新版本，可能包含上游事后修订，不能还原当时发布的每个版本。可用日期由 /api/dates 列出。回放读取 /api/market/YYYY-MM-DD 和 /api/flow/YYYY-MM-DD。
- 可在项目目录运行 `.venv\Scripts\python backfill.py 2026-12-21` 补采过去日期。各站历史保留范围不同。四国历史缺少 5 分钟值时取该站年度小时实测。补采不会覆盖已成功获取的线路。避免对同一历史日期并行补采。

## 区域分析

在地图上点击区域，或使用顶部区域选择器。直接相连的线路会高亮，所有直连通道都有同一时刻实测值时才计算净受电。正值表示流入，负值表示流出。净受电筛选从 00:05 至 23:55，每五分钟检查一次。上游箭头表示同时发生的流向，不能据此判断具体购电合同或发电来源。

[JEPX 入札曲线](https://www.jepx.jp/electricpower/market-data/spot/bid_curves.html)按交割日、商品代码和分断区域编号匹配。区域价位的累计申报仅适用于列明的整个分区。没有对应价位或分区时显示缺测。全国成交量由 kWh 换算成 MWh。同一半小时内重复显示的市场数据只计一次。

历史示例可运行 `python backfill.py 2026-08-15`，完成后选择九州 19:15。九州 5 分钟负荷不可用时，补采尝试读取[九州输配电月度资料](https://www.kyuden.co.jp/td_area_jukyu/jukyu.html)。该表的连系线列以外送为正，界面将其转换为受电为正，半小时平均值单独标注。其他区域如缺少历史负荷仍显示缺测。
