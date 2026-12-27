import java.util.Properties

plugins {
    id("com.android.application")
}

// Endereço e chave pública do Supabase vêm do cliente web oficial: uma fonte só, nada copiado aqui.
// A chave "anon" é pública por definição (já está em toda página do site); nenhum segredo entra no aplicativo.
val webClient = rootDir.resolve("../../src/integrations/supabase/client.ts").readText()
fun fromWebClient(name: String) =
    Regex("""const $name\s*=[^"]*"([^"]+)"""").find(webClient)?.groupValues?.get(1)
        ?: error("$name não encontrado em src/integrations/supabase/client.ts")
val supabaseUrl = providers.gradleProperty("supabaseUrl").orNull ?: fromWebClient("SUPABASE_URL")
val supabaseKey = providers.gradleProperty("supabaseKey").orNull ?: fromWebClient("SUPABASE_PUBLISHABLE_KEY")

// Assinatura: o arquivo com senha e chave fica fora do repositório. Sem ele, o APK de release sai sem assinatura.
val signing = providers.gradleProperty("signingFile").orNull?.let { path ->
    Properties().apply { file(path).inputStream().use(::load) }
}

android {
    namespace = "br.com.plantayraiz.espelho"
    compileSdk = 36
    buildToolsVersion = "36.1.0"

    defaultConfig {
        applicationId = "br.com.plantayraiz.espelho"
        minSdk = 26
        targetSdk = 36
        versionCode = 2
        versionName = "2.0.0-teste.1"
        buildConfigField("String", "SUPABASE_URL", "\"$supabaseUrl\"")
        buildConfigField("String", "SUPABASE_KEY", "\"$supabaseKey\"")
    }

    signingConfigs {
        if (signing != null) create("propria") {
            storeFile = file(signing.getProperty("storeFile"))
            storePassword = signing.getProperty("storePassword")
            keyAlias = signing.getProperty("keyAlias")
            keyPassword = signing.getProperty("keyPassword")
        }
    }

    flavorDimensions += "uso"
    productFlavors {
        // O aplicativo das pessoas: abre a plataforma e transmite a tela.
        create("espelho") { dimension = "uso" }
        // O mesmo aplicativo com os comandos pelo computador, só por cabo. Nunca pôr no site: veja src/controle/AndroidManifest.xml.
        create("controle") {
            dimension = "uso"
            applicationIdSuffix = ".controle"
            versionCode = 3
            versionName = "2.1.0-comandos"
        }
    }

    buildTypes {
        debug {
            applicationIdSuffix = ".debug"
            // x86_64 só para emulador.
            ndk { abiFilters += listOf("arm64-v8a", "x86_64") }
        }
        release {
            // Sem ofuscação: o WebRTC é chamado por código nativo e o ganho de tamanho seria pequeno.
            isMinifyEnabled = false
            signingConfig = signingConfigs.findByName("propria")
            ndk { abiFilters += listOf("arm64-v8a", "armeabi-v7a") }
        }
    }

    buildFeatures { buildConfig = true }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    // Bibliotecas nativas comprimidas dentro do APK: download bem menor no 4G.
    packaging { jniLibs { useLegacyPackaging = true } }
    lint {
        abortOnError = true
        warningsAsErrors = false
        disable += listOf("GradleDependency", "NewerVersionAvailable", "AndroidGradlePluginVersion")
    }
    testOptions { unitTests.all { it.testLogging { events("passed", "failed", "skipped") } } }
}

// Assinada, a versão com comandos substitui o aplicativo que já está no celular: um ícone só. Nos testes, fica ao lado dele.
androidComponents.onVariants(androidComponents.selector().withName("controleRelease")) { it.applicationId.set("br.com.plantayraiz.espelho") }

dependencies {
    // WebRTC oficial do Google, compilado e mantido pelo projeto webrtc-sdk (LiveKit).
    implementation("io.github.webrtc-sdk:android:150.7871.10")
    // Leitor do QR Code: a câmera pelo CameraX, do Google, que já trata as diferenças entre aparelhos; o código, pelo ZXing.
    // Funcionam sem internet e não enviam nada.
    implementation("androidx.activity:activity:1.11.0")
    implementation("androidx.camera:camera-camera2:1.6.2")
    implementation("androidx.camera:camera-lifecycle:1.6.2")
    implementation("androidx.camera:camera-view:1.6.2")
    implementation("com.google.zxing:core:3.5.4")
    // A plataforma em tela cheia, pelo navegador do celular.
    implementation("androidx.browser:browser:1.10.0")
    testImplementation("junit:junit:4.13.2")
    // O org.json do Android é só um esqueleto fora do aparelho.
    testImplementation("org.json:json:20250517")
}
