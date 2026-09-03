#import <UIKit/UIKit.h>

@interface KeaijiStaticFontTextView : UIView

@property (nonatomic, copy) NSString *text;
@property (nonatomic, copy) NSString *fontUri;
@property (nonatomic, assign) CGFloat fontSize;
@property (nonatomic, strong) UIColor *color;
@property (nonatomic, copy) NSString *alignment;

@end
