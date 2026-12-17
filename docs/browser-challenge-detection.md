# Browser challenge detection

Browser challenge detection helps pause browser workflows or request human takeover. It is not needed for ordinary browser navigation, but incomplete detection can leave an agent unaware that a protected page needs attention.

The local detector looks for a limited set of visible provider-frame, page and prompt signals, including reCAPTCHA, hCaptcha, Turnstile, DataDome, PerimeterX, GeeTest, and an AWS WAF pattern. It does not install a third-party solver, send challenge contents to an external service, or establish that a server accepted a response. A disappeared widget or a populated response field is only a page signal; inspect the target application to verify completion. Detection can miss challenges, including closed shadow roots, unusual variants, cross-origin content, changed markup and multiple widgets, and can flag ordinary content. A user can take over when detection or interaction is insufficient.

For the replacement, we reviewed the general detection and handoff approach in [masakaai/rea-captcha](https://github.com/masakaai/rea-captcha), commit `1df0d2cd79518b05f4f1a1619a8f133aa6a22f38` (MIT). OpenCrew does not bundle its code, MCP, OCR, dependencies or models. The prior noncommercial project's matching module remains removed. Use site-authorized workflows; do not treat this detector as a means of bypassing access controls.
