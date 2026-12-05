# LifeLens 留学生租房助手

LifeLens 帮助在新加坡找房的留学生比较房源、读懂中介的话，并在看房和签约前核实容易漏掉的细节。[打开手机网页版](https://lifelens-production-461782f6.up.railway.app/)

## 体验核心流程

| 入口 | 可以试什么 | 可以看到什么 |
| --- | --- | --- |
| 搜索 | 搜「NUS 附近的单间」，再点「追问 Lulu」问哪些房间包水电 | 候选挂牌、月租和来源链接，以及本轮房源能核实的信息 |
| 助手 → 沟通分析 | 输入「中介说，要先付 S$300 才能看房」，也可以上传聊天截图 | 对方的原话、需要核实的付款要求和可以继续追问的问题 |
| 助手 → 合同鉴别 | 上传租约 PDF、合同照片，或粘贴一条维修条款 | 签约前值得关注的风险、对应原文和建议问法 |
| 助手 → 看房辅助 | 输入「房东说只住女生、维修超 S$200 由房东付」 | 可勾选的现场清单，包括实际同住人、报修时限等提醒 |

知乎回答和租房知识库为搜索、租约核对提供经验参考。结果保留原文或来源入口，便于读者自行核实。上述演示流程可直接体验。知乎账号登录需单独配置 OAuth。

## 代码结构

| 路径 | 职责 |
| --- | --- |
| [frontend/src](frontend/src) | React、TypeScript 和 Vite。页面、追问对话、看房清单、浏览器端图片识别及 PDF 读取 |
| [backend](backend) | FastAPI 路由、房源搜索、模型调用及回答依据核对。可从 [main.py](backend/main.py) 查看入口 |
| [knowledge](knowledge) | 新加坡租房资料及检索逻辑，记录来源、适用场景和后续核实方式 |
| [frontend/tests](frontend/tests)、[backend/tests](backend/tests)、[knowledge/tests](knowledge/tests) | 覆盖交互状态、请求和响应、证据引用及资料检索的回归测试 |
| [Dockerfile](Dockerfile)、[server.py](server.py)、[railway.toml](railway.toml) | 从源码构建网页、同域提供静态资源和 API，并通过 `/health` 检查服务状态 |

## 本地运行

建议使用 Node.js 24、npm 和 Python 3.12。在仓库根目录执行以下命令。Windows 可以用 `py -3.12` 替换 `python3`。

```sh
npm ci --prefix frontend
npm --prefix frontend run build
python3 start_lifelens.py
```

启动器会创建本地 Python 环境、安装后端依赖，并打开完整 App。需要实测线上 AI 和知乎接口时，复制 `backend/.env.example` 为 `backend/.env`，在启动前填入对应凭证。DeepSeek 使用 `DEEPSEEK_API_KEY`，知乎资料检索和 PDF 解析使用 `ZHIHU_ACCESS_SECRET`。生产部署通过平台服务端环境变量传入这些值。更多接口和 OAuth 配置见[后端说明](backend/README.md)。

## 运行检查

在仓库根目录执行。Python 命令使用已安装后端依赖的环境。

```sh
npm --prefix frontend test
npm --prefix frontend run build
python -m pytest -q backend/tests knowledge/tests
```

前端构建会执行 TypeScript 检查。容器部署先按 npm 锁文件构建前端，再把网页和 Python 后端装入同一个镜像。浏览器使用相对路径访问 `/api`，密钥只由后端读取。生成的网页、依赖目录和本地缓存均在构建或运行时创建。

分支分工、代码审查和合并流程见[团队协作规则](AGENTS.md)。测试场景和验收分工见[用户研究与测试任务单](docs/user-research-testing.md)。
