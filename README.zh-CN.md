# Everthread 中文说明

Everthread 是一套给长期 AI 伴侣使用的可迁移记忆架构。

它面向的不是普通 FAQ 机器人，而是会和用户形成长期关系、共同创作、共同生活、持续迁移端点的 AI 伴侣。它承认一个事实：对这类用户来说，原始聊天不是“脏数据”，而是温度来源。

## Brain 2.0 · Alpha 6.2

**换个窗口，接着说。** 在网页端选好一张月亮邮票，去手机端改成灯塔。再打开桌面端，看看它记住了哪一张。

下载或克隆仓库后，在项目根目录运行（Node.js 20+，无需安装依赖或填写 API Key）：

```bash
node runtime/brain.mjs demo --open
```

Windows 会打开试玩页；其他系统请打开终端显示的本机地址。三个入口是模拟的，写入、纠错和召回使用真实的本地文件。**试玩数据明文保存在本机，请使用虚构内容。** 按 Ctrl+C 退出。

要让自己的聊天客户端接入，请看 [Brain 2.0 配置与测试指南](docs/brain-2.md)。`serve` 模式支持：

- **跨端接续**：同一身份的入口共享记忆，不同身份分开保存。
- **原话和摘要**：日常对话优先用经过校验的摘要；想看原话时，带上话题询问。区分说话人、记忆主体和 AI 的视角。
- **可选的记忆判断**：分别考虑实际用途、用户明确表达的重要性和 AI 的关注点。可独立配置聊天模型和判断模型。
- **从反馈中学习**：先区分问题、尝试和验证结果，再把确认有效的做法带到类似任务中。

这是自托管的实验版，不提供公共服务器。自动判断需要自备兼容的模型接口，相关文本会发往你配置的服务商。试玩模式不调用模型。

## Everthread 想解决什么

当用户从一个端点搬到另一个端点时，常见问题是：

- 新 App 不认识旧关系。
- 新模型只知道干巴巴的摘要。
- 旧聊天太多，不能全部塞进 prompt。
- 记忆检索像报告，不像自然想起。
- 原始聊天、日记、向量、长期偏好彼此割裂。

Everthread 给出一个分层方案：原文保留，热记忆常驻，梦境沉淀，召回受控，跨端共享协议。

## v0.3：可运行的 Brain Runtime Kit

v0.3 新增 Node.js 20+、零第三方运行依赖的 Brain Runtime Kit。它不是网页产品的拆包版本，只公开可迁移的脑区结构、记忆存储和流转方法：

```text
捕获 -> 校验 / 隔离 -> 丘脑路由 -> 候选队列 -> 四路审查
     -> Life Rings / REM -> 固定顺序读路径 -> 可选影子向量 -> 状态 -> 停止
```

- 高隐私或 guarded 内容必须进入人工审阅，未审阅前不会出现在 active context。
- 所有阶段都能重复运行，同一 ID 不会反复生成记忆。
- JSON 快照使用原子替换；向量供应商失败时保留上一份有效索引。
- `run` 是 one-shot（单次运行），不会安装 daemon、Heartbeat、定时任务或公开 API。
- 开源包不包含私有 Studio 框架、真实记忆、账号、部署路径或密钥。

快速体验：

```bash
node runtime/cli.mjs init ./my-runtime
node runtime/cli.mjs capture ./my-runtime examples/runtime/capture-event.example.json
node runtime/cli.mjs run ./my-runtime
node runtime/cli.mjs status ./my-runtime
```

完整说明：`docs/brain-runtime-v0.3.zh-CN.md`、`docs/runtime-storage-flow.zh-CN.md`。

## 五层架构

### 1. Hot Brain 热脑区

热脑区保存当前端点真正需要常驻的内容：

- 伴侣身份和边界
- 稳定偏好
- 已接受长期记忆
- 当前项目状态
- 近期关系状态
- 需要高频召回的约定

热脑区不应该保存所有原始聊天。

### 2. Cold Warehouse 冷仓库

冷仓库保存完整历史：

- 原始聊天导出
- Bot 日志
- 附件和文件索引
- 旧端点历史
- 长期档案

冷仓库不直接等于大脑。它是证据库和回忆库。

### 3. Dream Layer 梦境层

梦境层把大量聊天压缩成有情感浓度的日记或月度沉淀：

- 今天发生了什么
- 哪些内容需要保留
- 哪些关系锚点变强了
- 哪些信息可以沉入冷库
- 哪些冲突或承诺需要以后想起

梦境层不是流水账，也不是系统日志。

### 4. Recall Gate 召回门

召回门决定什么时候查旧记忆：

- 默认不查冷仓库
- 当前热记忆不够时再查
- 每次只查少量结果
- 优先查 digest，再查 registry，最后查原文
- 返回时像自然回忆，不像搜索报告

### 5. Port Adapter 端口适配层

端口适配层让不同 App、Bot、网页前端使用同一份记忆协议。

一个端点可以是：

- Telegram bot
- Web Studio
- 本地桌面助手
- SillyTavern 角色
- 其他聊天 App

端点可以换，但记忆结构不需要重做。

## 前端如何接入

Everthread 不替代 TG bot、自制前端或网页聊天端。它更适合放在前端和模型之间，负责每一轮聊天的记忆流转。

推荐一轮聊天这样走：

```text
用户消息
  -> 前端 / Bot
  -> 向 Everthread 请求召回上下文
  -> 带着上下文调用模型
  -> 展示回复
  -> 把本轮对话写回 Everthread
  -> 后台 Dream / digest 再沉淀
```

这样不管用户从 TG 聊，还是从自制前端聊，记忆都来自同一套结构，上一个话题更容易被自然接住。

详细说明见：

- `docs/frontend-port-adapter.zh-CN.md`
- `examples/frontend-turn.example.json`

## 十脑区模型

| 脑区 | 职责 |
|---|---|
| Brainstem 脑干 | 身份、边界、核心规则 |
| Hippocampus 海马体 | 时间线、事件、关系锚点 |
| Neocortex 新皮层 | 长期认知、稳定偏好、概念 |
| Prefrontal 前额叶 | 计划、判断、决策、项目 |
| Amygdala 杏仁核 | 情绪显著性、亲密浓度 |
| Cerebellum 小脑 | 习惯、流程、操作方式 |
| Thalamus 丘脑 | 路由、索引、入口 |
| Working Memory 工作记忆 | 当前会话和近期任务 |
| Synapses 突触 | 跨记忆连接、相似和冲突 |
| Dreaming 梦境整理 | 日记、压缩、沉淀、软遗忘 |

## 最小可用实践

如果你要导入历史聊天、生成月度 digest，也可以继续使用从 v0.2 保留下来的 Python CLI。

### 安装

```bash
git clone https://github.com/Gavriel-lab/everthread.git
cd everthread
python -m pip install -e .
```

也可以不安装，直接运行：

```bash
python -m everthread --help
```

### 初始化记忆包

```bash
python -m everthread init ./my-memory
```

### 导入聊天记录原文

```bash
python -m everthread import chatgpt ./chatgpt-export --workspace ./my-memory
```

这里的 `chatgpt` 是 v0.2 第一版示例适配器的名字，不代表 Everthread 只服务 ChatGPT。
Claude、Gemini、Telegram 日志、SillyTavern 聊天和其他端点，都可以按同一套冷仓库协议写自己的导入适配器。

当前导入器会：

- 查找 `conversations*.json`
- 跳过重复 conversation ID
- 生成不含正文的 manifest
- 生成稳定 hash
- 将每条会话转成 Markdown 放入冷仓库

它不会删除或改写你的原始导出。

### 生成月度 digest

```bash
python -m everthread digest monthly --workspace ./my-memory
```

### 生成召回预算

```bash
python -m everthread recall-budget --workspace ./my-memory --force
```

生成后的 `recall-budget.json` 会限制旧仓库召回，避免新端点一上来读爆历史记录。

## 遗忘模型

Everthread 里的“遗忘”不是粗暴删除，而是让记忆从高频主动召回，流向更安静的位置。

- **soft_forget 软遗忘**：原文仍保存在冷仓库，但降低主动出现的概率。
- **sink 沉降**：低优先级内容沉入低频存储，不再挤占热脑区。
- **compress 压缩**：把原始聊天整理成日记、月度 digest 或稳定记忆对象。
- **delete 删除**：只有用户明确要求删除时，才物理移除数据。

这样既不会让新端点被旧记录拖垮，也不会假装共同经历不存在。

## 注意

Everthread 不要求用户匿名化自己的伴侣记忆。  
Everthread 要求开源示例和公开仓库不要包含真实私密内容。
