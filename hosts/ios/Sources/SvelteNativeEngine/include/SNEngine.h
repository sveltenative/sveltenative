#import <Foundation/Foundation.h>

NS_ASSUME_NONNULL_BEGIN

struct SnCore;

NS_SWIFT_UI_ACTOR
@protocol SNEngineDelegate <NSObject>

- (void)engineDidApply;
- (NSString *)engineScreenshot;
- (void)engineTapAtX:(double)x y:(double)y NS_SWIFT_NAME(engineTap(x:y:));
- (void)engineSetEnv:(NSDictionary<NSString *, NSNumber *> *)env;
- (void)engineSend:(NSString *)text;
- (void)engineReload;

@end

NS_SWIFT_UI_ACTOR
@interface SNEngine : NSObject

- (instancetype)initWithCore:(struct SnCore *)core
                        name:(NSString *)name
                    delegate:(id<SNEngineDelegate>)delegate NS_DESIGNATED_INITIALIZER;
- (instancetype)init NS_UNAVAILABLE;

- (BOOL)evaluate:(NSData *)script sourceURL:(NSString *)sourceURL;
- (BOOL)dispatch:(uint32_t)target type:(NSString *)type;
- (void)receive:(NSString *)text;

@end

NS_ASSUME_NONNULL_END
