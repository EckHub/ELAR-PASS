# ELAR PASS

ECKHUB tarafından geliştirilen yerel Windows parola yöneticisinin v0.1.0 arayüz prototipi. Lisans GPL-3.0-only.

Yedi platformun sahte hesaplarıyla kasa akışını deneyebilirsiniz. Arayüzde eklenen örnekler ve favoriler uygulama kapanana kadar bellekte kalır. Örnek forma gerçek bilgi girmeyin.

## Geliştirme

Node.js, npm, Windows WebView2, Rust MSVC araç zinciri, Visual Studio C++ araçları ve Windows SDK gerekir.

```powershell
npm ci
npm test
npm run build
npm run dev
npm run tauri dev
npm run tauri build -- --no-bundle
```

Tarayıcı önizlemesi 127.0.0.1:1420 adresinde çalışır. Platformlar `src/data/platforms.ts`, dil kataloğu `src/i18n` ve Tauri kabuğu `src-tauri` altındadır.
