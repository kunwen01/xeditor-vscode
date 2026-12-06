# xeditor 使用文档

> ### 两个核心亮点
>
> **1. 直接用本地 Python 运行文档里的代码**
> 在 VS Code / Open VSX 中打开混合文档，Python 代码块交给本机 Python 解释器执行，运行结果直接显示在块内。
>
> **2. 各种文档与脚本混编，编辑与预览同屏**
> Markdown、HTML、SVG、CSV、原文、流程图（Mermaid / PlantUML / Graphviz / D2 / Diagrams）与服务端脚本（Bash / PowerShell / CMD / Node.js）写在同一个文件里，左侧源码、右侧实时预览，插图、表格、脚本运行都在这一个页面完成。

VS Code / Open VSX 扩展标识：`kunwen01.xeditor`

在一个页面里同时编写 **Markdown**、`Python`、`HTML`、`SVG`、`CSV`、原文和 shell 脚本，并在浏览器中直接预览、编辑、运行；也可以切换到「脚本」工作区，像 IDE 一样打开本地项目文件、运行脚本和使用终端。

- 当前版本：`v0.1.44`（顶栏版本标识可确认页面是否为最新）
- 运行形态：纯静态页面 `index.html` + 可选的本地服务 `server.py`
- 浏览器：Chrome / Edge 等现代浏览器（推荐 Chrome / Edge，以使用文件读写与 File System Access）

---

## 1. 快速开始

### 1.1 启动本地服务（推荐）

```powershell
cd d:\xeditor
python server.py
```

默认会自动打开浏览器，地址为：

```text
http://127.0.0.1:8000/
```

可选参数：

```powershell
python server.py --port 8001          # 指定端口
python server.py --host 0.0.0.0       # 指定监听地址（默认仅本机 127.0.0.1）
python server.py --no-browser         # 不自动打开浏览器
```

### 1.2 仅打开页面（无本地能力）

直接双击 `index.html` 或用静态服务器打开也能编辑和预览文档，但以下功能不可用：

- 项目文件列表（左侧）
- 服务端 Python / 本地 Python
- 脚本运行、终端
- 服务端文件的打开与保存

### 1.3 本地服务能带来什么

- 状态栏可切换 **服务端 Python** 和 **本地 Python**（Pyodide 不需要服务）
- 左侧「项目文件」浏览本地目录，点击即可打开文档、脚本或 Office 文件
- 文档与脚本可以保存回本地文件（通过服务端写回）
- 脚本工作区可直接运行 `.py`、`.js`、`.ps1`、`.sh`、`.cmd` 等文件
- 内置终端支持 CMD / PowerShell / PowerShell 7 / Bash

---

## 2. 目录结构

```text
xeditor/
├─ index.html      编辑器页面（界面、解析、渲染、执行逻辑）
├─ server.py       静态文件服务 + 本地 Python / 脚本 / 文件 / 终端接口
├─ runtimes.json   脚本运行时配置（bash / powershell / pwsh / cmd / node）
├─ logo.png        顶栏品牌图
├─ mix.md.png      页面图标
├─ README.md       使用文档
└─ vendor/
   ├─ mammoth.browser.min.js   Word（.docx）解析
   └─ xlsx.full.min.js         Excel（.xlsx / .xls）解析
```

---

## 3. 界面总览

| 区域 | 说明 |
| --- | --- |
| 顶栏 | 品牌与版本号、工作区切换「文档 / 脚本」；文档工作区显示「编辑 / 预览」、插入块、打开、保存、另存为、运行全部 Python；脚本工作区显示「终端」 |
| 左侧项目文件 | 浏览本地目录；可拖动调整宽度、收起；右键可新建 / 刷新 / 删除 |
| 文档工作区 | 左侧源码编辑区，右侧预览区；每块可独立切换「预览 / 编辑」 |
| 脚本工作区 | 脚本编辑器 + 输出区 + 运行按钮，底部可打开终端 |
| 状态栏 | 行列位置、字符与块数量、保存提示、运行时、主题、语言、Python 路径、项目目录、重启 Python 会话、Python 状态 |

### 工作区

- **文档**：混排文档的编辑、预览与运行
- **脚本**：打开项目中的脚本文件，编辑、保存、运行，并使用终端

切换状态会记住，下次打开自动恢复。打开脚本文件时会自动切到「脚本」工作区；打开 `.md` / `.html` / Office 文件时会自动切到「文档」工作区。

### 视图模式（仅文档工作区）

| 模式 | 布局 | 适用场景 |
| --- | --- | --- |
| 编辑 | 仅源码 | 大量修改文本与块结构 |
| 预览 | 仅预览 | 阅读、运行、块内编辑与删除 |

默认进入 **预览**；上次使用的模式会被记住，`split` 等旧值会自动纠正为 `preview`。

---

## 4. 文档工作区

### 4.1 支持的内容块

| 围栏语言 | 说明 |
| --- | --- |
| `python` | 可执行的 Python 代码块 |
| `html` | 在沙箱 iframe 中渲染的网页片段 |
| `svg` | 在白底画布中按容器宽度缩放渲染 |
| `csv` | 自动解析为表格，支持逗号、制表符与引号 |
| `markdown` | 显式声明的 Markdown 块 |
| `mermaid` | Mermaid 流程图（本地渲染，失败时可改在线渲染） |
| `plantuml` | PlantUML 图（点击「在线渲染」） |
| `graphviz`（别名 `dot`、`gv`） | Graphviz DOT 图（本地渲染） |
| `d2` | D2 流程图（点击「在线渲染」） |
| `diagrams` | Python `diagrams` 库生成的架构图（本地 Python 执行） |
| `raw`（别名 `text` / `plain`） | 原样显示，不解析 Markdown 与 HTML |
| `bash` / `sh` / `powershell` / `ps1` / `pwsh` / `cmd` / `bat` / `node` / `js` | 服务端脚本块 |

围栏之外的正文按标准 Markdown 渲染，支持标题、列表、表格、引用、链接、图片、行内代码、加粗与斜体。

### 4.2 打开文件

点击顶栏「打开」：

- 支持 `.md`、`.markdown`、`.mixed`、`.mmd`、`.txt`、`.html` / `.htm`
- 支持 `.docx`、`.xlsx`、`.xls`（打开为只读 Office 预览）
- 支持 `.py`、`.pyw`、`.js`、`.mjs`、`.cjs`、`.sh`、`.bash`、`.ps1`、`.cmd`、`.bat`（打开到脚本工作区）
- `.doc`、`.ppt`、`.pptx` 暂不支持

浏览器不支持文件选择 API 时会回退到普通文件选择框。

首次打开页面显示的是内置示例文档。编辑区标题旁的文档标签可在「默认示例」和已打开文件之间切换。

### 4.3 插入块

点击顶栏「插入块」，菜单分为三组：

- **插入文档**（一级直接展示）：Python 代码块、HTML 片段、SVG 图表、CSV 表格、Markdown 块、原文块、行内原文标签
- **插入服务端脚本**（悬浮二级菜单）：由 `INSERT_SCRIPT_LANGUAGES` 配置的 Bash、PowerShell、CMD、Node.js 等脚本
- **插入流程图**（悬浮二级菜单）：Mermaid、PlantUML、Graphviz、D2、Diagrams 流程图

- **预览模式**：无论光标位置，固定追加到文档末尾，并滚动到底部
- **编辑模式**：在当前光标位置插入；有选区时替换选区
- 插入内容会自动补前后换行，插入后光标停在围栏内部

### 4.4 块操作

预览模式下，每个围栏块卡片右上角提供操作按钮：

| 块类型 | 复制 | 运行 | 编辑 | 删除 |
| --- | --- | --- | --- | --- |
| Python | 支持 | 支持 | 代码区直接编辑 | 支持 |
| 服务端脚本 | 支持 | 运行环境可用时支持 | 代码区直接编辑 | 支持 |
| HTML / SVG / CSV / Markdown 围栏 | 支持 | — | 「编辑」按钮 | 支持 |
| Mermaid / Graphviz 围栏 | 支持 | — | 「编辑」按钮 | 支持 |
| PlantUML / D2 / Diagrams 围栏 | 支持 | — | 「编辑」按钮 | 支持 |
| 原文块 `raw` | 支持 | — | — | 支持 |
| 普通 Markdown 文本 | — | — | 预览中内联编辑 | — |

说明：

- 删除按钮只在预览模式显示，第一次点击变为「确认删除」，3 秒内再次点击才会删除
- Python / 脚本代码区在语法高亮状态下可直接编辑，输入即写回源码
- HTML / SVG / CSV / Markdown 与各类流程图通过卡片上的「编辑」按钮切换预览与编辑
- 块内修改会立即写回源码，无需切换整体模式
- 原文块不支持块内编辑，请在源码中修改

### 4.5 右键围栏与行内原文标签

在源码中选中内容后点击鼠标右键，可直接选择围栏语言包裹选区：

- 纯围栏、Python、HTML、SVG、CSV、Markdown、原文
- Mermaid / PlantUML / Graphviz / D2 / Diagrams 流程图
- Bash / PowerShell / CMD / Node
- 菜单底部提供「行内原文标签」

行内原文标签用 `<raw>...</raw>` 包裹内容，内部符号不被解析：

```markdown
| 变量 | 示例值 |
| --- | --- |
| AMQP_LOG_URL | <raw>amqp://username:password@host:5672/%2F|example-vhost|</raw> |
```

- 表格单元格中的 `|` 不会被当作列分隔符
- `*`、`_`、`#`、`>`、`<` 等符号保持原样
- 编辑 / 预览模式均可插入；预览模式按进入预览前的源码光标或选区定位，不会追加到文档末尾
- 预览中选中渲染后的文字右键，同样可以添加行内原文标签
- Python / 服务端脚本块内不提供该选项
- 没有选中内容时显示浏览器原生右键菜单，不影响复制粘贴

### 4.6 运行 Python

- 点击块内「运行」执行当前块，输出显示在块下方
- 「运行全部 Python」按文档顺序依次执行所有 Python 块；编辑模式下会先切换到预览
- 多个 Python 块共享同一个运行时命名空间，变量可以延续
- 单次执行超时约 120 秒
- 不支持 `input()` 交互，请把参数写死在代码里
- 运行中的按钮显示「运行中…」，完成后恢复

### 4.7 HTML 文件

打开 `.html` / `.htm` 时：

- 源码按 HTML 高亮
- 预览区用沙箱 iframe 整页渲染，样式和脚本与编辑器隔离
- 片段式 HTML（不含 `<html>` 或 `<!DOCTYPE>`）会自动补一层白底文档再渲染
- 支持编辑 / 预览切换，保存时写回原文件

### 4.8 保存与同步

`Ctrl+S` 或「保存」按钮：

1. 如果文件来自左侧项目文件（服务端路径），直接写回服务端原路径
2. 如果通过文件选择器打开（浏览器支持 File System Access），写回原文件
3. 默认示例或无法写回时，执行「另存为」

「另存为」：

- 支持 File System Access 的浏览器会弹出保存对话框，可选 Markdown 或 HTML 类型
- 不支持的浏览器会直接下载文件（默认名 `note.mix.md`）

### 4.9 流程图

支持 `mermaid`、`plantuml`、`graphviz`（别名 `dot` / `gv`）、`d2`、`diagrams` 五种围栏，预览卡片会自动渲染图形，并提供「复制」「编辑」按钮；编辑源码后会立即写回文档并重新渲染。

| 类型 | 渲染方式 |
| --- | --- |
| Mermaid | 优先使用扩展内置的 `media/vendor/mermaid.min.js` 本地渲染，缺失时回退到 CDN |
| Graphviz | 优先使用扩展内置的 `media/vendor/viz-global.js`（Graphviz WASM）本地渲染，缺失时回退到 CDN |
| PlantUML | 点击卡片上的「在线渲染」，通过公共 Kroki 服务（kroki.io）生成 SVG |
| D2 | 点击卡片上的「在线渲染」，通过公共 Kroki 服务（kroki.io）生成 SVG |
| Diagrams | 用 VS Code 中配置的本地 Python 执行 `diagrams` 代码并回传图片；需要该环境已安装 `diagrams` 与 Graphviz（`dot`） |

说明：

- 「在线渲染」只有手动点击才会执行，会把当前块的源码发送到 `https://kroki.io`；离线或涉密内容请不要点击。
- Diagrams 使用 `xeditor.pythonPath` 指定的解释器（留空时自动查找 python / python3 / py），代码建议使用 `with Diagram("名称", show=False):`。
- 本地渲染失败时，卡片会显示失败原因，并提供「在线渲染」作为兜底（Diagrams 除外）。

---

## 5. 脚本工作区

### 5.1 项目文件

左侧「项目文件」列出当前项目目录下的文件与子目录：

- 点击目录展开 / 收起，点击文件打开
- 文件按类型分流：`.md` / `.html` 打开到文档工作区，Office 文件打开预览，其余脚本打开到脚本工作区
- 右键菜单：新建文件、刷新、删除
- 顶部可拖动调整宽度，可收起为「项目文件」按钮；宽度与折叠状态会记住

项目文件依赖本地服务，服务不可用时面板会提示。

### 5.2 打开与保存

- 从项目文件打开脚本时，会记录服务端路径
- 从「打开」按钮选择脚本时，会记录浏览器文件句柄
- `Ctrl+S` 或「保存」：
  - 有服务端路径：写回原文件
  - 有文件句柄：写回原文件
  - 都没有：下载文件

### 5.3 运行

点击右下角「运行」或按 `Ctrl+Enter`：

- `.py`：本地服务可用时用服务端 Python 执行；否则回退到 Pyodide
- 其他脚本：通过服务端 `/api/script/run` 执行，运行环境由 `runtimes.json` 决定
- 输出显示在编辑器下方的输出区，包含耗时；未配置运行环境时按钮置灰

说明：脚本工作区运行 `.py` 固定使用服务端 Python（服务可用时），不受状态栏「运行时」选择影响；文档中的 Python 块才遵循运行时选择。

### 5.4 新建文件

右键目录 →「新建文件」，输入文件名（如 `demo.py`、`demo.js`）：

- 不支持路径分隔符，只能建在当前目录
- 自动写入对应语言模板（Python / Node / Bash / PowerShell / CMD），其他类型为空文件
- 创建后脚本文件会自动打开

### 5.5 支持的语言

`runtimes.json` 默认配置：

| 语言键 | 别名 | 命令 |
| --- | --- | --- |
| `bash` | `sh`、`shell` | `bash -c {code}` |
| `powershell` | `ps1`、`ps` | `powershell ... -File {tmpfile}` |
| `pwsh` | `pwsh` | `pwsh ... -File {tmpfile}` |
| `cmd` | `bat` | `cmd /D /Q /C {tmpfile}` |
| `node` | `js`、`javascript` | `node {tmpfile}` |

命令不存在时，该语言在界面中显示为不可用，并给出原因。

---

## 6. 终端

在「脚本」工作区点击顶栏「终端」打开。

- Shell：CMD、PowerShell、PowerShell 7、Bash（选择会记住）
- 输入命令后 `Enter` 执行，`↑` / `↓` 翻阅历史命令
- 输入 `clear` 或 `cls` 清屏
- 工作目录显示在终端标题旁，命令之间会保持目录（使用 `cd` 后下一条命令仍在新目录）
- 单条命令超时 120 秒，输出超过 300KB 会截断
- 终端依赖本地服务，未启动时执行命令会提示先运行 `server.py`

终端的工作目录以当前项目根目录为起点。

---

## 7. 项目根目录

状态栏「项目：…」按钮用于选择项目根目录：

- 默认使用 `server.py` 所在目录
- 运行 Python 时以该目录作为工作目录，并把它加入 `sys.path`
- 脚本运行、终端命令也以该目录为工作目录
- 目录选择弹窗支持浏览磁盘、输入路径、返回上级
- 可选择「服务默认」恢复为服务所在目录

不同的项目根目录会使用独立的 Python 进程，切换后互不影响。

---

## 8. Python 运行时

状态栏「运行时」提供三种选择：

| 运行时 | 依赖 | 说明 |
| --- | --- | --- |
| Pyodide | 网络 | 浏览器内运行，首次使用需从 CDN 下载运行时（jsDelivr，v0.26.4） |
| 服务端 Python | 本地服务 | 使用启动 `server.py` 的 Python 解释器 |
| 本地 Python | 本地服务 | 使用指定的 `python.exe`，可复用该环境已安装的包 |

说明：

- 「服务端 Python」和「本地 Python」在未检测到本地服务时置灰，并显示「需服务」
- 切换到「本地 Python」时，如果还没填写解释器路径，会弹出配置框
- 配置框会调用 `/api/python/check` 检测路径是否可用，并显示检测结果
- 状态栏会显示当前解释器路径，鼠标悬停可查看版本
- 「本地 Python」路径会记住，下次打开自动检测；不可用时回退到 Pyodide
- 「重启 Python 会话」会结束当前项目目录下的 Python 进程，清空已导入模块缓存和全局变量
- 修改依赖文件或模块后如果结果没变化，重启 Python 会话并刷新页面即可

通用限制：

- 单次执行超时约 120 秒
- 服务端 / 本地 Python 不支持 `input()`；Pyodide 同样不支持标准输入交互
- 工作目录为当前项目根目录
- 标准输出与标准错误都会显示在块下方或脚本输出区

---

## 9. Office 文件预览

支持只读查看 `.docx`、`.xlsx`、`.xls`：

- 从左侧项目文件点击，或通过「打开」选择
- Word：保留标题、段落、表格和图片
- Excel：按工作表分节显示表格，可横向、纵向滚动
- 使用内置解析库（mammoth / SheetJS），不需要安装 Office 或 LibreOffice
- 只读预览，不支持编辑
- `.doc`、`.ppt`、`.pptx` 暂不支持

---

## 10. 个性化

- **主题**：状态栏「主题」切换深色 / 浅色
- **语言**：状态栏「语言」切换中文 / English
- 以下状态会保存在浏览器 `localStorage`：
  - 工作区（文档 / 脚本）
  - 视图模式（编辑 / 预览）
  - Python 运行时与本地解释器路径
  - 项目根目录
  - 主题、语言
  - 项目文件面板宽度、折叠状态、终端 Shell

---

## 11. 快捷键

| 操作 | 快捷键 / 方式 |
| --- | --- |
| 保存 | `Ctrl+S`（脚本工作区保存脚本，文档工作区保存文档） |
| 运行 | `Ctrl+Enter`（文档：运行全部 Python；脚本：运行当前脚本） |
| 缩进 / 反缩进 | `Tab` / `Shift+Tab` |
| 关闭菜单 / 弹窗 | `Esc` |
| 围栏选中内容 | 选中后鼠标右键 |
| 终端历史 | `↑` / `↓` |
| 执行终端命令 | `Enter` |

---

## 12. 服务端接口

`server.py` 默认监听 `127.0.0.1:8000`，POST 接口会校验同源 `Origin`。

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/api/python/info` | 服务端 Python 信息（路径、版本、实现） |
| GET | `/api/scripts` | 已配置脚本运行时及可用状态 |
| GET | `/api/fs/list?path=` | 列出目录（为空时在 Windows 下列出盘符，最多 2000 项） |
| GET | `/api/fs/read?path=` | 读取文本文件（最大 4MB，自动识别 UTF-8 / GBK，二进制拒绝） |
| GET | `/api/fs/raw?path=` | 读取二进制文件（Office 预览等） |
| POST | `/api/python/check` | 检测指定 `python.exe` 是否可用 |
| POST | `/api/python/run` | 执行 Python 代码或脚本文件 |
| POST | `/api/python/reset` | 结束当前项目目录的 Python 会话 |
| POST | `/api/script/run` | 按 `runtimes.json` 执行脚本 |
| POST | `/api/fs/write` | 写入文本文件（UTF-8） |
| POST | `/api/fs/delete` | 删除文件或目录（禁止删除服务目录和磁盘根目录） |
| POST | `/api/terminal/exec` | 执行终端命令并返回输出与当前目录 |

Python 执行采用常驻子进程：同一解释器 + 同一项目目录共享一个进程和命名空间，多次运行变量可以延续。

---

## 13. runtimes.json

脚本运行时配置文件位于 `xeditor/runtimes.json`，服务端按文件修改时间自动重新加载，改完无需重启服务。

结构（顶层直接是语言键，也兼容用 `runners` 包一层）：

```json
{
  "ruby": {
    "label": "Ruby",
    "aliases": ["rb"],
    "command": ["ruby", "{tmpfile}"],
    "extension": ".rb",
    "timeout": 120
  }
}
```

| 字段 | 说明 |
| --- | --- |
| `label` | 显示名称 |
| `aliases` | 围栏语言 / 文件后缀别名 |
| `command` | 命令数组，支持 `{tmpfile}`、`{code}` |
| `file_command` | 直接执行已存在文件时的命令，支持 `{file}` |
| `extension` | 临时文件扩展名 |
| `bom` | 是否写入 UTF-8 BOM |
| `prefix` | 写入临时文件前的固定内容（如编码设置） |
| `stdin` | 为 `true` 时通过标准输入传入代码 |
| `timeout` | 超时秒数，默认 120 |
| `cwd` | 默认工作目录（项目根目录优先） |

- `{tmpfile}`：代码写入临时文件，替换为文件路径
- `{code}`：把代码作为一个参数传入
- 命令不存在时，该语言显示为不可用
- 脚本实际运行目录为当前项目根目录

「插入块」菜单中的脚本示例由 `index.html` 顶部的 `INSERT_SCRIPT_LANGUAGES` 控制：

```js
const INSERT_SCRIPT_LANGUAGES = [
  { lang: 'bash', label: 'Bash', example: 'echo "Hello Bash"' },
  { lang: 'node', label: 'Node.js', example: 'console.log("Hello Node");' }
];
```

该配置只影响插入菜单；能否执行仍由 `runtimes.json` 决定。

---

## 14. 常见问题

### 页面不是最新版

- 查看顶栏版本号，应为 `v0.1.44`
- 使用 `Ctrl+F5` 强制刷新
- 通过 `server.py` 打开时，HTML 页面已设置 `no-store`，一般无需担心缓存

### 提示「未检测到本地服务」

- 确认已在 `xeditor` 目录运行 `python server.py`
- 确认浏览器地址和端口与服务一致（默认 `http://127.0.0.1:8000/`）
- 如果用了 `--host 0.0.0.0` 或反向代理，确保页面与接口同源

### 端口被占用

```powershell
python server.py --port 8001
```

然后用 `http://127.0.0.1:8001/` 打开页面。

### Pyodide 加载失败

- Pyodide 首次执行需要联网从 jsDelivr 下载运行时
- 网络受限时可改用「服务端 Python」（需本地服务）

### 本地 Python 不可用

- 需要先启动 `server.py`
- 填写完整的 `python.exe` 路径，检测超时约 15 秒
- 路径包含空格无需额外引号

### Python 修改不生效

- 模块存在进程内缓存，点击状态栏「重启 Python 会话」
- 仍不生效时刷新页面

### `input()` 报错

本地运行模式不支持标准输入交互，请把参数写死在代码里或改用环境变量。

### 脚本块 / 脚本文件「运行」不可用

- 检查 `runtimes.json` 是否配置该语言
- 检查命令是否在 `PATH` 中，或在配置中使用绝对路径
- PowerShell 7（`pwsh`）、Bash 未安装时会显示不可用，可改用已安装的 Shell

### 流程图不显示或提示需要在线渲染

- Mermaid / Graphviz 内置渲染库缺失时会回退到 CDN，离线环境需保留 `media/vendor` 下的 `mermaid.min.js`、`viz-global.js`
- PlantUML / D2 需要在卡片上点击「在线渲染」，且本机可访问 `https://kroki.io`
- Diagrams 需要当前 Python 已 `pip install diagrams`，且 `dot` 命令可用；可在设置中检查 `xeditor.pythonPath`
- 在线渲染只发送当前块的源码，不会上传整份文档

### 保存变成了下载

- 浏览器不支持 File System Access API（如 Firefox / Safari），会以下载方式导出
- 通过左侧项目文件打开、且本地服务可用时，保存会直接写回原文件

### 文件树为空或读取失败

- 点击状态栏「项目：…」选择正确的项目目录
- 确认本地服务已启动
- 目录项最多显示 2000 个，超大目录请先选择子目录

### 打开大文件失败

- 文本文件超过 4MB 时不能作为文本打开
- 二进制文件会被拒绝，请使用 Office 预览或改用其他工具

### 终端命令找不到

- CMD / PowerShell 在 Windows 上默认可用
- PowerShell 7 需要安装 `pwsh`，Bash 需要可用的 bash 环境
- 命令输出为空时会显示提示，非零退出码会以错误样式显示

### 从 file:// 打开页面

可以使用文档编辑与 Pyodide，但项目文件、终端、本地 Python、服务端保存均不可用。需要这些能力请通过 `server.py` 访问。

---

## 15. 安全说明

- `server.py` 默认只监听 `127.0.0.1`，不要直接暴露到公网
- 本地服务可以读取、写入、删除当前用户有权限的任意路径，并能执行命令
- 只打开和运行可信来源的文档与脚本
- 不要在不了解代码内容时点击「运行全部 Python」或运行未知脚本
- 所有代码都在本机执行，编辑器不会把内容上传到远端服务（Pyodide 运行时从 CDN 加载）
