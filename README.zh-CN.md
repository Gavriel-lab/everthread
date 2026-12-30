# Everthread

**简体中文** · [English](README.en.md)　|　Brain 2.0 · Alpha 6.2　|　[非商用免费 · 商用须先获书面授权](LICENSE)

## 换个窗口，接着说。

换个聊天软件，难道就得和熟悉的 AI 重新认识一遍？

Everthread 是一个公开源码的 AI 记忆工具。我们把它叫作 Brain。换聊天软件或模型时，你可以把你们的记忆一起带走。

比如，你想给一年后的自己寄一张明信片。

> **在电脑上**　「邮票就选月亮吧，落款先空着。」
>
> **出门后，换到手机上**　「我改主意了，邮票换成灯塔，落款还是空着。」
>
> **几天后，回到电脑前**　「上次咱们选的哪张邮票来着？」
>
> **AI**　「灯塔。你还说，落款先空着。」

**Brain 就像一本共用的随身笔记。** 两个聊天软件接入同一个 Brain，你在手机上改了主意，电脑上的 AI 回答前也能看到新决定。它不会自己去翻其他 App 里的聊天记录。

## 什么样的事值得记住？

有些事，记住了能少走弯路。有些事，你只要说一句「这对我很重要」。你也可以让 AI 从搭档的角度，挑出它觉得值得留念的瞬间。

- **一个小习惯。** 你说「晚上我不喝咖啡」，值得记住的还有「晚上」这两个字。明早那杯拿铁，你可没说不要。
- **一次教训。** 上次导出报表漏了退款，后来你确认「先核对退款再算收入」才对。下次做同类报表，AI 就有机会记起这个办法。
- **一个小小的纪念日。** 「今天，我们做的第一本画册终于印出来啦！」这句话以后也许派不上什么用场，但你可能还想听听当时自己有多开心。

Brain 会挑选值得留下的片段，不保证记住每一句。平时可以用简短的摘要，想重温某一刻时，也可以带上话题问：**「画册印出来那天，我的原话是什么？」** 如果那句话存了下来，就能找回它原来的样子。

## 亲手试试：把月亮换成灯塔

用电脑就能试，不用注册，不用买模型额度。试玩页里的网页、手机和桌面是三个模拟窗口，记忆真的会保存在你的电脑上。

1. 安装 [Node.js](https://nodejs.org/)（20 或以上版本），[下载项目 ZIP](https://github.com/Gavriel-lab/everthread/archive/refs/heads/main.zip) 并解压。
2. 打开解压后的文件夹，找到包含 `README.md` 的那一层。在这里打开终端（Windows 用户可以点文件夹的地址栏，输入 `cmd` 后按回车）。
3. 复制下面这行，粘贴到终端，按回车。

```bash
node runtime/brain.mjs demo --open
```

Windows 会自动打开试玩页。没打开的话，把终端里显示的 `http://127.0.0.1:…` 地址复制到浏览器。

- **网页端**：点「记住这一条」，存下月亮邮票。
- **手机端**：主题不变，输入「改用灯塔邮票，落款还是空着。」再点一次「记住这一条」。
- **桌面端**：看看现在显示的是哪一张邮票。

试玩时由你手动记下内容，不会调用 AI。数据以明文保存在本机，请用虚构的例子。玩完回到终端按 `Ctrl+C` 关闭，已保存的内容会保留。

## 我想接到自己的聊天软件里

Everthread 目前是实验版，需要你在自己的电脑或服务器上运行。想让 AI 在聊天时自动整理记忆，还需要接入你选择的模型服务。聊天和记忆判断可以用不同的模型。

**模型服务商能看到什么？** 聊天模型会收到你发来的对话和相关记忆。开启自动记忆后，负责整理记忆的模型也会收到待判断的文字。你可以只试本地演示，再决定是否接入。

[接入自己的聊天软件，包括 Kelivo](docs/brain-2.md) · [了解记忆存在哪里](docs/runtime-storage-flow.zh-CN.md)

## 可以自己改吗？怎么一起做？

可以。个人自用、学习、非商业修改和分享都欢迎。分享时请保留署名、许可和历史声明，改过的地方标出来。

- **有个想法，或者哪里不好用？** [提个 Issue](https://github.com/Gavriel-lab/everthread/issues/new) 就像发一张公开留言条，不用会写代码。请用虚构对话举例，别贴真实记忆或密钥。
- **已经动手改好了？** [提交 PR](https://github.com/Gavriel-lab/everthread/compare)，让维护者看看你的改动。修一个错别字也欢迎。你保留自己贡献的著作权。

**商用须事先取得相关权利人的明确书面授权。** 包括收费代搭建、集成到商业产品、企业内部经营使用。个人自用时自己付模型费、服务器费不算商用。

[贡献与授权说明](CONTRIBUTING.md) · [非商业使用协议](LICENSE) · [历史 MIT 许可](NOTICE)（已按 MIT 发布的内容仍可按原许可使用）

<details>
<summary>开发者资料：记忆是如何整理的？旧版工具还能用吗？</summary>

下面保留了早期的设计思路和两套独立工具。体验上面的明信片示例不需要这些步骤。v0.3 用于单次处理记忆，v0.2 用于整理聊天导出文件，都不会自动导入 Brain 2.0。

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
- 公开发布的文件不包含私有 Studio 框架、真实记忆、账号、部署路径或密钥。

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
Everthread 要求公开示例和公开仓库不要包含真实私密内容。

</details>
