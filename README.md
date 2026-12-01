# Cmonitor-theme-default2 · Vibe

[![CI](https://github.com/ClaraCora/Cmonitor-theme-default2/actions/workflows/ci.yml/badge.svg)](https://github.com/ClaraCora/Cmonitor-theme-default2/actions/workflows/ci.yml)

基于 [jeannnz/monitor-theme-vibe](https://github.com/jeannnz/monitor-theme-vibe) 的 Cmonitor 适配版。保留 Vibe 的地图、指标卡、节点视图及深浅配色。

首页支持将地区与 Hub 后台的预设标签或分组组合筛选，节点列表、流量指标和今日流量排行随之切换。近 7 天流量按所选地区的全部公开节点汇总，点击日期可查看当日前十。登录后，配置了有效官网地址的节点会显示「官网」，点击可在新标签页打开。

月度流量位于首页首张卡片。近 7 天流量右侧的本月消费排行按人民币月费排序，可在所选地区内独立切换后台预设标签。点击「查看完整排行榜」可查看所选标签的全部已计价节点及合计，点击节点可进入详情。

![Vibe Preview](./preview.png)

---

## 安装使用

将构建好的 `theme.tar.gz` 上传到 Cmonitor 后台的 **主题** 页面，选择 **Vibe · Cmonitor** 启用。主题目录名为 `vibe-clara`。更新来源为 [ClaraCora/Cmonitor-theme-default2](https://github.com/ClaraCora/Cmonitor-theme-default2)，发版标签为 `v<theme.json 版本>`。

预设标签由 Hub 的设置管理。Vibe 外观选项在当前 Cmonitor 上按浏览器保存，站点默认值来自构建时的 `theme.json`。

---

## 主题配置项 (`theme.json`)

| 字段 Key | 类型 | 默认值 | 说明 |
| :--- | :--- | :--- | :--- |
| `language` | `select` | `"zh"` | 默认语言：`zh`（简体中文）/ `en`（English）/ `auto`（跟随浏览器） |
| `subtitle` | `string` | `""` | 页脚品牌副标题（留空隐藏） |
| `notice` | `text` | `""` | 顶部公告栏文案（留空隐藏） |
| `accent_color` | `select` | `"blue"` | 主题主色：`blue` / `cyan` / `teal` / `indigo` |
| `default_theme` | `select` | `"system"` | 默认外观模式：`system` / `light` / `dark` |
| `default_view` | `select` | `"grid"` | 默认节点视图：`grid` / `compact` / `table` |
| `columns` | `number` | `3` | 桌面端网格列数：`2`–`4` |
| `show_kpi` | `boolean` | `true` | 是否显示月度流量和实时带宽 |
| `show_analytics` | `boolean` | `true` | 是否显示全球节点、近 7 天流量和本月消费排行 |
| `map_style` | `select` | `"globe"` | 全球节点默认视图：`globe`（3D 地球）/ `dotted`（点阵图） |
| `show_sparkline` | `boolean` | `true` | 节点卡片内是否显示实时网速折线 |
| `show_ping` | `boolean` | `true` | 节点卡片、紧凑卡片与表格中是否显示延迟趋势与健康度 |
| `show_billing` | `boolean` | `true` | 是否显示消费排行、资费、到期倒计时与账单视图 |
| `footer_text` | `string` | `""` | 页脚附加文案 |

---

## 本地开发与构建

```bash
# 1. 安装依赖
npm ci

# 2. 启动内置模拟 Hub 服务（监听 127.0.0.1:9911）
node scripts/mock-hub.mjs

# 3. 启动 Vite 开发服务器（自动代理 /api 到 127.0.0.1:9911）
npm run dev

# 4. 代码检查与单元测试
npm run lint
npm test

# 5. 构建生产产物并打包主题归档
npm run build
tar czf theme.tar.gz dist theme.json preview.png LICENSE LICENSE-Cmonitor
gzip -t theme.tar.gz
```

## 许可证

[Vibe MIT](./LICENSE) · [Cmonitor 适配代码 MIT](./LICENSE-Cmonitor)
