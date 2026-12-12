<div align="center">
  <img src="docs/images/banner.webp" alt="ELAR PASS tanıtım görseli" width="100%">
  <h1>ELAR PASS</h1>
  <p><strong>Hesaplarınız. Parolalarınız. Kontrol sizde.</strong></p>
  <p>Windows için ücretsiz, açık kaynaklı ve çevrimdışı odaklı parola yöneticisi.</p>
  <p>
    <img alt="Proje sürümü 0.1.1" src="https://img.shields.io/badge/version-0.1.1-514bc7">
    <img alt="Windows x64" src="https://img.shields.io/badge/Windows-x64-2563eb">
    <img alt="GPL-3.0-only" src="https://img.shields.io/badge/license-GPL--3.0--only-475569">
    <img alt="11 dil" src="https://img.shields.io/badge/languages-11-514bc7">
  </p>
  <p><a href="#kurulum"><strong>v0.1.1 · Sürüm durumu</strong></a> · <a href="README.md">English</a> · <a href="#katkıda-bulunma">Hata bildir</a></p>
</div>

## ELAR PASS nedir?

ELAR PASS; oyun, sosyal medya, iş ve günlük hesaplarınızı cihazınızdaki tek bir şifreli kasada toplar. Abonelik, reklam, kullanıcı takibi veya zorunlu bulut hesabı olmadan çalışır. Verilerinizin ve yedeklerinizin nerede saklanacağına siz karar verirsiniz.

<p align="center"><img src="docs/images/vault.webp" alt="Açık temada ana kasa" width="88%"></p>

## Özellikler

<table>
<tr><td width="50%" valign="top"><strong>Yerel şifreli kasa</strong><br>AES-256-GCM şifreleme, Argon2id anahtar türetme, ana parola ve kurtarma anahtarı.</td><td width="50%" valign="top"><strong>Hesap yönetimi</strong><br>Platform kartları, platform başına birden fazla hesap, favoriler, kategoriler, etiketler, notlar, kurtarma kodları ve ek alanlar.</td></tr>
<tr><td width="50%" valign="top"><strong>Platform kataloğu</strong><br>300 hazır platform şablonu, özel platform ve kategori oluşturma, düzenlenebilir simgeler.</td><td width="50%" valign="top"><strong>Hızlı erişim</strong><br>Hızlı arama ve kayıt için genel kısayollar; ana pencereyi açmadan bilgileri kopyalama.</td></tr>
<tr><td width="50%" valign="top"><strong>Parola araçları</strong><br>Parola üretici, yerel zayıf ve tekrar kullanılan parola analizi.</td><td width="50%" valign="top"><strong>Yedekleme ve kurtarma</strong><br>Manuel ve zamanlanmış şifreli yedekler, saklama adedi ayarı ve geri yükleme desteği.</td></tr>
<tr><td width="50%" valign="top"><strong>İçe ve dışa aktarma</strong><br>Önizlemeli CSV ve şifrelenmemiş Bitwarden JSON içe aktarma, şifreli dışa aktarma.</td><td width="50%" valign="top"><strong>Windows entegrasyonu</strong><br>Sistem tepsisi, isteğe bağlı başlangıç, otomatik kilit ve ayarlanabilir pano temizliği.</td></tr>
<tr><td width="50%" valign="top"><strong>Kişiselleştirme</strong><br>Açık, koyu ve AMOLED temalar; 11 arayüz dili.</td><td width="50%" valign="top"><strong>Reklamsız ve aboneliksiz</strong><br>Zorunlu bulut hesabı yok.</td></tr>
</table>

## Hesap yönetimi

Platformlarınızı görüntüleyin, kayıtlı hesaplar arasında geçiş yapın ve detay panelinde maskelenmiş parolalarınızı, hesap bilgilerinizi ve ek alanları yönetin.

<p align="center"><img src="docs/images/account-details.webp" alt="Örnek hesap detayları" width="88%"></p>

## Üç farklı tema

Açık, koyu veya AMOLED görünümünü seçin.

<img src="docs/images/themes.webp" alt="Koyu ve AMOLED tema karşılaştırması" width="100%">

## Platform kataloğu

300 hazır platform şablonunu arayın ve filtreleyin veya kendi platformunuzu ve kategorinizi oluşturun.

<p align="center"><img src="docs/images/platform-catalog.webp" alt="Platform kataloğu" width="88%"></p>

## Hızlı erişim

Varsayılan genel kısayollar değiştirilebilir. Hesap bilgilerine erişmek için kasanın kilidi açık olmalıdır.

| Kısayol | İşlev |
| --- | --- |
| `Ctrl + Alt + F` | Hızlı arama |
| `Ctrl + Alt + A` | Hızlı hesap ekleme |
| `Ctrl + Alt + P` | Ana pencereyi aç |

<img src="docs/images/quick-access.webp" alt="Hızlı arama ve hızlı kayıt" width="100%">

<details>
<summary>Tam hesap ekleme formu</summary>

<img src="docs/images/new-account.webp" alt="Yeni hesap ekleme formu" width="100%">

</details>

## Güvenlik ve gizlilik

**Verileriniz. Cihazınız. Kontrol sizde.**

Bulut eşitleme yok · Kullanıcı takibi yok · Abonelik yok

- Hesap kayıtları cihazda AES-256-GCM ile şifrelenir. Ana paroladan anahtar türetmek için Argon2id kullanılır.
- Ana parola değişikliği kurtarma anahtarını gerektirir ve veri şifreleme anahtarını yeniler. Eski yedekler kendi erişim bilgilerini korur.
- Manuel ve otomatik kilit, etkinleştirildiğinde Windows oturum kilidi, maskelenmiş bilgiler ve pano temizliği kazara veri ifşası riskini azaltmaya yardımcı olur.
- Parola gücü ve tekrar kullanım kontrolleri cihazda yapılır. Bu kontroller parolaların ele geçirilmediğini kanıtlamaz.
- Bulut eşitleme, zorunlu çevrimiçi hesap, reklam veya telemetri yoktur. İsteğe bağlı site bağlantıları, kullanıcı tarafından başlatılan site simgesi alma ve güncelleme kontrolü ağ bağlantısı kullanabilir.

<p align="center"><img src="docs/images/security.webp" alt="Yerel parola analizi ekranı" width="88%"></p>

> **Güvenlik notu:** ELAR PASS bağımsız güvenlik denetiminden geçmemiştir. Kurtarma anahtarınızı kasadan ayrı saklayın ve doğrulanmış şifreli yedekler oluşturun. Yeri doldurulamaz hesap bilgilerinizin tek kopyası olarak kullanmayın. İsteğe bağlı site simgesi alma bazı sitelerde başarısız olabilir.

<details>
<summary>Kasa ve yedekleme ayrıntıları</summary>

İlk açılışta yeni kasa oluşturabilir veya doğrulanmış bir şifreli yedeği geri yükleyebilirsiniz. Ana parola en az 12 karakterdir. İlk kurulumda gösterilen kurtarma anahtarını kasadan ayrı ve güvenli bir yerde saklayın.

Kasa, Windows yerel uygulama veri dizinindeki `com.eckhub.elarpass` altında `vault.elarvault` dosyasıdır. Rust, kasa içeriğini rastgele veri anahtarıyla AES-256-GCM kullanarak şifreler. Ana parola ve kurtarma anahtarı, Argon2id ile farklı tuzlardan türetilen anahtarlarla aynı veri anahtarını ayrı ayrı sarar. Sürüm, kasa kimliği ve iki anahtar zarfı, içerik bütünlüğü denetimine bağlıdır.

Genel Ayarlar’da kasa kilidi, ana parola ve kurtarma anahtarı yönetilir. Varsayılan hareketsizlik süresi 15 dakikadır ve Windows oturum kilidi varsayılan olarak kasayı kilitler. Yeni kurtarma anahtarı 26 Base32 karakteridir. Yenileme 15 saniye bekleme ve saklama onayından sonra kurtarma anahtarıyla birlikte kasa veri anahtarını da değiştirir. Önceki anahtarlar oluşturuldukları yedeklerde geçerliliğini korur.

Ana parolayı değiştirmek için mevcut kurtarma anahtarını girmeniz gerekir. Kasa yeni bir veri anahtarıyla yeniden şifrelenir ve mevcut kurtarma anahtarınız geçerliliğini korur. Eski şifreli yedekler, oluşturuldukları sıradaki parola veya kurtarma anahtarıyla açılır.

Şifreli yedekler elle veya kasa açıkken seçilen sıklıkta oluşturulur. Yedekleme ekranından yerel sürücüdeki konumu, saklanacak adedi ve hatırlatmayı seçebilirsiniz. Mevcut kasayı değiştiren geri yükleme için açık kasa ve yedeğin ana parolası gerekir. Kalıcı silinen kayıtlar eski şifreli yedeklerde bulunabilir.

X ana pencereyi sistem tepsisine gizler. Sistem tepsisinden çıkabilir, kasayı kilitleyebilir veya hızlı pencereleri açabilirsiniz. Varsayılan Windows kısayolları Ctrl+Alt+A, Ctrl+Alt+F ve Ctrl+Alt+P’dir. Her kısayol ayrı değiştirilebilir veya kapatılabilir. Süreli pano temizleme varsayılan olarak 30 saniye sonra çalışır ve ayarlardan kapatılabilir. Kasa kilitlenince ELAR PASS’ın kopyaladığı içerik temizlenir. Pano değişmişse uygulama yeni içeriği korur.

Dosyalar ekranı CSV ve Bitwarden JSON girişlerini önizler, tekrarları işaretler ve şifreli ELAR PASS dışa aktarımı sunar. CSV ve şifrelenmemiş Bitwarden JSON dosyalarını okuyabilen herkes bu dosyalardaki bilgilere erişebilir.

</details>

## Dil desteği

| | | |
| --- | --- | --- |
| English | Türkçe | Deutsch |
| Français | Español | Português (Brasil) |
| Русский | 日本語 | 한국어 |
| 简体中文 | 繁體中文 | |

## Kurulum

**v0.1.1 — Windows x64**

Aşağıdaki bağlantılar v0.1.1 yayımlandığında etkinleşir.

[Sürüm notları v0.1.1](https://github.com/EckHub/ELAR-PASS/releases/tag/v0.1.1) · [v0.1.1 Setup.exe](https://github.com/EckHub/ELAR-PASS/releases/download/v0.1.1/ELAR-PASS-v0.1.1-Setup.exe) (4,08 MiB)

**v0.1.0 — Önizleme (Windows x64)**

[Sürüm notları ve indirme](https://github.com/EckHub/ELAR-PASS/releases/tag/v0.1.0) · [Setup.exe indir](https://github.com/EckHub/ELAR-PASS/releases/download/v0.1.0/ELAR-PASS-v0.1.0-Setup.exe) (4,08 MiB)

Kurulum paketi dijital olarak imzasızdır; manuel CSV içe aktarma doğrulaması henüz tamamlanmamıştır. Dilerseniz [kaynak kodundan derleyebilirsiniz](#kaynak-kodundan-derleme).

ELAR PASS, Windows x64 ve Microsoft Edge WebView2 kullanır. Kurulum paketi Türkçe ve İngilizce seçenekleri sunar ve Windows SmartScreen uyarısı gösterebilir.

İlk açılışta ana parolanızı belirleyin, kurtarma anahtarınızı güvenli bir yerde saklayın ve şifreli yedeklemeyi yapılandırın. Güncelleme veya kaldırma öncesinde uygulamayı tepsiden kapatıp doğrulanmış bir yedek oluşturun. Kurulum paketi yeniden kurulum ve kaldırma sırasında kasa verilerini koruyacak şekilde tasarlanmıştır.

## Kaynak kodundan derleme

<details>
<summary>Derleme gereksinimleri, testler ve Windows kurulum paketi</summary>

ELAR PASS, Tauri 2, Rust, React, TypeScript ve Vite kullanır. Windows x64 üzerinde Node.js 24 LTS ve npm, Rust 1.94 veya üzeri (`x86_64-pc-windows-msvc`), Visual Studio C++ derleme araçları, Windows SDK ve Microsoft Edge WebView2 gerekir. Bağımlılıklar ilk kurulumda npm ve Cargo kayıtlarından alınır. [Tauri önkoşulları](https://v2.tauri.app/start/prerequisites/)

Bağımlılıkları kurmak, ön yüzü derlemek ve testleri çalıştırmak için depo kökünde aşağıdaki komutları kullanın. Testler yalnızca sahte veriler kullanır.

```powershell
npm ci
npm test
npm run build
cargo test --release --locked --manifest-path src-tauri/Cargo.toml
```

Windows uygulamasını geliştirme kipinde açın. Ön yüz `127.0.0.1:1420` adresinde çalışır. Kasa işlemleri Tauri uygulamasında çalışır.

```powershell
npm run tauri dev
```

Tek başına çalışan Windows EXE dosyasını derleyin.

```powershell
npm run tauri -- build --no-bundle -- --locked
```

Windows x64 kurulum paketi için `NSIS_PATH` değişkenini AMD64 Unicode desteği olan NSIS dağıtımındaki `makensis.exe` dosyasının klasörüne ayarlayın. Aşağıdaki komutları aynı Rust araç zinciriyle çalıştırın.

```powershell
rustup component add rust-docs
npm run build:windows
```

Kurulum derlemesi yerel derleme yollarını temizler, lisans bildirimlerini ekler ve paketi `src-tauri/target/windows-release/x86_64-pc-windows-msvc/release/bundle/nsis/` altında oluşturur. Tauri ilk paketlemede NSIS eklentisini indirebilir.

[Yerel katalog](src/data/platform-catalog.json), kategoriye göre gruplandırılmış `[kimlik, ad, resmi HTTPS adresi]` satırlarından ve [eski platform tanımlarından](src/data/platforms.ts) oluşur. Mevcut kasalarda kullanılan platform kimliklerini değiştirmeyin. Derleme, [platform bildirimlerinde](src/assets/platforms/NOTICE.md) listelenen hazır simgeleri kullanır. [Logo içe aktarma betiği](tools/import-platform-logos.ps1) yalnızca harici tasarım adaylarından katalog yenilemek içindir. Çeviriler [src/i18n](src/i18n/) altında yer alır.

Hakkında sayfasındaki bağlantılar ve kullanıcının başlattığı sürüm denetimi [EckHub/ELAR-PASS](https://github.com/EckHub/ELAR-PASS) deposunu kullanır. Özel platform düzenleyicisi web adresini HTTPS’e dönüştürür. Kullanıcı simge getirmeyi seçtiğinde sitenin bildirdiği raster simgeleri ve gerekirse `/favicon.ico` yolunu dener. Simge getirme ve sürüm denetimi Windows’un yerleşik curl aracını kullanır.

</details>

## Katkıda bulunma

Hata bildirimleri, çeviriler ve geliştirmeler memnuniyetle karşılanır. Hata ve önerilerinizi [Issues](https://github.com/EckHub/ELAR-PASS/issues) bölümüne iletebilirsiniz. Gerçek parolaları, kurtarma anahtarlarını, kasa dosyalarını veya hassas tanılama bilgilerini paylaşmayın. Güvenlik açıklarını varsa deponun özel güvenlik açığı bildirim kanalından iletin; açık istismar detaylarını veya sırları herkese açık bildirimlerde paylaşmayın.

## Lisans ve üçüncü taraf varlıkları

ELAR PASS kaynak kodu **GPL-3.0-only** lisanslıdır. Depodaki [lisans metnine](LICENSE) ve [platform simgesi bildirimleri](src/assets/platforms/NOTICE.md) dahil üçüncü taraf bildirimlerine bakın. Üçüncü taraf varlıkları kendi hak ve koşullarına tabidir; uygulamanın GPL lisansı üçüncü taraf marka haklarını devretmez. Platform logoları yalnızca ilgili hizmetleri tanımlamak içindir; bağlantı, onay veya ortaklık anlamına gelmez. Bazı katalog simgelerinin dağıtım izinleri doğrulanmamıştır.

Üst banner temsili bir tanıtım kompozisyonudur. Özellik görsellerinde örnek hesaplar kullanılmış, bazı örnek etiketler değiştirilmiş veya gizlenmiştir.

---

<div align="center">
  <strong>ECKHUB tarafından geliştirildi.</strong><br>
  Reklamsız ve aboneliksiz özgür yazılım.<br>
  <a href="https://github.com/EckHub">GitHub'da ECKHUB</a>
</div>
