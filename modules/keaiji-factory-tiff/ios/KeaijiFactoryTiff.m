#import "KeaijiFactoryTiff.h"

#import <UIKit/UIKit.h>

@implementation KeaijiFactoryTiff

RCT_EXPORT_MODULE();

+ (BOOL)requiresMainQueueSetup
{
  return NO;
}

/** PNG 标准 CRC-32(多项式 0xEDB88320,初值/终值 0xFFFFFFFF)。 */
static uint32_t KeaijiFactoryTiffPNGCRC32(const uint8_t *data, size_t length)
{
  static uint32_t table[256];
  static dispatch_once_t once;
  dispatch_once(&once, ^{
    for (uint32_t i = 0; i < 256; i++) {
      uint32_t c = i;
      for (int k = 0; k < 8; k++) {
        c = (c & 1) ? (0xEDB88320u ^ (c >> 1)) : (c >> 1);
      }
      table[i] = c;
    }
  });

  uint32_t crc = 0xFFFFFFFF;
  for (size_t i = 0; i < length; i++) {
    crc = table[(crc ^ data[i]) & 0xFF] ^ (crc >> 8);
  }
  return crc ^ 0xFFFFFFFF;
}

/**
 * 重写 PNG 元数据(pHYs chunk)中的 DPI 为 dpi,像素与编码均不动。
 * 600 DPI = 600/0.0254 ≈ 23622 pixels/meter。已存在 pHYs 时原位覆写,
 * 否则在 IDAT 之前插入新 chunk,符合 PNG 规范(pHYs 只能出现一次)。
 */
static NSData *KeaijiFactoryTiffSetPNGDpi(NSData *pngData, NSInteger dpi)
{
  if (!pngData || dpi <= 0) {
    return pngData;
  }

  const uint8_t *ptr = pngData.bytes;
  NSUInteger length = pngData.length;
  if (length < 33 || ptr[0] != 0x89 || ptr[1] != 0x50) {
    return pngData;
  }

  uint32_t ppm = (uint32_t)lround(dpi / 0.0254);
  uint8_t dpiData[9];
  dpiData[0] = (uint8_t)(ppm >> 24);
  dpiData[1] = (uint8_t)(ppm >> 16);
  dpiData[2] = (uint8_t)(ppm >> 8);
  dpiData[3] = (uint8_t)ppm;
  dpiData[4] = (uint8_t)(ppm >> 24);
  dpiData[5] = (uint8_t)(ppm >> 16);
  dpiData[6] = (uint8_t)(ppm >> 8);
  dpiData[7] = (uint8_t)ppm;
  dpiData[8] = 1; // unit: 米

  NSUInteger offset = 8;
  while (offset + 8 <= length) {
    uint32_t chunkLength = ((uint32_t)ptr[offset] << 24) | ((uint32_t)ptr[offset + 1] << 16) |
      ((uint32_t)ptr[offset + 2] << 8) | (uint32_t)ptr[offset + 3];
    BOOL isPhys = memcmp(ptr + offset + 4, "pHYs", 4) == 0;
    BOOL isIDAT = memcmp(ptr + offset + 4, "IDAT", 4) == 0;

    if (isPhys) {
      NSMutableData *updated = [pngData mutableCopy];
      [updated replaceBytesInRange:NSMakeRange(offset + 8, 9) withBytes:dpiData length:9];
      const uint8_t *updatedPtr = updated.bytes;
      uint32_t crc = KeaijiFactoryTiffPNGCRC32(updatedPtr + offset + 4, 4 + 9);
      uint8_t crcBuffer[4] = {
        (uint8_t)(crc >> 24), (uint8_t)(crc >> 16), (uint8_t)(crc >> 8), (uint8_t)crc,
      };
      // pHYs chunk: length(4) type(4) data(9) crc(4),crc 位于 offset+17..offset+20。
      [updated replaceBytesInRange:NSMakeRange(offset + 8 + 9, 4) withBytes:crcBuffer length:4];
      return updated;
    }

    if (isIDAT) {
      break;
    }

    offset += 12 + chunkLength;
  }

  // 未找到 IDAT:pHYs 必须插在 IDAT 前,此时无法安全插入,原样返回。
  if (offset > length) {
    return pngData;
  }

  // 未找到 pHYs:在 IDAT 起始处插入新 chunk。
  NSMutableData *result = [NSMutableData dataWithCapacity:length + 17];
  [result appendBytes:ptr length:offset];
  uint8_t header[8] = {0, 0, 0, 9, 'p', 'H', 'Y', 's'};
  [result appendBytes:header length:8];
  [result appendBytes:dpiData length:9];
  uint32_t crc = KeaijiFactoryTiffPNGCRC32((const uint8_t *)header + 4, 4 + 9);
  uint8_t crcBuffer[4] = {
    (uint8_t)(crc >> 24), (uint8_t)(crc >> 16), (uint8_t)(crc >> 8), (uint8_t)crc,
  };
  [result appendBytes:crcBuffer length:4];
  [result appendBytes:ptr + offset length:length - offset];
  return result;
}

static NSURL *KeaijiFactoryTiffURLFromString(NSString *value)
{
  if ([value hasPrefix:@"file://"]) {
    return [NSURL URLWithString:value];
  }
  return [NSURL fileURLWithPath:value];
}

static UIImage *KeaijiFactoryTiffLoadImage(NSString *uri)
{
  if (!uri || uri.length == 0) {
    return nil;
  }

  if ([uri hasPrefix:@"data:"]) {
    NSRange commaRange = [uri rangeOfString:@","];
    if (commaRange.location != NSNotFound) {
      NSString *base64 = [uri substringFromIndex:commaRange.location + 1];
      NSData *data = [[NSData alloc] initWithBase64EncodedString:base64 options:NSDataBase64DecodingIgnoreUnknownCharacters];
      return [UIImage imageWithData:data];
    }
    return nil;
  }

  return [UIImage imageWithContentsOfFile:KeaijiFactoryTiffURLFromString(uri).path];
}

RCT_REMAP_METHOD(composeFactoryPng,
                 composeFactoryPngWithInput:(NSDictionary *)input
                 resolver:(RCTPromiseResolveBlock)resolve
                 rejecter:(RCTPromiseRejectBlock)reject)
{
  dispatch_async(dispatch_get_global_queue(QOS_CLASS_USER_INITIATED, 0), ^{
    @try {
      NSString *designImageUri = input[@"designImageUri"];
      NSString *knifeImageUri = input[@"knifeImageUri"];
      NSString *outputUri = input[@"outputUri"];

      if (designImageUri.length == 0 || knifeImageUri.length == 0 || outputUri.length == 0) {
        reject(@"factory_composite_invalid_input", @"工厂图合成参数不完整。", nil);
        return;
      }

      UIImage *designImage = KeaijiFactoryTiffLoadImage(designImageUri);
      if (!designImage) {
        reject(@"factory_composite_decode_failed", @"设计图解码失败。", nil);
        return;
      }
      UIImage *knifeImage = KeaijiFactoryTiffLoadImage(knifeImageUri);
      if (!knifeImage) {
        reject(@"factory_composite_decode_failed", @"定位图解码失败。", nil);
        return;
      }

      NSInteger knifeWidth = (NSInteger)knifeImage.size.width;
      NSInteger knifeHeight = (NSInteger)knifeImage.size.height;
      // 目标尺寸:JS 侧上传的导出图按线稿像素渲染,但 iOS 的 view-shot 会把
      // width/height 当作"点"再乘设备像素密度,读出的设计图像素是线稿像素的
      // 密度倍。合成时必须按目标尺寸(线稿像素)把设计图缩小绘制到线稿区,
      // 否则 left/top 居中坐标变为负数被钳制为 0,内容反向放大错位。
      double targetWidth = [input[@"targetWidth"] doubleValue];
      double targetHeight = [input[@"targetHeight"] doubleValue];
      if (targetWidth <= 0) {
        targetWidth = designImage.size.width;
      }
      if (targetHeight <= 0) {
        targetHeight = designImage.size.height;
      }
      // 出血图(设计内容+出血位)水平垂直居中,不铺满,四周留白可接受。
      // 居中坐标以定位图(knife)为基准:design 相对 knife 居中,与最外层画布无关。
      CGFloat left = floor((knifeWidth - targetWidth) / 2.0);
      CGFloat top = floor((knifeHeight - targetHeight) / 2.0);
      if (left < 0) {
        left = 0;
      }
      if (top < 0) {
        top = 0;
      }

      // 最终画布:定位图(含居中设计)贴左上角(top:0/left:0),未覆盖区域(如底部)
      // 填充底色。缺省 = 定位图尺寸(未传或传 0/负时),仅传入正值才覆盖,
      // 不依赖 0 哨兵,避免 JS 误传 0 被静默当成"未传参"。
      double finalWidth = knifeWidth;
      double finalHeight = knifeHeight;
      NSNumber *finalWidthValue = input[@"finalCanvasWidth"];
      NSNumber *finalHeightValue = input[@"finalCanvasHeight"];
      if (finalWidthValue) {
        double value = [finalWidthValue doubleValue];
        if (value > 0) {
          finalWidth = value;
        }
      }
      if (finalHeightValue) {
        double value = [finalHeightValue doubleValue];
        if (value > 0) {
          finalHeight = value;
        }
      }
      UIColor *finalBgColor = nil;
      NSString *finalBgHex = input[@"finalCanvasBgColor"];
      if (finalBgHex.length == 7 && [finalBgHex characterAtIndex:0] == '#') {
        unsigned int rgb = 0;
        [[NSScanner scannerWithString:[finalBgHex substringFromIndex:1]] scanHexInt:&rgb];
        finalBgColor = [UIColor colorWithRed:((rgb >> 16) & 0xFF) / 255.0
                                       green:((rgb >> 8) & 0xFF) / 255.0
                                        blue:(rgb & 0xFF) / 255.0
                                       alpha:1.0];
      }

      UIGraphicsImageRendererFormat *format = [UIGraphicsImageRendererFormat defaultFormat];
      format.scale = 1;
      // 画布存在透明区域(定位图区域、画布超出部分),必须保持非不透明。
      format.opaque = NO;
      // 关闭宽色域(Display P3)扩展:默认 extended range 在绘制时会对底色分量做
      // sRGB↔P3 色彩管理往返,把 #221815(RGB 34,24,21)偏移成 #231715(35,23,21);
      // 使用标准 sRGB,UIColor 分量原样写入 PNG,保证底色精确。
      format.preferredRange = UIGraphicsImageRendererFormatRangeStandard;
      UIGraphicsImageRenderer *renderer = [[UIGraphicsImageRenderer alloc] initWithSize:CGSizeMake(finalWidth, finalHeight) format:format];
      UIImage *composite = [renderer imageWithActions:^(UIGraphicsImageRendererContext *context) {
        if (finalBgColor && finalHeight > knifeHeight) {
          // 底色只填充定位图下方的空白区(y ∈ [knifeHeight, finalHeight)),
          // 定位图所在区域保持透明,不整幅填充(否则定位图透明底会被染成底色)。
          [finalBgColor setFill];
          UIRectFill(CGRectMake(0, knifeHeight, finalWidth, finalHeight - knifeHeight));
        }
        // 设计图仍按 knife 居中(相对 knife 坐标),不随画布尺寸变化。
        [designImage drawInRect:CGRectMake(left, top, targetWidth, targetHeight)];
        // 定位图覆盖在最上层(透明底,只露出四个定位点),贴画布左上角。
        [knifeImage drawInRect:CGRectMake(0, 0, knifeImage.size.width, knifeImage.size.height)];
      }];

      NSData *pngData = UIImagePNGRepresentation(composite);
      // 印刷分辨率标记:像素不变,仅把 pHYs 元数据从默认 72 DPI 改为 600 DPI,
      // 方便工厂/印刷软件按 600 DPI 读取(600 DPI = 23622 pixels/meter)。
      pngData = KeaijiFactoryTiffSetPNGDpi(pngData, 600);
      NSURL *outputURL = KeaijiFactoryTiffURLFromString(outputUri);
      [[NSFileManager defaultManager] createDirectoryAtURL:outputURL.URLByDeletingLastPathComponent withIntermediateDirectories:YES attributes:nil error:nil];
      NSError *writeError = nil;
      if (![pngData writeToURL:outputURL options:NSDataWritingAtomic error:&writeError]) {
        reject(@"factory_composite_write_failed", writeError.localizedDescription ?: @"工厂图文件写入失败。", writeError);
        return;
      }

      resolve(@{
        @"uri": outputURL.absoluteString,
        @"width": @((NSInteger)finalWidth),
        @"height": @((NSInteger)finalHeight)
      });
    } @catch (NSException *exception) {
      reject(@"factory_composite_failed", exception.reason ?: @"工厂图合成失败。", nil);
    }
  });
}

@end
