# Cartograph

粘贴一个公开的 TypeScript 或 JavaScript 仓库地址，得到它的依赖地图：文件夹是方框，import 是连线。可以把文件夹展开成文件，选中一个文件，查看它 import 了谁、被谁 import，以及它改动后往外两层会影响到什么。还可以让它解释某个文件，得到一段基于该文件及其真实邻居写出的说明。

**图上的每个方框和每条线都来自对代码的真实解析。** AI 只负责解释解析器找到的东西，从不决定两个文件是否相连。解析器无法解析的内容会附上原因如实报告，绝不猜测。

它不是代码审查工具：没有评分、等级，也没有"发现的问题"。

## 技术栈

Next.js 16（App Router）、React 19、严格模式 TypeScript、Tailwind v4、pnpm。

- 解析：ts-morph
- 地图：React Flow（`@xyflow/react`）和 dagre
- 登录与组织：Clerk
- 数据库、行级安全、实时订阅：Supabase
- AI：OpenAI SDK 指向 DeepSeek，经由唯一封装的客户端调用，用 LangSmith 追踪

## 目录

| 路径 | 说明 |
| --- | --- |
| `parser/` | 输入路径，输出图。不引入 Next、React 或数据库。框架相关知识放在 `parser/adapters/`。 |
| `lib/pipeline/` | 对克隆下来的仓库运行解析器并存储结果。 |
| `lib/map/` | 纯函数式的图计算：折叠、影响范围、依赖链、洞察、覆盖率。 |
| `lib/explain/` | 基于解析出的邻居解释文件或折叠的文件夹，带缓存。 |
| `lib/ai/client.ts` | 唯一构造 AI 客户端的地方。 |
| `app/`、`components/` | 界面。 |
| `supabase/` | 配置和迁移。谁能读某一行由 RLS 策略决定。 |
| `evals/` | 对 AI 输出的检查，包括它是否会说出不存在的文件。 |
| `docs/` | `project-doc.md`（决策及理由）和 `specs/phase-NN.md`（每个阶段一份）。 |

## 安装

需要 Node 20+ 和 pnpm。

```sh
pnpm install
```

创建 `.env.local`：

```sh
NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=
SUPABASE_SECRET_KEY=

NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY=
CLERK_SECRET_KEY=
NEXT_PUBLIC_CLERK_SIGN_IN_URL=/sign-in
NEXT_PUBLIC_CLERK_SIGN_UP_URL=/sign-up

DEEPSEEK_API_KEY=

LANGSMITH_TRACING=true
LANGSMITH_API_KEY=
```

把 `supabase/migrations/` 里的迁移应用到你的 Supabase 项目，然后运行：

```sh
pnpm dev
```

## 脚本

| 命令 | 作用 |
| --- | --- |
| `pnpm dev` / `build` / `start` | Next.js 开发服务器、生产构建、生产服务器。 |
| `pnpm lint` | ESLint。 |
| `pnpm parse` | 在命令行对某个路径运行解析器，不需要启动应用。 |
| `pnpm analyse` | 用脚本运行完整的分析流程（读取 `.env.local`）。 |
| `pnpm eval:paths` / `eval:roles` / `eval:prompts` | 针对解释路径、文件角色和提示词的评测。 |

## 开发方式

规格驱动：`docs/specs/phase-NN.md` 描述每个阶段的行为和验收检查，没有规格就不开工。`CLAUDE.md` 记录长期有效的规则。每个决策背后的理由见 `docs/project-doc.md`。

## 范围

- 仅支持公开仓库。登录只用于确认身份：不申请仓库权限，不保存 GitHub token。
- 分析归属于组织，所以一个仓库只需映射一次，之后所有人都从这张地图开始。
- 边来自 import、re-export、动态 import 和 `require()`。
- 会报告覆盖率：解析了多少，以及其余部分为什么没有解析。
