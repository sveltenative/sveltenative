#import <Foundation/Foundation.h>

NS_ASSUME_NONNULL_BEGIN

@interface SNIntlData : NSObject

+ (NSString *)dataForKind:(NSString *)kind locale:(NSString *)tag request:(NSString *)request;

@end

NS_ASSUME_NONNULL_END
