#import <React/RCTViewManager.h>

#import "KeaijiStaticFontTextView.h"

@interface KeaijiStaticFontTextManager : RCTViewManager
@end

@implementation KeaijiStaticFontTextManager

RCT_EXPORT_MODULE(KeaijiStaticFontText)

+ (BOOL)requiresMainQueueSetup
{
  return YES;
}

- (UIView *)view
{
  return [KeaijiStaticFontTextView new];
}

RCT_EXPORT_VIEW_PROPERTY(text, NSString)
RCT_EXPORT_VIEW_PROPERTY(fontUri, NSString)
RCT_EXPORT_VIEW_PROPERTY(fontSize, CGFloat)
RCT_EXPORT_VIEW_PROPERTY(color, UIColor)
RCT_EXPORT_VIEW_PROPERTY(alignment, NSString)
RCT_EXPORT_VIEW_PROPERTY(onContentWidthChange, RCTBubblingEventBlock)

@end
