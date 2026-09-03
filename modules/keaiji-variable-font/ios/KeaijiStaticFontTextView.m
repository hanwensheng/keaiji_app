#import "KeaijiStaticFontTextView.h"

#import <CoreText/CoreText.h>
#import <math.h>

@interface KeaijiStaticFontTextView ()

@property (nonatomic, assign) CGFloat lastReportedContentWidth;

@end

@implementation KeaijiStaticFontTextView

- (instancetype)initWithFrame:(CGRect)frame
{
  self = [super initWithFrame:frame];
  if (self) {
    self.opaque = NO;
    self.userInteractionEnabled = NO;
    _fontSize = 14;
    _color = UIColor.blackColor;
    _alignment = @"center";
  }
  return self;
}

- (void)setText:(NSString *)text { _text = [text copy]; [self setNeedsDisplay]; }
- (void)setFontUri:(NSString *)fontUri { _fontUri = [fontUri copy]; [self setNeedsDisplay]; }
- (void)setFontSize:(CGFloat)fontSize { _fontSize = fontSize; [self setNeedsDisplay]; }
- (void)setColor:(UIColor *)color { _color = color ?: UIColor.blackColor; [self setNeedsDisplay]; }
- (void)setAlignment:(NSString *)alignment { _alignment = [alignment copy]; [self setNeedsDisplay]; }

- (NSURL *)fontURL
{
  if (self.fontUri.length == 0) return nil;
  if ([self.fontUri hasPrefix:@"file://"]) return [NSURL URLWithString:self.fontUri];
  return [NSURL fileURLWithPath:self.fontUri];
}

- (NSTextAlignment)textAlignment
{
  if ([self.alignment isEqualToString:@"left"]) return NSTextAlignmentLeft;
  if ([self.alignment isEqualToString:@"right"]) return NSTextAlignmentRight;
  return NSTextAlignmentCenter;
}

- (void)reportSingleLineWidthForAttributedText:(NSAttributedString *)attributedText
{
  if (!self.onContentWidthChange || attributedText.length == 0) return;

  CTLineRef line = CTLineCreateWithAttributedString((__bridge CFAttributedStringRef)attributedText);
  if (!line) return;

  CGFloat width = ceil(CTLineGetTypographicBounds(line, NULL, NULL, NULL)) + 2;
  CFRelease(line);

  if (fabs(width - self.lastReportedContentWidth) < 0.5) return;
  self.lastReportedContentWidth = width;
  self.onContentWidthChange(@{ @"width": @(width) });
}

- (void)drawRect:(CGRect)rect
{
  if (self.text.length == 0 || self.bounds.size.width <= 0 || self.bounds.size.height <= 0) return;

  NSURL *url = [self fontURL];
  CGDataProviderRef provider = url ? CGDataProviderCreateWithURL((__bridge CFURLRef)url) : NULL;
  CGFontRef graphicsFont = provider ? CGFontCreateWithDataProvider(provider) : NULL;
  if (provider) CGDataProviderRelease(provider);
  if (!graphicsFont) return;

  CTFontRef font = CTFontCreateWithGraphicsFont(graphicsFont, self.fontSize, NULL, NULL);
  CGFontRelease(graphicsFont);
  if (!font) return;

  NSMutableParagraphStyle *paragraph = [NSMutableParagraphStyle new];
  paragraph.alignment = [self textAlignment];
  paragraph.lineBreakMode = NSLineBreakByWordWrapping;
  NSDictionary *attributes = @{
    (__bridge id)kCTFontAttributeName: (__bridge id)font,
    (__bridge id)kCTForegroundColorAttributeName: (__bridge id)self.color.CGColor,
    NSParagraphStyleAttributeName: paragraph,
  };
  NSAttributedString *attributedText = [[NSAttributedString alloc] initWithString:self.text attributes:attributes];
  // Report the intrinsic single-line width before constraining the drawing frame.
  // JS persists the larger element width so the visible canvas, selection box and
  // later export all share the same geometry.
  [self reportSingleLineWidthForAttributedText:attributedText];
  CTFramesetterRef framesetter = CTFramesetterCreateWithAttributedString((__bridge CFAttributedStringRef)attributedText);
  CFRelease(font);
  if (!framesetter) return;

  CGSize suggestedSize = CTFramesetterSuggestFrameSizeWithConstraints(
    framesetter,
    CFRangeMake(0, attributedText.length),
    NULL,
    CGSizeMake(self.bounds.size.width, CGFLOAT_MAX),
    NULL
  );
  CGFloat textHeight = MIN(ceil(suggestedSize.height), self.bounds.size.height);
  CGFloat y = MAX(0, (self.bounds.size.height - textHeight) / 2.0);
  CGPathRef path = CGPathCreateWithRect(CGRectMake(0, y, self.bounds.size.width, textHeight), NULL);
  CTFrameRef frame = CTFramesetterCreateFrame(framesetter, CFRangeMake(0, attributedText.length), path, NULL);
  CGPathRelease(path);
  CFRelease(framesetter);
  if (!frame) return;

  CGContextRef context = UIGraphicsGetCurrentContext();
  CGContextSaveGState(context);
  CGContextTranslateCTM(context, 0, self.bounds.size.height);
  CGContextScaleCTM(context, 1, -1);
  CTFrameDraw(frame, context);
  CGContextRestoreGState(context);
  CFRelease(frame);
}

@end
