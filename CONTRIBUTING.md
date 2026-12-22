# 参与贡献

请在 issue 中提供复现步骤、区域或线路、所选的日本时间及预期结果。截图请遮挡私人信息。请勿提交会话 Cookie、令牌、本地缓存或原始数据文件。

## 本地检查

在项目根目录激活 Python 虚拟环境，安装依赖。浏览器回归测试还需要 Google Chrome 和 Playwright。JavaScript 语法检查需要 Node.js。

```bash
python -m pip install -r requirements.txt playwright
python -m unittest -v
node --check app.js
python tests/check_map.py
```

浏览器测试拦截全部请求，使用合成的九区样本验证双向弧线、颜色和明细表。更新预览时运行 `python tests/check_map.py --screenshots`，检查生成的两张图片。

## 代码导航

- `collector.py` 读取 OCCTO 潮流与空容量，`market.py` 处理价格、负荷和备用率。
- `server.py` 提供本地 API 和定时采集，`backfill.py` 补采历史日期。
- `app.js` 绘制 SVG 线路并控制回放。线路颜色按固定区域对定义，正反向共用。
- 修改数据解析时请覆盖缺测、零值、时区及方向符号。提交前检查暂存文件，确保未包含本地数据。
