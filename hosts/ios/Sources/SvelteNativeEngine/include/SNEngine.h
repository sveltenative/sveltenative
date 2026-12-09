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
- (void)engineFocus:(uint32_t)target;
- (void)engineBlur:(uint32_t)target;
- (void)engineScrollTo:(uint32_t)target x:(double)x y:(double)y NS_SWIFT_NAME(engineScrollTo(_:x:y:));
- (void)engineScrollBy:(uint32_t)target dx:(double)dx dy:(double)dy NS_SWIFT_NAME(engineScrollBy(_:dx:dy:));
- (void)engineType:(uint32_t)target text:(NSString *)text NS_SWIFT_NAME(engineType(_:text:));
- (NSString *)engineStorageLoad;
- (void)engineStorageSet:(NSString *)key value:(nullable NSString *)value NS_SWIFT_NAME(engineStorageSet(_:value:));
- (void)engineStorageClear;

@end

NS_SWIFT_UI_ACTOR
@interface SNEngine : NSObject

- (instancetype)initWithCore:(struct SnCore *)core
                        name:(NSString *)name
                    delegate:(id<SNEngineDelegate>)delegate NS_DESIGNATED_INITIALIZER;
- (instancetype)init NS_UNAVAILABLE;

- (BOOL)evaluate:(NSData *)script sourceURL:(NSString *)sourceURL;
- (BOOL)dispatch:(uint32_t)target type:(NSString *)type;
- (nullable NSString *)input:(uint32_t)target value:(NSString *)value NS_SWIFT_NAME(input(_:value:));
- (BOOL)key:(uint32_t)target key:(NSString *)key NS_SWIFT_NAME(key(_:key:));
- (void)focused:(int32_t)target;
- (void)setScroll:(uint32_t)target x:(double)x y:(double)y NS_SWIFT_NAME(setScroll(_:x:y:));
- (void)scrolled:(uint32_t)target x:(double)x y:(double)y NS_SWIFT_NAME(scrolled(_:x:y:));
- (void)scrolledNow:(uint32_t)target x:(double)x y:(double)y NS_SWIFT_NAME(scrolledNow(_:x:y:));
- (void)receive:(NSString *)text;

@end

NS_ASSUME_NONNULL_END
