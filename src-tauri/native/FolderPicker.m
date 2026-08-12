#import <AppKit/AppKit.h>
#import <Foundation/Foundation.h>
#include <stdlib.h>
#include <string.h>

char *FileInboxPickPaths(
    int directories,
    int multiple,
    const char *titleBytes,
    const char *promptBytes
) {
    @autoreleasepool {
        NSOpenPanel *panel = [NSOpenPanel openPanel];
        NSString *title = titleBytes ? [NSString stringWithUTF8String:titleBytes] : nil;
        NSString *prompt = promptBytes ? [NSString stringWithUTF8String:promptBytes] : nil;

        if (title.length > 0) panel.title = title;
        if (prompt.length > 0) panel.prompt = prompt;
        panel.canChooseFiles = directories == 0;
        panel.canChooseDirectories = directories != 0;
        panel.canCreateDirectories = directories != 0;
        panel.allowsMultipleSelection = multiple != 0;
        panel.resolvesAliases = YES;

        NSArray<NSString *> *paths = @[];
        if ([panel runModal] == NSModalResponseOK) {
            NSMutableArray<NSString *> *selected = [NSMutableArray array];
            for (NSURL *url in panel.URLs) {
                if (url.path.length > 0) [selected addObject:url.path];
            }
            paths = selected;
        }

        NSError *error = nil;
        NSData *data = [NSJSONSerialization dataWithJSONObject:paths options:0 error:&error];
        if (!data || error) return NULL;
        NSString *json = [[NSString alloc] initWithData:data encoding:NSUTF8StringEncoding];
        return json ? strdup(json.UTF8String) : NULL;
    }
}

void FileInboxFreeString(char *value) {
    free(value);
}
