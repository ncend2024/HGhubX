// 源广场嵌网页（老爷自用 fork）：全屏 modal WKWebView 打开 hub.zxsos.codes。
// 广场 X-Frame-Options: DENY，iframe 进不去，必须原生 WKWebView；
// 下载源包需登录积分，所以保留完整网页、默认持久化 data store 存登录态。
#import <UIKit/UIKit.h>
#import <WebKit/WebKit.h>

// 深链回调：Rust 侧注册，收到 hghubx:// 时把 URL 交回 deliver_deep_link，
// 走 App 现成的 SourceImportPrompt 预览安装流程，不绕系统 openURL。
typedef void (*HGPlazaDeepLinkCallback)(const char *url);
static HGPlazaDeepLinkCallback gPlazaDeepLinkCallback = NULL;

void hghubx_ios_plaza_set_deep_link_callback(HGPlazaDeepLinkCallback cb) {
    gPlazaDeepLinkCallback = cb;
}

static NSString *const kHGPlazaURL = @"https://hub.zxsos.codes";
// 正常 iPhone Safari UA（iOS 16.1 样式），避免 WebView 默认 UA 被站点防护区别对待。
static NSString *const kHGPlazaUserAgent =
    @"Mozilla/5.0 (iPhone; CPU iPhone OS 16_1 like Mac OS X) "
     "AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.1 Mobile/15E148 Safari/604.1";

static UIWindow *hg_plaza_key_window(void) {
    UIWindow *target = nil;
    for (UIScene *scene in [UIApplication sharedApplication].connectedScenes) {
        if (![scene isKindOfClass:[UIWindowScene class]]) continue;
        UIWindowScene *ws = (UIWindowScene *)scene;
        if (ws.activationState != UISceneActivationStateForegroundActive &&
            ws.activationState != UISceneActivationStateForegroundInactive) {
            continue;
        }
        for (UIWindow *win in ws.windows) {
            if (win.isKeyWindow) return win;
            if (target == nil && !win.isHidden) target = win;
        }
    }
    return target;
}

static UIViewController *hg_plaza_top_presenter(void) {
    UIViewController *vc = hg_plaza_key_window().rootViewController;
    while (vc.presentedViewController != nil && !vc.presentedViewController.isBeingDismissed) {
        vc = vc.presentedViewController;
    }
    return vc;
}

@interface HGPlazaViewController : UIViewController <WKNavigationDelegate, WKUIDelegate>
@property (nonatomic, strong) WKWebView *webView;
@property (nonatomic, strong) UIActivityIndicatorView *spinner;
@end

@implementation HGPlazaViewController

- (void)viewDidLoad {
    [super viewDidLoad];
    self.view.backgroundColor = [UIColor systemBackgroundColor];

    WKWebViewConfiguration *cfg = [[WKWebViewConfiguration alloc] init];
    // 默认持久化 store：cookie/localStorage 跨次打开保留，老爷登录一次即可。
    cfg.websiteDataStore = [WKWebsiteDataStore defaultDataStore];
    cfg.allowsInlineMediaPlayback = YES;

    self.webView = [[WKWebView alloc] initWithFrame:CGRectZero configuration:cfg];
    self.webView.customUserAgent = kHGPlazaUserAgent;
    self.webView.navigationDelegate = self;
    self.webView.UIDelegate = self;
    self.webView.allowsBackForwardNavigationGestures = YES;
    self.webView.translatesAutoresizingMaskIntoConstraints = NO;
    [self.view addSubview:self.webView];

    // 顶部工具栏：关闭 / 标题「源广场」/ 刷新
    UIView *bar = [[UIView alloc] init];
    bar.backgroundColor = [UIColor secondarySystemBackgroundColor];
    bar.translatesAutoresizingMaskIntoConstraints = NO;
    [self.view addSubview:bar];

    UIButton *closeBtn = [UIButton buttonWithType:UIButtonTypeSystem];
    [closeBtn setTitle:@"关闭" forState:UIControlStateNormal];
    closeBtn.titleLabel.font = [UIFont systemFontOfSize:16];
    [closeBtn addTarget:self action:@selector(onClose) forControlEvents:UIControlEventTouchUpInside];
    closeBtn.translatesAutoresizingMaskIntoConstraints = NO;
    [bar addSubview:closeBtn];

    UILabel *title = [[UILabel alloc] init];
    title.text = @"源广场";
    title.font = [UIFont boldSystemFontOfSize:16];
    title.textAlignment = NSTextAlignmentCenter;
    title.translatesAutoresizingMaskIntoConstraints = NO;
    [bar addSubview:title];

    UIButton *reloadBtn = [UIButton buttonWithType:UIButtonTypeSystem];
    [reloadBtn setTitle:@"刷新" forState:UIControlStateNormal];
    reloadBtn.titleLabel.font = [UIFont systemFontOfSize:16];
    [reloadBtn addTarget:self action:@selector(onReload) forControlEvents:UIControlEventTouchUpInside];
    reloadBtn.translatesAutoresizingMaskIntoConstraints = NO;
    [bar addSubview:reloadBtn];

    self.spinner = [[UIActivityIndicatorView alloc]
        initWithActivityIndicatorStyle:UIActivityIndicatorViewStyleMedium];
    self.spinner.hidesWhenStopped = YES;
    self.spinner.translatesAutoresizingMaskIntoConstraints = NO;
    [self.view addSubview:self.spinner];

    UILayoutGuide *safe = self.view.safeAreaLayoutGuide;
    [NSLayoutConstraint activateConstraints:@[
        [bar.topAnchor constraintEqualToAnchor:safe.topAnchor],
        [bar.leadingAnchor constraintEqualToAnchor:self.view.leadingAnchor],
        [bar.trailingAnchor constraintEqualToAnchor:self.view.trailingAnchor],
        [bar.heightAnchor constraintEqualToConstant:48],

        [closeBtn.leadingAnchor constraintEqualToAnchor:bar.leadingAnchor constant:16],
        [closeBtn.centerYAnchor constraintEqualToAnchor:bar.centerYAnchor],
        [reloadBtn.trailingAnchor constraintEqualToAnchor:bar.trailingAnchor constant:-16],
        [reloadBtn.centerYAnchor constraintEqualToAnchor:bar.centerYAnchor],
        [title.centerXAnchor constraintEqualToAnchor:bar.centerXAnchor],
        [title.centerYAnchor constraintEqualToAnchor:bar.centerYAnchor],

        [self.webView.topAnchor constraintEqualToAnchor:bar.bottomAnchor],
        [self.webView.leadingAnchor constraintEqualToAnchor:self.view.leadingAnchor],
        [self.webView.trailingAnchor constraintEqualToAnchor:self.view.trailingAnchor],
        [self.webView.bottomAnchor constraintEqualToAnchor:safe.bottomAnchor],

        [self.spinner.centerXAnchor constraintEqualToAnchor:self.view.centerXAnchor],
        [self.spinner.centerYAnchor constraintEqualToAnchor:self.view.centerYAnchor],
    ]];

    NSURL *url = [NSURL URLWithString:kHGPlazaURL];
    [self.webView loadRequest:[NSURLRequest requestWithURL:url]];
}

- (void)onClose {
    [self dismissViewControllerAnimated:YES completion:nil];
}

- (void)onReload {
    [self.webView reload];
}

// hghubx://import?... 深链：关 modal 后交回 Rust deliver_deep_link 走现成导入预览；
// 没注册回调时退回系统 openURL。其他非 http(s) scheme 同样交系统处理。
- (void)handleExternalURL:(NSURL *)url {
    NSString *scheme = [url.scheme ?: @"" lowercaseString];
    BOOL isDeepLink = [scheme isEqualToString:@"hghubx"];
    HGPlazaDeepLinkCallback cb = gPlazaDeepLinkCallback;
    NSString *urlString = url.absoluteString ?: @"";
    [self dismissViewControllerAnimated:YES completion:^{
        if (isDeepLink && cb != NULL) {
            cb([urlString UTF8String]);
        } else {
            [[UIApplication sharedApplication] openURL:url options:@{} completionHandler:nil];
        }
    }];
}

#pragma mark - WKNavigationDelegate

- (void)webView:(WKWebView *)webView
    decidePolicyForNavigationAction:(WKNavigationAction *)navigationAction
                    decisionHandler:(void (^)(WKNavigationActionPolicy))decisionHandler {
    NSURL *url = navigationAction.request.URL;
    NSString *scheme = [url.scheme ?: @"" lowercaseString];
    if ([scheme isEqualToString:@"http"] || [scheme isEqualToString:@"https"] ||
        [scheme isEqualToString:@"about"] || [scheme isEqualToString:@"blob"] ||
        [scheme isEqualToString:@"data"]) {
        decisionHandler(WKNavigationActionPolicyAllow);
        return;
    }
    decisionHandler(WKNavigationActionPolicyCancel);
    if (url != nil) {
        [self handleExternalURL:url];
    }
}

- (void)webView:(WKWebView *)webView didStartProvisionalNavigation:(WKNavigation *)navigation {
    [self.spinner startAnimating];
}

- (void)webView:(WKWebView *)webView didFinishNavigation:(WKNavigation *)navigation {
    [self.spinner stopAnimating];
}

- (void)webView:(WKWebView *)webView
    didFailNavigation:(WKNavigation *)navigation
            withError:(NSError *)error {
    [self.spinner stopAnimating];
}

- (void)webView:(WKWebView *)webView
    didFailProvisionalNavigation:(WKNavigation *)navigation
                       withError:(NSError *)error {
    [self.spinner stopAnimating];
}

#pragma mark - WKUIDelegate

// target=_blank / window.open：在同一 webview 打开，不丢登录态。
- (WKWebView *)webView:(WKWebView *)webView
    createWebViewWithConfiguration:(WKWebViewConfiguration *)configuration
               forNavigationAction:(WKNavigationAction *)navigationAction
                    windowFeatures:(WKWindowFeatures *)windowFeatures {
    NSURL *url = navigationAction.request.URL;
    NSString *scheme = [url.scheme ?: @"" lowercaseString];
    if ([scheme isEqualToString:@"http"] || [scheme isEqualToString:@"https"]) {
        [webView loadRequest:navigationAction.request];
    } else if (url != nil) {
        [self handleExternalURL:url];
    }
    return nil;
}

// JS alert/confirm/prompt：登录与积分流程可能用到，给原生弹窗兜底。
- (void)webView:(WKWebView *)webView
    runJavaScriptAlertPanelWithMessage:(NSString *)message
                      initiatedByFrame:(WKFrameInfo *)frame
                     completionHandler:(void (^)(void))completionHandler {
    UIAlertController *alert = [UIAlertController
        alertControllerWithTitle:nil
                         message:message
                  preferredStyle:UIAlertControllerStyleAlert];
    [alert addAction:[UIAlertAction actionWithTitle:@"好"
                                              style:UIAlertActionStyleDefault
                                            handler:^(UIAlertAction *action) {
                                                completionHandler();
                                            }]];
    [self presentViewController:alert animated:YES completion:nil];
}

- (void)webView:(WKWebView *)webView
    runJavaScriptConfirmPanelWithMessage:(NSString *)message
                        initiatedByFrame:(WKFrameInfo *)frame
                       completionHandler:(void (^)(BOOL))completionHandler {
    UIAlertController *alert = [UIAlertController
        alertControllerWithTitle:nil
                         message:message
                  preferredStyle:UIAlertControllerStyleAlert];
    [alert addAction:[UIAlertAction actionWithTitle:@"取消"
                                              style:UIAlertActionStyleCancel
                                            handler:^(UIAlertAction *action) {
                                                completionHandler(NO);
                                            }]];
    [alert addAction:[UIAlertAction actionWithTitle:@"确定"
                                              style:UIAlertActionStyleDefault
                                            handler:^(UIAlertAction *action) {
                                                completionHandler(YES);
                                            }]];
    [self presentViewController:alert animated:YES completion:nil];
}

- (void)webView:(WKWebView *)webView
    runJavaScriptTextInputPanelWithPrompt:(NSString *)prompt
                              defaultText:(NSString *)defaultText
                         initiatedByFrame:(WKFrameInfo *)frame
                        completionHandler:(void (^)(NSString * _Nullable))completionHandler {
    UIAlertController *alert = [UIAlertController
        alertControllerWithTitle:nil
                         message:prompt
                  preferredStyle:UIAlertControllerStyleAlert];
    [alert addTextFieldWithConfigurationHandler:^(UITextField *textField) {
        textField.text = defaultText;
    }];
    [alert addAction:[UIAlertAction actionWithTitle:@"取消"
                                              style:UIAlertActionStyleCancel
                                            handler:^(UIAlertAction *action) {
                                                completionHandler(nil);
                                            }]];
    __weak UIAlertController *weakAlert = alert;
    [alert addAction:[UIAlertAction actionWithTitle:@"确定"
                                              style:UIAlertActionStyleDefault
                                            handler:^(UIAlertAction *action) {
                                                completionHandler(
                                                    weakAlert.textFields.firstObject.text);
                                            }]];
    [self presentViewController:alert animated:YES completion:nil];
}

@end

// Rust 入口：主线程 present 全屏 modal。返回 1 已打开，0 无可用 presenter。
int hghubx_ios_open_source_plaza(void) {
    __block int opened = 0;
    void (^present)(void) = ^{
        UIViewController *presenter = hg_plaza_top_presenter();
        if (presenter == nil) return;
        if ([presenter isKindOfClass:[HGPlazaViewController class]]) {
            opened = 1;
            return;
        }
        HGPlazaViewController *vc = [[HGPlazaViewController alloc] init];
        vc.modalPresentationStyle = UIModalPresentationFullScreen;
        [presenter presentViewController:vc animated:YES completion:nil];
        opened = 1;
    };
    if ([NSThread isMainThread]) {
        present();
    } else {
        dispatch_sync(dispatch_get_main_queue(), present);
    }
    return opened;
}
