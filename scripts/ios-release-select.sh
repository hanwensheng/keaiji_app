#!/bin/zsh
echo "===== 【Release生产真机包】列出物理iPhone ====="
echo ""

# 提取物理设备，只抓physical行
DEVICES_RAW=$(xcrun devicectl list devices 2>/dev/null | grep "physical")

# 解析：UDID|model|state
echo "$DEVICES_RAW" | while IFS= read -r line; do
    udid=$(echo "$line" | grep -oE '0000[0-9A-Fa-f]{4}-[0-9A-Fa-f]{16}')
    if [ -z "$udid" ]; then
        continue
    fi
    model=$(echo "$line" | grep -oE '\(iPhone[0-9,]+(,\d+)?\)' | head -1)
    state=$(echo "$line" | awk '{print $4, $5}')
    echo "$udid|$model|$state"
done > /tmp/keaiji_prod_devices.txt

if [ ! -s /tmp/keaiji_prod_devices.txt ]; then
    echo "❌ 未检测到物理iPhone，请检查USB、手机信任电脑、开启开发者模式"
    exit 1
fi

# 打印设备列表
idx=1
while IFS='|' read -r udid model state; do
    echo "$idx) $model | $state | $udid"
    idx=$((idx+1))
done < /tmp/keaiji_prod_devices.txt

echo ""
read "input?输入序号，或直接粘贴UDID: "

# 判断是序号还是UDID
if echo "$input" | grep -qE '^[0-9]+$'; then
    SELECT_UDID=$(sed -n "${input}p" /tmp/keaiji_prod_devices.txt | cut -d'|' -f1)
else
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
echo "🔨 编译 Release 真机包（内嵌JS，不需要metro）..."
xcodebuild -workspace app.xcworkspace -scheme app -configuration Release \
  -destination "id=$SELECT_UDID" build -derivedDataPath ./DerivedData

APP_PATH="./DerivedData/Build/Products/Release-iphoneos/app.app"
if [ ! -d "$APP_PATH" ]; then
    echo "❌ 编译产物不存在：$APP_PATH"
    exit 1
fi

echo "📦 安装Release包到真机..."
xcrun devicectl device install app --device "$SELECT_UDID" "$APP_PATH"

BUNDLE_ID=$(plutil -extract CFBundleIdentifier raw "$APP_PATH/Info.plist")
echo "🚀 启动App bundleId: $BUNDLE_ID"
xcrun devicectl device process launch --device "$SELECT_UDID" "$BUNDLE_ID"

echo ""
echo "✅ Release包已安装并启动！Release版本无需metro服务"
