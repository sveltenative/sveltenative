#import <Foundation/Foundation.h>

NS_ASSUME_NONNULL_BEGIN

struct SnCore;

NS_SWIFT_UI_ACTOR
@interface SNEngine : NSObject

- (instancetype)initWithCore:(struct SnCore *)core onApply:(void (^)(void))onApply NS_DESIGNATED_INITIALIZER;
- (instancetype)init NS_UNAVAILABLE;

- (BOOL)evaluate:(NSData *)bytecode sourceURL:(NSString *)sourceURL;
- (BOOL)dispatch:(uint32_t)target type:(NSString *)type;

@end

NS_ASSUME_NONNULL_END
