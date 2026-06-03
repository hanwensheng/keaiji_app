#import "KeaijiExitApp.h"
#import <UIKit/UIKit.h>

@implementation KeaijiExitApp

RCT_EXPORT_MODULE();

+ (BOOL)requiresMainQueueSetup
{
  return NO;
}

RCT_EXPORT_METHOD(exitApp)
{
  dispatch_async(dispatch_get_main_queue(), ^{
    UIApplication *application = [UIApplication sharedApplication];

#pragma clang diagnostic push
#pragma clang diagnostic ignored "-Warc-performSelector-leaks"
    SEL suspendSelector = NSSelectorFromString(@"suspend");
    if ([application respondsToSelector:suspendSelector]) {
      [application performSelector:suspendSelector];
    }
#pragma clang diagnostic pop

    dispatch_after(dispatch_time(DISPATCH_TIME_NOW, (int64_t)(0.2 * NSEC_PER_SEC)), dispatch_get_main_queue(), ^{
      exit(0);
    });
  });
}

@end

