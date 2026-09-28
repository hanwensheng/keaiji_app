#!/bin/zsh
echo "===== 列出所有物理真机 ====="
echo ""

# 用表格输出，grep物理设备
DEVICES_RAW=$(xcrun devicectl list devices 2>/dev/null | grep "physical")

# 解析每一行：提取UDID + Model + State
echo "$DEVICES_RAW" | while IFS= read -r line; do
    # 提取 UDID：格式 00008xxx-xxxxxxxxxxxxxxxx
    udid=$(echo "$line" | grep -oE '0000[0-9A-Fa-f]{4}-[0-9A-Fa-f]{16}')
    if [ -z "$udid" ]; then
        continue
    fi
    # 提取 Model（括号里的内容）
    model=$(echo "$line" | grep -oE '\(iPhone[0-9,]+(,\d+)?\)' | head -1)
    # 提取 State
    state=$(echo "$line" | awk '{print $4, $5}')
    echo "$udid|$model|$state"
done > /tmp/keaiji_devices.txt

# 检查有没有设备
if [ ! -s /tmp/keaiji_devices.txt ]; then
    echo "❌ 没有检测到物理真机"
    exit 1
fi

# 展示列表
idx=1
while IFS='|' read -r udid model state; do
    echo "$idx) $model | $state | $udid"
    idx=$((idx+1))
done < /tmp/keaiji_devices.txt

echo ""
read "input?输入序号或直接输入UDID: "

# 判断输入是序号还是UDID
if echo "$input" | grep -qE '^[0-9]+$'; then
    # 是序号，取对应行
    SELECT_UDID=$(sed -n "${input}p" /tmp/keaiji_devices.txt | cut -d'|' -f1)
else
    # 是直接输入的UDID
    SELECT_UDID="$input"
fi

if [ -z "$SELECT_UDID" ]; then
    echo "❌ 无效输入"
    exit 1
fi
echo "✅ 选中设备UDID: $SELECT_UDID"
echo ""

cd ios
rm -rf ./DerivedData
echo "🔨 开始编译Debug真机包..."
xcodebuild -workspace app.xcworkspace -scheme app -configuration Debug \
  -destination "id=$SELECT_UDID" build -derivedDataPath ./DerivedData

APP_PATH="./DerivedData/Build/Products/Debug-iphoneos/app.app"
if [ ! -d "$APP_PATH" ]; then
    echo "❌ 编译产物不存在：$APP_PATH"
    exit 1
fi

echo "📦 安装App到真机..."
xcrun devicectl device install app --device "$SELECT_UDID" "$APP_PATH"

BUNDLE_ID=$(plutil -extract CFBundleIdentifier raw "$APP_PATH/Info.plist")
echo "🚀 启动App (bundleId: $BUNDLE_ID)"
xcrun devicectl device process launch --device "$SELECT_UDID" "$BUNDLE_ID"
echo ""
echo "✅ 完成！新开终端执行 npm run metro 开启JS服务"
