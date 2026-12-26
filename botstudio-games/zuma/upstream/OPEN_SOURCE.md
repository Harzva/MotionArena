# 开源检索与来源

2026-10-22 检索 GitHub API `zuma language:JavaScript`，读取各候选仓库元数据。搜索工具连接失败后直接读取官方 GitHub API；原始结果在本轮外置证据 `open-source-search.json`。

- https://github.com/SkyisAakash/Zuma ：未声明许可，拒绝复制。
- https://github.com/SuperSai/egret_zuma_game ：未声明许可，拒绝复制。
- https://github.com/bass2008/Zuma ：未声明许可，拒绝复制。

本地复用：`work/native-game-space/src/game-plugin/plugin.mjs` 固定提交 `2ab79ea7fa0f78943320b71ee07db87f649a3254`（项目 MIT），适配为本包 `plugin.mjs`：冻结允许动作集合，拒绝额外参数，保留 botId/turnRef 回执。真实验收使用既有 `@openbot/bot-agent-runtime@0.6.0`，不捆绑其 node_modules。

规则与界面：本次原创 `engine.js` 与 `ui/`；没有采用三方祖玛代码、原游戏贴图或品牌标志。借鉴轨道三消玩法，文字与美术另行实现。Canvas、HTTP、测试工具复用浏览器与 Node 内置能力。既有 OpenBot 插件接线属于适配，不能将整个项目笼统称为全原创。
