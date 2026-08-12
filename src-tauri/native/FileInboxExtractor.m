#import <AppKit/AppKit.h>
#import <Foundation/Foundation.h>
#import <ImageIO/ImageIO.h>
#import <PDFKit/PDFKit.h>
#import <Vision/Vision.h>

static NSDictionary *Result(NSString *text, NSNumber *pageCount, NSString *method) {
    return @{
        @"text": text ?: @"",
        @"pageCount": pageCount ?: [NSNull null],
        @"method": method ?: @"仅索引文件信息",
    };
}

static NSString *RecognizeText(CGImageRef image, NSError **error) {
    VNRecognizeTextRequest *request = [[VNRecognizeTextRequest alloc] init];
    request.recognitionLevel = VNRequestTextRecognitionLevelAccurate;
    request.usesLanguageCorrection = YES;
    request.usesCPUOnly = YES;
    if (@available(macOS 13.0, *)) {
        request.revision = VNRecognizeTextRequestRevision3;
    } else {
        request.revision = VNRecognizeTextRequestRevision2;
    }

    VNImageRequestHandler *handler = [[VNImageRequestHandler alloc] initWithCGImage:image options:@{}];
    if (![handler performRequests:@[ request ] error:error]) {
        if (error && !*error) {
            *error = [NSError errorWithDomain:@"FileInboxExtractor" code:5 userInfo:@{NSLocalizedDescriptionKey: @"Apple Vision 未能执行文字识别"}];
        }
        return nil;
    }

    NSMutableArray<NSString *> *lines = [NSMutableArray array];
    for (VNRecognizedTextObservation *observation in request.results ?: @[]) {
        VNRecognizedText *candidate = [[observation topCandidates:1] firstObject];
        if (candidate.string.length > 0) {
            [lines addObject:candidate.string];
        }
    }
    return [lines componentsJoinedByString:@"\n"];
}

static NSString *RecognizeTextAtURL(NSURL *url, NSError **error) {
    VNRecognizeTextRequest *request = [[VNRecognizeTextRequest alloc] init];
    request.recognitionLevel = VNRequestTextRecognitionLevelAccurate;
    request.usesLanguageCorrection = YES;
    request.usesCPUOnly = YES;
    if (@available(macOS 13.0, *)) {
        request.revision = VNRecognizeTextRequestRevision3;
    } else {
        request.revision = VNRecognizeTextRequestRevision2;
    }
    VNImageRequestHandler *handler = [[VNImageRequestHandler alloc] initWithURL:url options:@{}];
    if (![handler performRequests:@[ request ] error:error]) {
        if (error && !*error) {
            *error = [NSError errorWithDomain:@"FileInboxExtractor" code:6 userInfo:@{NSLocalizedDescriptionKey: @"Apple Vision 未能读取这张图片"}];
        }
        return nil;
    }
    NSMutableArray<NSString *> *lines = [NSMutableArray array];
    for (VNRecognizedTextObservation *observation in request.results ?: @[]) {
        VNRecognizedText *candidate = [[observation topCandidates:1] firstObject];
        if (candidate.string.length > 0) [lines addObject:candidate.string];
    }
    return [lines componentsJoinedByString:@"\n"];
}

static CGImageRef CreateCGImageFromNSImage(NSImage *image) {
    NSRect rect = NSMakeRect(0, 0, image.size.width, image.size.height);
    CGImageRef cgImage = [image CGImageForProposedRect:&rect context:nil hints:nil];
    return cgImage ? CGImageRetain(cgImage) : nil;
}

static CGImageRef RenderPDFPage(PDFPage *page) {
    NSRect bounds = [page boundsForBox:kPDFDisplayBoxMediaBox];
    CGFloat scale = 2.0;
    size_t width = MAX(1, (size_t)ceil(bounds.size.width * scale));
    size_t height = MAX(1, (size_t)ceil(bounds.size.height * scale));
    CGColorSpaceRef colorSpace = CGColorSpaceCreateDeviceRGB();
    CGContextRef context = CGBitmapContextCreate(
        NULL,
        width,
        height,
        8,
        0,
        colorSpace,
        kCGImageAlphaPremultipliedLast
    );
    CGColorSpaceRelease(colorSpace);
    if (!context) return nil;

    CGContextSetRGBFillColor(context, 1, 1, 1, 1);
    CGContextFillRect(context, CGRectMake(0, 0, width, height));
    CGContextSaveGState(context);
    CGContextScaleCTM(context, scale, scale);
    [page drawWithBox:kPDFDisplayBoxMediaBox toContext:context];
    CGContextRestoreGState(context);
    CGImageRef image = CGBitmapContextCreateImage(context);
    CGContextRelease(context);
    return image;
}

static NSDictionary *ExtractPDF(NSURL *url, NSError **error) {
    PDFDocument *document = [[PDFDocument alloc] initWithURL:url];
    if (!document) {
        if (error) *error = [NSError errorWithDomain:@"FileInboxExtractor" code:2 userInfo:@{NSLocalizedDescriptionKey: @"无法打开 PDF"}];
        return nil;
    }

    NSMutableArray<NSString *> *pages = [NSMutableArray array];
    BOOL usedOCR = NO;
    for (NSInteger index = 0; index < document.pageCount; index++) {
        PDFPage *page = [document pageAtIndex:index];
        NSString *textLayer = [page.string stringByTrimmingCharactersInSet:[NSCharacterSet whitespaceAndNewlineCharacterSet]];
        if (textLayer.length >= 24) {
            [pages addObject:textLayer];
            continue;
        }

        CGImageRef image = RenderPDFPage(page);
        if (!image) continue;
        usedOCR = YES;
        NSError *ocrError = nil;
        NSString *recognized = RecognizeText(image, &ocrError);
        CGImageRelease(image);
        if (!recognized && ocrError) {
            if (error) *error = ocrError;
            return nil;
        }
        if (recognized.length > 0) [pages addObject:recognized];
    }

    return Result(
        [pages componentsJoinedByString:@"\n\n"],
        @(document.pageCount),
        usedOCR ? @"PDFKit + Apple Vision OCR" : @"PDF 文本层"
    );
}

static NSDictionary *ExtractImage(NSURL *url, NSError **error) {
    NSString *directText = RecognizeTextAtURL(url, error);
    if (directText) return Result(directText, nil, @"Apple Vision OCR");
    if (error) *error = nil;

    CGImageSourceRef source = CGImageSourceCreateWithURL((__bridge CFURLRef)url, NULL);
    if (!source) {
        if (error) *error = [NSError errorWithDomain:@"FileInboxExtractor" code:3 userInfo:@{NSLocalizedDescriptionKey: @"无法读取图片"}];
        return nil;
    }
    CGImageRef cgImage = CGImageSourceCreateImageAtIndex(source, 0, NULL);
    CFRelease(source);
    if (!cgImage) {
        if (error) *error = [NSError errorWithDomain:@"FileInboxExtractor" code:4 userInfo:@{NSLocalizedDescriptionKey: @"无法解码图片"}];
        return nil;
    }
    NSString *text = RecognizeText(cgImage, error);
    CGImageRelease(cgImage);
    return text ? Result(text, nil, @"Apple Vision OCR") : nil;
}

static NSDictionary *ExtractText(NSURL *url, NSError **error) {
    NSData *data = [NSData dataWithContentsOfURL:url options:0 error:error];
    if (!data) return nil;
    NSString *text = [[NSString alloc] initWithData:data encoding:NSUTF8StringEncoding];
    if (!text) text = [[NSString alloc] initWithData:data encoding:NSUTF16StringEncoding];
    if (!text) text = @"";
    return Result(text, nil, @"本地文本读取");
}

static BOOL MoveItemToTrash(NSURL *url, NSURL **resultingURL, NSError **error) {
    NSFileManager *manager = [NSFileManager defaultManager];
    if ([manager respondsToSelector:@selector(trashItemAtURL:resultingItemURL:error:)]) {
        return [manager trashItemAtURL:url resultingItemURL:resultingURL error:error];
    }

    NSURL *trashDirectory = [manager URLForDirectory:NSTrashDirectory
                                            inDomain:NSUserDomainMask
                                   appropriateForURL:url
                                              create:YES
                                               error:error];
    if (!trashDirectory) return NO;
    NSString *name = url.lastPathComponent.length > 0 ? url.lastPathComponent : @"未命名文件";
    NSURL *destination = [trashDirectory URLByAppendingPathComponent:name];
    NSString *stem = destination.URLByDeletingPathExtension.lastPathComponent;
    NSString *extension = destination.pathExtension;
    NSInteger suffix = 2;
    while ([manager fileExistsAtPath:destination.path]) {
        NSString *candidate = extension.length > 0
            ? [NSString stringWithFormat:@"%@-%ld.%@", stem, (long)suffix, extension]
            : [NSString stringWithFormat:@"%@-%ld", stem, (long)suffix];
        destination = [trashDirectory URLByAppendingPathComponent:candidate];
        suffix += 1;
    }
    if (![manager moveItemAtURL:url toURL:destination error:error]) return NO;
    if (resultingURL) *resultingURL = destination;
    return YES;
}

static void PrepareAccessoryApplication(void) {
    [NSApplication sharedApplication];
    [NSApp setActivationPolicy:NSApplicationActivationPolicyAccessory];
    [NSApp activateIgnoringOtherApps:YES];
}

static NSArray<NSString *> *PickPaths(BOOL directories, NSString *title, NSString *prompt) {
    PrepareAccessoryApplication();
    NSOpenPanel *panel = [NSOpenPanel openPanel];
    panel.title = title;
    panel.prompt = prompt;
    panel.canChooseFiles = !directories;
    panel.canChooseDirectories = directories;
    panel.canCreateDirectories = directories;
    panel.allowsMultipleSelection = !directories;
    panel.resolvesAliases = YES;
    NSArray<NSString *> *paths = @[];
    if ([panel runModal] == NSModalResponseOK) {
        NSMutableArray<NSString *> *selected = [NSMutableArray array];
        for (NSURL *url in panel.URLs) [selected addObject:url.path];
        paths = selected;
    }
    return paths;
}

int main(int argc, const char *argv[]) {
    @autoreleasepool {
        if (argc < 2) {
            fprintf(stderr, "{\"error\":\"Missing input file path\"}");
            return 1;
        }

        NSString *argument = [NSString stringWithUTF8String:argv[1]];
        if ([argument isEqualToString:@"--pick"]) {
            NSArray<NSString *> *paths = PickPaths(NO, @"加入收件箱", @"加入");
            NSData *data = [NSJSONSerialization dataWithJSONObject:paths options:0 error:nil];
            fwrite(data.bytes, 1, data.length, stdout);
            return 0;
        }

        if ([argument isEqualToString:@"--pick-folder"]) {
            NSString *title = argc >= 3 ? [NSString stringWithUTF8String:argv[2]] : @"选择文件夹";
            NSArray<NSString *> *paths = PickPaths(YES, title, @"选择");
            NSString *path = paths.firstObject ?: @"";
            NSData *data = [NSJSONSerialization dataWithJSONObject:path options:0 error:nil];
            fwrite(data.bytes, 1, data.length, stdout);
            return 0;
        }

        if ([argument isEqualToString:@"--trash"]) {
            if (argc < 3) {
                fprintf(stderr, "{\"error\":\"Missing file path for trash operation\"}");
                return 1;
            }
            NSString *trashPath = [NSString stringWithUTF8String:argv[2]];
            NSURL *trashURL = [NSURL fileURLWithPath:trashPath];
            NSURL *resultingURL = nil;
            NSError *trashError = nil;
            BOOL trashed = MoveItemToTrash(trashURL, &resultingURL, &trashError);
            if (!trashed) {
                NSDictionary *payload = @{ @"error": trashError.localizedDescription ?: @"无法移到废纸篓" };
                NSData *data = [NSJSONSerialization dataWithJSONObject:payload options:0 error:nil];
                fwrite(data.bytes, 1, data.length, stderr);
                return 1;
            }
            NSDictionary *payload = @{ @"trashed": @YES, @"path": resultingURL.path ?: @"" };
            NSData *data = [NSJSONSerialization dataWithJSONObject:payload options:0 error:nil];
            fwrite(data.bytes, 1, data.length, stdout);
            return 0;
        }

        NSString *path = argument;
        NSURL *url = [NSURL fileURLWithPath:path];
        NSString *extension = url.pathExtension.lowercaseString;
        NSError *error = nil;
        NSDictionary *result = nil;

        if ([extension isEqualToString:@"pdf"]) {
            result = ExtractPDF(url, &error);
        } else if ([@[ @"png", @"jpg", @"jpeg", @"webp", @"heic", @"heif", @"tif", @"tiff", @"bmp" ] containsObject:extension]) {
            result = ExtractImage(url, &error);
        } else if ([@[ @"txt", @"md", @"json", @"csv", @"log", @"ts", @"tsx", @"js", @"jsx", @"py", @"rs", @"go", @"java", @"yaml", @"yml" ] containsObject:extension]) {
            result = ExtractText(url, &error);
        } else {
            result = Result(@"", nil, @"仅索引文件信息");
        }

        if (!result) {
            NSDictionary *payload = @{ @"error": error.localizedDescription ?: @"文件内容提取失败" };
            NSData *data = [NSJSONSerialization dataWithJSONObject:payload options:0 error:nil];
            fwrite(data.bytes, 1, data.length, stderr);
            return 1;
        }

        NSData *data = [NSJSONSerialization dataWithJSONObject:result options:0 error:&error];
        if (!data) {
            fprintf(stderr, "{\"error\":\"JSON encoding failed\"}");
            return 1;
        }
        fwrite(data.bytes, 1, data.length, stdout);
        return 0;
    }
}
