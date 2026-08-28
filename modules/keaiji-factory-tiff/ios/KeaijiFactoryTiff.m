#import "KeaijiFactoryTiff.h"

#import <UIKit/UIKit.h>

@implementation KeaijiFactoryTiff

RCT_EXPORT_MODULE();

+ (BOOL)requiresMainQueueSetup
{
  return NO;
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
      CGFloat left = floor((knifeWidth - targetWidth) / 2.0);
      CGFloat top = floor((knifeHeight - targetHeight) / 2.0);
      if (left < 0) {
        left = 0;
      }
      if (top < 0) {
        top = 0;
      }

      UIGraphicsImageRendererFormat *format = [UIGraphicsImageRendererFormat defaultFormat];
      format.scale = 1;
      format.opaque = NO;
      UIGraphicsImageRenderer *renderer = [[UIGraphicsImageRenderer alloc] initWithSize:CGSizeMake(knifeWidth, knifeHeight) format:format];
      UIImage *composite = [renderer imageWithActions:^(UIGraphicsImageRendererContext *context) {
        [designImage drawInRect:CGRectMake(left, top, targetWidth, targetHeight)];
        // 定位图覆盖在最上层(透明底,只露出四个定位点)。
        [knifeImage drawInRect:CGRectMake(0, 0, knifeImage.size.width, knifeImage.size.height)];
      }];

      NSData *pngData = UIImagePNGRepresentation(composite);
      NSURL *outputURL = KeaijiFactoryTiffURLFromString(outputUri);
      [[NSFileManager defaultManager] createDirectoryAtURL:outputURL.URLByDeletingLastPathComponent withIntermediateDirectories:YES attributes:nil error:nil];
      NSError *writeError = nil;
      if (![pngData writeToURL:outputURL options:NSDataWritingAtomic error:&writeError]) {
        reject(@"factory_composite_write_failed", writeError.localizedDescription ?: @"工厂图文件写入失败。", writeError);
        return;
      }

      resolve(@{
        @"uri": outputURL.absoluteString,
        @"width": @(knifeWidth),
        @"height": @(knifeHeight)
      });
    } @catch (NSException *exception) {
      reject(@"factory_composite_failed", exception.reason ?: @"工厂图合成失败。", nil);
    }
  });
}

@end
