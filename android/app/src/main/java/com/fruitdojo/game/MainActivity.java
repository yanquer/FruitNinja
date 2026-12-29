// 复用 Capacitor 容器加载包内游戏，提供 Android 应用入口。
package com.fruitdojo.game;

import android.os.Bundle;
import androidx.activity.OnBackPressedCallback;
import com.getcapacitor.BridgeActivity;

/** 加载本地网页游戏并复用容器的生命周期管理。 */
public class MainActivity extends BridgeActivity {
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                // 游戏取消事件表示已处理返回。主页或网页尚未就绪时沿用系统行为。
                getBridge().getWebView().evaluateJavascript(
                    "document.dispatchEvent(new Event('dojo-back', {cancelable: true}))",
                    result -> {
                        if ("false".equals(result) || isFinishing() || isDestroyed()) return;
                        setEnabled(false);
                        try {
                            getOnBackPressedDispatcher().onBackPressed();
                        } finally {
                            setEnabled(true);
                        }
                    });
            }
        });
    }
}
