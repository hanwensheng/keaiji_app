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

static CGRect KeaijiFactoryTiffRectFromDictionary(NSDictionary *dictionary)
{
  return CGRectMake(
    [dictionary[@"x"] doubleValue],
    [dictionary[@"y"] doubleValue],
    [dictionary[@"width"] doubleValue],
    [dictionary[@"height"] doubleValue]
  );
}

static void KeaijiFactoryTiffDrawImage(NSString *uri, CGRect rect)
{
  if (!uri || uri.length == 0) {
    return;
  }

  UIImage *image = nil;
  if ([uri hasPrefix:@"data:"]) {
    NSRange commaRange = [uri rangeOfString:@","];
    if (commaRange.location != NSNotFound) {
      NSString *base64 = [uri substringFromIndex:commaRange.location + 1];
      NSData *data = [[NSData alloc] initWithBase64EncodedString:base64 options:NSDataBase64DecodingIgnoreUnknownCharacters];
      image = [UIImage imageWithData:data];
    }
  } else {
    image = [UIImage imageWithContentsOfFile:KeaijiFactoryTiffURLFromString(uri).path];
  }

  if (!image) {
    return;
  }

  [image drawInRect:rect blendMode:kCGBlendModeNormal alpha:1.0];
}

static void KeaijiFactoryTiffAppendShortLE(NSMutableData *data, uint16_t value)
{
  uint8_t bytes[] = { value & 0xff, (value >> 8) & 0xff };
  [data appendBytes:bytes length:sizeof(bytes)];
}

static void KeaijiFactoryTiffAppendIntLE(NSMutableData *data, uint32_t value)
{
  uint8_t bytes[] = {
    value & 0xff,
    (value >> 8) & 0xff,
    (value >> 16) & 0xff,
    (value >> 24) & 0xff
  };
  [data appendBytes:bytes length:sizeof(bytes)];
}

static void KeaijiFactoryTiffAppendEntry(NSMutableData *data, uint16_t tag, uint16_t type, uint32_t count, uint32_t value)
{
  KeaijiFactoryTiffAppendShortLE(data, tag);
  KeaijiFactoryTiffAppendShortLE(data, type);
  KeaijiFactoryTiffAppendIntLE(data, count);
  if (type == 3 && count == 1) {
    KeaijiFactoryTiffAppendShortLE(data, value);
    KeaijiFactoryTiffAppendShortLE(data, 0);
  } else {
    KeaijiFactoryTiffAppendIntLE(data, value);
  }
}

static BOOL KeaijiFactoryTiffWriteCMYK(CGImageRef image, NSURL *outputURL, NSInteger width, NSInteger height, NSInteger dpi, NSError **error)
{
  const NSInteger tagCount = 13;
  const uint32_t ifdOffset = 8;
  const uint32_t bitsOffset = ifdOffset + 2 + (uint32_t)tagCount * 12 + 4;
  const uint32_t xResolutionOffset = bitsOffset + 8;
  const uint32_t yResolutionOffset = xResolutionOffset + 8;
  const uint32_t imageOffset = yResolutionOffset + 8;
  const uint32_t imageByteCount = (uint32_t)(width * height * 4);
  const size_t rgbaBytesPerRow = (size_t)width * 4;
  NSMutableData *rgbaData = [NSMutableData dataWithLength:(NSUInteger)(rgbaBytesPerRow * height)];
  CGColorSpaceRef rgbColorSpace = CGColorSpaceCreateDeviceRGB();
  CGContextRef bitmapContext = CGBitmapContextCreate(
    rgbaData.mutableBytes,
    (size_t)width,
    (size_t)height,
    8,
    rgbaBytesPerRow,
    rgbColorSpace,
    kCGImageAlphaPremultipliedLast | kCGBitmapByteOrder32Big
  );
  CGColorSpaceRelease(rgbColorSpace);

  if (!bitmapContext) {
    if (error) {
      *error = [NSError errorWithDomain:@"KeaijiFactoryTiff" code:1 userInfo:@{NSLocalizedDescriptionKey: @"工厂 TIFF 像素缓冲区创建失败。"}];
    }
    return NO;
  }

  CGContextSetFillColorWithColor(bitmapContext, UIColor.whiteColor.CGColor);
  CGContextFillRect(bitmapContext, CGRectMake(0, 0, width, height));
  CGContextDrawImage(bitmapContext, CGRectMake(0, 0, width, height), image);
  CGContextRelease(bitmapContext);

  NSMutableData *output = [NSMutableData dataWithCapacity:(NSUInteger)(imageOffset + imageByteCount)];
  uint8_t header[] = { 0x49, 0x49, 0x2A, 0x00 };
  [output appendBytes:header length:sizeof(header)];
  KeaijiFactoryTiffAppendIntLE(output, ifdOffset);
  KeaijiFactoryTiffAppendShortLE(output, (uint16_t)tagCount);
  KeaijiFactoryTiffAppendEntry(output, 256, 4, 1, (uint32_t)width);
  KeaijiFactoryTiffAppendEntry(output, 257, 4, 1, (uint32_t)height);
  KeaijiFactoryTiffAppendEntry(output, 258, 3, 4, bitsOffset);
  KeaijiFactoryTiffAppendEntry(output, 259, 3, 1, 1);
  KeaijiFactoryTiffAppendEntry(output, 262, 3, 1, 5);
  KeaijiFactoryTiffAppendEntry(output, 273, 4, 1, imageOffset);
  KeaijiFactoryTiffAppendEntry(output, 277, 3, 1, 4);
  KeaijiFactoryTiffAppendEntry(output, 278, 4, 1, (uint32_t)height);
  KeaijiFactoryTiffAppendEntry(output, 279, 4, 1, imageByteCount);
  KeaijiFactoryTiffAppendEntry(output, 282, 5, 1, xResolutionOffset);
  KeaijiFactoryTiffAppendEntry(output, 283, 5, 1, yResolutionOffset);
  KeaijiFactoryTiffAppendEntry(output, 284, 3, 1, 1);
  KeaijiFactoryTiffAppendEntry(output, 296, 3, 1, 2);
  KeaijiFactoryTiffAppendIntLE(output, 0);
  for (NSInteger index = 0; index < 4; index += 1) {
    KeaijiFactoryTiffAppendShortLE(output, 8);
  }
  KeaijiFactoryTiffAppendIntLE(output, (uint32_t)dpi);
  KeaijiFactoryTiffAppendIntLE(output, 1);
  KeaijiFactoryTiffAppendIntLE(output, (uint32_t)dpi);
  KeaijiFactoryTiffAppendIntLE(output, 1);

  const uint8_t *rgba = rgbaData.bytes;
  NSMutableData *rowData = [NSMutableData dataWithLength:(NSUInteger)width * 4];
  uint8_t *cmyk = rowData.mutableBytes;
  for (NSInteger y = 0; y < height; y += 1) {
    const uint8_t *row = rgba + y * rgbaBytesPerRow;
    for (NSInteger x = 0; x < width; x += 1) {
      const uint8_t red = row[x * 4];
      const uint8_t green = row[x * 4 + 1];
      const uint8_t blue = row[x * 4 + 2];
      const uint8_t key = 255 - MAX(red, MAX(green, blue));
      const NSInteger denominator = MAX(1, 255 - key);
      const uint8_t cyan = key == 255 ? 0 : (uint8_t)(((255 - red - key) * 255) / denominator);
      const uint8_t magenta = key == 255 ? 0 : (uint8_t)(((255 - green - key) * 255) / denominator);
      const uint8_t yellow = key == 255 ? 0 : (uint8_t)(((255 - blue - key) * 255) / denominator);
      cmyk[x * 4] = cyan;
      cmyk[x * 4 + 1] = magenta;
      cmyk[x * 4 + 2] = yellow;
      cmyk[x * 4 + 3] = key;
    }
    [output appendData:rowData];
  }

  return [output writeToURL:outputURL options:NSDataWritingAtomic error:error];
}

RCT_REMAP_METHOD(generateFactoryTiff,
                 generateFactoryTiffWithInput:(NSDictionary *)input
                 resolver:(RCTPromiseResolveBlock)resolve
                 rejecter:(RCTPromiseRejectBlock)reject)
{
  dispatch_async(dispatch_get_global_queue(QOS_CLASS_USER_INITIATED, 0), ^{
    @try {
      NSString *baseImageUri = input[@"baseImageUri"];
      NSString *guideImageUri = input[@"guideImageUri"];
      NSString *foregroundImageUri = input[@"foregroundImageUri"];
      NSString *backgroundImageUri = input[@"backgroundImageUri"];
      NSString *outputUri = input[@"outputUri"];
      NSNumber *widthNumber = input[@"width"];
      NSNumber *heightNumber = input[@"height"];
      NSNumber *dpiNumber = input[@"dpi"];

      NSInteger width = widthNumber.integerValue;
      NSInteger height = heightNumber.integerValue;
      NSInteger dpi = dpiNumber.integerValue;

      if (width <= 0 || height <= 0 || outputUri.length == 0 || foregroundImageUri.length == 0) {
        reject(@"factory_tiff_invalid_input", @"工厂 TIFF 合成参数不完整。", nil);
        return;
      }

      UIGraphicsImageRendererFormat *format = [UIGraphicsImageRendererFormat defaultFormat];
      format.scale = 1;
      format.opaque = YES;
      UIGraphicsImageRenderer *renderer = [[UIGraphicsImageRenderer alloc] initWithSize:CGSizeMake(width, height) format:format];
      UIImage *composite = [renderer imageWithActions:^(UIGraphicsImageRendererContext *context) {
        [[UIColor whiteColor] setFill];
        UIRectFill(CGRectMake(0, 0, width, height));

        KeaijiFactoryTiffDrawImage(baseImageUri, CGRectMake(0, 0, width, height));

        NSDictionary *backgroundBounds = input[@"backgroundBounds"];
        if (backgroundImageUri && backgroundBounds) {
          KeaijiFactoryTiffDrawImage(backgroundImageUri, KeaijiFactoryTiffRectFromDictionary(backgroundBounds));
        }

        KeaijiFactoryTiffDrawImage(foregroundImageUri, KeaijiFactoryTiffRectFromDictionary(input[@"foregroundBounds"]));
        KeaijiFactoryTiffDrawImage(guideImageUri, CGRectMake(0, 0, width, height));
      }];

      NSURL *outputURL = KeaijiFactoryTiffURLFromString(outputUri);
      [[NSFileManager defaultManager] createDirectoryAtURL:outputURL.URLByDeletingLastPathComponent withIntermediateDirectories:YES attributes:nil error:nil];
      NSError *writeError = nil;
      if (!KeaijiFactoryTiffWriteCMYK(composite.CGImage, outputURL, width, height, dpi, &writeError)) {
        reject(@"factory_tiff_write_failed", writeError.localizedDescription ?: @"工厂 TIFF 文件写入失败。", writeError);
        return;
      }

      resolve(@{
        @"uri": outputURL.absoluteString,
        @"width": @(width),
        @"height": @(height),
        @"dpi": @(dpi),
        @"colorMode": @"CMYK"
      });
    } @catch (NSException *exception) {
      reject(@"factory_tiff_failed", exception.reason ?: @"工厂 TIFF 合成失败。", nil);
    }
  });
}

@end
