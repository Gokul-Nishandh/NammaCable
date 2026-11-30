package com.nammacable.app;

import androidx.annotation.NonNull;
import androidx.biometric.BiometricManager;
import androidx.biometric.BiometricPrompt;
import androidx.core.content.ContextCompat;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "DeviceUnlock")
public class DeviceUnlockPlugin extends Plugin {
    private static final int AUTHENTICATORS = BiometricManager.Authenticators.BIOMETRIC_STRONG;
    private boolean prompting;

    @PluginMethod
    public void authenticate(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            if (prompting) {
                call.reject("Authentication already in progress", "BUSY");
                return;
            }
            if (BiometricManager.from(getActivity()).canAuthenticate(AUTHENTICATORS)
                    != BiometricManager.BIOMETRIC_SUCCESS) {
                call.reject("Enrolled biometrics are unavailable", "UNAVAILABLE");
                return;
            }
            BiometricPrompt prompt = new BiometricPrompt(getActivity(), ContextCompat.getMainExecutor(getActivity()),
                    new BiometricPrompt.AuthenticationCallback() {
                        @Override
                        public void onAuthenticationSucceeded(@NonNull BiometricPrompt.AuthenticationResult result) {
                            prompting = false;
                            call.resolve();
                        }

                        @Override
                        public void onAuthenticationError(int code, @NonNull CharSequence message) {
                            prompting = false;
                            call.reject(message.toString(), "AUTHENTICATION_ENDED");
                        }
                    });
            prompting = true;
            prompt.authenticate(new BiometricPrompt.PromptInfo.Builder()
                    .setTitle(call.getString("title", "Unlock NammaCable"))
                    .setNegativeButtonText(call.getString("cancel", "Cancel"))
                    .setAllowedAuthenticators(AUTHENTICATORS)
                    .build());
        });
    }
}
