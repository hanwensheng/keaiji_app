# Python 工具

此目录存放独立于 Expo 运行链路的开发工具。当前提供思源黑体子集裁剪与静态字重拆分脚本，不会自动将生成产物接入 App。

## 目录

```text
py-scripts/
  fonts/
    source/       原始字体文件
    charset/      UTF-8 字符集文本
    output/       本地生成的子集字体（Git 忽略）
  tools/          可复用的 Python 工具入口
  requirements.txt
```

默认资源：

- 源字体：`fonts/source/SourceHanSansSC-VF.otf`
- 字符集：`fonts/charset/gb2312.txt`
- 输出：`fonts/output/SourceHanSansSC-GB2312-VF.otf`

`gb2312.txt` 按 UTF-8 读取；换行仅用于排版，不会进入子集。需要保留空格时，请在字符集文本中直接写入空格。

## 思源黑体静态字重包

`fonts/source/SourceHanSansSC-VF.otf` 是已下载的思源黑体可变字体源。执行下列命令会从同一个源文件生成可分别上传到后端的 GB2312 子集，应用不再依赖 iOS/Android 对远程 VF 轴的实现：

```bash
python py-scripts/tools/build_source_han_static_subsets.py
```

生成文件与前端字重映射：

- `SourceHanSansSC-GB2312-ExtraLight.otf`：超细，`wght=250`
- `SourceHanSansSC-GB2312-Light.otf`：细，`wght=300`
- `SourceHanSansSC-GB2312-Normal.otf`：正常，`wght=350`
- `SourceHanSansSC-GB2312-Regular.otf`：常规，`wght=400`
- `SourceHanSansSC-GB2312-Medium.otf`：中等，`wght=500`
- `SourceHanSansSC-GB2312-Bold.otf`：加粗，`wght=700`
- `SourceHanSansSC-GB2312-Heavy.otf`：特粗，`wght=900`

后端将七条记录的 `fontName` 或 `fontFullName` 分别命名为包含“思源黑体”及上述中英文粗细名的名称。前端会将它们折叠为一个“思源黑体”选项；其他字体即使接口返回 `isSupportModify=1`，仍固定为单个字体文件和默认字重。

## 首次执行

从仓库根目录执行：

```bash
python3 -m venv py-scripts/.venv
source py-scripts/.venv/bin/activate
python -m pip install -r py-scripts/requirements.txt
python py-scripts/tools/subset_font.py
```

脚本支持 TTF 与 OTF。它使用 `fontTools.subset` 保留字体命名表与全部布局特性；源字体是可变字体时，额外校验产物仍含 `fvar` 表。生成后会自动校验输出可重新打开、所需字符完整且文件体积小于原字体。校验失败时不会覆盖已有输出文件。

## 自定义输入输出

```bash
python py-scripts/tools/subset_font.py \
  --source /absolute/path/to/source.ttf \
  --charset /absolute/path/to/characters.txt \
  --output /absolute/path/to/subset.ttf
```

可变字体可用 `--weight` 在裁剪前冻结 `wght` 轴，得到静态字体：

```bash
python py-scripts/tools/subset_font.py --weight 700 \
  --output py-scripts/fonts/output/SourceHanSansSC-GB2312-Bold.otf
```

默认情况下，源字体缺少任一目标字符会失败，避免生成缺字字体。对于仅用于标题等允许缺字的字体，明确使用 `--allow-missing`，并在输出文件名中标注 `-partial`：

```bash
python py-scripts/tools/subset_font.py \
  --source /absolute/path/to/source.ttf \
  --output /absolute/path/to/subset-partial.ttf \
  --allow-missing
```

## 常见问题

- `No module named 'fontTools'`：先激活 `py-scripts/.venv`，再执行依赖安装命令。
- `character list must be UTF-8`：将字符集文件转为 UTF-8 编码后重试。
- `subset font is missing ... requested character(s)`：源字体不含该字符；从字符集移除它，或改用覆盖该字符的字体。
- `subset font is not smaller`：字符集范围过大，子集不会带来体积收益；缩小字符集后重新生成。
- `subset font is missing ... requested character(s)`：默认严格模式发现源字体缺字；若该字体仅用于有限标题文本，可改用覆盖字符的清单，或明确传入 `--allow-missing` 生成标记为 partial 的产物。
