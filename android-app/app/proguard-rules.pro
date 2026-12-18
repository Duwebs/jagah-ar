# keep webview js interfaces
-keepclassmembers class * {
    @android.webkit.JavascriptInterface <methods>;
}
