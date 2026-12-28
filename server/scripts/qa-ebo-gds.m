// Nur für das festgelegte amtliche 3.6.2-GDS-Schema. Kein freier XQuery-Eingang.
#import <Foundation/Foundation.h>
#import <CommonCrypto/CommonDigest.h>

static BOOL approvedRules(NSData *data) {
    if (!data || data.length > 65536) return NO;
    unsigned char digest[CC_SHA256_DIGEST_LENGTH];
    CC_SHA256(data.bytes, (CC_LONG)data.length, digest);
    NSMutableString *hex = [NSMutableString string];
    for (int i = 0; i < CC_SHA256_DIGEST_LENGTH; i++) [hex appendFormat:@"%02x", digest[i]];
    return [hex isEqualToString:@"7088012efa339efe3ad3e857ef36f2f37b21d0a1a473c2afb5fb8544aae5cdc2"];
}

static NSString *attr(NSXMLElement *node, NSString *name) {
    return [node attributeForName:name].stringValue;
}

int main(int argc, char **argv) {
    @autoreleasepool {
        if (argc != 2) return 2;
        NSData *bytes = [NSData dataWithContentsOfFile:[NSString stringWithUTF8String:argv[1]]];
        if (!approvedRules(bytes)) return 3;
        NSUInteger opts = NSXMLNodeLoadExternalEntitiesNever;
        NSError *err = nil;
        NSXMLDocument *schema = [[NSXMLDocument alloc] initWithData:bytes options:opts error:&err];
        if (err || !schema) return 4;
        NSArray *assertions = [schema nodesForXPath:@"//*[local-name()='assert']" error:&err];
        if (err || assertions.count != 3) return 4;
        NSArray *namespaces = [schema nodesForXPath:@"//*[local-name()='ns']" error:&err];
        if (err || namespaces.count != 1) return 4;
        NSXMLElement *ns = namespaces.firstObject;

        NSData *input = [[NSFileHandle fileHandleWithStandardInput] readDataToEndOfFile];
        NSXMLDocument *doc = [[NSXMLDocument alloc] initWithData:input options:opts error:&err];
        if (err || !doc || doc.DTD) return 5;
        for (NSXMLElement *check in assertions) {
            // Im GDS 1.4 hat jedes Muster genau eine Regel am Nachrichtenkopf.
            // Ein leeres Ergebnis oder ein mehrfacher Treffer ist ein Fehler.
            NSString *query = [NSString stringWithFormat:
                @"declare namespace %@ = \"%@\"; (%@)/(%@)",
                attr(ns, @"prefix"), attr(ns, @"uri"),
                attr((NSXMLElement *)check.parent, @"context"), attr(check, @"test")];
            NSArray *result = [doc objectsForXQuery:query error:&err];
            if (err || result.count != 1 || ![result.firstObject isKindOfClass:[NSNumber class]]) return 6;
            printf("%s %d\n", attr(check, @"id").UTF8String, [result.firstObject boolValue] ? 1 : 0);
        }
    }
    return 0;
}
